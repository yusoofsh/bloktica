import type { Browser } from "@wxt-dev/browser";

import type {
	BackgroundErrorCode,
	BackgroundRequest,
	BackgroundResult,
	LockContext,
	ProtectionStatus,
	ResponseByRequestType,
} from "../browser/messages";
import { parseBackgroundRequest } from "../browser/messages";
import {
	buildRedirectRule,
	LOCK_RULE_ID,
	reconcileAllowRules,
	removeAllowRule,
	tabAllowRuleId,
} from "../browser/rules";
import {
	type CooldownState,
	createCooldownState,
	getCooldownRemaining,
	recordFailedAttempt,
	recordSuccessfulAttempt,
} from "../domain/cooldown";
import {
	createPinCredential,
	type PinCredential,
	type PinVerificationResult,
	parsePinCredential,
	verifyPin,
} from "../domain/pin";
import {
	type ProtectedWebsite,
	parseProtectedWebsite,
} from "../domain/website";

export type ControllerSender = {
	id?: string;
	frameId?: number;
	tab?: { id?: number; url?: string };
	url?: string;
};

export type StoragePort = {
	get: () => Promise<unknown>;
	set: (value: unknown) => Promise<void>;
};

export type PermissionsPort = {
	contains: (origins: readonly string[]) => Promise<boolean>;
	remove: (origins: readonly string[]) => Promise<boolean>;
};

export type ClientGuardPort = {
	reconcile: (permissionOrigins: readonly string[] | null) => Promise<void>;
};

export type RulesPort = {
	updateDynamicRules: (
		options: Browser.declarativeNetRequest.UpdateRuleOptions,
	) => Promise<void>;
	updateSessionRules: (
		options: Browser.declarativeNetRequest.UpdateRuleOptions,
	) => Promise<void>;
	clearSessionRules: () => Promise<void>;
};

export type TabsPort = {
	update: (tabId: number, update: { url: string }) => Promise<void>;
	query: (
		urlPatterns: readonly string[],
	) => Promise<Array<{ id?: number; url?: string }>>;
};

export type SessionPort = {
	get: () => Promise<unknown>;
	set: (value: unknown) => Promise<void>;
};

export type ProtectionControllerPorts = {
	extensionId: string;
	lockPageUrl: string;
	storage: StoragePort;
	session: SessionPort;
	permissions: PermissionsPort;
	clientGuard: ClientGuardPort;
	rules: RulesPort;
	tabs: TabsPort;
	clock?: () => number;
	randomToken?: () => string;
};

type PersistedState = {
	version: 1;
	config: {
		version: 1;
		website: ProtectedWebsite;
		credential: PinCredential;
		enabled: boolean;
	} | null;
	cooldown: CooldownState;
};

type Pending = { url: string; nonce: string; expiresAt: number };
type Authorization = { token: string; expiresAt: number; used: boolean };
type PersistedSession = {
	version: 1;
	pending: Record<string, Pending>;
	authorization: Authorization | null;
	unlockedTabIds: number[];
};
const STATE_VERSION = 1;
const PENDING_TTL = 120_000;
const AUTH_TTL = 60_000;
const MAX_URL_LENGTH = 8_192;

const fail = <T>(
	code: BackgroundErrorCode,
	message: string,
	extra?: Record<string, number>,
): BackgroundResult<T> => ({
	ok: false,
	error: { code, message, ...extra },
});
const ok = <T>(data: T): BackgroundResult<T> => ({ ok: true, data });

