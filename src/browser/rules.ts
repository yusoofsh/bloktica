import type { Browser } from "@wxt-dev/browser";

export const LOCK_RULE_ID = 1;
const TAB_ALLOW_RULE_ID_BASE = 1_000_000;
const MAX_RULE_ID = 2_147_483_647;

type Rule = Browser.declarativeNetRequest.Rule;
type RuleUpdate = Browser.declarativeNetRequest.UpdateRuleOptions;

export type RuleBuildResult =
	| { ok: true; value: Rule }
	| { ok: false; error: { code: "invalid_hostname" } };

function isAsciiHostname(hostname: string): boolean {
	if (
		hostname.length === 0 ||
		hostname.length > 253 ||
		hostname.endsWith(".") ||
		!Array.from(hostname).every((character) => character.charCodeAt(0) <= 0x7f)
	) {
		return false;
	}

	const labels = hostname.split(".");
	return labels.every(
		(label) =>
			label.length > 0 &&
			label.length <= 63 &&
			/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
	);
}

function exactHostRegex(hostname: string): string {
	const escaped = hostname.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
	return `^https?:\\/\\/${escaped}(?::[0-9]+)?(?:[\\/?#]|$)`;
}

function buildHostRule(
	hostname: string,
	action: Rule["action"],
	id: number,
	priority: number,
	tabId?: number,
): RuleBuildResult {
	const normalized = hostname.toLowerCase();
	if (!isAsciiHostname(normalized)) {
		return { ok: false, error: { code: "invalid_hostname" } };
	}

	return {
		ok: true,
		value: {
			id,
			priority,
			action,
			condition: {
				regexFilter: exactHostRegex(normalized),
				resourceTypes: ["main_frame"],
				...(tabId === undefined ? {} : { tabIds: [tabId] }),
			},
		},
	};
}

/** Builds the persistent dynamic redirect rule for the configured hostname. */
export function buildRedirectRule(hostname: string): RuleBuildResult {
	return buildHostRule(
		hostname,
		{ type: "redirect", redirect: { extensionPath: "/lock.html" } },
		LOCK_RULE_ID,
		100,
	);
}

/** Maps a browser tab ID to a stable, distinct session-rule ID. */
export function tabAllowRuleId(tabId: number): number {
	if (
		!Number.isSafeInteger(tabId) ||
		tabId < 0 ||
		tabId > MAX_RULE_ID - TAB_ALLOW_RULE_ID_BASE
	) {
		throw new RangeError("tabId cannot be represented as a rule ID");
	}
	return TAB_ALLOW_RULE_ID_BASE + tabId;
}

/** Builds the higher-priority session rule that allows one tab through. */
export function buildTabAllowRule(
	hostname: string,
	tabId: number,
): RuleBuildResult {
	return buildHostRule(
		hostname,
		{ type: "allow" },
		tabAllowRuleId(tabId),
		1000,
		tabId,
	);
}

/** Replaces all known tab allow rules with the desired unlocked-tab set. */
export function reconcileAllowRules(input: {
	hostname: string;
	previousTabIds: readonly number[];
	unlockedTabIds: readonly number[];
}): RuleUpdate {
	const addRules: Rule[] = [];
	for (const tabId of input.unlockedTabIds) {
		const result = buildTabAllowRule(input.hostname, tabId);
		if (result.ok) addRules.push(result.value);
	}

	return {
		removeRuleIds: input.previousTabIds.map(tabAllowRuleId),
		addRules,
	};
}

/** Creates the session update used when a tab closes or is explicitly re-locked. */
export function removeAllowRule(tabId: number): RuleUpdate {
	return { removeRuleIds: [tabAllowRuleId(tabId)] };
}
