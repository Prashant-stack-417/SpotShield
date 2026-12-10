# Security Policy

## Threat Model & Boundaries

SpotShield Web isolates untrusted web content, third-party JavaScript extensions, and native settings into three separate origin/process boundaries:

1. **Player WebView (`https://open.spotify.com/`)**:
   - Hosts the official Spotify Web Player with persistent login cookies confined strictly to Android WebView cookie storage.
   - Grants `RESOURCE_PROTECTED_MEDIA_ID` (Widevine DRM) **only** to `spotify.com` and subdomains (`WebViewPolicy.isDrmOriginAllowed`).
   - Enforces `MIXED_CONTENT_NEVER_ALLOW`, disables file/content URI access (`allowFileAccess = false`, `allowContentAccess = false`), and blocks non-HTTPS schemes (`spotify:`, `intent:`).
   - Exposes **zero** `addJavascriptInterface` globals on `window`. Native communication uses an API 28+ `WebView.createWebMessageChannel()` (`MessagePort`) scoped to `https://open.spotify.com` and validated strictly by `BridgeSecurityPolicy.isAllowedPlayerMessageType`.
   - `window.Spicetify.Platform` omits `AuthorizationAPI`, `Session`, and raw platform getters so tokens remain unreachable.
2. **Isolated Extension Sandbox WebView (`https://appassets.androidplatform.net/ui/ext-sandbox.html`)**:
   - Consented third-party extensions execute inside `ExtensionSandboxHost`, completely outside `open.spotify.com`'s page context.
   - Zero `addJavascriptInterface` globals, third-party cookies disabled (`setAcceptThirdPartyCookies(false)`), navigation blocked (`shouldOverrideUrlLoading = true`), and strict CSP (`default-src 'none'; script-src 'self' 'unsafe-eval'`) with external scripts only (`no inline <script>`).
   - `document.cookie`, `eval`, `Function`, `SpotShieldAndroid`, `AuthorizationAPI`, `Session`, and `sp://oauth` / `/v1/me` endpoints are blocked inside both the JS sandbox realm and Kotlin-side `BridgeSecurityPolicy.isPermittedRpc` validation.
3. **Dashboard WebView (`https://appassets.androidplatform.net/ui/marketplace/index.html`)**:
   - Served exclusively from local APK assets via `shouldInterceptRequest` using `WebViewPolicy.sanitizeAssetPath` to reject path traversal.
   - `SpotShieldNative` storage/settings bridge is exposed **only** inside this local Dashboard origin — never inside `open.spotify.com` or `ext-sandbox.html`.
   - Optional user GitHub tokens and third-party extension code are stripped cleanly before state enters `open.spotify.com`.

## Production Build & Signing Hardening

- Release builds set `isDebuggable = false`, `isMinifyEnabled = true`, and `isShrinkResources = true` in `app/build.gradle.kts`.
- `MainActivity.kt` disables `WebView.setWebContentsDebuggingEnabled(...)` whenever `!BuildConfig.DEBUG`.
- Release signing credentials are supplied strictly via environment variables (`SPOTSHIELD_KEYSTORE_PATH`, `SPOTSHIELD_KEYSTORE_PASSWORD`, `SPOTSHIELD_KEY_ALIAS`, `SPOTSHIELD_KEY_PASSWORD`) or untracked `keystore.properties` (`*.jks`, `*.keystore`, `keystore.properties` excluded in `.gitignore`).

## Reporting a Vulnerability

Please open a private security advisory in GitHub (`Security` -> `Report a vulnerability`) or open an issue without including session cookies, tokens, or personal credentials. Never commit `.jks` keystores, `keystore.properties`, or personal tokens to Git.
