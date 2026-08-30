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
	mkdirSync(join(root, "content-scripts"), { recursive: true });
	for (const size of [16, 32, 48, 96, 128])
		writeFileSync(join(root, `icon-${size}.png`), "png");
	writeFileSync(
		join(root, "manifest.json"),
		JSON.stringify({
			manifest_version: 3,
			name: "Bloktica",
			minimum_chrome_version: "102",
			icons: Object.fromEntries(
				[16, 32, 48, 96, 128].map((size) => [size, `icon-${size}.png`]),
			),
			permissions: [
				"declarativeNetRequestWithHostAccess",
				"scripting",
				"storage",
				"webNavigation",
			],
			optional_host_permissions: ["http://*/*", "https://*/*"],
			web_accessible_resources: [
				{ resources: ["lock.html"], matches: ["<all_urls>"] },
			],
			background: { service_worker: "background.js" },
			action: {
				default_popup: "popup.html",
				default_icon: Object.fromEntries(
					[16, 32, 48, 96, 128].map((size) => [size, `icon-${size}.png`]),
				),
			},
			...overrides,
		}),
	);
	writeFileSync(join(root, "background.js"), "/* background */");
	writeFileSync(
		join(root, "content-scripts", "spa-guard.js"),
		"/* runtime SPA guard */",
	);
	writeFileSync(join(root, "lock.html"), "<!doctype html>");
	writeFileSync(join(root, "popup.html"), "<!doctype html>");
	writeFileSync(join(root, "assets", "styles.css"), ".x1abc123{color:red}");
	return root;
}

function targetOverrides(
	target: "chrome" | "edge" | "firefox" | "safari",
): Record<string, unknown> {
	if (target === "firefox")
		return {
			minimum_chrome_version: undefined,
			browser_specific_settings: {
				gecko: {
					id: "@bloktica.yusoofsh",
					strict_min_version: "142.0",
					data_collection_permissions: { required: ["none"] },
				},
			},
			background: { scripts: ["background.js"] },
		};
	if (target === "safari")
		return {
			minimum_chrome_version: undefined,
			browser_specific_settings: { safari: { strict_min_version: "16.4" } },
		};
	return { minimum_chrome_version: "102" };
}

describe("verifyBuild", () => {
	it("accepts a valid Chrome MV3 build with the required entrypoints and StyleX CSS", () => {
		const result = verifyBuild(createBuild());

		expect(result).toEqual({ ok: true, root: expect.any(String) });
	});

	it.each(["chrome", "edge", "firefox", "safari"] as const)(
		"accepts the %s target manifest contract",
		(target) => {
			const result = verifyBuild(createBuild(targetOverrides(target)), target);
			expect(result).toEqual({ ok: true, root: expect.any(String) });
		},
	);

	it("requires browser-specific background and release metadata", () => {
		const firefox = verifyBuild(createBuild(), "firefox");
		expect(firefox.ok).toBe(false);
		if (!firefox.ok)
			expect(firefox.errors).toContainEqual(
				expect.objectContaining({ code: "target_metadata" }),
			);

		const safari = verifyBuild(
			createBuild({
				browser_specific_settings: { safari: { strict_min_version: "16.3" } },
			}),
			"safari",
		);
		expect(safari.ok).toBe(false);
		if (!safari.ok)
			expect(safari.errors).toContainEqual(
				expect.objectContaining({ code: "target_metadata" }),
			);
	});

	it("requires every declared and minimum action icon asset", () => {
		const root = createBuild({
			icons: {
				16: "icon-16.png",
				32: "missing.png",
				48: "icon-48.png",
				96: "icon-96.png",
				128: "icon-128.png",
			},
		});
		const result = verifyBuild(root);
		expect(result.ok).toBe(false);
		if (!result.ok)
			expect(result.errors).toContainEqual(
				expect.objectContaining({ code: "icon_missing", path: "missing.png" }),
			);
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

	it("requires the runtime SPA guard without broad permanent host access", () => {
		const root = createBuild();
		rmSync(join(root, "content-scripts", "spa-guard.js"));

		const result = verifyBuild(root);

		expect(result.ok).toBe(false);
		if (!result.ok)
			expect(result.errors).toContainEqual(
				expect.objectContaining({
					code: "entrypoint_missing",
					path: "content-scripts/spa-guard.js",
				}),
			);
	});
});
