import type { Browser } from "@wxt-dev/browser";

export const SPA_GUARD_ID = "bloktica-spa-guard";

export type SpaGuardScriptingPort = {
	getRegisteredContentScripts: (
		filter: Browser.scripting.ContentScriptFilter,
	) => Promise<Browser.scripting.RegisteredContentScript[]>;
	registerContentScripts: (
		scripts: Browser.scripting.RegisteredContentScript[],
	) => Promise<void>;
	updateContentScripts: (
		scripts: Browser.scripting.RegisteredContentScript[],
	) => Promise<void>;
	unregisterContentScripts: (
		filter: Browser.scripting.ContentScriptFilter,
	) => Promise<void>;
};

/** Bind the browser API only when every runtime-registration method is available. */
export function createSpaGuardScriptingPort(
	input: unknown,
): SpaGuardScriptingPort | null {
	if (typeof input !== "object" || input === null) return null;
	const candidate = input as Partial<SpaGuardScriptingPort>;
	if (
		typeof candidate.getRegisteredContentScripts !== "function" ||
		typeof candidate.registerContentScripts !== "function" ||
		typeof candidate.updateContentScripts !== "function" ||
		typeof candidate.unregisterContentScripts !== "function"
	) {
		return null;
	}
	return {
		getRegisteredContentScripts:
			candidate.getRegisteredContentScripts.bind(input),
		registerContentScripts: candidate.registerContentScripts.bind(input),
		updateContentScripts: candidate.updateContentScripts.bind(input),
		unregisterContentScripts: candidate.unregisterContentScripts.bind(input),
	};
}

/** Runtime registration is narrowed to the one configured exact hostname. */
export function createSpaGuardRegistration(
	permissionOrigins: readonly string[],
): Browser.scripting.RegisteredContentScript {
	return {
		id: SPA_GUARD_ID,
		allFrames: false,
		js: ["content-scripts/spa-guard.js"],
		matches: [...permissionOrigins],
		persistAcrossSessions: true,
		runAt: "document_start",
		world: "ISOLATED",
	};
}

export async function reconcileSpaGuardRegistration(
	port: SpaGuardScriptingPort,
	permissionOrigins: readonly string[] | null,
): Promise<void> {
	const current = await port.getRegisteredContentScripts({
		ids: [SPA_GUARD_ID],
	});
	const exists = current.some((script) => script.id === SPA_GUARD_ID);
	if (permissionOrigins === null) {
		if (exists) {
			await port.unregisterContentScripts({ ids: [SPA_GUARD_ID] });
		}
		return;
	}
	const registration = createSpaGuardRegistration(permissionOrigins);
	if (exists) {
		await port.updateContentScripts([registration]);
		return;
	}
	await port.registerContentScripts([registration]);
}
