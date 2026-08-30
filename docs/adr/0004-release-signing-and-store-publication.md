# ADR 0004: Keyless-sign every release payload and separate browser-store trust

- Status: Accepted
- Date: 2026-08-30

## Context

Bloktica publishes browser archives from a private repository on GitHub Free. Every GitHub release payload needs tamper-evident CI provenance, while browser-trusted installation still depends on each vendor's signing system. The selected release path must remain free: Microsoft Edge Add-ons is free, no publisher fee was found in Mozilla's official signing guidance, Chrome Web Store registration has a one-time fee, and Apple Developer ID/notarization requires Apple Developer Program membership. Any Mozilla payment prompt is a stop condition.

GitHub artifact attestations are not available for private repositories on GitHub Free. Protected GitHub environments and environment secrets are also unavailable for this repository and plan.

## Decision

A strict `vX.Y.Z` tag that matches `package.json` and points to `main` triggers `.github/workflows/release.yml`. CI builds exactly six archives: Chrome, Edge, Firefox, Safari, the Safari app, and source code. It creates `SHA256SUMS.txt` and `RELEASE-PROVENANCE.json`, keyless-signs all eight payloads with Cosign, records each signature and transparency-log proof in a `.sigstore.json` bundle, and immediately verifies the exact GitHub repository, workflow, tag, and immutable commit. A separate job reverifies the downloaded candidate before creating a draft GitHub release.

Publication remains an explicit manual action. `.github/workflows/publish-release.yml` downloads the draft, rejects unexpected or missing files, verifies every checksum and Sigstore identity again, and publishes only when the operator sets `publish=true` from `main`.

Browser-store submission is separate. `.github/workflows/publish-stores.yml` is manually dispatched from `main`, defaults to authentication-only dry-run, reverifies the signed GitHub release, and fails if any required setting is absent. It supports updates to an existing Microsoft Edge Add-ons product and Firefox AMO listing. The first store listings and all legal agreements remain human steps. Because protected environments are unavailable on the current GitHub plan, store credentials use repository secrets and are injected only into the selected store-submission steps.

Chrome Web Store and Apple Developer ID/notarization are excluded while the release path is free-only. Their GitHub archives still receive Sigstore integrity signatures, but those signatures are not Chrome Web Store, Apple Developer ID, or notarization trust.

## Consequences

- Every GitHub release payload has a CI identity, signature, and public Rekor transparency proof; every archive is also covered by `SHA256SUMS.txt`.
- The release workflow cannot silently publish: tag pushes create a draft, and a separate manual dispatch performs final publication.
- Edge and Firefox become browser-trusted only after their stores accept and sign the submitted package. Their one-time first submissions cannot use the update workflow.
- The GitHub Chrome ZIP is a developer/local package, not a Chrome Web Store-signed CRX.
- The GitHub Safari app remains locally compiled without Developer ID signing or notarization.
- Repository administrators remain the GitHub trust boundary. Moving to GitHub Pro or making the repository public would allow protected environment gates to replace repository-scoped publisher secrets.

## Sources

- https://docs.sigstore.dev/cosign/signing/signing_with_blobs/
- https://docs.sigstore.dev/quickstart/quickstart-ci/
- https://docs.github.com/actions/deployment/targeting-different-environments/using-environments-for-deployment
- https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations
- https://wxt.dev/guide/essentials/publishing.html
- https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account
- https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api
- https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/
- https://developer.chrome.com/docs/webstore/register
- https://developer.apple.com/support/compare-memberships/
