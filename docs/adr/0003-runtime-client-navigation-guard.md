# ADR 0003: Add a runtime client-navigation guard

- Status: Accepted
- Date: 2026-08-30

## Context

The DNR rule in ADR 0001 redirects main-frame network requests before protected content opens. An already-loaded single-page application can change its URL with the History API or a fragment without a main-frame request. After **Lock all tabs**, that route change must return the locked tab to the extension lock screen.

Declaring a static `<all_urls>` content script would broaden install-time host access. Safari 16.4 does not provide every `webNavigation` history event available in Chromium and Firefox.

## Decision

Build an isolated WXT content script without manifest registration. After the controller verifies the optional permission, the background registers the script at runtime for only the configured hostname's HTTP and HTTPS origins. Changing the hostname updates that registration, while disabling protection or losing permission removes it. The production manifest keeps no permanent host access.

The guard reports its initial URL and WXT `wxt:locationchange` events. WXT uses the Navigation API where available and a bounded polling fallback elsewhere. Supporting browsers also feed History API, fragment, and tab URL events directly from browser APIs.

The background accepts a guard report only from the extension ID, top-level frame, sender tab, and configured exact hostname. It stores the same bounded nonce context used for network navigation, then sends the tab to the extension lock screen. An unlocked tab remains allowed. **Lock all tabs** queries the configured host and redirects every open protected tab immediately.

## Consequences

- Direct main-frame requests keep the DNR before-page-open guarantee.
- Observed client-only URL changes use the same PIN, cooldown, nonce, and tab-isolation rules.
- The runtime script registration contains only the configured host's exact HTTP and HTTPS patterns.
- A device administrator remains able to change browser policy or remove extension data. Enterprise force-install policy can prevent standard users from disabling or removing Bloktica.

## Sources

- https://wxt.dev/api/reference/wxt/utils/content-script-context/classes/contentscriptcontext
- https://developer.chrome.com/docs/extensions/reference/api/scripting
- https://developer.chrome.com/docs/extensions/reference/api/webNavigation#event-onHistoryStateUpdated
- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webNavigation/onHistoryStateUpdated
- https://github.com/w3c/webextensions/issues/356