export function createProtectionController(ports: ProtectionControllerPorts) {
	const now = ports.clock ?? (() => Date.now());
	const token = ports.randomToken ?? (() => crypto.randomUUID());
	let state: PersistedState = {
		version: STATE_VERSION,
		config: null,
		cooldown: createCooldownState(),
	};
	let initialization: Promise<void> | null = null;
	let initFailure: BackgroundResult<never> | null = null;
	let operation = Promise.resolve();
	const pending = new Map<number, Pending>();
	const unlocked = new Set<number>();
	let authorization: Authorization | null = null;

	const serialize = <T>(work: () => Promise<T>): Promise<T> => {
		const next = operation.then(work, work);
		operation = next.then(
			() => undefined,
			() => undefined,
		);
		return next;
	};
	const save = () => ports.storage.set(state);
	const saveSession = () => {
		const pendingRecords: Record<string, Pending> = {};
		for (const [tabId, item] of pending) pendingRecords[String(tabId)] = item;
		return ports.session.set({
			version: 1,
			pending: pendingRecords,
			authorization,
			unlockedTabIds: [...unlocked].sort((left, right) => left - right),
		} satisfies PersistedSession);
	};
	const cooldownSnapshot = () => {
		const cooldownRemainingMs = getCooldownRemaining(state.cooldown, now());
		const attemptsRemaining =
			state.cooldown.cooldownUntil !== null && cooldownRemainingMs === 0
				? 5
				: Math.max(0, 5 - state.cooldown.failedAttempts);
		return { cooldownRemainingMs, attemptsRemaining };
	};
	const status = (): ProtectionStatus => ({
		configured: state.config !== null,
		enabled: state.config?.enabled ?? false,
		hostname: state.config?.website.hostname ?? null,
		...cooldownSnapshot(),
	});
	const isSender = (sender: ControllerSender) =>
		sender.id === ports.extensionId;
	const senderTab = (sender: ControllerSender) => sender.tab?.id;
	const isLockSender = (sender: ControllerSender) => {
		const tabId = senderTab(sender);
		return (
			isSender(sender) &&
			sender.frameId === 0 &&
			tabId !== undefined &&
			sender.url === ports.lockPageUrl
		);
	};
	const isClientNavigationSender = (sender: ControllerSender, url: string) => {
		const tabId = senderTab(sender);
		return (
			isSender(sender) &&
			sender.frameId === 0 &&
			tabId !== undefined &&
			isValidTabId(tabId) &&
			typeof sender.url === "string" &&
			isProtectedUrl(sender.url) &&
			(sender.tab?.url === undefined || isProtectedUrl(sender.tab.url)) &&
			isProtectedUrl(url)
		);
	};
	const persistRule = async (hostname: string) => {
		const built = buildRedirectRule(hostname);
		if (!built.ok) throw new Error("invalid redirect rule");
		await ports.rules.updateDynamicRules({
			removeRuleIds: [LOCK_RULE_ID],
			addRules: [built.value],
		});
	};
	const removeRedirect = () =>
		ports.rules.updateDynamicRules({ removeRuleIds: [LOCK_RULE_ID] });
	const reconcileUnlocks = async (
		hostname: string,
		previous: readonly number[],
	) => {
		await ports.rules.updateSessionRules(
			reconcileAllowRules({
				hostname,
				previousTabIds: previous,
				unlockedTabIds: [...unlocked],
			}),
		);
	};
	const clearUnlocks = async (hostname = state.config?.website.hostname) => {
		const old = [...unlocked];
		unlocked.clear();
		if (hostname && old.length > 0) {
			await ports.rules.updateSessionRules(
				reconcileAllowRules({
					hostname,
					previousTabIds: old,
					unlockedTabIds: [],
				}),
			);
		}
	};

	const isValidTabId = (tabId: number) => {
		try {
			tabAllowRuleId(tabId);
			return true;
		} catch {
			return false;
		}
	};

	const isProtectedUrl = (
		url: string,
		hostname = state.config?.website.hostname,
	) => {
		if (!hostname || url.length === 0 || url.length > MAX_URL_LENGTH)
			return false;
		try {
			const candidate = new URL(url);
			return (
				(candidate.protocol === "http:" || candidate.protocol === "https:") &&
				candidate.hostname.toLowerCase() === hostname
			);
		} catch {
			return false;
		}
	};

	const isValidCooldown = (input: unknown): input is CooldownState => {
		if (typeof input !== "object" || input === null) return false;
		const value = input as Record<string, unknown>;
		if (
			!Number.isSafeInteger(value.failedAttempts) ||
			(value.failedAttempts as number) < 0 ||
			(value.failedAttempts as number) > 5 ||
			!Number.isFinite(value.lastObservedAt) ||
			(value.lastObservedAt as number) < 0 ||
			(value.cooldownUntil !== null &&
				(!Number.isFinite(value.cooldownUntil) ||
					(value.cooldownUntil as number) < 0))
		) {
			return false;
		}
		return !(
			value.cooldownUntil === null && (value.failedAttempts as number) >= 5
		);
	};

	const verifyAndRecordPin = async (pin: string, credential: PinCredential) => {
		const remaining = getCooldownRemaining(state.cooldown, now());
		if (remaining > 0) {
			return fail<{ valid: false }>(
				"cooldown",
				"Try again after the cooldown.",
				{
					cooldownRemainingMs: remaining,
					attemptsRemaining: 0,
				},
			);
		}
		let verification: PinVerificationResult;
		try {
			verification = await verifyPin(pin, credential);
		} catch {
			return fail<{ valid: false }>(
				"internal_error",
				"The PIN could not be verified.",
			);
		}
		const previous = state;
		if (verification.ok && verification.valid) {
			state = { ...state, cooldown: recordSuccessfulAttempt(state.cooldown) };
			try {
				await save();
			} catch {
				state = previous;
				return fail<{ valid: false }>(
					"internal_error",
					"The PIN result could not be saved.",
				);
			}
			return ok({ valid: true as const });
		}
		const attempted = recordFailedAttempt(state.cooldown, now());
		state = { ...state, cooldown: attempted.state };
		try {
			await save();
		} catch {
			state = previous;
			return fail<{ valid: false }>(
				"internal_error",
				"The PIN result could not be saved.",
			);
		}
		const cooldownRemainingMs = getCooldownRemaining(state.cooldown, now());
		if (!attempted.accepted || cooldownRemainingMs > 0) {
			return fail<{ valid: false }>(
				"cooldown",
				"Try again after the cooldown.",
				{
					cooldownRemainingMs,
					attemptsRemaining: 0,
				},
			);
		}
		return fail<{ valid: false }>("incorrect_pin", "Incorrect PIN.", {
			cooldownRemainingMs: 0,
			attemptsRemaining: Math.max(0, 5 - state.cooldown.failedAttempts),
		});
	};

	function initialize(): Promise<void> {
		initialization ??= performInitialize().catch(async () => {
			initFailure = fail(
				"internal_error",
				"Bloktica could not initialize safely.",
			);
			await Promise.allSettled([
				ports.clientGuard.reconcile(null),
				ports.rules.clearSessionRules(),
				removeRedirect(),
			]);
		});
		return initialization;
	}

	async function rejectInvalidConfiguration(): Promise<void> {
		initFailure = fail(
			"configuration_invalid",
			"Stored configuration is invalid.",
		);
		pending.clear();
		unlocked.clear();
		authorization = null;
		await Promise.allSettled([
			ports.clientGuard.reconcile(null),
			ports.rules.clearSessionRules(),
			removeRedirect(),
		]);
	}

	async function performInitialize(): Promise<void> {
		const raw = await ports.storage.get();
		if (raw === undefined || raw === null) {
			pending.clear();
			unlocked.clear();
			authorization = null;
			await saveSession();
			await ports.rules.clearSessionRules();
			await removeRedirect();
			await ports.clientGuard.reconcile(null);
			return;
		}
		if (typeof raw !== "object" || raw === null) {
			await rejectInvalidConfiguration();
			return;
		}
		const value = raw as Record<string, unknown>;
		if (
			value.version !== STATE_VERSION ||
			!("config" in value) ||
			!isValidCooldown(value.cooldown)
		) {
			await rejectInvalidConfiguration();
			return;
		}
		const c = value.config;
		if (c === null) {
			state = { version: 1, config: null, cooldown: value.cooldown };
			await initializeSession();
			await reconcileStartupRules();
			return;
		}
		if (typeof c !== "object" || c === null) {
			await rejectInvalidConfiguration();
			return;
		}
		const config = c as Record<string, unknown>;
		const websiteRaw = config.website as Record<string, unknown> | undefined;
		const website = parseProtectedWebsite(
			typeof websiteRaw?.hostname === "string" ? websiteRaw.hostname : "",
		);
		const credential = parsePinCredential(config.credential);
		if (
			!website.ok ||
			!credential.ok ||
			config.version !== 1 ||
			typeof config.enabled !== "boolean"
		) {
			await rejectInvalidConfiguration();
			return;
		}
		state = {
			version: 1,
			config: {
				version: 1,
				website: website.value,
				credential: credential.value,
				enabled: config.enabled,
			},
			cooldown: value.cooldown,
		};
		await initializeSession();
		await reconcileStartupRules();
	}

	async function initializeSession(): Promise<void> {
		const raw = await ports.session.get();
		pending.clear();
		unlocked.clear();
		authorization = null;
		if (raw === undefined || raw === null) return;
		if (typeof raw !== "object" || raw === null) return clearSession();
		const value = raw as Record<string, unknown>;
		if (
			value.version !== 1 ||
			typeof value.pending !== "object" ||
			value.pending === null ||
			!Array.isArray(value.unlockedTabIds)
		) {
			return clearSession();
		}
		const restored = new Map<number, Pending>();
		for (const [key, item] of Object.entries(
			value.pending as Record<string, unknown>,
		)) {
			const tabId = Number(key);
			if (!isValidTabId(tabId) || typeof item !== "object" || item === null)
				continue;
			const record = item as Record<string, unknown>;
			const expiresAt = record.expiresAt;
			if (
				typeof record.url === "string" &&
				isProtectedUrl(record.url) &&
				typeof record.nonce === "string" &&
				record.nonce.length > 0 &&
				record.nonce.length <= 128 &&
				typeof expiresAt === "number" &&
				Number.isFinite(expiresAt) &&
				expiresAt > now()
			) {
				restored.set(tabId, {
					url: record.url,
					nonce: record.nonce,
					expiresAt,
				});
			}
		}
		for (const [tabId, item] of restored) pending.set(tabId, item);
		const auth = value.authorization;
		if (typeof auth === "object" && auth !== null) {
			const candidate = auth as Record<string, unknown>;
			if (
				typeof candidate.token === "string" &&
				candidate.token.length > 0 &&
				candidate.token.length <= 128 &&
				typeof candidate.expiresAt === "number" &&
				Number.isFinite(candidate.expiresAt) &&
				candidate.expiresAt > now() &&
				candidate.used === false
			) {
				authorization = auth as Authorization;
			}
		}
		if (state.config?.enabled) {
			for (const tabId of value.unlockedTabIds) {
				if (typeof tabId === "number" && isValidTabId(tabId))
					unlocked.add(tabId);
			}
		}
		await saveSession();
	}

	async function clearSession(): Promise<void> {
		pending.clear();
		unlocked.clear();
		authorization = null;
		await saveSession();
	}

	async function reconcileStartupRules(): Promise<void> {
		await ports.rules.clearSessionRules();
		if (!state.config) {
			await clearSession();
			await removeRedirect();
			await ports.clientGuard.reconcile(null);
			return;
		}
		if (!state.config.enabled) {
			await clearSession();
			await removeRedirect();
			await ports.clientGuard.reconcile(null);
			await ports.permissions
				.remove(state.config.website.permissionOrigins)
				.catch(() => false);
			return;
		}
		if (
			!(await ports.permissions.contains(
				state.config.website.permissionOrigins,
			))
		) {
			const unavailableConfig = state.config;
			state = { ...state, config: { ...unavailableConfig, enabled: false } };
			await clearSession();
			await Promise.all([
				save(),
				removeRedirect(),
				ports.clientGuard.reconcile(null),
				ports.permissions
					.remove(unavailableConfig.website.permissionOrigins)
					.catch(() => false),
			]);
			return;
		}
		await persistRule(state.config.website.hostname);
		await ports.clientGuard.reconcile(state.config.website.permissionOrigins);
		if (unlocked.size > 0)
			await reconcileUnlocks(state.config.website.hostname, []);
	}

	function handle<TRequest extends BackgroundRequest>(
		rawMessage: TRequest,
		sender: ControllerSender,
	): Promise<ResponseByRequestType[TRequest["type"]]>;
	function handle(
		rawMessage: unknown,
		sender: ControllerSender,
	): Promise<BackgroundResult<unknown>>;
	function handle(
		rawMessage: unknown,
		sender: ControllerSender,
	): Promise<BackgroundResult<unknown>> {
		return serialize(async () => {
			try {
				await initialize();
				if (initFailure) return initFailure;
				if (!isSender(sender)) {
					return fail(
						"unauthorized_context",
						"The request sender is not the extension.",
					);
				}
				const message = parseBackgroundRequest(rawMessage);
				if (!message) return fail("invalid_request", "The request is invalid.");
				return await dispatch(message, sender);
			} catch {
				return fail(
					"internal_error",
					"The background operation could not be completed.",
				);
			}
		});
	}

	async function dispatch(
		message: BackgroundRequest,
		sender: ControllerSender,
	): Promise<BackgroundResult<unknown>> {
		if (message.type === "get-status") return ok(status());
		if (message.type === "client-navigation") {
			const tabId = senderTab(sender);
			if (
				tabId === undefined ||
				!isClientNavigationSender(sender, message.url)
			) {
				return fail(
					"unauthorized_context",
					"The client navigation sender is not authorized.",
				);
			}
			return ok({
				locked: await recordClientNavigationInternal(tabId, message.url),
			});
		}
		if (message.type === "setup-protection") {
			if (state.config)
				return fail("already_configured", "Protection is already configured.");
			const website = parseProtectedWebsite(message.websiteInput);
			if (!website.ok) return fail("invalid_website", website.error.message);
			if (
				!(await ports.permissions.contains(website.value.permissionOrigins))
			) {
				return fail(
					"permission_required",
					"Grant access to both website origins first.",
				);
			}
			const credential = await createPinCredential(message.pin);
			if (!credential.ok) return fail("invalid_pin", credential.error.message);
			const old = state;
			const next: PersistedState = {
				version: 1,
				config: {
					version: 1,
					website: website.value,
					credential: credential.value,
					enabled: true,
				},
				cooldown: createCooldownState(),
			};
			try {
				await persistRule(website.value.hostname);
				await ports.clientGuard.reconcile(website.value.permissionOrigins);
				state = next;
				await save();
			} catch {
				state = old;
				await Promise.allSettled([
					removeRedirect(),
					ports.clientGuard.reconcile(null),
				]);
				return fail("internal_error", "Protection could not be saved.");
			}
			return ok(status());
		}
		if (message.type === "get-lock-context") {
			const tabId = senderTab(sender);
			const item = tabId === undefined ? undefined : pending.get(tabId);
			if (tabId !== undefined && item && item.expiresAt <= now()) {
				pending.delete(tabId);
				await saveSession();
			}
			if (
				!state.config?.enabled ||
				!isLockSender(sender) ||
				tabId === undefined ||
				!item ||
				item.expiresAt <= now()
			) {
				return fail(
					"lock_context_unavailable",
					"No active lock context exists.",
				);
			}
			return ok({
				hostname: state.config.website.hostname,
				nonce: item.nonce,
				...cooldownSnapshot(),
			} satisfies LockContext);
		}
		if (message.type === "unlock-tab") {
			const tabId = senderTab(sender);
			const item = tabId === undefined ? undefined : pending.get(tabId);
			if (
				!state.config?.enabled ||
				!isLockSender(sender) ||
				tabId === undefined ||
				!item ||
				item.expiresAt <= now() ||
				item.nonce !== message.nonce
			) {
				return fail(
					"lock_context_unavailable",
					"No active lock context exists.",
				);
			}
			const verification = await verifyAndRecordPin(
				message.pin,
				state.config.credential,
			);
			if (!verification.ok) return verification;
			const hostname = state.config.website.hostname;
			const previousUnlocked = [...unlocked];
			unlocked.add(tabId);
			try {
				await reconcileUnlocks(hostname, previousUnlocked);
				await saveSession();
				await ports.tabs.update(tabId, { url: item.url });
			} catch {
				unlocked.clear();
				for (const previousTabId of previousUnlocked)
					unlocked.add(previousTabId);
				await ports.rules
					.updateSessionRules(
						reconcileAllowRules({
							hostname,
							previousTabIds: [...previousUnlocked, tabId],
							unlockedTabIds: previousUnlocked,
						}),
					)
					.catch(() => undefined);
				await saveSession().catch(() => undefined);
				return fail("internal_error", "The tab could not be unlocked.");
			}
			pending.delete(tabId);
			await saveSession().catch(() => undefined);
			return ok({ unlocked: true });
		}
		if (message.type === "authorize-settings") {
			if (!state.config)
				return fail("not_configured", "Protection is not configured.");
			const verification = await verifyAndRecordPin(
				message.pin,
				state.config.credential,
			);
			if (!verification.ok) return verification;
			const authorizationToken = token();
			if (authorizationToken.length === 0 || authorizationToken.length > 128) {
				return fail(
					"internal_error",
					"Settings authorization could not be created.",
				);
			}
			const nextAuthorization = {
				token: authorizationToken,
				expiresAt: now() + AUTH_TTL,
				used: false,
			};
			authorization = nextAuthorization;
			try {
				await saveSession();
			} catch {
				authorization = null;
				return fail(
					"internal_error",
					"Settings authorization could not be saved.",
				);
			}
			return ok({ authorizationToken: nextAuthorization.token });
		}
		if (message.type === "update-protection") {
			if (!state.config)
				return fail("not_configured", "Protection is not configured.");
			if (
				!authorization ||
				authorization.used ||
				authorization.expiresAt <= now() ||
				authorization.token !== message.authorizationToken
			) {
				return fail(
					"settings_authorization_expired",
					"Authorize settings again.",
				);
			}
			authorization = null;
			try {
				await saveSession();
			} catch {
				return fail(
					"internal_error",
					"Settings authorization could not be consumed.",
				);
			}
			const website = parseProtectedWebsite(message.websiteInput);
			if (!website.ok) return fail("invalid_website", website.error.message);
			if (
				message.enabled &&
				!(await ports.permissions.contains(website.value.permissionOrigins))
			) {
				return fail(
					"permission_required",
					"Grant access to both website origins first.",
				);
			}
			const oldState = state;
			const oldConfig = state.config;
			const oldPending = new Map(pending);
			const oldUnlocked = new Set(unlocked);
			let credential = state.config.credential;
			if (message.newPin !== null) {
				const replacement = await createPinCredential(message.newPin);
				if (!replacement.ok)
					return fail("invalid_pin", replacement.error.message);
				credential = replacement.value;
			}
			const next: PersistedState = {
				version: 1,
				config: {
					version: 1,
					website: website.value,
					credential,
					enabled: message.enabled,
				},
				cooldown: createCooldownState(),
			};
			try {
				if (message.enabled) {
					await persistRule(website.value.hostname);
					await ports.clientGuard.reconcile(website.value.permissionOrigins);
				} else {
					await removeRedirect();
					await ports.clientGuard.reconcile(null);
				}
				await clearUnlocks(oldConfig.website.hostname);
				pending.clear();
				state = next;
				await save();
				await saveSession();
				if (
					oldConfig.website.hostname !== website.value.hostname ||
					!message.enabled
				) {
					const grantedObsoleteOrigins: string[] = [];
					for (const origin of oldConfig.website.permissionOrigins) {
						if (await ports.permissions.contains([origin])) {
							grantedObsoleteOrigins.push(origin);
						}
					}
					if (
						grantedObsoleteOrigins.length > 0 &&
						!(await ports.permissions.remove(grantedObsoleteOrigins))
					) {
						throw new Error("permission removal failed");
					}
				}
			} catch {
				state = oldState;
				pending.clear();
				for (const [oldTabId, oldItem] of oldPending)
					pending.set(oldTabId, oldItem);
				unlocked.clear();
				for (const oldTabId of oldUnlocked) unlocked.add(oldTabId);
				authorization = null;
				await ports.rules.clearSessionRules().catch(() => undefined);
				await (oldConfig.enabled
					? persistRule(oldConfig.website.hostname)
					: removeRedirect()
				).catch(() => undefined);
				await ports.clientGuard
					.reconcile(
						oldConfig.enabled ? oldConfig.website.permissionOrigins : null,
					)
					.catch(() => undefined);
				if (oldConfig.enabled && oldUnlocked.size > 0) {
					await reconcileUnlocks(oldConfig.website.hostname, []).catch(
						() => undefined,
					);
				}
				await Promise.allSettled([save(), saveSession()]);
				return fail("internal_error", "Settings could not be updated.");
			}
			return ok(status());
		}
		if (message.type === "lock-all-tabs") {
			await clearUnlocks();
			await lockOpenProtectedTabs();
			await saveSession();
			return ok({ locked: true });
		}
		return fail("invalid_request", "The request is invalid.");
	}

	async function recordNavigation(tabId: number, url: string): Promise<void> {
		return serialize(async () => {
			await initialize();
			if (initFailure || !state.config?.enabled || !isValidTabId(tabId)) return;
			if (unlocked.has(tabId) || url === ports.lockPageUrl) return;
			if (!isProtectedUrl(url)) {
				if (pending.delete(tabId)) await saveSession().catch(() => undefined);
				return;
			}
			const nonce = token();
			if (nonce.length === 0 || nonce.length > 128) return;
			const previous = pending.get(tabId);
			pending.set(tabId, { url, nonce, expiresAt: now() + PENDING_TTL });
			try {
				await saveSession();
			} catch {
				if (previous) pending.set(tabId, previous);
				else pending.delete(tabId);
			}
		});
	}
	async function recordClientNavigationInternal(
		tabId: number,
		url: string,
	): Promise<boolean> {
		if (
			initFailure ||
			!state.config?.enabled ||
			!isValidTabId(tabId) ||
			unlocked.has(tabId) ||
			url === ports.lockPageUrl
		) {
			return false;
		}
		if (!isProtectedUrl(url)) {
			if (pending.delete(tabId)) await saveSession();
			return false;
		}
		const nonce = token();
		if (nonce.length === 0 || nonce.length > 128) return false;
		const previous = pending.get(tabId);
		pending.set(tabId, { url, nonce, expiresAt: now() + PENDING_TTL });
		try {
			await saveSession();
			await ports.tabs.update(tabId, { url: ports.lockPageUrl });
		} catch (cause) {
			if (previous) pending.set(tabId, previous);
			else pending.delete(tabId);
			await saveSession().catch(() => undefined);
			throw cause;
		}
		return true;
	}
	async function recordClientNavigation(
		tabId: number,
		url: string,
	): Promise<void> {
		return serialize(async () => {
			await initialize();
			await recordClientNavigationInternal(tabId, url);
		});
	}
	async function lockOpenProtectedTabs(): Promise<void> {
		if (!state.config?.enabled) return;
		const tabs = await ports.tabs.query(state.config.website.permissionOrigins);
		for (const tab of tabs) {
			if (tab.id === undefined || tab.url === undefined) continue;
			await recordClientNavigationInternal(tab.id, tab.url);
		}
	}
	async function removeTab(tabId: number): Promise<void> {
		return serialize(async () => {
			await initialize();
			if (initFailure || !isValidTabId(tabId)) return;
			const wasUnlocked = unlocked.has(tabId);
			try {
				if (wasUnlocked)
					await ports.rules.updateSessionRules(removeAllowRule(tabId));
				unlocked.delete(tabId);
				pending.delete(tabId);
				await saveSession();
			} catch {
				pending.clear();
				unlocked.clear();
				authorization = null;
				await Promise.allSettled([
					ports.rules.clearSessionRules(),
					saveSession(),
				]);
			}
		});
	}
	async function handlePermissionsRemoved(
		origins: readonly string[],
	): Promise<void> {
		return serialize(async () => {
			await initialize();
			if (
				initFailure ||
				!state.config ||
				!origins.some((origin) =>
					state.config?.website.permissionOrigins.some(
						(configured) => configured === origin,
					),
				)
			) {
				return;
			}
			const hostname = state.config.website.hostname;
			state = { ...state, config: { ...state.config, enabled: false } };
			pending.clear();
			authorization = null;
			await Promise.allSettled([
				removeRedirect(),
				ports.clientGuard.reconcile(null),
				clearUnlocks(hostname),
				save(),
				saveSession(),
			]);
		});
	}
	return {
		initialize,
		handle,
		recordNavigation,
		recordClientNavigation,
		removeTab,
		handlePermissionsRemoved,
	};
}
