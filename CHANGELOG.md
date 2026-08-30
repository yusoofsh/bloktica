# Changelog

## 0.2.1 - 2026-08-30

- Build the six Chrome, Edge, Firefox, Safari, Safari app, and source archives from an exact version tag.
- Create a SHA-256 manifest and keyless Sigstore bundle for every GitHub release payload, then verify every identity before staging a draft release.
- Add separately dispatched, fail-closed GitHub release publication and Edge/Firefox store-update workflows.
- Add a no-echo setup wizard for Edge and Firefox publisher credentials on the no-paid release path.

## 0.2.0 - 2026-08-30

- Detect and lock History API, fragment, and other observed client-only URL changes on the protected website.
- Redirect open protected tabs immediately when the user selects **Lock all tabs**.
- Generate the Safari app as `bloktica-0.2.0-safari-app.zip` and show its CI job as `Build Safari`.
- Document managed browser policy as the supported way to prevent standard users from disabling or removing Bloktica.

## 0.1.0 - 2026-08-30

- Protect one exact hostname with a local numeric PIN.
- Build labelled Chrome, Edge, Firefox, and Safari MV3 packages.
- Add reproducible CI quality, manifest verification, Firefox lint, archives, and Safari Xcode conversion with unsigned compilation.
- Document minimum browser versions, privacy, installation, limitations, rollback, and rebuild procedures.
