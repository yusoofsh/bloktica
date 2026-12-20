# Release, signing, and rollback runbook

Bloktica uses two kinds of trust. GitHub release integrity comes from keyless Sigstore signatures created in CI. Browser-trusted installation comes from Microsoft Edge Add-ons or Firefox AMO after store review. A Sigstore bundle proves which GitHub workflow produced a file; it does not replace a browser vendor's signature.

## Release assets and trust

Every `vX.Y.Z` draft contains exactly these payloads and one `<payload>.sigstore.json` bundle for each:

| Payload                         | CI integrity       | Browser trust                                                                    |
| ------------------------------- | ------------------ | -------------------------------------------------------------------------------- |
| `bloktica-X.Y.Z-chrome.zip`     | Sigstore + SHA-256 | Local/unpacked package; Chrome Web Store is skipped because registration is paid |
| `bloktica-X.Y.Z-edge.zip`       | Sigstore + SHA-256 | Microsoft signs the store-distributed package after Edge Add-ons review          |
| `bloktica-X.Y.Z-firefox.zip`    | Sigstore + SHA-256 | Mozilla signs the store-distributed package after AMO review                     |
| `bloktica-X.Y.Z-safari.zip`     | Sigstore + SHA-256 | Local Safari conversion only                                                     |
| `bloktica-X.Y.Z-safari-app.zip` | Sigstore + SHA-256 | Not Developer ID signed or notarized because Apple membership is paid            |
| `bloktica-X.Y.Z-sources.zip`    | Sigstore + SHA-256 | Source-review archive for AMO                                                    |
| `SHA256SUMS.txt`                | Sigstore           | Covers all six archives                                                          |
| `RELEASE-PROVENANCE.json`       | Sigstore           | Binds the release tag and workflow identity to the immutable source commit       |

Sigstore keyless signing publishes the repository/workflow identity and artifact digest to the public Rekor transparency log. No long-lived signing key is stored in GitHub.

## One-time publisher setup

The no-paid setup needs human-owned accounts and existing first listings. Edge is documented as free; Mozilla's signing documentation does not identify a publisher fee, so stop if Mozilla presents a payment prompt:

1. Provide public HTTPS privacy-policy and support URLs. This private repository is not a public listing URL.
2. Register the correct personal or organization account in Microsoft Partner Center, accept the agreements yourself, and manually submit the first Edge ZIP. Microsoft documents registration and submission as free. Stop if any payment prompt appears.
3. Enable the Edge Publish API and collect its product ID, client ID, and API key.
4. Sign in to AMO, accept Mozilla's terms yourself, and manually submit the first Firefox ZIP as a listed add-on. Stop if any payment prompt appears.
5. Create AMO API credentials and retain the stable extension ID (`@bloktica.yusoofsh`).
6. Run `mise exec -- bun run release:setup`. The wizard hides secret input, writes values directly to GitHub, and verifies names only.

Required GitHub repository secrets:

- `EDGE_API_KEY`
- `FIREFOX_JWT_ISSUER`
- `FIREFOX_JWT_SECRET`

Required GitHub repository variables:

- `EDGE_CLIENT_ID`
- `EDGE_PRODUCT_ID`
- `FIREFOX_EXTENSION_ID`
- `FIREFOX_CHANNEL` with the exact value `listed`

The public privacy-policy and support URLs are manual store-listing inputs. They are not CI credentials and are not stored as GitHub variables.

GitHub Free cannot use environment secrets for this private repository. The workflows therefore reference repository secrets only in the manually dispatched Edge or Firefox submission step; build, signing, verification, and GitHub publication jobs do not receive them.

## Build and stage a signed draft

Before tagging, run the cheap local gate:

```sh
mise install
mise exec -- bun install --frozen-lockfile --ignore-scripts
mise exec -- bun run postinstall
mise exec -- bun run check
```

After `package.json` and the changelog contain `X.Y.Z`, push the exact `vX.Y.Z` tag. The `Release` workflow:

1. rejects a tag that does not exactly match `package.json`;
2. builds and verifies Chrome, Edge, Firefox, Safari, and the Safari app;
3. accepts only the six expected archive names;
4. generates `SHA256SUMS.txt`;
5. writes signed provenance for the immutable source commit, then keyless-signs all eight payloads and immediately verifies the exact workflow/tag/commit identity;
6. downloads and verifies the signed candidate again; and
7. creates a draft GitHub release.

The tag is the publication trigger for a draft and therefore needs separate approval before it is pushed.

## Verify a downloaded draft

Download every asset into one directory. For `v0.2.1` in this repository, run:

```sh
mise install
commit_sha="$(git rev-list -n 1 v0.2.1)"
mise exec -- bash scripts/release-assets.sh \
  verify ./release-assets v0.2.1 0.2.1 \
  https://github.com/yusoofsh/bloktica/.github/workflows/release.yml@refs/tags/v0.2.1 \
  "$commit_sha"
```

Verification fails on a missing or extra file, an altered checksum, a missing bundle, the wrong OIDC issuer, or any repository/workflow/tag identity mismatch.

## Store submission

While the GitHub release is still a draft, run `Publish browser stores` manually from `main` with the signed tag. Keep `dry_run=true` first; this authenticates and validates without uploading. For a later version update, rerun with the intended target and `dry_run=false`, and enter the exact confirmation `SUBMIT vX.Y.Z`, to submit it for review. The first Edge and Firefox listings are one-time manual submissions and should not be resubmitted at the same version through the update workflow.

Store submission is not immediate publication. Microsoft and Mozilla control review, signing, rollout, rejection, and rollback in their stores. WXT automates the update submission only.

## Publish the GitHub release

Run `Publish GitHub release` from `main` with the exact tag. A run with `publish=false` performs the full verification and leaves the draft unchanged. Set `publish=true` only after reviewing the assets and store state. The workflow reverifies all checksums and Sigstore identities before changing the release from draft to published.

## Install

Chrome, Edge, Brave, Vivaldi, and Opera can load their matching unpacked build in Developer mode. Firefox can temporarily load the generated `manifest.json` from `about:debugging`. Safari development installation uses the generated Xcode project and a local development team. Normal end-user Edge and Firefox installation should use the vendor store after approval.

## Rollback and rebuild

For GitHub, leave a failed draft unpublished. If an already published version is bad, preserve its evidence, mark it clearly in the release notes, fix forward with a new version, and use vendor rollback controls for store packages. Do not overwrite an already reviewed binary under the same version.

To rebuild, check out the exact tag, run the build commands above plus `mise exec -- bun run build:all`, `verify:all`, and `zip:all`, then compare archive names and checksums. On macOS, `mise exec -- bun run package:safari` also builds the local Safari app.

## Enforcement boundary

Bloktica redirects main-frame network navigations and observed client-only URL changes while active. **Lock all tabs** immediately redirects open protected tabs. Managed enterprise force-install policy is required when standard users must not disable or remove the extension; the device administrator remains the trust boundary. See [managed deployment](./managed-deployment.md). Signing proves origin and integrity, not administrator-grade tamper prevention.
