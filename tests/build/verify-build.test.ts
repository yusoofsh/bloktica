import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { verifyBuild } from "../../scripts/verify-build";

const temporaryRoots: string[] = [];

afterEach(() => {
	for (const root of temporaryRoots.splice(0))
		rmSync(root, { force: true, recursive: true });
});

function createBuild(overrides: Record<string, unknown> = {}): string {
	const root = mkdtempSync(join(tmpdir(), "bloktica-build-"));
	temporaryRoots.push(root);

	mkdirSync(join(root, "assets"), { recursive: true });
	writeFileSync(
		join(root, "manifest.json"),
		JSON.stringify({
			manifest_version: 3,
			name: "Bloktica",
			permissions: [
				"declarativeNetRequestWithHostAccess",
				"storage",
				"webNavigation",
			],
			optional_host_permissions: ["http://*/*", "https://*/*"],
			web_accessible_resources: [
				{ resources: ["lock.html"], matches: ["<all_urls>"] },
			],
			background: { service_worker: "background.js" },
			action: { default_popup: "popup.html" },
			...overrides,
		}),
	);
	writeFileSync(join(root, "background.js"), "/* background */");
	writeFileSync(join(root, "lock.html"), "<!doctype html>");
	writeFileSync(join(root, "popup.html"), "<!doctype html>");
	writeFileSync(join(root, "assets", "styles.css"), ".x1abc123{color:red}");
	return root;
}

describe("verifyBuild", () => {
	it("accepts a valid Chrome MV3 build with the required entrypoints and StyleX CSS", () => {
		const result = verifyBuild(createBuild());

		expect(result).toEqual({ ok: true, root: expect.any(String) });
	});

	it("reports a missing or malformed manifest as an actionable failure", () => {
		const root = createBuild();
		rmSync(join(root, "manifest.json"));

		const result = verifyBuild(root);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toContainEqual(
			expect.objectContaining({ code: "manifest_missing" }),
		);
	});

	it("rejects non-MV3 manifests and broad permanent host access", () => {
		const result = verifyBuild(
			createBuild({ manifest_version: 2, host_permissions: ["<all_urls>"] }),
		);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: "manifest_version" }),
				expect.objectContaining({ code: "permanent_host_permissions" }),
			]),
		);
	});

	it("requires exactly the supported optional HTTP and HTTPS wildcard origins", () => {
		const result = verifyBuild(
			createBuild({ optional_host_permissions: ["<all_urls>", "http://*/*"] }),
		);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toContainEqual(
			expect.objectContaining({ code: "optional_host_permissions" }),
		);
	});

	it("rejects unexpected permissions and extra web-accessible resources", () => {
		const result = verifyBuild(
			createBuild({
				permissions: [
					"storage",
					"webNavigation",
					"declarativeNetRequestWithHostAccess",
					"debugger",
				],
				web_accessible_resources: [
					{ resources: ["lock.html", "popup.html"], matches: ["<all_urls>"] },
				],
			}),
		);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: "unexpected_permission" }),
				expect.objectContaining({ code: "web_accessible_resources" }),
			]),
		);
	});

	it("requires background, action, lock, popup, and generated StyleX CSS assets", () => {
		const root = createBuild();
		rmSync(join(root, "background.js"));
		rmSync(join(root, "popup.html"));
		writeFileSync(
			join(root, "assets", "styles.css"),
			".ordinary-class{color:red}",
		);

		const result = verifyBuild(root);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: "entrypoint_missing",
					path: "background.js",
				}),
				expect.objectContaining({
					code: "entrypoint_missing",
					path: "popup.html",
				}),
				expect.objectContaining({ code: "stylex_css_missing" }),
			]),
		);
	});
});
