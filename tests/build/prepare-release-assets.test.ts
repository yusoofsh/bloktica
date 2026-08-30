import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
	releaseAssetNames,
	validateReleaseAssets,
	validateTagVersion,
	writeSha256Sums,
} from "../../scripts/prepare-release-assets";

async function fixtureDirectory(): Promise<string> {
	const directory = await mkdtemp(join(tmpdir(), "bloktica-release-assets-"));
	await mkdir(directory, { recursive: true });
	for (const name of releaseAssetNames("0.2.1")) {
		await writeFile(join(directory, name), `fixture:${name}`);
	}
	return directory;
}

describe("release asset preparation", () => {
	it("accepts only a matching semantic version tag", () => {
		expect(() => validateTagVersion("v0.2.1", "0.2.1")).not.toThrow();
		expect(() => validateTagVersion("v0.2.2", "0.2.1")).toThrow(
			/does not match/,
		);
		expect(() => validateTagVersion("release-0.2.1", "0.2.1")).toThrow(
			/version tag/,
		);
		expect(() => validateTagVersion("v0.2.1-rc.1", "0.2.1-rc.1")).toThrow(
			/version tag/,
		);
	});

	it("rejects missing and unexpected zip assets", async () => {
		const directory = await fixtureDirectory();
		await writeFile(join(directory, "bloktica-0.2.1-extra.zip"), "extra");
		await expect(validateReleaseAssets(directory, "0.2.1")).rejects.toThrow(
			/unexpected archives/,
		);
	});

	it("writes stable SHA256SUMS entries for every release archive", async () => {
		const directory = await fixtureDirectory();
		const output = await writeSha256Sums(directory, "0.2.1");
		const contents = await readFile(output, "utf8");
		const lines = contents.trimEnd().split("\n");
		expect(lines).toHaveLength(releaseAssetNames("0.2.1").length);
		expect(lines.map((line) => line.split("  ")[1])).toEqual(
			releaseAssetNames("0.2.1"),
		);
		expect(contents).toMatch(/^[0-9a-f]{64} {2}bloktica-0\.2\.1-chrome\.zip/m);
	});
});
