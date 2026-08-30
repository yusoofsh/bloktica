import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createProtectionController,
	type ProtectionControllerPorts,
} from "../../src/background/controller";
import { createPinCredential, type PinCredential } from "../../src/domain/pin";

const extensionId = "test-extension";
const lockUrl = `moz-extension://${extensionId}/lock.html`;
const sender = { id: extensionId };
const lockSender = (tabId: number) => ({
	id: extensionId,
	url: lockUrl,
	frameId: 0,
	tab: { id: tabId },
});
const pageSender = (tabId: number, url: string, frameId = 0) => ({
	id: extensionId,
	url,
	frameId,
	tab: { id: tabId, url },
});
const website = "example.com";
const origins = [`http://${website}/*`, `https://${website}/*`] as const;

let credential: PinCredential;
beforeAll(async () => {
	const result = await createPinCredential("123456");
	if (!result.ok) throw new Error(result.error.message);
	credential = result.value;
});

function fixture(
	options: {
		stored?: unknown;
		session?: unknown;
		granted?: boolean;
		now?: number;
		failDynamic?: boolean;
		failStorage?: boolean;
		failTabUpdate?: boolean;
		failClientGuard?: boolean;
		removePermission?: boolean;
		removePermissionResults?: readonly boolean[];
		storageReadGate?: Promise<void>;
		tabs?: Array<{ id?: number; url?: string }>;
	} = {},
) {
	let stored = options.stored;
	let session = options.session;
	let now = options.now ?? 1_000;
	const granted = options.granted ?? true;
	const dynamic: unknown[] = [];
	const sessions: unknown[] = [];
	const removedPermissions: string[][] = [];
	const tabUpdates: Array<{ tabId: number; url: string }> = [];
	const clientGuardOrigins: Array<readonly string[] | null> = [];
	let storageReads = 0;
	let permissionRemovalIndex = 0;
	const ports: ProtectionControllerPorts = {
		extensionId,
		lockPageUrl: lockUrl,
		storage: {
			get: async () => {
				storageReads += 1;
				await options.storageReadGate;
				return stored;
			},
			set: async (value) => {
				if (options.failStorage) throw new Error("storage failure");
				stored = value;
			},
		},
		session: {
			get: async () => session,
			set: async (value) => {
				session = value;
			},
		},
		permissions: {
			contains: async () => granted,
			remove: async (values) => {
				removedPermissions.push([...values]);
				return (
					options.removePermissionResults?.[permissionRemovalIndex++] ??
					options.removePermission !== false
				);
			},
		},
		clientGuard: {
			reconcile: async (values) => {
				clientGuardOrigins.push(values === null ? null : [...values]);
				if (options.failClientGuard && values !== null)
					throw new Error("client guard failure");
			},
		},
		rules: {
			updateDynamicRules: async (value) => {
				if (options.failDynamic && dynamic.length > 0)
					throw new Error("dynamic failure");
				dynamic.push(value);
			},
			updateSessionRules: async (value) => {
				sessions.push(value);
			},
			clearSessionRules: async () => {
				sessions.push("clear");
			},
		},
		tabs: {
			update: async (tabId, value) => {
				if (options.failTabUpdate) throw new Error("tab failure");
				tabUpdates.push({ tabId, url: value.url });
			},
			query: async () => options.tabs ?? [],
		},
		clock: () => now,
		randomToken: (() => {
			let sequence = 0;
			return () => `token-${++sequence}`;
		})(),
	};
	return {
		controller: createProtectionController(ports),
		ports,
		dynamic,
		sessions,
		tabUpdates,
		clientGuardOrigins,
		removedPermissions,
		advance: (ms: number) => {
			now += ms;
		},
		getStored: () => stored,
		getSession: () => session,
		getStorageReads: () => storageReads,
	};
}

function storedState(enabled = true, host = website) {
	return {
		version: 1,
		config: {
			version: 1,
			website: {
				hostname: host,
				label: host,
				permissionOrigins: [`http://${host}/*`, `https://${host}/*`],
			},
			credential,
			enabled,
		},
		cooldown: { failedAttempts: 0, cooldownUntil: null, lastObservedAt: 0 },
	};
}

