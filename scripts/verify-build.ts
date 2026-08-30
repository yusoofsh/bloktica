import { type Dirent, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const REQUIRED_PERMISSIONS = [
	"declarativeNetRequestWithHostAccess",
	"scripting",
	"storage",
	"webNavigation",
] as const;
const ALLOWED_OPTIONAL_HOST_PERMISSIONS = [
	"http://*/*",
	"https://*/*",
] as const;
const ICON_SIZES = [16, 32, 48, 96, 128] as const;
export const BUILD_TARGETS = ["chrome", "edge", "firefox", "safari"] as const;
export type BuildTarget = (typeof BUILD_TARGETS)[number];

export type BuildVerificationError = {
	code:
		| "manifest_missing"
		| "manifest_invalid"
		| "manifest_version"
		| "required_permission_missing"
		| "unexpected_permission"
		| "permanent_host_permissions"
		| "optional_host_permissions"
		| "web_accessible_resources"
		| "entrypoint_missing"
		| "stylex_css_missing"
		| "target_metadata"
		| "icon_missing";
	message: string;
	path?: string;
};

export type BuildVerificationResult =
	| { ok: true; root: string }
	| { ok: false; root: string; errors: BuildVerificationError[] };

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value) || !value.every((item) => typeof item === "string"))
		return undefined;
	return value;
}

function hasFile(root: string, relativePath: string): boolean {
	if (
		!relativePath ||
		relativePath.startsWith("/") ||
		relativePath.includes(`..${sep}`)
	)
		return false;
	try {
		return statSync(resolve(root, relativePath)).isFile();
	} catch {
		return false;
	}
}

