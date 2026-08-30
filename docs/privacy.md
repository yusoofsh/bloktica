# Permissions and privacy

Bloktica is local-only. It does not collect, transmit, sell, or synchronize browsing history, URLs, PINs, or analytics. The PIN is never stored; only a salted PBKDF2-SHA-256 verifier is stored in extension storage. A bounded pending destination is kept in extension session storage so the lock screen can return the current tab after unlock.

The extension declares `storage`, `scripting`, `webNavigation`, and `declarativeNetRequestWithHostAccess`. It requests only the configured exact HTTP and HTTPS hostname at runtime. The `scripting` permission registers the client-navigation guard only for those two exact origin patterns and removes it when protection is disabled or permission is lost. Bloktica does not permanently request `<all_urls>` host access. The lock page is web-accessible only because the browser requires an extension redirect target.

For Firefox, the manifest declares no data collection: Bloktica does not collect or transmit data. See the [Firefox data-consent documentation](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
