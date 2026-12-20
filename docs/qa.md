# Chrome v0.1.0 QA evidence

- Date: 2026-08-30
- Browser: Google Chrome 151.0.7922.174
- Target: isolated temporary profile and local Bun HTTP server

The production `.output/chrome-mv3` manifest was first verified unchanged. For deterministic navigation QA without a native permission prompt, a temporary copy received only the exact `http://example.test/*` and `https://example.test/*` host permissions. The production source and artifact retained optional runtime host permissions only.

## Verified flows

- Initial popup setup normalized `example.test`, derived the PIN credential, and installed one exact-host dynamic redirect rule.
- Navigating directly to `http://example.test:8777/deep/path?qa=1` reached the extension lock page before target content rendered.
- The lock page displayed only the verified hostname; its pending record contained one tab and a bounded nonce.
- An incorrect PIN stayed locked and persisted the attempt count.
- Five incorrect attempts disabled submission and displayed the 30-second cooldown; the form re-enabled after expiry.
- A correct PIN returned the tab to the complete original path and query.
- Further protected navigations in that tab stayed allowed through one tab-scoped session rule.
- A separately created Chrome tab redirected to the lock page, proving tab isolation.
- **Lock all tabs** removed the session rule; the previously unlocked tab redirected on its next protected navigation.
- After an isolated browser restart, local configuration and the dynamic redirect rule remained, while session storage and allow rules were empty; a new protected navigation was locked.

The temporary Chrome profiles, temporary extension copy, and local server were stopped and moved to Trash after verification. The browser recording was retained outside the repository for local review.

## v0.2.0 automated route coverage

Controller regression tests verify that a locked top-level client route creates a bounded nonce context and redirects to the lock page. They also verify that an unlocked tab remains open, framed or mismatched senders are rejected, failed redirects remove pending context, and **Lock all tabs** immediately redirects open protected tabs. Build verification requires the runtime guard in every browser package without permanent host access. Interactive v0.2.0 browser QA remains separate evidence.

## Browser matrix

| Target                                | Minimum                   | Package validation                                                                                         | Interactive QA |
| ------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------- |
| Chrome                                | 102                       | MV3 build, manifest, archive                                                                               | Verified above |
| Edge                                  | 102                       | MV3 build, manifest, archive                                                                               | Not claimed    |
| Firefox                               | 142                       | MV3 build, manifest, archive, `web-ext lint`                                                               | Not claimed    |
| Safari                                | 16.4                      | MV3 build, manifest, runtime guard, archive, Xcode conversion and local-development app packaging on macOS | Not claimed    |
| Brave, Vivaldi, Opera, other Chromium | Current supported release | Use verified Chrome MV3 package                                                                            | Not claimed    |
