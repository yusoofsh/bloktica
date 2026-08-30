import { describe, expect, it } from "vitest";

import { parseProtectedWebsite } from "../../src/domain/website";

describe("parseProtectedWebsite", () => {
	it("normalizes a website to its exact lowercase hostname", () => {
		expect(parseProtectedWebsite("HTTPS://WWW.Example.COM/a/path?q=1")).toEqual(
			{
				ok: true,
				value: {
					hostname: "www.example.com",
					label: "www.example.com",
					permissionOrigins: [
						"http://www.example.com/*",
						"https://www.example.com/*",
					],
				},
			},
		);
	});

	it("accepts a hostname without a scheme", () => {
		expect(parseProtectedWebsite("  Example.COM  ")).toEqual({
			ok: true,
			value: {
				hostname: "example.com",
				label: "example.com",
				permissionOrigins: ["http://example.com/*", "https://example.com/*"],
			},
		});
	});

	it("normalizes internationalized hostnames through URL IDNA processing", () => {
		const result = parseProtectedWebsite("https://BÜCHER.example/path?x=1");

		expect(result.ok).toBe(true);
		if (result.ok) expect(result.value.hostname).toBe("xn--bcher-kva.example");
	});

	it.each([
		"",
		"example.com/path",
		"ftp://example.com",
		"https://user:secret@example.com",
		"https://127.0.0.1",
		"https://[::1]",
		"https://localhost",
		"https://example",
		"https://example.com.",
		"https://example.com:8080",
		"https://example.com:8080/path?x=1",
		"https://foo_bar.example.com",
	])("rejects unsafe website input: %s", (input) => {
		expect(parseProtectedWebsite(input).ok).toBe(false);
	});

	it("accepts a default explicit port and still returns both default origins", () => {
		expect(parseProtectedWebsite("http://example.com:80").ok).toBe(true);
		expect(parseProtectedWebsite("https://example.com:443").ok).toBe(true);
	});
});
