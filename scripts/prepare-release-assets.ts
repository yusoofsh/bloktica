import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

/** The archives that form a complete browser release. Keep this list explicit. */
export const RELEASE_ASSET_SUFFIXES = [
	"chrome.zip",
	"edge.zip",
	"firefox.zip",
	"safari.zip",
	"safari-app.zip",
	"sources.zip",
] as const;

export type ReleaseAsset = {
	name: string;
	path: string;
};

export function releaseAssetNames(version: string): string[] {
	return RELEASE_ASSET_SUFFIXES.map(
		(suffix) => `bloktica-${version}-${suffix}`,
	);
}

export function validateTagVersion(tag: string, version: string): void {
	if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
		throw new Error(`tag must be a version tag such as v0.2.1: ${tag}`);
	}
	if (!/^\d+\.\d+\.\d+$/.test(version)) {
		throw new Error(`version must use X.Y.Z format: ${version}`);
	}
	if (tag.slice(1) !== version) {
		throw new Error(`tag ${tag} does not match version ${version}`);
	}
}

/**
 * Validate the release directory and return the archives in deterministic order.
 * Non-archive files (for example a generated manifest) are intentionally ignored.
 */
export async function validateReleaseAssets(
	directory: string,
	version: string,
): Promise<ReleaseAsset[]> {
	const expected = releaseAssetNames(version);
	const entries = await readdir(directory, { withFileTypes: true });
	const files = new Set(
		entries.filter((entry) => entry.isFile()).map((entry) => entry.name),
	);
	const missing = expected.filter((name) => !files.has(name));
	const unexpectedArchives = [...files].filter(
		(name) => name.endsWith(".zip") && !expected.includes(name),
	);
	if (missing.length > 0 || unexpectedArchives.length > 0) {
		const details = [
			missing.length > 0 ? `missing: ${missing.join(", ")}` : "",
			unexpectedArchives.length > 0
				? `unexpected archives: ${unexpectedArchives.sort().join(", ")}`
				: "",
		]
			.filter(Boolean)
			.join("; ");
		throw new Error(
			`release assets do not match the expected set (${details})`,
		);
	}
	return expected.map((name) => ({ name, path: join(directory, name) }));
}

async function sha256(path: string): Promise<string> {
	return createHash("sha256")
		.update(await readFile(path))
		.digest("hex");
}

/** Write the conventional two-space separated SHA-256 manifest for all archives. */
export async function writeSha256Sums(
	directory: string,
	version: string,
): Promise<string> {
	const assets = await validateReleaseAssets(directory, version);
	const lines = await Promise.all(
		assets.map(async (asset) => `${await sha256(asset.path)}  ${asset.name}`),
	);
	const outputPath = join(directory, "SHA256SUMS.txt");
	await writeFile(outputPath, `${lines.join("\n")}\n`);
	return outputPath;
}

function argument(name: string): string | undefined {
	const index = Bun.argv.indexOf(name);
	return index === -1 ? undefined : Bun.argv[index + 1];
}

async function main(): Promise<void> {
	const tag = argument("--tag");
	const packageJson = await Bun.file("package.json").json();
	const version = argument("--version") ?? packageJson.version;
	const directory = resolve(argument("--dir") ?? ".output/release");
	if (!tag || typeof version !== "string") {
		throw new Error(
			"usage: bun scripts/prepare-release-assets.ts --tag v0.2.1 [--version 0.2.1] [--validate-only | --dir .output/release]",
		);
	}
	validateTagVersion(tag, version);
	if (Bun.argv.includes("--validate-only")) {
		process.stdout.write(version);
		return;
	}
	const outputPath = await writeSha256Sums(directory, version);
	console.log(
		`wrote ${basename(outputPath)} for ${releaseAssetNames(version).length} archives`,
	);
}

if (import.meta.main) {
	await main();
}
