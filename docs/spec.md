# Spec: Bloktica website PIN lock

## Objective

Build a cross-browser Manifest V3 extension for one user. The user configures one exact website hostname and a numeric PIN. Bloktica redirects that website to an extension-owned lock screen before the page opens. A correct PIN unlocks only the current tab until it closes.

The MVP supports Chrome/Edge 102+, Firefox 142+, and Safari 16.4+. Brave, Vivaldi, Opera, and other Chromium browsers consume the Chrome package. Edge has a separately labelled build. CI build and manifest validation covers all targets; interactive QA evidence is currently Chrome-only.

Bloktica is a browser-level access control. Managed browser policy can prevent standard users from disabling or removing it. The device administrator remains the trust boundary and can change that policy.

## Approved behavior

- Protect one exact hostname on HTTP and HTTPS, for every path and port. Reject a configured URL with a non-default explicit port.
- Do not protect subdomains unless that exact subdomain is configured.
- Ask for optional access to only the configured hostname during a user gesture.
- Redirect protected main-frame navigations to the lock screen with a persistent dynamic browser rule.
- Register a top-level runtime content script that runs only on granted hosts and reports initial and client-only URL changes to the background.
- Validate every reported client URL against the top-level extension sender and configured exact hostname before redirecting the tab.
- Preserve a bounded, two-minute pending URL in extension-owned session storage. Bind each lock page to a random navigation nonce and never return the URL to the UI.
- Use a higher-priority tab-scoped session rule after unlock. Remove unlock rules on tab closure, configuration changes, and explicit re-lock.
- Remove the tab unlock when the tab closes. Browser restart locks every tab again.
- Redirect every open protected tab when the user selects **Lock all tabs**.
- Require the current PIN to change the hostname, PIN, or enabled state.
- Store only a schema-validated, versioned PBKDF2-SHA-256 credential with a 128-bit random salt, iteration count, and 256-bit verifier. Accept 6 to 12 ASCII numeric digits.
- Serialize verification in the background. Apply one global persisted 30-second cooldown after five incorrect attempts. Cooldown attempts do not increment the count; expiry or a correct PIN clears the failure state.
- Authenticate settings changes first and issue a one-use, one-minute background authorization token. Request the new exact host permission on the following user gesture, then atomically reconcile configuration and rules before removing obsolete host access.
- If the browser removes the configured host permission, disable protection and remove its redirect rule.
- Offer no PIN recovery path. Clearing extension data or uninstalling the extension resets Bloktica.

## Tech stack

- Bun 1.4.0, selected through `mise.toml`
- WXT 0.21.x with `@wxt-dev/module-react`
- TypeScript 5.9.x and React 19.2.x
- StyleX with the official `@stylexjs/unplugin` Vite integration
- Vitest with WXT's test plugin and fake browser where browser behavior is required
- WebExtensions Manifest V3 APIs: optional host permissions, scripting, storage, tabs, webNavigation, and declarativeNetRequest

## Commands

- Install without dependency lifecycle scripts: `bun install --ignore-scripts`
- Prepare generated WXT types: `bun run postinstall`
- Develop: `bun run dev`
- Type-check: `bun run compile`
- Test: `bun run test`
- Build: `bun run build`
- Full local gate: `bun run check`
- Package: `bun run zip`
- All builds: `bun run build:all`, `bun run verify:all`, and `bun run zip:all`
- Firefox lint: `bun run lint:firefox`
- Safari conversion: `bun run package:safari` on macOS

## Project structure

- `entrypoints/background.ts`: owns configuration, PIN decisions, pending navigations, and browser rules
- `entrypoints/popup/`: setup and protected-settings React application
- `entrypoints/lock/`: extension-owned PIN lock screen React application
- `entrypoints/spa-guard.content.ts`: least-privilege runtime observer for client-only URL changes
- `src/domain/`: protected-website and PIN policy modules
- `src/browser/`: browser rule and message modules
- `entrypoints/background.ts`: typed `storage.local` and `storage.session` adapters for controller-owned state
- `src/ui/`: shared accessible React UI and StyleX tokens
- `tests/`: public-seam unit, integration, and UI tests
- `docs/`: approved behavior, decisions, and source links

## Code style

Use explicit result objects for expected failures and exhaustive message handling.

```ts
const website = parseProtectedWebsite(input);
if (!website.ok) return website;
return { ok: true, value: website.value };
```

