# Bloktica

Bloktica is a Manifest V3 extension for Chrome, Edge, Firefox, Safari, and Chromium browsers that puts one exact website behind a local numeric PIN. A correct PIN unlocks only the current tab until that tab closes, the user re-locks all tabs, or the browser restarts.

Bloktica protects direct navigation and observed client-side URL changes while the extension is active. Managed Chrome, Edge, and Firefox deployments can force-install it so standard users cannot disable or remove it. The device administrator remains the trust boundary.

## Behavior

- Protects one exact hostname on HTTP and HTTPS, including every path and port.
- Redirects main-frame network navigations to an extension-owned lock page.
- Detects History API, fragment, and other client-only URL changes through a least-privilege runtime guard.
- Keeps the original destination in bounded, tab-scoped session storage and never returns it to the lock UI.
- Stores a PBKDF2-SHA-256 PIN verifier, never the PIN itself.
- Applies a persisted 30-second cooldown after five incorrect attempts.
- Requires the current PIN and a one-use authorization token for settings changes.
- Requests only the configured host at runtime and removes obsolete host access after a successful change.
- Redirects open protected tabs immediately when the user selects **Lock all tabs**.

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

Firefox also runs `web-ext lint` (pinned to 10.6.0). On macOS, `mise exec -- bun run package:safari` creates the Safari Xcode project and `bloktica-<version>-safari-app.zip`. The app is not Developer ID signed or notarized.

Brave, Vivaldi, Opera, and other Chromium browsers use the verified Chrome MV3 package. Edge receives a separately labelled package built by the same Chromium target. CI validates builds, manifests, and archives; it does not claim interactive browser QA for every target.

Version tags stage a draft GitHub release only after CI keyless-signs and verifies every archive plus `SHA256SUMS.txt`. Each payload has a matching `.sigstore.json` bundle. Edge Add-ons and Firefox AMO provide browser-trusted signing after their store review; Chrome Web Store and Apple Developer ID publication are excluded from the free-only release path. See the [release runbook](./docs/release.md) for verification and publisher setup.

## Load the production build

```sh
mise exec -- bun run build:chrome
```

Then open the browser's extensions page, enable Developer mode, choose **Load unpacked**, and select the matching `.output/<browser>-mv3` directory. Firefox uses `about:debugging` → **This Firefox** → **Load Temporary Add-on** → its `manifest.json`. Safari uses the generated `.output/safari-xcode` project in Xcode. Local signing and installation remain a separate user-controlled step.

## Design and security notes

- [Product and verification spec](./docs/spec.md)
- [Chrome MV3/DNR decision record](./docs/adr/0001-chrome-mv3-dnr-locking.md)
- [Chrome QA evidence](./docs/qa.md)
- [MVP release and rebuild runbook](./docs/release.md)
- [Release signing and store trust decision](./docs/adr/0004-release-signing-and-store-publication.md)
- [Permissions and privacy](./docs/privacy.md)
- [Managed browser deployment](./docs/managed-deployment.md)
- [Security policy](./SECURITY.md)
- [Domain vocabulary](./CONTEXT.md)

Bloktica has no PIN recovery flow. Clearing extension data or uninstalling the extension is the reset path.
