# Release and rebuild runbook

GitHub Releases contain versioned local-install packages. Browser-store publication, Developer ID signing, and notarization remain separate release workflows.

## Build and verify

```sh
mise install
mise exec -- bun install --frozen-lockfile --ignore-scripts
mise exec -- bun run postinstall
mise exec -- bun run lint
mise exec -- bun run compile
mise exec -- bun run test
mise exec -- bun run build:all
mise exec -- bun run verify:all
mise exec -- bun run zip:all
```

On macOS, also run `mise exec -- bun run package:safari`. This command converts the package, compiles the local-development app, and creates `.output/bloktica-<version>-safari-app.zip`. CI performs target checks, Firefox `web-ext lint`, and uploads SHA-labelled artifacts.

## Install

Chrome, Edge, Brave, Vivaldi, and Opera: open the browser extensions page, enable Developer mode, and load the matching unpacked directory. Firefox: open `about:debugging`, choose **This Firefox**, and load that package's `manifest.json`. Safari: open the generated Xcode project and use a local development team. The GitHub app archive is not Developer ID signed or notarized.

## Rollback and rebuild

Disable or remove the local extension, then install the last known-good CI artifact. To rebuild, check out the desired commit, run the commands above, and compare the generated manifest and archive names before loading. Clearing extension data or uninstalling resets the PIN; there is no PIN recovery.

## Enforcement boundary

Bloktica redirects network navigations before the protected page opens. Its runtime guard also redirects observed client-only URL changes, and **Lock all tabs** immediately redirects open protected tabs. Enterprise force-install policy is required when standard users must not disable or remove the extension. The device administrator can still change that policy. See [managed deployment](./managed-deployment.md). CI package validation is not interactive QA for Firefox, Safari, or every Chromium derivative.
