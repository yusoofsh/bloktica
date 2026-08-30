export type ProtectedWebsite = {
	hostname: string;
	label: string;
	permissionOrigins: [string, string];
};

export type WebsiteParseResult =
	| { ok: true; value: ProtectedWebsite }
	| {
			ok: false;
			error: {
				code: "invalid_website";
				message: string;
			};
	  };

const INVALID_WEBSITE: WebsiteParseResult = {
	ok: false,
	error: {
		code: "invalid_website",
		message: "Enter a valid website hostname or URL.",
	},
};

function isSafeHostname(hostname: string): boolean {
	if (
		hostname.length > 253 ||
		hostname.endsWith(".") ||
		hostname.startsWith(".")
	) {
		return false;
	}

	const labels = hostname.split(".");
	if (labels.length < 2) return false;

	return labels.every(
		(label) =>
			label.length > 0 &&
			label.length <= 63 &&
			/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
	);
}

function isIpLiteral(hostname: string): boolean {
	if (hostname.startsWith("[") && hostname.endsWith("]")) return true;

	const octets = hostname.split(".");
	return (
		octets.length === 4 &&
		octets.every(
			(octet) => /^(?:0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255,
		)
	);
}

function hasNonDefaultPort(candidate: string, protocol: string): boolean {
	const authority = candidate.match(
		/^[a-z][a-z\d+.-]*:\/\/([^/?#]*)(?:[/?#]|$)/i,
	)?.[1];
	if (!authority || authority.includes("@")) return false;

	let port: string | undefined;
	if (authority.startsWith("[")) {
		const closingBracket = authority.indexOf("]");
		if (closingBracket >= 0 && authority[closingBracket + 1] === ":") {
			port = authority.slice(closingBracket + 2);
		}
	} else {
		const colon = authority.lastIndexOf(":");
		if (colon >= 0) port = authority.slice(colon + 1);
	}

	if (port === undefined) return false;
	const expected = protocol === "http:" ? "80" : "443";
	return port !== expected;
}

export function parseProtectedWebsite(input: string): WebsiteParseResult {
	try {
		const candidate = input.trim();
		if (!candidate || /\s/.test(candidate)) return INVALID_WEBSITE;

		const hasScheme = candidate.includes("://");
		if (!hasScheme && /[/?#\\:]/.test(candidate)) return INVALID_WEBSITE;

		const url = candidate.includes("://")
			? new URL(candidate)
			: new URL(`https://${candidate}`);

		if (url.protocol !== "http:" && url.protocol !== "https:")
			return INVALID_WEBSITE;
		if (
			url.username ||
			url.password ||
			hasNonDefaultPort(candidate, url.protocol)
		) {
			return INVALID_WEBSITE;
		}

		const hostname = url.hostname.toLowerCase();
		if (!isSafeHostname(hostname) || isIpLiteral(hostname))
			return INVALID_WEBSITE;

		return {
			ok: true,
			value: {
				hostname,
				label: hostname,
				permissionOrigins: [`http://${hostname}/*`, `https://${hostname}/*`],
			},
		};
	} catch {
		return INVALID_WEBSITE;
	}
}
