import { browser } from "wxt/browser";

export type GetStatusRequest = {
	type: "get-status";
};

export type SetupProtectionRequest = {
	type: "setup-protection";
	websiteInput: string;
	pin: string;
};

export type AuthorizeSettingsRequest = {
	type: "authorize-settings";
	pin: string;
};

export type UpdateProtectionRequest = {
	type: "update-protection";
	authorizationToken: string;
	websiteInput: string;
	newPin: string | null;
	enabled: boolean;
};

export type GetLockContextRequest = {
	type: "get-lock-context";
};

export type UnlockTabRequest = {
	type: "unlock-tab";
	nonce: string;
	pin: string;
};

export type LockAllTabsRequest = {
	type: "lock-all-tabs";
};

export type ClientNavigationRequest = {
	type: "client-navigation";
	url: string;
};

export type BackgroundRequest =
	| GetStatusRequest
	| SetupProtectionRequest
	| AuthorizeSettingsRequest
	| UpdateProtectionRequest
	| GetLockContextRequest
	| UnlockTabRequest
	| LockAllTabsRequest
	| ClientNavigationRequest;

export type ProtectionStatus = {
	configured: boolean;
	enabled: boolean;
	hostname: string | null;
	cooldownRemainingMs: number;
	attemptsRemaining: number;
};

export type LockContext = {
	hostname: string;
	nonce: string;
	cooldownRemainingMs: number;
	attemptsRemaining: number;
};

export type BackgroundErrorCode =
	| "already_configured"
	| "configuration_invalid"
	| "cooldown"
	| "incorrect_pin"
	| "internal_error"
	| "invalid_pin"
	| "invalid_request"
	| "invalid_website"
	| "lock_context_unavailable"
	| "not_configured"
	| "permission_required"
	| "settings_authorization_expired"
	| "unauthorized_context";

export type BackgroundError = {
	code: BackgroundErrorCode;
	message: string;
	attemptsRemaining?: number;
	cooldownRemainingMs?: number;
};

export type BackgroundResult<T> =
	| { ok: true; data: T }
	| { ok: false; error: BackgroundError };

export type ResponseByRequestType = {
	"get-status": BackgroundResult<ProtectionStatus>;
	"setup-protection": BackgroundResult<ProtectionStatus>;
	"authorize-settings": BackgroundResult<{ authorizationToken: string }>;
	"update-protection": BackgroundResult<ProtectionStatus>;
	"get-lock-context": BackgroundResult<LockContext>;
	"unlock-tab": BackgroundResult<{ unlocked: true }>;
	"lock-all-tabs": BackgroundResult<{ locked: true }>;
	"client-navigation": BackgroundResult<{ locked: boolean }>;
};

export function sendBackgroundRequest<TRequest extends BackgroundRequest>(
	request: TRequest,
): Promise<ResponseByRequestType[TRequest["type"]]> {
	return browser.runtime.sendMessage(request) as Promise<
		ResponseByRequestType[TRequest["type"]]
	>;
}

export function parseBackgroundRequest(
	input: unknown,
): BackgroundRequest | null {
	if (!isRecord(input)) return null;
	if (input.type === "get-status") return { type: "get-status" };
	if (
		input.type === "setup-protection" &&
		isBoundedString(input.websiteInput, 2_048) &&
		isBoundedString(input.pin, 12)
	) {
		return {
			type: input.type,
			websiteInput: input.websiteInput,
			pin: input.pin,
		};
	}
	if (input.type === "authorize-settings" && isBoundedString(input.pin, 12)) {
		return { type: input.type, pin: input.pin };
	}
	if (
		input.type === "update-protection" &&
		isBoundedString(input.authorizationToken, 128) &&
		isBoundedString(input.websiteInput, 2_048) &&
		(input.newPin === null || isBoundedString(input.newPin, 12)) &&
		typeof input.enabled === "boolean"
	) {
		return {
			type: input.type,
			authorizationToken: input.authorizationToken,
			websiteInput: input.websiteInput,
			newPin: input.newPin,
			enabled: input.enabled,
		};
	}
	if (input.type === "get-lock-context") {
		return { type: input.type };
	}
	if (
		input.type === "unlock-tab" &&
		isBoundedString(input.nonce, 128) &&
		isBoundedString(input.pin, 12)
	) {
		return { type: input.type, nonce: input.nonce, pin: input.pin };
	}
	if (input.type === "lock-all-tabs") {
		return { type: input.type };
	}
	if (input.type === "client-navigation" && isBoundedString(input.url, 8_192)) {
		return { type: input.type, url: input.url };
	}
	return null;
}

function isRecord(input: unknown): input is Record<string, unknown> {
	return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isBoundedString(
	input: unknown,
	maximumLength: number,
): input is string {
	return (
		typeof input === "string" &&
		input.length > 0 &&
		input.length <= maximumLength
	);
}
