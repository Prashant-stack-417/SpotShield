# REQUIREMENTS.md

## Project Scope

SpotShield Web v1.0 — Android app running Spotify Web Player with Spicetify extension support.

---

## Functional Requirements

### FR-1: Spotify Web Player Embedding
- **FR-1.1** Load `https://open.spotify.com/` in Android System WebView (API 28+)
- **FR-1.2** Handle OAuth popup flow via `accounts.spotify.com` (Google sign-in blocked by WebView policy)
- **FR-1.3** Persist cookies/session via `CookieManager` across app restarts
- **FR-1.4** Support Widevine DRM for premium streaming

### FR-2: Mobile-Responsive UI Adaptation
- **FR-2.1** Inject mobile CSS (`__spotshieldMobileCss`) to adapt desktop web to phone viewports
- **FR-2.2** Bottom navigation bar (Home, Search, Library, Settings)
- **FR-2.3** Library tab with Liked Songs hub
- **FR-2.4** Single-column tracklists with ≥48dp touch targets for row menus
- **FR-2.5** Mini-player pinned above bottom nav with playback controls
- **FR-2.6** Queue bottom sheet with current track pinned
- **FR-2.7** Now Playing overlay with swipe gestures (skip, dismiss)

### FR-3: Spicetify Extension Runtime
- **FR-3.1** Provide web-compatible Spicetify APIs: `Player`, `Platform`, `React`, `ReactDOM`, `Menu`, `ContextMenu`, `PopupModal`, `LocalStorage`, `showNotification`, `CosmosAsync`, `Topbar`, `Playbar`, `Keyboard`, `Mousetrap`, `URI`
- **FR-3.2** Load third-party JS extensions out-of-page in `ExtensionSandboxHost` (separate WebView)
- **FR-3.3** RPC communication via `WebMessageChannel` between sandbox and player WebView
- **FR-3.4** Explicit user consent per extension (enable/disable toggle)
- **FR-3.5** Static risk scanning (`ExtensionRiskScanner`) before load
- **FR-3.6** Safe Mode bypass (load only core, no third-party extensions)
- **FR-3.7** Security isolation: block cookies, auth tokens, `AuthorizationAPI`, `Session`, `/v1/me`, native Android bridges

### FR-4: Theming System
- **FR-4.1** 5 built-in color presets: SpotShield Green, AMOLED Obsidian, Nord Frost, Melo Monochrome, Midnight Violet
- **FR-4.2** Live `--spice-*` CSS variable recoloring without reload
- **FR-4.3** Custom `color.ini` import (Spicetify format)
- **FR-4.4** Custom CSS snippets injection
- **FR-4.5** `SpectraClassMatch` runtime selector translation via `css-map.json`

### FR-5: Playback Control & Auditing
- **FR-5.1** Foreground `PlaybackService` with `mediaPlayback` type
- **FR-5.2** `MediaSession` for lock-screen and Bluetooth AVRCP controls
- **FR-5.3** `ACTION_AUDIO_BECOMING_NOISY` auto-pause on headphone disconnect
- **FR-5.4** `AudioDeviceCallback` headphone reconnect resume
- **FR-5.5** Battery optimization shortcut in App Info
- **FR-5.6** Read real `PlayerAPI` `restrictions` (honest Free-tier toggle state)
- **FR-5.7** `ShuffleOrderVerifier`: audit played track order vs playlist sequence
- **FR-5.8** `RepeatController`: report shuffle/Smart Shuffle/repeat restrictions
- **FR-5.9** `QueueInspector`: read-only live queue inspection

### FR-6: WebView Bridge Reliability
- **FR-6.1** `WebMessageChannel` handshake with acknowledgment (handshakeAck)
- **FR-6.2** Native retry logic: 3s timeout, 3 retries
- **FR-6.3** Re-handshake on page navigation (`onPageStarted`/`onPageCommitVisible`/`onPageFinished`)
- **FR-6.4** Periodic bridge health check (JS: 5s, Native: 10s)
- **FR-6.5** Pending message queue (max 24) flushed after handshake

### FR-7: Dashboard UI
- **FR-7.1** Local WebView dashboard at `appassets.androidplatform.net`
- **FR-7.2** Sections: Themes, Colors, Plugins, Snippets, CSS, Library, Settings
- **FR-7.3** Theme/color preview and selection
- **FR-7.4** Extension management (enable/disable, configure)
- **FR-7.5** CSS/snippet editor with syntax highlighting
- **FR-7.6** Settings: user agent mode, safe mode, upgrade banner toggle

---

## Non-Functional Requirements

### NFR-1: Security
- **NFR-1.1** No `addJavascriptInterface` on `open.spotify.com` (use `WebMessageChannel` only)
- **NFR-1.2** Extension sandbox blocks all auth-related APIs and native bridges
- **NFR-1.3** `BridgeSecurityPolicy` allowlist for player bridge message types
- **NFR-1.4** `ExtensionRiskScanner` static analysis before extension load

### NFR-2: Performance
- **NFR-2.1** App cold start < 3s to interactive WebView
- **NFR-2.2** Extension sandbox spawn < 500ms
- **NFR-2.3** Bridge message latency < 50ms round-trip
- **NFR-2.4** UI 60fps on mid-range devices (OnePlus 11 class)

### NFR-3: Reliability
- **NFR-3.1** Bridge handshake success rate > 99% on stable page load
- **NFR-3.2** Auto-recovery from WebView renderer crash (`onRenderProcessGone`)
- **NFR-3.3** Graceful degradation if WebMessageChannel unavailable (API < 28)

### NFR-4: Maintainability
- **NFR-4.1** Zero-dependency JS bundler (`scripts/build-bundle.mjs`)
- **NFR-4.2** Static security scan (`scripts/security-scan.mjs`) in CI
- **NFR-4.3** Node.js unit tests for core compat layer

---

## Acceptance Criteria

| ID | Criterion |
|---|---|
| AC-1 | App launches, loads Spotify Web Player, user can sign in and play music |
| AC-2 | Bottom nav, Library tab, tracklist menus, mini-player, queue/now-playing sheets all functional |
| AC-3 | Built-in themes apply instantly; custom color.ini/CSS works |
| AC-4 | Third-party extension loads in sandbox, can call Spicetify APIs, UI modifications visible |
| AC-5 | MediaSession controls work on lock screen and Bluetooth |
| AC-6 | Shuffle order audit reports mismatches correctly |
| AC-7 | Bridge survives page navigation, reload, and 10min idle |
| AC-8 | CI builds debug APK; security scan passes |

---

## Dependencies

- Android SDK 35, Build Tools 36.0.0
- Kotlin 2.2.10, Gradle 9.9.4, AGP 9.5.3
- Node.js 22+ (build/test only)
- Spotify Developer App (Client ID for OAuth)