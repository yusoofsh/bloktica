import { describe, expect, it } from "vitest";

import {
	buildRedirectRule,
	buildTabAllowRule,
	LOCK_RULE_ID,
	reconcileAllowRules,
	removeAllowRule,
	tabAllowRuleId,
} from "../../src/browser/rules";

describe("Chrome declarativeNetRequest rules", () => {
	it("builds one persistent exact-host main-frame redirect rule", () => {
		expect(buildRedirectRule("Example.com")).toEqual({
			ok: true,
			value: {
				id: LOCK_RULE_ID,
				priority: 100,
				action: {
					type: "redirect",
					redirect: { extensionPath: "/lock.html" },
				},
				condition: {
					regexFilter: "^https?:\\/\\/example\\.com(?::[0-9]+)?(?:[\\/?#]|$)",
					resourceTypes: ["main_frame"],
				},
			},
		});
	});

	it("matches the exact host while allowing paths and ports", () => {
		const result = buildRedirectRule("example.com");
		expect(result.ok).toBe(true);
		if (!result.ok) return;

		const filter = new RegExp(result.value.condition.regexFilter ?? "");
		expect(filter.test("https://example.com/one?x=1")).toBe(true);
		expect(filter.test("http://example.com:8443/")).toBe(true);
		expect(filter.test("https://example.com.evil.test/")).toBe(false);
		expect(filter.test("https://sub.example.com/")).toBe(false);
		expect(filter.test("https://user@example.com/")).toBe(false);
		expect(filter.test("https://example.com@evil.test/")).toBe(false);
	});

	it("rejects non-ASCII, URL-shaped, and malformed host input", () => {
		for (const hostname of [
			"https://example.com",
			"例え.テスト",
			"example.com:8443",
			"example.com/path",
			"example.com.",
			"-example.com",
			"example-.com",
			"example..com",
		]) {
			expect(buildRedirectRule(hostname), hostname).toEqual({
				ok: false,
				error: { code: "invalid_hostname" },
			});
		}
	});

	it("builds a higher-priority session allow rule scoped to one tab", () => {
		expect(buildTabAllowRule("example.com", 42)).toEqual({
			ok: true,
			value: {
				id: tabAllowRuleId(42),
				priority: 1000,
				action: { type: "allow" },
				condition: {
					regexFilter: "^https?:\\/\\/example\\.com(?::[0-9]+)?(?:[\\/?#]|$)",
					resourceTypes: ["main_frame"],
					tabIds: [42],
				},
			},
		});
		expect(tabAllowRuleId(42)).not.toBe(LOCK_RULE_ID);
		expect(tabAllowRuleId(42)).not.toBe(tabAllowRuleId(43));
	});

	it("reconciles allow rules atomically when tabs or host configuration change", () => {
		expect(
			reconcileAllowRules({
				hostname: "new.example",
				previousTabIds: [7, 8],
				unlockedTabIds: [8, 9],
			}),
		).toEqual({
			removeRuleIds: [tabAllowRuleId(7), tabAllowRuleId(8)],
			addRules: [
				buildTabAllowRule("new.example", 8),
				buildTabAllowRule("new.example", 9),
			].map((result) => (result.ok ? result.value : undefined)),
		});
	});

	it("removes the allow rule when a tab closes", () => {
		expect(removeAllowRule(42)).toEqual({
			removeRuleIds: [tabAllowRuleId(42)],
		});
	});
});
