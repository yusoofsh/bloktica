# MVP release and rebuild runbook

Bloktica is a private/local MVP. No store publication, signing, release tag, or GitHub Release is part of this workflow.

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

On macOS, also run `mise exec -- bun run package:safari`. This command converts the package and compiles an unsigned app. CI performs target checks, Firefox `web-ext lint`, and uploads SHA-labelled artifacts.

## Install

Chrome, Edge, Brave, Vivaldi, and Opera: open the browser extensions page, enable Developer mode, and load the matching unpacked directory. Firefox: open `about:debugging`, choose **This Firefox**, and load that package's `manifest.json`. Safari: this workflow stops after Xcode conversion and non-distribution-signed compilation. Local development-team signing and installation are separate user-controlled actions and require explicit authorization.

## Rollback and rebuild

Disable or remove the local extension, then install the last known-good CI artifact. To rebuild, check out the desired commit, run the commands above, and compare the generated manifest and archive names before loading. Clearing extension data or uninstalling resets the PIN; there is no PIN recovery.

## Limitations

This is deliberate friction, not device or parental-control security. A browser administrator can disable/remove it or clear data. Client-only SPA route changes and responses without a new main-frame request are outside the DNR guarantee. CI package validation is not interactive QA for Firefox, Safari, or every Chromium derivative.
