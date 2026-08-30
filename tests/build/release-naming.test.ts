import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const repositoryFile = (path: string) =>
	readFileSync(resolve(process.cwd(), path), "utf8");

describe("release naming", () => {
	it("uses browser names for CI jobs and artifacts", () => {
		const workflows = [
			".github/workflows/ci.yml",
			".github/workflows/release.yml",
			".github/workflows/publish-release.yml",
			".github/workflows/publish-stores.yml",
		].map(repositoryFile);
		const workflow = workflows.join("\n");
		expect(workflow).toMatch(/name: Build \$\{\{ matrix\.display_name \}\}/);
		for (const browser of ["Chrome", "Edge", "Firefox"]) {
			expect(workflow).toContain(`display_name: ${browser}`);
		}
		expect(workflow).toContain("name: Build Safari");
		expect(workflow).not.toMatch(/name: .*MV3 package/i);
		expect(workflow).not.toMatch(/name: bloktica-.*-mv3-/i);
	});

	it("uses a neutral Safari app archive filename", () => {
		const script = repositoryFile("scripts/package-safari.sh");
		expect(script).toMatch(
			/app_archive="\.output\/bloktica-\$\{version\}-safari-app\.zip"/,
		);
		expect(script).not.toMatch(/safari-app-unsigned/i);
	});
});