function cssFiles(root: string): string[] {
	const files: string[] = [];
	const visit = (directory: string): void => {
		let entries: Dirent[];
		try {
			entries = readdirSync(directory, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const path = resolve(directory, entry.name);
			if (entry.isDirectory()) visit(path);
			else if (entry.isFile() && entry.name.endsWith(".css")) files.push(path);
		}
	};
	visit(root);
	return files;
}

function error(
	code: BuildVerificationError["code"],
	message: string,
	path?: string,
): BuildVerificationError {
	return path === undefined ? { code, message } : { code, message, path };
}

function verifyEntrypoint(
	root: string,
	errors: BuildVerificationError[],
	value: unknown,
	label: string,
	fallback: string,
): void {
	const path = typeof value === "string" ? value : fallback;
	if (!hasFile(root, path)) {
		errors.push(
			error(
				"entrypoint_missing",
				`${label} entrypoint is missing from the build output: ${path}`,
				path,
			),
		);
	}
}

function verifyWebAccessibleResources(
	rootManifest: JsonObject,
	errors: BuildVerificationError[],
): void {
	const resources = rootManifest.web_accessible_resources;
	if (
		!Array.isArray(resources) ||
		resources.length !== 1 ||
		!isObject(resources[0])
	) {
		errors.push(
			error(
				"web_accessible_resources",
				"web_accessible_resources must contain exactly one resource declaration for lock.html",
				"manifest.json",
			),
		);
		return;
	}
	const declaration = resources[0];
	const resourcePaths = stringArray(declaration.resources);
	if (resourcePaths?.length !== 1 || resourcePaths[0] !== "lock.html") {
		errors.push(
			error(
				"web_accessible_resources",
				"lock.html must be the only web-accessible resource required by the extension",
				"manifest.json",
			),
		);
	}
}

function verifyTargetMetadata(
	manifest: JsonObject,
	target: BuildTarget,
	errors: BuildVerificationError[],
): void {
	const chromium = target === "chrome" || target === "edge";
	if (chromium && manifest.minimum_chrome_version !== "102") {
		errors.push(
			error(
				"target_metadata",
				`${target} builds must declare minimum_chrome_version 102`,
				"manifest.json",
			),
		);
	}
	if (!chromium && manifest.minimum_chrome_version !== undefined) {
		errors.push(
			error(
				"target_metadata",
				`${target} builds must not declare minimum_chrome_version`,
				"manifest.json",
			),
		);
	}
	const settings = isObject(manifest.browser_specific_settings)
		? manifest.browser_specific_settings
		: undefined;
	if (target === "firefox") {
		const gecko =
			settings && isObject(settings.gecko) ? settings.gecko : undefined;
		const collection =
			gecko && isObject(gecko.data_collection_permissions)
				? gecko.data_collection_permissions
				: undefined;
		if (
			gecko?.id !== "@bloktica.yusoofsh" ||
			gecko.strict_min_version !== "142.0" ||
			JSON.stringify(collection?.required) !== JSON.stringify(["none"])
		)
			errors.push(
				error(
					"target_metadata",
					"Firefox builds must declare the Bloktica Gecko ID, Firefox 142 minimum, and required none data collection",
					"manifest.json",
				),
			);
	} else if (target === "safari") {
		const safari =
			settings && isObject(settings.safari) ? settings.safari : undefined;
		if (safari?.strict_min_version !== "16.4")
			errors.push(
				error(
					"target_metadata",
					"Safari builds must declare strict_min_version 16.4",
					"manifest.json",
				),
			);
	} else if (settings !== undefined) {
		errors.push(
			error(
				"target_metadata",
				`${target} builds must not declare browser_specific_settings`,
				"manifest.json",
			),
		);
	}
}

function verifyIcons(
	root: string,
	manifest: JsonObject,
	errors: BuildVerificationError[],
): void {
	const icons = isObject(manifest.icons) ? manifest.icons : undefined;
	const action = isObject(manifest.action) ? manifest.action : undefined;
	const actionIcons =
		action && isObject(action.default_icon) ? action.default_icon : undefined;
	if (icons)
		for (const [size, iconPath] of Object.entries(icons)) {
			if (typeof iconPath !== "string" || !hasFile(root, iconPath))
				errors.push(
					error(
						"icon_missing",
						`declared manifest icon ${size} is missing`,
						typeof iconPath === "string" ? iconPath : "manifest.json",
					),
				);
		}
	if (actionIcons)
		for (const [size, iconPath] of Object.entries(actionIcons)) {
			if (typeof iconPath !== "string" || !hasFile(root, iconPath))
				errors.push(
					error(
						"icon_missing",
						`declared action icon ${size} is missing`,
						typeof iconPath === "string" ? iconPath : "manifest.json",
					),
				);
		}
	for (const size of ICON_SIZES) {
		const key = String(size);
		const iconPath = icons?.[key];
		if (typeof iconPath !== "string" || !hasFile(root, iconPath))
			errors.push(
				error(
					"icon_missing",
					`manifest icon ${key}x${key} is missing`,
					typeof iconPath === "string" ? iconPath : "manifest.json",
				),
			);
		const actionPath = actionIcons?.[key];
		if (typeof actionPath !== "string" || !hasFile(root, actionPath))
			errors.push(
				error(
					"icon_missing",
					`action icon ${key}x${key} is missing`,
					typeof actionPath === "string" ? actionPath : "manifest.json",
				),
			);
	}
}

/** Verify one generated MV3 artifact at `root` against the extension policy. */
export function verifyBuild(
	root = ".output/chrome-mv3",
	target: BuildTarget = "chrome",
): BuildVerificationResult {
	const buildRoot = resolve(root);
	const manifestPath = resolve(buildRoot, "manifest.json");
	const errors: BuildVerificationError[] = [];
	let manifest: JsonObject;

	try {
		const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
		if (!isObject(parsed)) {
			errors.push(
				error(
					"manifest_invalid",
					"manifest.json must contain a JSON object",
					"manifest.json",
				),
			);
			return { ok: false, root: buildRoot, errors };
		}
		manifest = parsed;
	} catch (cause) {
		const missing = isObject(cause) && cause.code === "ENOENT";
		errors.push(
			error(
				missing ? "manifest_missing" : "manifest_invalid",
				missing
					? "manifest.json is missing from the build output"
					: "manifest.json is not valid JSON",
				"manifest.json",
			),
		);
		return { ok: false, root: buildRoot, errors };
	}

	if (manifest.manifest_version !== 3) {
		errors.push(
			error(
				"manifest_version",
				`manifest_version must be 3 for a ${target} MV3 build`,
				"manifest.json",
			),
		);
	}
	verifyTargetMetadata(manifest, target, errors);

	const permissions = stringArray(manifest.permissions) ?? [];
	for (const required of REQUIRED_PERMISSIONS) {
		if (!permissions.includes(required)) {
			errors.push(
				error(
					"required_permission_missing",
					`required permission is missing: ${required}`,
					"manifest.json",
				),
			);
		}
	}
	for (const permission of permissions) {
		if (!(REQUIRED_PERMISSIONS as readonly string[]).includes(permission)) {
			errors.push(
				error(
					"unexpected_permission",
					`unexpected permission is declared: ${permission}`,
					"manifest.json",
				),
			);
		}
	}

	const permanentHosts = stringArray(manifest.host_permissions) ?? [];
	if (permanentHosts.length > 0) {
		errors.push(
			error(
				"permanent_host_permissions",
				"permanent host_permissions are forbidden; request only the configured host optionally",
				"manifest.json",
			),
		);
	}
	const optionalHosts = stringArray(manifest.optional_host_permissions);
	if (
		!optionalHosts ||
		optionalHosts.length !== ALLOWED_OPTIONAL_HOST_PERMISSIONS.length ||
		!ALLOWED_OPTIONAL_HOST_PERMISSIONS.every((origin) =>
			optionalHosts.includes(origin),
		)
	) {
		errors.push(
			error(
				"optional_host_permissions",
				`optional_host_permissions must be exactly ${ALLOWED_OPTIONAL_HOST_PERMISSIONS.join(", ")}`,
				"manifest.json",
			),
		);
	}

	verifyWebAccessibleResources(manifest, errors);
	const background = isObject(manifest.background)
		? manifest.background
		: undefined;
	if (target === "firefox") {
		const scripts =
			background && Array.isArray(background.scripts)
				? background.scripts
				: undefined;
		verifyEntrypoint(
			buildRoot,
			errors,
			scripts?.length === 1 ? scripts[0] : undefined,
			"background",
			"background.js",
		);
		if (scripts?.length !== 1 || typeof scripts[0] !== "string")
			errors.push(
				error(
					"target_metadata",
					"Firefox background must use exactly one script",
					"manifest.json",
				),
			);
	} else {
		verifyEntrypoint(
			buildRoot,
			errors,
			background?.service_worker,
			"background",
			"background.js",
		);
		if (background?.service_worker === undefined)
			errors.push(
				error(
					"target_metadata",
					`${target} background must use a service worker`,
					"manifest.json",
				),
			);
	}
	const actionPopup =
		isObject(manifest.action) &&
		typeof manifest.action.default_popup === "string"
			? manifest.action.default_popup
			: undefined;
	if (actionPopup === undefined) {
		errors.push(
			error(
				"entrypoint_missing",
				"action entrypoint is missing from the manifest",
				"action",
			),
		);
	}
	if (!hasFile(buildRoot, "lock.html")) {
		errors.push(
			error(
				"entrypoint_missing",
				"lock entrypoint is missing from the build output: lock.html",
				"lock.html",
			),
		);
	}
	if (actionPopup !== undefined && !hasFile(buildRoot, actionPopup)) {
		errors.push(
			error(
				"entrypoint_missing",
				`popup entrypoint is missing from the build output: ${actionPopup}`,
				actionPopup,
			),
		);
	}
	verifyEntrypoint(
		buildRoot,
		errors,
		"content-scripts/spa-guard.js",
		"runtime SPA guard",
		"content-scripts/spa-guard.js",
	);
	verifyIcons(buildRoot, manifest, errors);

	const stylexPattern = /\.x[a-zA-Z0-9_-]{3,}(?=\s*[{,])/;
	const hasStylexCss = cssFiles(buildRoot).some((path) => {
		try {
			return stylexPattern.test(readFileSync(path, "utf8"));
		} catch {
			return false;
		}
	});
	if (!hasStylexCss) {
		errors.push(
			error(
				"stylex_css_missing",
				"no emitted CSS asset contains a generated StyleX class rule",
			),
		);
	}

	return errors.length === 0
		? { ok: true, root: buildRoot }
		: { ok: false, root: buildRoot, errors };
}

function runCli(): void {
	const targetArgument = process.argv[3] ?? "chrome";
	if (!(BUILD_TARGETS as readonly string[]).includes(targetArgument)) {
		console.error(
			`Unknown build target: ${targetArgument}. Expected one of ${BUILD_TARGETS.join(", ")}.`,
		);
		process.exitCode = 1;
		return;
	}
	const result = verifyBuild(
		process.argv[2] ?? ".output/chrome-mv3",
		targetArgument as BuildTarget,
	);
	if (result.ok) {
		console.log(`Build verification passed: ${result.root}`);
		return;
	}
	console.error(`Build verification failed: ${result.root}`);
	for (const issue of result.errors) {
		console.error(`- [${issue.code}] ${issue.message}`);
	}
	process.exitCode = 1;
}

if (
	process.argv[1] &&
	pathToFileURL(resolve(process.argv[1])).href === import.meta.url
)
	runCli();
