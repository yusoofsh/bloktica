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
		// The formatter owns the quoting style; the tag pattern is the contract.
		expect(release).toMatch(/["']v\*\.\*\.\*["']/);
		expect(release).toContain("id-token: write");
		expect(release).toContain("sign release-assets");
		expect(release).toContain("verify release-assets");
		expect(release).toContain("--draft");
		expect(release).toContain("COMMIT_SHA");
		expect(release).not.toContain("secrets.");
	});

	it("authenticates private-repository ancestry checks without persisting Git credentials", () => {
		for (const name of [
			"release.yml",
			"publish-release.yml",
			"publish-stores.yml",
		]) {
			const releaseWorkflow = workflow(name);
			expect(releaseWorkflow, name).toContain(`GH_TOKEN: \${{ github.token }}`);
			expect(releaseWorkflow, name).toContain(
				`repos/$GITHUB_REPOSITORY/compare/\${release_commit}...main`,
			);
			expect(releaseWorkflow, name).toContain("ahead|identical");
			expect(releaseWorkflow, name).toContain("persist-credentials: false");
			expect(releaseWorkflow, name).not.toContain(
				"git fetch --no-tags origin main",
			);
			expect(releaseWorkflow, name).not.toContain(
				"git merge-base --is-ancestor",
			);
		}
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
