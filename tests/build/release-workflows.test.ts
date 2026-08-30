import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const workflow = (name: string) =>
	readFileSync(resolve(process.cwd(), ".github/workflows", name), "utf8");

describe("signed release workflows", () => {
	it("pins every external action to a full commit", () => {
		for (const name of [
			"ci.yml",
			"release.yml",
			"publish-release.yml",
			"publish-stores.yml",
		]) {
			const uses = workflow(name)
				.split("\n")
				.filter((line) => line.trimStart().startsWith("uses:"));
			expect(uses.length, name).toBeGreaterThan(0);
			for (const line of uses) {
				expect(line, `${name}: ${line}`).toMatch(/@[0-9a-f]{40}(?:\s+#.*)?$/);
			}
		}
	});

	it("stages a keyless-signed draft without publisher secrets", () => {
		const release = workflow("release.yml");
		expect(release).toContain("- 'v*.*.*'");
		expect(release).toContain("id-token: write");
		expect(release).toContain("sign release-assets");
		expect(release).toContain("verify release-assets");
		expect(release).toContain("--draft");
		expect(release).toContain("COMMIT_SHA");
		expect(release).not.toContain("secrets.");
	});

	it("keeps publication manual and store submission dry by default", () => {
		const publishRelease = workflow("publish-release.yml");
		const publishStores = workflow("publish-stores.yml");
		expect(publishRelease).toContain("workflow_dispatch:");
		expect(publishRelease).toContain("--draft=false");
		expect(publishStores).toMatch(/dry_run:[\s\S]*?default: true/);
		expect(publishStores).toContain("SUBMIT $RELEASE_TAG");
		expect(publishStores).toContain("Require dispatch from main");
		for (const secret of [
			"EDGE_API_KEY",
			"FIREFOX_JWT_ISSUER",
			"FIREFOX_JWT_SECRET",
		]) {
			expect(publishStores).toContain(`secrets.${secret}`);
		}
	});
});
