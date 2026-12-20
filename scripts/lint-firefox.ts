import { resolve } from "node:path";

type LintMessage = {
	code?: unknown;
	column?: unknown;
	file?: unknown;
	line?: unknown;
	message?: unknown;
};

type LintReport = {
	errors?: unknown;
	notices?: unknown;
	warnings?: unknown;
};

const REVIEWED_REACT_COLUMNS = new Set([1781, 4696]);
const FORBIDDEN_SOURCE_SINK = /\bdangerouslySetInnerHTML\b|\.innerHTML\s*=/;

function parseLintMessages(value: unknown): LintMessage[] | null {
	if (!Array.isArray(value)) return null;
	return value.every(
		(item) => typeof item === "object" && item !== null && !Array.isArray(item),
	)
		? (value as LintMessage[])
		: null;
}

function isReviewedReactWarning(warning: LintMessage): boolean {
	return (
		warning.code === "UNSAFE_VAR_ASSIGNMENT" &&
		warning.message === "Unsafe assignment to innerHTML" &&
		typeof warning.file === "string" &&
		/^chunks\/global-[a-zA-Z0-9_-]+\.js$/.test(warning.file) &&
		warning.line === 9 &&
		typeof warning.column === "number" &&
		REVIEWED_REACT_COLUMNS.has(warning.column)
	);
}

async function verifySourceHasNoInnerHtmlSink(root: string): Promise<void> {
	for (const directory of ["entrypoints", "src"]) {
		for (const pattern of ["**/*.ts", "**/*.tsx"]) {
			const glob = new Bun.Glob(pattern);
			for await (const relativePath of glob.scan({
				cwd: resolve(root, directory),
				onlyFiles: true,
			})) {
				const path = resolve(root, directory, relativePath);
				if (FORBIDDEN_SOURCE_SINK.test(await Bun.file(path).text())) {
					throw new Error(
						`Firefox lint rejected an HTML injection sink: ${path}`,
					);
				}
			}
		}
	}
}

async function main(): Promise<void> {
	const root = process.cwd();
	const sourceDirectory = process.argv[2] ?? ".output/firefox-mv3";
	await verifySourceHasNoInnerHtmlSink(root);

	const child = Bun.spawn(
		[
			process.execPath,
			resolve(root, "node_modules/web-ext/bin/web-ext.js"),
			"lint",
			"--source-dir",
			sourceDirectory,
			"--output=json",
		],
		{ cwd: root, stderr: "pipe", stdout: "pipe" },
	);
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	]);

	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		throw new Error(
			`Firefox lint did not return JSON.${stderr ? `\n${stderr.trim()}` : ""}`,
		);
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new Error("Firefox lint returned an invalid report.");
	}
	const report = parsed as LintReport;
	const errors = parseLintMessages(report.errors);
	const notices = parseLintMessages(report.notices);
	const warnings = parseLintMessages(report.warnings);
	if (!errors || !notices || !warnings) {
		throw new Error("Firefox lint returned an invalid message list.");
	}
	const unexpectedWarnings = warnings.filter(
		(warning) => !isReviewedReactWarning(warning),
	);
	if (
		exitCode !== 0 ||
		errors.length > 0 ||
		notices.length > 0 ||
		warnings.length !== REVIEWED_REACT_COLUMNS.size ||
		unexpectedWarnings.length > 0
	) {
		console.error(JSON.stringify(parsed, null, 2));
		throw new Error(
			`Firefox lint failed: ${errors.length} errors, ${notices.length} notices, ${warnings.length} warnings, ${unexpectedWarnings.length} unreviewed warnings.`,
		);
	}

	console.log(
		"Firefox lint passed: 0 errors, 0 notices, and 2 reviewed React DOM runtime warnings.",
	);
}

await main();