Keep rule, storage, navigation, and authorization side effects behind the background message protocol. The popup directly requests or removes only the parsed exact host origins because compatible browsers require optional-permission requests to stay within the user's click activation; every configuration change still goes through the background controller.

The lock page is an unavoidable static web-accessible resource because supported browsers require this for an extension-path DNR redirect. It contains no configuration or pending URL. The background returns only the configured hostname, cooldown state, and a random nonce after it verifies the sender is the current extension lock page in the top-level frame.

## Testing strategy

The approved public seams are:

1. `parseProtectedWebsite`: normalize valid user input and reject unsafe or unsupported input.
2. PIN module: create a credential, verify correct and incorrect PINs, and enforce the cooldown state transition.
3. Browser rule module: build the exact-host redirect rule and tab-scoped allow rule.
4. Background message protocol: configure protection, authorize changes, unlock a tab, re-lock tabs, validate client navigation, and return typed failures.

UI tests exercise setup and unlock forms through visible labels, messages, and keyboard-accessible controls. Build verification inspects each generated target manifest and its emitted StyleX CSS.

## Boundaries

- Always: validate external input, keep PIN derivation in extension code, request the narrowest host access, escape React text, and run the full local gate before commits.
- Ask first: add another protected website, add PIN recovery, publish a store release, sign a distribution build, or change the approved GitHub visibility.
- Never: store or log the PIN, expose an unlock decision to page JavaScript, declare permanent `<all_urls>` host access, or claim this prevents browser-administrator bypass.
- Never: accept a destination URL or tab ID from a UI message. The runtime guard may report its bounded current URL, but the background must derive the tab from the top-level sender and independently validate the exact protected hostname.

## Success criteria

- A first-time user can enter a website and PIN, grant the exact host permission, and enable protection.
- Direct entry, reload, browser history navigation that performs a main-frame request, and a new tab redirect to the lock screen while locked.
- An incorrect PIN stays locked and five failures start a visible cooldown.
- A correct PIN returns the current tab to its original URL, while other tabs remain locked.
- Closing the unlocked tab or restarting the browser removes its unlock.
- Settings changes require the current PIN and leave no obsolete host permission after success.
- Type-checks, tests, all target builds, generated-manifest assertions, Firefox lint, Safari local-development app packaging, and documented Chrome QA pass.
- The feature is committed and pushed to the approved private `yusoofsh/bloktica` branch with a clean worktree.

- Observed client-only URL changes redirect through the same nonce-bound lock flow. Only DNR main-frame redirects carry the before-page-open network guarantee.

## Official sources

- WXT installation: https://wxt.dev/guide/installation
- WXT entrypoints: https://wxt.dev/guide/essentials/entrypoints
- WXT manifest configuration: https://wxt.dev/guide/essentials/config/manifest
- WXT browser targets: https://wxt.dev/guide/essentials/target-different-browsers
- WXT storage: https://wxt.dev/storage
- WXT unit testing: https://wxt.dev/guide/essentials/unit-testing
- StyleX Vite integration: https://stylexjs.com/docs/learn/installation/vite
- Chrome optional permissions: https://developer.chrome.com/docs/extensions/reference/api/permissions
- Chrome declarativeNetRequest: https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest
- Chrome runtime MessageSender: https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender
- Chrome web-accessible resources: https://developer.chrome.com/docs/extensions/reference/manifest/web-accessible-resources
- Chrome scripting: https://developer.chrome.com/docs/extensions/reference/api/scripting
- Chrome History API navigation events: https://developer.chrome.com/docs/extensions/reference/api/webNavigation#event-onHistoryStateUpdated
- WXT content-script location changes: https://wxt.dev/api/reference/wxt/utils/content-script-context/classes/contentscriptcontext
- Firefox declarativeNetRequest: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/declarativeNetRequest
- Firefox manifest settings: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings
- Firefox built-in data consent: https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/
- Safari declarativeNetRequest: https://developer.apple.com/documentation/safariservices/blocking-content-with-your-safari-web-extension
- Chrome managed extension policy: https://chromeenterprise.google/policies/extension-settings/
- Edge managed extension policy: https://learn.microsoft.com/en-us/deployedge/microsoft-edge-manage-extensions-policies
- Firefox managed extension policy: https://firefox-admin-docs.mozilla.org/reference/policies/extensionsettings/
- Web Crypto PBKDF2: https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveBits
