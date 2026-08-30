# Permissions and privacy

Bloktica is local-only. It does not collect, transmit, sell, or synchronize browsing history, URLs, PINs, or analytics. The PIN is never stored; only a salted PBKDF2-SHA-256 verifier is stored in extension storage. A bounded pending destination is kept in extension session storage so the lock screen can return the current tab after unlock.

The extension declares `storage`, `webNavigation`, and `declarativeNetRequestWithHostAccess`. It requests only the configured exact HTTP and HTTPS hostname at runtime. It does not permanently request `<all_urls>` host access. The lock page is web-accessible only because the browser requires an extension redirect target.

For Firefox, the manifest declares no data collection: Bloktica does not collect or transmit data. See the [Firefox data-consent documentation](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
