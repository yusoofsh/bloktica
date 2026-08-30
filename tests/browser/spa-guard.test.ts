import { describe, expect, it, vi } from "vitest";

import {
	createSpaGuardRegistration,
	createSpaGuardScriptingPort,
	reconcileSpaGuardRegistration,
	SPA_GUARD_ID,
} from "../../src/browser/spa-guard";

const origins = ["http://example.com/*", "https://example.com/*"] as const;

function scriptingPort(exists = false) {
	return {
		registerContentScripts: vi.fn(async () => undefined),
		updateContentScripts: vi.fn(async () => undefined),
		unregisterContentScripts: vi.fn(async () => undefined),
		getRegisteredContentScripts: vi.fn(async () =>
			exists ? [createSpaGuardRegistration(origins)] : [],
		),
	};
}

describe("runtime SPA guard registration", () => {
	it("uses an isolated persistent top-level script for the exact granted host", () => {
		expect(createSpaGuardRegistration(origins)).toEqual({
			id: SPA_GUARD_ID,
			allFrames: false,
			js: ["content-scripts/spa-guard.js"],
			matches: origins,
			persistAcrossSessions: true,
			runAt: "document_start",
			world: "ISOLATED",
		});
	});

	it("feature-detects every required scripting method", () => {
		expect(createSpaGuardScriptingPort(undefined)).toBeNull();
		expect(
			createSpaGuardScriptingPort({
				...scriptingPort(),
				unregisterContentScripts: undefined,
			}),
		).toBeNull();
		expect(createSpaGuardScriptingPort(scriptingPort())).not.toBeNull();
	});

	it.each([false, true])(
		"%s existing registration is reconciled without duplicates",
		async (exists) => {
			const port = scriptingPort(exists);

			await reconcileSpaGuardRegistration(port, origins);

			expect(port.getRegisteredContentScripts).toHaveBeenCalledWith({
				ids: [SPA_GUARD_ID],
			});
			expect(port.registerContentScripts).toHaveBeenCalledTimes(exists ? 0 : 1);
			expect(port.updateContentScripts).toHaveBeenCalledTimes(exists ? 1 : 0);
		},
	);

	it("removes a stale registration when protection is disabled", async () => {
		const port = scriptingPort(true);
		await reconcileSpaGuardRegistration(port, null);
		expect(port.unregisterContentScripts).toHaveBeenCalledWith({
			ids: [SPA_GUARD_ID],
		});
	});

	it("can retry registration after a transient failure", async () => {
		const port = scriptingPort();
		port.registerContentScripts
			.mockRejectedValueOnce(new Error("permission not ready"))
			.mockResolvedValueOnce(undefined);
		await expect(reconcileSpaGuardRegistration(port, origins)).rejects.toThrow(
			"permission not ready",
		);
		await expect(
			reconcileSpaGuardRegistration(port, origins),
		).resolves.toBeUndefined();
		expect(port.registerContentScripts).toHaveBeenCalledTimes(2);
	});
});
