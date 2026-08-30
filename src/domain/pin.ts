const PIN_MIN_LENGTH = 6;
const PIN_MAX_LENGTH = 12;
const PIN_PATTERN = new RegExp(`^[0-9]{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`);
export const PIN_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const VERIFIER_BYTES = 32;

type PinError = {
	code: "invalid_pin" | "invalid_pin_credential";
	message: string;
};

export type PinCredential = {
	version: 1;
	algorithm: "PBKDF2-SHA-256";
	salt: string;
	iterations: number;
	verifier: string;
};

export type PinCredentialResult =
	| { ok: true; value: PinCredential }
	| { ok: false; error: PinError };

export type PinVerificationResult =
	| { ok: true; valid: boolean }
	| { ok: false; error: PinError };

const invalidPin = (): PinError => ({
	code: "invalid_pin",
	message: "PIN must contain 6 to 12 ASCII digits.",
});

const invalidCredential = (): PinError => ({
	code: "invalid_pin_credential",
	message: "The stored PIN credential is invalid.",
});

export function isValidPin(pin: unknown): pin is string {
	return typeof pin === "string" && PIN_PATTERN.test(pin);
}

function toBase64(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value: unknown, expectedLength: number): Uint8Array | null {
	if (
		typeof value !== "string" ||
		!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
			value,
		)
	) {
		return null;
	}
	try {
		const decoded = Uint8Array.from(atob(value), (character) =>
			character.charCodeAt(0),
		);
		return decoded.length === expectedLength ? decoded : null;
	} catch {
		return null;
	}
}

function utf8(value: string): Uint8Array {
	return new TextEncoder().encode(value);
}

async function deriveVerifier(
	pin: string,
	salt: Uint8Array,
	iterations: number,
): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		"raw",
		utf8(pin) as unknown as BufferSource,
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			hash: "SHA-256",
			salt: salt as unknown as BufferSource,
			iterations,
		},
		key,
		VERIFIER_BYTES * 8,
	);
	return new Uint8Array(bits);
}

export function parsePinCredential(input: unknown): PinCredentialResult {
	if (typeof input !== "object" || input === null)
		return { ok: false, error: invalidCredential() };
	const value = input as Record<string, unknown>;
	const salt = fromBase64(value.salt, SALT_BYTES);
	const verifier = fromBase64(value.verifier, VERIFIER_BYTES);
	if (
		value.version !== 1 ||
		value.algorithm !== "PBKDF2-SHA-256" ||
		!Number.isSafeInteger(value.iterations) ||
		value.iterations !== PIN_ITERATIONS ||
		salt === null ||
		verifier === null
	) {
		return { ok: false, error: invalidCredential() };
	}
	return {
		ok: true,
		value: {
			version: 1,
			algorithm: "PBKDF2-SHA-256",
			salt: value.salt as string,
			iterations: value.iterations as number,
			verifier: value.verifier as string,
		},
	};
}

async function createCredential(
	pin: string,
	iterations: number,
): Promise<PinCredentialResult> {
	if (!isValidPin(pin)) return { ok: false, error: invalidPin() };
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const verifier = await deriveVerifier(pin, salt, iterations);
	return {
		ok: true,
		value: {
			version: 1,
			algorithm: "PBKDF2-SHA-256",
			salt: toBase64(salt),
			iterations,
			verifier: toBase64(verifier),
		},
	};
}

export function createPinCredential(pin: string): Promise<PinCredentialResult> {
	return createCredential(pin, PIN_ITERATIONS);
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
	let difference = left.length ^ right.length;
	const length = Math.max(left.length, right.length);
	for (let index = 0; index < length; index += 1) {
		difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
	}
	return difference === 0;
}

async function verifyCredential(
	pin: string,
	input: unknown,
): Promise<PinVerificationResult> {
	if (!isValidPin(pin)) return { ok: true, valid: false };
	const parsed = parsePinCredential(input);
	if (!parsed.ok) return parsed;
	const salt = fromBase64(parsed.value.salt, SALT_BYTES);
	const expected = fromBase64(parsed.value.verifier, VERIFIER_BYTES);
	if (salt === null || expected === null)
		return { ok: false, error: invalidCredential() };
	const actual = await deriveVerifier(pin, salt, parsed.value.iterations);
	return { ok: true, valid: constantTimeEqual(actual, expected) };
}

export function verifyPin(
	pin: string,
	input: unknown,
): Promise<PinVerificationResult> {
	return verifyCredential(pin, input);
}
