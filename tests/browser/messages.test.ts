import { describe, expect, it } from "vitest";

import { parseBackgroundRequest } from "../../src/browser/messages";

describe("parseBackgroundRequest", () => {
	it("accepts a status request with no caller-controlled context", () => {
		expect(parseBackgroundRequest({ type: "get-status" })).toEqual({
			type: "get-status",
		});
	});

	it("accepts bounded setup input without a caller-controlled tab or URL", () => {
		expect(
			parseBackgroundRequest({
				type: "setup-protection",
				websiteInput: "example.com",
				pin: "123456",
				tabId: 42,
				destinationUrl: "https://attacker.example",
			}),
		).toEqual({
			type: "setup-protection",
			websiteInput: "example.com",
			pin: "123456",
		});
	});

	it.each([
		{
			input: { type: "authorize-settings", pin: "123456" },
			expected: { type: "authorize-settings", pin: "123456" },
		},
		{
			input: {
				type: "update-protection",
				authorizationToken: "one-use-token",
				websiteInput: "example.com",
				newPin: null,
				enabled: false,
			},
			expected: {
				type: "update-protection",
				authorizationToken: "one-use-token",
				websiteInput: "example.com",
				newPin: null,
				enabled: false,
			},
		},
		{
			input: { type: "get-lock-context" },
			expected: { type: "get-lock-context" },
		},
		{
			input: { type: "unlock-tab", nonce: "navigation-nonce", pin: "123456" },
			expected: {
				type: "unlock-tab",
				nonce: "navigation-nonce",
				pin: "123456",
			},
		},
		{
			input: { type: "lock-all-tabs" },
			expected: { type: "lock-all-tabs" },
		},
		{
			input: {
				type: "client-navigation",
				url: "https://example.com/account#security",
			},
			expected: {
				type: "client-navigation",
				url: "https://example.com/account#security",
			},
		},
	])("accepts the bounded $expected.type request", ({ input, expected }) => {
		expect(parseBackgroundRequest(input)).toEqual(expected);
	});

	it("rejects an oversized client-navigation URL", () => {
		expect(
			parseBackgroundRequest({
				type: "client-navigation",
				url: `https://example.com/${"a".repeat(8_193)}`,
			}),
		).toBeNull();
	});
});
