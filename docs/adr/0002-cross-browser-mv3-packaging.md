# ADR 0002: Build labelled MV3 packages for supported browsers

- Status: Accepted
- Date: 2026-08-30

## Context

The MVP should be usable across supported browsers while keeping one source implementation and a reproducible CI contract. WXT selects browser targets, Firefox has dedicated `web-ext lint`, and Safari requires conversion to an Xcode project.

## Decision

Build explicit MV3 targets for Chrome, Edge, Firefox, and Safari with Bun through mise. Verify each generated manifest and archive each package. Convert Safari with `xcrun safari-web-extension-converter` using copied resources and non-interactive flags, then compile the generated macOS app without distribution signing. Package it as `bloktica-<version>-safari-app.zip`. Brave, Vivaldi, Opera, and other Chromium browsers use the verified Chrome package; Edge is separately labelled because it has its own target build.

Minimum versions are Chrome/Edge 102, Firefox 142, and Safari 16.4. CI proves build, manifest, archive, and Firefox lint behavior. Interactive browser QA remains separately documented and is not implied by package validation.

## Consequences

- One versioned MVP can be installed locally on each supported browser.
- Safari installation requires a separate, explicitly authorized development-team signing step. Distribution signing and store publication remain out of scope; GitHub Releases contain the local-development package.
- Browser-specific API differences may require future compatibility work.

## Sources

- https://wxt.dev/guide/essentials/target-different-browsers
- https://extensionworkshop.com/documentation/develop/web-ext-command-reference/
- https://developer.apple.com/documentation/safariservices/blocking-content-with-your-safari-web-extension
