# ADR 0001: Use Chrome MV3 navigation rules for locking

- Status: Accepted; extended by ADR 0003
- Date: 2026-08-30

## Context

Bloktica must stop a protected main-frame network navigation before the destination page opens, preserve the original URL without exposing it to page code, and unlock only the requesting tab. The first release targets Chrome and Chromium Manifest V3.

A content-script overlay would run after at least part of the destination page loads and would give page JavaScript an opportunity to observe or remove the UI. A blocking `webRequest` implementation is not available to ordinary Manifest V3 extensions.

## Decision

Use one persistent `declarativeNetRequest` dynamic redirect rule for the configured exact hostname. The rule redirects HTTP and HTTPS main-frame requests to the web-accessible extension path `/lock.html`.

Capture the source navigation through `webNavigation.onBeforeNavigate` and keep its bounded URL, tab ID, random nonce, and two-minute expiry in `storage.session`. The lock page receives only the hostname, nonce, cooldown, and remaining-attempt data after the background verifies the exact extension sender URL, requires top-level frame ID `0`, and derives the tab ID from `MessageSender`.

After a correct PIN, install a higher-priority session `allow` rule restricted to that tab and navigate the tab to the background-owned pending URL. Persist unlocked tab IDs in `storage.session` so a suspended MV3 service worker can rebuild session rules. Browser restart clears both Chrome session rules and extension session storage.

Request the exact HTTP and HTTPS host origins from the popup during a user gesture. Do not declare permanent host access in the production manifest.

## Consequences

- Protected network navigations are redirected before destination content opens.
- An unlock applies only to one tab and can be revoked without changing the global redirect rule.
- `/lock.html` must be web-accessible, so it renders no protected data until background sender verification succeeds.
- Dynamic rules survive browser restarts; session allow rules do not.
- ADR 0003 adds a runtime guard for observed client-only URL changes. DNR remains the only before-page-open network guarantee.
- Firefox support requires a separate design and product decision.

## Rejected alternatives

- Content-script overlay: too late and controllable by the destination page.
- Query-string destination on the lock URL: leaks browsing data and lets the UI supply an untrusted redirect target.
- Global timed unlock: violates current-tab isolation.
- Permanent `<all_urls>` access: broader than the single configured hostname requires.
