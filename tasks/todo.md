# Tasks

- [x] Project foundation
  - Acceptance: Bun installs one lockfile without dependency scripts; WXT prepares and StyleX integrates once.
  - Verify: `bun install --ignore-scripts`, `bun run postinstall`, `bun run compile`.
- [x] Domain and Chrome rule modules
  - Acceptance: all four approved public seams have red-then-green tests.
  - Verify: `bun run test`.
- [x] Background policy
  - Acceptance: the background owns every PIN, cooldown, pending-navigation, and unlock decision.
  - Verify: focused protocol integration tests.
- [x] Popup and lock screen
  - Acceptance: initial setup, protected settings, cooldown, and current-tab unlock work with keyboard-accessible forms.
  - Verify: UI tests and browser QA.
- [ ] Delivery
  - Acceptance: full gate passes, generated manifest is least-privilege, review is clean, and the remote branch is green.
  - Verify: `bun run check`, CI, clean Git status, and remote branch SHA parity.
