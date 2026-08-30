# Bloktica

Bloktica is a Manifest V3 extension for Chrome, Edge, Firefox, Safari, and Chromium browsers that puts one exact website behind a local numeric PIN. A correct PIN unlocks only the current tab until that tab closes, the user re-locks all tabs, or the browser restarts.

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

## Build every browser package

The minimum supported versions are Chrome/Edge 102, Firefox 142, and Safari 16.4. Every package is MV3 and is built explicitly with WXT:

```sh
mise exec -- bun run build:all
mise exec -- bun run verify:all
mise exec -- bun run zip:all
```

Firefox also runs `web-ext lint` (pinned to 10.6.0). On macOS, `mise exec -- bun run package:safari` creates the Safari Xcode project and compiles an unsigned app after the Safari build.

Brave, Vivaldi, Opera, and other Chromium browsers use the verified Chrome MV3 package. Edge receives a separately labelled package built by the same Chromium target. CI validates builds, manifests, and archives; it does not claim interactive browser QA for every target.

## Load the production build

```sh
mise exec -- bun run build:chrome
```

Then open the browser's extensions page, enable Developer mode, choose **Load unpacked**, and select the matching `.output/<browser>-mv3` directory. Firefox uses `about:debugging` → **This Firefox** → **Load Temporary Add-on** → its `manifest.json`. Safari uses the generated `.output/safari-xcode` project in Xcode. This workflow does not sign it; local signing and installation are a separate user-controlled step.

## Design and security notes

- [Product and verification spec](./docs/spec.md)
- [Chrome MV3/DNR decision record](./docs/adr/0001-chrome-mv3-dnr-locking.md)
- [Chrome QA evidence](./docs/qa.md)
- [MVP release and rebuild runbook](./docs/release.md)
- [Permissions and privacy](./docs/privacy.md)
- [Security policy](./SECURITY.md)
- [Domain vocabulary](./CONTEXT.md)

Bloktica has no PIN recovery flow. Clearing extension data or uninstalling the extension is the reset path.
