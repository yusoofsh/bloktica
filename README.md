# Bloktica

Bloktica is a Chrome/Chromium Manifest V3 extension that puts one exact website behind a local numeric PIN. A correct PIN unlocks only the current tab until that tab closes, the user re-locks all tabs, or the browser restarts.

This is deliberate friction, not parental control or device security. Anyone who can administer the browser can disable or remove the extension or clear its data.

## Behavior

- Protects one exact hostname on HTTP and HTTPS, including every path and port.
- Redirects main-frame network navigations to an extension-owned lock page.
- Keeps the original destination in bounded, tab-scoped session storage and never returns it to the lock UI.
- Stores a PBKDF2-SHA-256 PIN verifier, never the PIN itself.
- Applies a persisted 30-second cooldown after five incorrect attempts.
- Requires the current PIN and a one-use authorization token for settings changes.
- Requests only the configured host at runtime and removes obsolete host access after a successful change.

Client-only SPA route changes and content served without a new main-frame request are outside the declarative network request guarantee.

## Develop

Requirements are declared in [`mise.toml`](./mise.toml). JavaScript and TypeScript tasks use Bun exclusively.

```sh
mise install
mise exec -- bun install --ignore-scripts
mise exec -- bun run postinstall
mise exec -- bun run dev
```

Run the complete local quality gate:

```sh
mise exec -- bun run check
```

The gate lints, type-checks, runs the Vitest suite, builds the production Chrome artifact, validates its generated manifest and StyleX CSS, and audits dependencies.

## Load the production build

```sh
mise exec -- bun run build
```

Then open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `.output/chrome-mv3`.

## Design and security notes

- [Product and verification spec](./docs/spec.md)
- [Chrome MV3/DNR decision record](./docs/adr/0001-chrome-mv3-dnr-locking.md)
- [Chrome QA evidence](./docs/qa.md)
- [Domain vocabulary](./CONTEXT.md)

Bloktica has no PIN recovery flow. Clearing extension data or uninstalling the extension is the reset path.
