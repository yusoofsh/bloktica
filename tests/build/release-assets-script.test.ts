import { spawnSync } from "node:child_process";
import {
	access,
	chmod,
	mkdir,
	mkdtemp,
	readFile,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { releaseAssetNames } from "../../scripts/prepare-release-assets";

const identity =
	"https://github.com/yusoofsh/bloktica/.github/workflows/release.yml@refs/tags/v0.2.1";
const commit = "0123456789abcdef0123456789abcdef01234567";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "bloktica-release-script-"));
	const assets = join(root, "assets");
	const bin = join(root, "bin");
	await mkdir(assets);
	await mkdir(bin);
	for (const name of releaseAssetNames("0.2.1")) {
		await writeFile(join(assets, name), `fixture:${name}`);
	}
	const cosign = join(bin, "cosign");
	await writeFile(
		cosign,
		`#!/bin/sh
set -eu
command="$1"
shift
if [ "$command" = "sign-blob" ]; then
	bundle=""
	while [ "$#" -gt 0 ]; do
		if [ "$1" = "--bundle" ]; then
			shift
			bundle="$1"
		fi
		shift
	done
	[ -n "$bundle" ]
	printf '%s\n' '{"testBundle":true}' > "$bundle"
elif [ "$command" != "verify-blob" ]; then
	exit 2
fi
`,
	);
	await chmod(cosign, 0o755);
	return { assets, bin };
}

describe("release asset signing script", () => {
	it("signs the exact payload set and binds provenance to the commit", async () => {
		const { assets, bin } = await fixture();
		const result = spawnSync(
			"bash",
			[
				"scripts/release-assets.sh",
				"sign",
				assets,
				"v0.2.1",
				"0.2.1",
				identity,
				commit,
			],
			{
				cwd: process.cwd(),
				encoding: "utf8",
				env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
			},
		);

		expect(result.stderr).toBe("");
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("verified 7 signed release payloads");
		const provenance = JSON.parse(
			await readFile(join(assets, "RELEASE-PROVENANCE.json"), "utf8"),
		);
		expect(provenance).toMatchObject({
			commit,
			tag: "v0.2.1",
			version: "0.2.1",
			workflowIdentity: identity,
		});
		for (const name of [
			...releaseAssetNames("0.2.1"),
			"SHA256SUMS.txt",
			"RELEASE-PROVENANCE.json",
		]) {
			await access(join(assets, `${name}.sigstore.json`));
		}
	});

	it("rejects verification when the expected commit changes", async () => {
		const { assets, bin } = await fixture();
		const environment = {
			...process.env,
			PATH: `${bin}:${process.env.PATH}`,
		};
		const sign = spawnSync(
			"bash",
			[
				"scripts/release-assets.sh",
				"sign",
				assets,
				"v0.2.1",
				"0.2.1",
				identity,
				commit,
			],
			{ cwd: process.cwd(), encoding: "utf8", env: environment },
		);
		expect(sign.status).toBe(0);

		const verify = spawnSync(
			"bash",
			[
				"scripts/release-assets.sh",
				"verify",
				assets,
				"v0.2.1",
				"0.2.1",
				identity,
				"fedcba9876543210fedcba9876543210fedcba98",
			],
			{ cwd: process.cwd(), encoding: "utf8", env: environment },
		);
		expect(verify.status).toBe(1);
		expect(verify.stderr).toContain("provenance does not match");
	});
});
