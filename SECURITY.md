# Security Policy

## Threat Model & Boundaries

SpotShield Web embeds two isolated `WebView` instances:

1. **Player WebView (`https://open.spotify.com/`)**:
   - Hosts the official Spotify Web Player with persistent login cookies confined strictly to Android WebView cookie storage.
   - Grants `RESOURCE_PROTECTED_MEDIA_ID` (Widevine DRM) **only** to `spotify.com` and subdomains (`WebViewPolicy.isDrmOriginAllowed`).
   - Enforces `MIXED_CONTENT_NEVER_ALLOW`, disables file/content URI access (`allowFileAccess = false`, `allowContentAccess = false`), and blocks non-HTTPS schemes (`spotify:`, `intent:`).
   - Exposes only an allowlisted message bridge (`SpotShieldAndroid`) validated by `BridgeSecurityPolicy` (`track`, `playbackState`, `adState`, `chrome`, `openDashboard`, `extensionError`, `diagnostics`).
2. **Dashboard WebView (`https://appassets.androidplatform.net/ui/marketplace/index.html`)**:
   - Served exclusively from local APK assets via `shouldInterceptRequest` using `WebViewPolicy.sanitizeAssetPath` to reject path traversal.
   - `SpotShieldNative` storage/settings APIs are exposed **only** inside this local Dashboard origin — never inside `open.spotify.com`.
   - Optional user GitHub tokens are stripped (`githubToken` removed) before application state is serialized into `open.spotify.com`.

## Extension Isolation Controls

- **Explicit User Consent**: Downloaded or pasted third-party JavaScript extensions remain blocked until the user explicitly grants consent.
- **Static Risk Warnings**: `ExtensionRiskScanner` (Kotlin) and `SpotShieldPackage.detectPermissions` (JS) flag `eval`, `new Function`, `document.cookie`, dynamic script injection, global escape attempts, and bridge symbol references before consent.
- **Runtime Token Blocking**: `spicetify-api.js` strips auth request headers cleanly inside an unexposed internal closure and blocks third-party extensions from reading `Spicetify.Platform.AuthorizationAPI`, `Spicetify.Platform.Session`, `sp://oauth`, or raw `accessToken`.
- **Safe Mode**: One-click toggle boots Spotify Web Player with all custom CSS, themes, and JS extensions disabled.

## Reporting a Vulnerability

Please open a private security advisory in GitHub (`Security` -> `Report a vulnerability`) or open an issue without including session cookies, tokens, or personal credentials. Never commit `.jks` keystores, `keystore.properties`, or personal tokens to Git.
