import { type Dirent, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const REQUIRED_PERMISSIONS = [
	"declarativeNetRequestWithHostAccess",
	"storage",
	"webNavigation",
] as const;
const ALLOWED_OPTIONAL_HOST_PERMISSIONS = [
	"http://*/*",
	"https://*/*",
] as const;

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
		| "stylex_css_missing";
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

/** Verify the generated Chrome MV3 artifact at `root` against the extension policy. */
export function verifyBuild(
	root = ".output/chrome-mv3",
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
				"manifest_version must be 3 for a Chrome MV3 build",
				"manifest.json",
			),
		);
	}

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
	verifyEntrypoint(
		buildRoot,
		errors,
		isObject(manifest.background)
			? manifest.background.service_worker
			: undefined,
		"background",
		"background.js",
	);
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
	const result = verifyBuild(process.argv[2] ?? ".output/chrome-mv3");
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
