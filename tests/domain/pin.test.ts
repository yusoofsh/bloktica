import { describe, expect, it } from "vitest";

import {
	createPinCredential,
	isValidPin,
	parsePinCredential,
	verifyPin,
} from "../../src/domain/pin";

describe("PIN policy", () => {
	it("accepts only 6 to 12 ASCII digits", () => {
		expect(isValidPin("123456")).toBe(true);
		expect(isValidPin("123456789012")).toBe(true);
		expect(isValidPin("12345")).toBe(false);
		expect(isValidPin("1234567890123")).toBe(false);
		expect(isValidPin("１２３４５６")).toBe(false);
		expect(isValidPin("12345a")).toBe(false);
	});

	it("creates a versioned credential without retaining the PIN", async () => {
		const result = await createPinCredential("123456");

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.value).toMatchObject({
			version: 1,
			algorithm: "PBKDF2-SHA-256",
			iterations: 600_000,
		});
		expect(result.value.salt).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
		expect(result.value.verifier).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
		expect(result.value.salt).not.toContain("123456");
		expect(result.value.verifier).not.toContain("123456");
		expect(parsePinCredential(result.value)).toMatchObject({ ok: true });
	});

	it("verifies the correct PIN and rejects an incorrect PIN", async () => {
		const created = await createPinCredential("123456");
		expect(created.ok).toBe(true);
		if (!created.ok) return;

		await expect(verifyPin("123456", created.value)).resolves.toEqual({
			ok: true,
			valid: true,
		});
		await expect(verifyPin("654321", created.value)).resolves.toEqual({
			ok: true,
			valid: false,
		});
	});

	it("rejects malformed credentials and production iteration downgrades", async () => {
		const created = await createPinCredential("123456");
		expect(created.ok).toBe(true);
		if (!created.ok) return;

		expect(parsePinCredential({ ...created.value, version: 2 })).toMatchObject({
			ok: false,
			error: { code: "invalid_pin_credential" },
		});
		await expect(
			verifyPin("123456", { ...created.value, iterations: 599_999 }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: "invalid_pin_credential" },
		});
		expect(
			parsePinCredential({ ...created.value, salt: "not-base64" }),
		).toMatchObject({
			ok: false,
			error: { code: "invalid_pin_credential" },
		});
	});
});