describe("background protection controller", () => {
	beforeEach(() => vi.restoreAllMocks());

	it("sets up only with both permissions and reconciles the redirect", async () => {
		const f = fixture({ granted: true });
		const result = await f.controller.handle(
			{ type: "setup-protection", websiteInput: website, pin: "123456" },
			sender,
		);
		expect(result.ok).toBe(true);
		expect(f.dynamic).toHaveLength(2);
		expect(f.dynamic[1]).toMatchObject({
			addRules: [
				{ condition: { regexFilter: expect.stringContaining("example") } },
			],
		});
		expect(f.clientGuardOrigins).toEqual([null, origins]);
	});

	it("fails setup closed when the exact-host client guard cannot register", async () => {
		const f = fixture({ granted: true, failClientGuard: true });
		const result = await f.controller.handle(
			{ type: "setup-protection", websiteInput: website, pin: "123456" },
			sender,
		);
		expect(result).toMatchObject({
			ok: false,
			error: { code: "internal_error" },
		});
		expect(f.getStored()).toBeUndefined();
	});

	it("returns permission-required without requesting permission", async () => {
		const f = fixture({ granted: false });
		const result = await f.controller.handle(
			{ type: "setup-protection", websiteInput: website, pin: "123456" },
			sender,
		);
		expect(result).toMatchObject({
			ok: false,
			error: { code: "permission_required" },
		});
		expect(f.dynamic).toHaveLength(1);
	});

	it("rejects foreign senders and malformed messages", async () => {
		const f = fixture();
		expect(
			await f.controller.handle({ type: "get-status" }, { id: "other" }),
		).toMatchObject({ ok: false, error: { code: "unauthorized_context" } });
		expect(await f.controller.handle({ type: "nope" }, sender)).toMatchObject({
			ok: false,
			error: { code: "invalid_request" },
		});
	});

	it("restores session records and clears stale tab rules on startup", async () => {
		const f = fixture({
			stored: storedState(),
			session: {
				version: 1,
				pending: {
					"4": { url: "https://example.com/a", nonce: "n", expiresAt: 50_000 },
				},
				authorization: null,
				unlockedTabIds: [],
			},
		});
		await f.controller.initialize();
		expect(f.sessions).toContain("clear");
		expect(f.dynamic).toHaveLength(1);
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(4)),
		).toMatchObject({ ok: true, data: { nonce: "n" } });
	});

	it("binds lock context to the exact tab, URL, and nonce", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(7, "https://example.com/path");
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(7),
		);
		expect(context.ok).toBe(true);
		if (!context.ok) return;
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(8)),
		).toMatchObject({ ok: false, error: { code: "lock_context_unavailable" } });
		expect(
			await f.controller.handle(
				{ type: "unlock-tab", nonce: "wrong", pin: "123456" },
				lockSender(7),
			),
		).toMatchObject({ ok: false, error: { code: "lock_context_unavailable" } });
	});

	it("rejects a framed lock page even when its tab has pending context", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(7, "https://example.com/path");

		expect(
			await f.controller.handle(
				{ type: "get-lock-context" },
				{ ...lockSender(7), frameId: 4 },
			),
		).toMatchObject({
			ok: false,
			error: { code: "lock_context_unavailable" },
		});
	});

	it("uses the stored pending destination and unlocks only one tab", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(7, "https://example.com/path?q=1");
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(7),
		);
		if (!context.ok) throw new Error("missing context");
		expect(
			await f.controller.handle(
				{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
				lockSender(7),
			),
		).toMatchObject({ ok: true });
		expect(f.tabUpdates).toEqual([
			{ tabId: 7, url: "https://example.com/path?q=1" },
		]);
		expect(
			await f.controller.handle(
				{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
				lockSender(8),
			),
		).toMatchObject({ ok: false });
	});

	it("shares cooldown across settings authorization and unlock attempts", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(1, "https://example.com/");
		for (let i = 0; i < 4; i++)
			await f.controller.handle(
				{ type: "authorize-settings", pin: "000000" },
				sender,
			);
		const locked = await f.controller.handle(
			{ type: "unlock-tab", nonce: "missing", pin: "000000" },
			lockSender(1),
		);
		expect(locked).toMatchObject({
			ok: false,
			error: { code: "lock_context_unavailable" },
		});
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(1),
		);
		if (!context.ok) throw new Error("missing context");
		const cooldown = await f.controller.handle(
			{ type: "unlock-tab", nonce: context.data.nonce, pin: "000000" },
			lockSender(1),
		);
		expect(cooldown).toMatchObject({ ok: false, error: { code: "cooldown" } });
		expect(f.getStored()).toMatchObject({ cooldown: { failedAttempts: 5 } });
	});

	it("makes authorization one-use and rejects expiry", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		const auth = await f.controller.handle(
			{ type: "authorize-settings", pin: "123456" },
			sender,
		);
		if (!auth.ok) throw new Error("authorization failed");
		const update = {
			type: "update-protection" as const,
			authorizationToken: auth.data.authorizationToken,
			websiteInput: website,
			newPin: null,
			enabled: true,
		};
		expect((await f.controller.handle(update, sender)).ok).toBe(true);
		expect(await f.controller.handle(update, sender)).toMatchObject({
			ok: false,
			error: { code: "settings_authorization_expired" },
		});
		const auth2 = await f.controller.handle(
			{ type: "authorize-settings", pin: "123456" },
			sender,
		);
		if (!auth2.ok) throw new Error("authorization failed");
		f.advance(60_001);
		expect(
			await f.controller.handle(
				{ ...update, authorizationToken: auth2.data.authorizationToken },
				sender,
			),
		).toMatchObject({
			ok: false,
			error: { code: "settings_authorization_expired" },
		});
	});

	it("rolls back a setup when rule or storage persistence fails", async () => {
		const f = fixture({ failDynamic: true });
		expect(
			await f.controller.handle(
				{ type: "setup-protection", websiteInput: website, pin: "123456" },
				sender,
			),
		).toMatchObject({ ok: false, error: { code: "internal_error" } });
		const g = fixture({ failStorage: true });
		expect(
			await g.controller.handle(
				{ type: "setup-protection", websiteInput: website, pin: "123456" },
				sender,
			),
		).toMatchObject({ ok: false, error: { code: "internal_error" } });
	});

	it("removes tab state and disables on permission removal", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(2, "https://example.com/");
		await f.controller.removeTab(2);
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(2)),
		).toMatchObject({ ok: false, error: { code: "lock_context_unavailable" } });
		await f.controller.handlePermissionsRemoved(origins);
		expect(
			await f.controller.handle({ type: "get-status" }, sender),
		).toMatchObject({ ok: true, data: { enabled: false } });
		expect(f.removedPermissions).toHaveLength(0);
	});

	it("shares one initialization read when initialize and handle race", async () => {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const f = fixture({ stored: storedState(), storageReadGate: gate });
		const first = f.controller.initialize();
		const second = f.controller.handle({ type: "get-status" }, sender);
		release();
		await Promise.all([first, second]);
		expect(f.getStorageReads()).toBe(1);
	});

	it("persists unlocked tabs and restores their allow rules after recreation", async () => {
		const first = fixture({ stored: storedState() });
		await first.controller.initialize();
		await first.controller.recordNavigation(9, "https://example.com/a");
		const context = await first.controller.handle(
			{ type: "get-lock-context" },
			lockSender(9),
		);
		if (!context.ok) throw new Error("missing lock context");
		await first.controller.handle(
			{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
			lockSender(9),
		);
		const second = fixture({
			stored: first.getStored(),
			session: first.getSession(),
		});
		await second.controller.initialize();
		expect(
			second.sessions.some(
				(value) =>
					typeof value === "object" && value !== null && "addRules" in value,
			),
		).toBe(true);
	});

	it("does not create a pending navigation for an already unlocked tab", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(3, "https://example.com/a");
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(3),
		);
		if (!context.ok) throw new Error("missing lock context");
		await f.controller.handle(
			{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
			lockSender(3),
		);
		await f.controller.recordNavigation(3, "https://example.com/again");
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(3)),
		).toMatchObject({ ok: false, error: { code: "lock_context_unavailable" } });
	});

	it("redirects a locked top-level client route through the nonce-bound lock flow", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		const route = "https://example.com/account#security";

		expect(
			await f.controller.handle(
				{ type: "client-navigation", url: route },
				pageSender(12, route),
			),
		).toEqual({ ok: true, data: { locked: true } });
		expect(f.tabUpdates).toContainEqual({ tabId: 12, url: lockUrl });
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(12)),
		).toMatchObject({ ok: true, data: { hostname: website } });
	});

	it("removes client-route lock context when the lock-page redirect fails", async () => {
		const f = fixture({ stored: storedState(), failTabUpdate: true });
		await f.controller.initialize();
		const route = "https://example.com/account";

		expect(
			await f.controller.handle(
				{ type: "client-navigation", url: route },
				pageSender(16, route),
			),
		).toMatchObject({ ok: false, error: { code: "internal_error" } });
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(16)),
		).toMatchObject({
			ok: false,
			error: { code: "lock_context_unavailable" },
		});
	});

	it("does not re-lock an unlocked tab on a client route change", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		await f.controller.recordNavigation(13, "https://example.com/start");
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(13),
		);
		if (!context.ok) throw new Error("missing lock context");
		await f.controller.handle(
			{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
			lockSender(13),
		);
		const updateCount = f.tabUpdates.length;
		const route = "https://example.com/client-route";

		expect(
			await f.controller.handle(
				{ type: "client-navigation", url: route },
				pageSender(13, route),
			),
		).toEqual({ ok: true, data: { locked: false } });
		expect(f.tabUpdates).toHaveLength(updateCount);
	});

	it("immediately redirects open protected tabs when all tabs are re-locked", async () => {
		const route = "https://example.com/private/client-route";
		const f = fixture({
			stored: storedState(),
			tabs: [{ id: 15, url: route }],
		});
		await f.controller.initialize();
		await f.controller.recordNavigation(15, route);
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(15),
		);
		if (!context.ok) throw new Error("missing lock context");
		await f.controller.handle(
			{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
			lockSender(15),
		);

		expect(
			await f.controller.handle({ type: "lock-all-tabs" }, sender),
		).toEqual({ ok: true, data: { locked: true } });
		expect(f.tabUpdates.at(-1)).toEqual({ tabId: 15, url: lockUrl });
		expect(
			await f.controller.handle({ type: "get-lock-context" }, lockSender(15)),
		).toMatchObject({ ok: true });
	});

	it("rejects framed, extension-page, and mismatched client-navigation senders", async () => {
		const f = fixture({ stored: storedState() });
		await f.controller.initialize();
		const route = "https://example.com/client-route";
		for (const candidate of [
			pageSender(14, route, 2),
			lockSender(14),
			pageSender(14, "https://other.example/client-route"),
		]) {
			expect(
				await f.controller.handle(
					{ type: "client-navigation", url: route },
					candidate,
				),
			).toMatchObject({
				ok: false,
				error: { code: "unauthorized_context" },
			});
		}
		expect(f.tabUpdates).toHaveLength(0);
	});

	it("disables stored protection when either exact permission is missing at startup", async () => {
		const f = fixture({ stored: storedState(), granted: false });
		await f.controller.initialize();
		expect(
			await f.controller.handle({ type: "get-status" }, sender),
		).toMatchObject({ ok: true, data: { enabled: false } });
		expect(
			f.dynamic.some(
				(value) =>
					typeof value === "object" &&
					value !== null &&
					"removeRuleIds" in value,
			),
		).toBe(true);
	});

	it("resets attempt budget after cooldown expiry", async () => {
		const f = fixture({
			stored: {
				...storedState(),
				cooldown: {
					failedAttempts: 5,
					cooldownUntil: 31_000,
					lastObservedAt: 1_000,
				},
			},
			now: 1_000,
		});
		await f.controller.initialize();
		f.advance(30_001);
		expect(
			await f.controller.handle({ type: "get-status" }, sender),
		).toMatchObject({
			ok: true,
			data: { cooldownRemainingMs: 0, attemptsRemaining: 5 },
		});
	});

	it("restores old settings when obsolete permission removal fails", async () => {
		const f = fixture({ stored: storedState(), removePermission: false });
		await f.controller.initialize();
		const auth = await f.controller.handle(
			{ type: "authorize-settings", pin: "123456" },
			sender,
		);
		if (!auth.ok) throw new Error("authorization failed");
		const update = {
			type: "update-protection" as const,
			authorizationToken: auth.data.authorizationToken,
			websiteInput: "other.example",
			newPin: null,
			enabled: true,
		};
		expect(await f.controller.handle(update, sender)).toMatchObject({
			ok: false,
			error: { code: "internal_error" },
		});
		expect(
			await f.controller.handle({ type: "get-status" }, sender),
		).toMatchObject({ ok: true, data: { hostname: website, enabled: true } });
	});

	it("retries obsolete permission cleanup from a disabled configuration", async () => {
		const f = fixture({
			stored: storedState(false),
			removePermissionResults: [false, true],
		});
		await f.controller.initialize();
		const authorization = await f.controller.handle(
			{ type: "authorize-settings", pin: "123456" },
			sender,
		);
		if (!authorization.ok) throw new Error("authorization failed");

		expect(
			await f.controller.handle(
				{
					type: "update-protection",
					authorizationToken: authorization.data.authorizationToken,
					websiteInput: "other.example.com",
					newPin: null,
					enabled: false,
				},
				sender,
			),
		).toMatchObject({
			ok: true,
			data: { hostname: "other.example.com", enabled: false },
		});
		expect(f.removedPermissions).toEqual([origins, origins]);
	});

	it("rolls back the tab allow rule when destination navigation fails", async () => {
		const f = fixture({ stored: storedState(), failTabUpdate: true });
		await f.controller.initialize();
		await f.controller.recordNavigation(5, "https://example.com/rollback");
		const context = await f.controller.handle(
			{ type: "get-lock-context" },
			lockSender(5),
		);
		if (!context.ok) throw new Error("missing lock context");
		expect(
			await f.controller.handle(
				{ type: "unlock-tab", nonce: context.data.nonce, pin: "123456" },
				lockSender(5),
			),
		).toMatchObject({ ok: false, error: { code: "internal_error" } });
		expect(
			(f.getSession() as { unlockedTabIds: number[] }).unlockedTabIds,
		).not.toContain(5);
	});
});
