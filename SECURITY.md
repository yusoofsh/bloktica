# Security policy

Bloktica is a local browser extension MVP, not a device-security boundary. Please report suspected vulnerabilities privately to the repository owner rather than opening a public issue with sensitive details.

Security expectations:

- Never commit PINs, credentials, browser profiles, or generated secrets.
- Do not broaden host permissions or add data collection without a reviewed change.
- Run `mise exec -- bun run check` and browser package verification before delivery.
- Use enterprise force-install policy when standard users must not disable or remove the extension. Treat the device administrator as the trust boundary.

`bun run audit` ignores `GHSA-w3rx-r6r6-pgpr` and `GHSA-5p2g-fcmc-qvqq` only because Mozilla's current `web-ext` linter pins the affected `image-size` release. The linter receives repository-owned PNG files and is not part of the shipped extension. Remove both exceptions when Mozilla publishes a patched dependency chain.

Mozilla's linter also reports two `UNSAFE_VAR_ASSIGNMENT` warnings from generic React DOM runtime branches. The Firefox lint script rejects HTML injection sinks in Bloktica source, accepts only the two reviewed vendor offsets, and fails on every other warning.

There is no PIN recovery flow. Clearing extension data or uninstalling is the reset path.
