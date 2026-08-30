# Managed browser deployment

Personal installations let the browser-profile owner remove Bloktica or reset its extension data. Use enterprise browser policy when standard users must not disable or remove it.

## Required release setup

A managed deployment needs a stable extension ID and an approved update source. Publish the browser-specific package through its store or an enterprise-controlled update service before applying force-install policy. The local ZIP files in GitHub Releases are development packages, not policy deployment endpoints.

## Browser policies

- Chrome: configure `ExtensionSettings` or `ExtensionInstallForcelist` with `force_installed`. Chrome then installs the extension silently and standard users cannot disable or remove it.
- Edge: configure `ExtensionInstallForcelist`. Microsoft documents that a force-installed extension cannot be disabled or removed by the standard user.
- Firefox: configure `ExtensionSettings` with `installation_mode: force_installed`. Firefox installs the extension and prevents standard-user removal.

The device administrator is the trust root. An administrator can remove or change these policies, so extension code cannot make itself administrator-proof.

## Official policy references

- Chrome: https://chromeenterprise.google/policies/extension-settings/
- Chrome force-install list: https://chromeenterprise.google/policies/extension-install-forcelist/
- Microsoft Edge: https://learn.microsoft.com/en-us/deployedge/microsoft-edge-manage-extensions-policies
- Firefox: https://firefox-admin-docs.mozilla.org/reference/policies/extensionsettings/
