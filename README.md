# SpotShield Web

**SpotShield Web** (`v1.0.0`, package `com.spotshield.app`) is a standalone, non-root Android APK that runs the official Spotify Web Player (`https://open.spotify.com/`) inside an Android System WebView with an isolated Spicetify-compatible customization runtime, mobile-responsive layout adaptation, live capability auditing, and background media playback tuned for **Android**.

> No root access, Shizuku, modified `com.spotify.music` APK, or external app switching is required.

---

## Key Capabilities

- **Official Spotify Web Player & Persistent Login**: Streams directly over HTTPS with `spotify.com`-scoped Widevine DRM, OAuth popup handling (`accounts.spotify.com`), and persistent `CookieManager` storage.
- **Mobile-Responsive Desktop Web UI & Dashboard**:
  - **Player (`MOBILE_VIEW`)**: Adapts Spotify Desktop Web to portrait and landscape phones without shrinking the desktop canvas—bottom navigation bar, dedicated **Library** tab (with Liked Songs hub), single-column tracklists with `>= 48dp` menu actions, mini-player clearance, queue bottom sheet, and **Now Playing** overlay with horizontal swipe track skip and Android Back dismissal.
  - **Dashboard (`appassets.androidplatform.net`)**: Mobile-friendly local WebView UI (`Themes`, `Colors`, `Plugins`, `Snippets`, `CSS`, `Library`, `Settings`).
- **Isolated Spicetify Compatibility Engine**:
  - Provides web-compatible `Spicetify` APIs (`Player`, `Platform`, `React`, `ReactDOM`, `Menu`, `ContextMenu`, `PopupModal`, `LocalStorage`, `showNotification`, `CosmosAsync`, `Topbar`, `Playbar`, `Keyboard`, `Mousetrap`, `URI`).
  - Runs third-party JavaScript extensions out-of-page inside [`ExtensionSandboxHost`](app/src/main/java/com/spotshield/app/ExtensionSandboxHost.kt) over `WebMessageChannel` RPC—requiring explicit user consent, static risk scanning, Safe Mode bypass, and strict isolation blocking cookies, auth tokens, `AuthorizationAPI`, `Session`, `/v1/me`, and native Android bridges.
  - Includes [`SpectraClassMatch`](extension/compatibility/classmatch.js) + runtime `css-map.json` selector translation, live `--spice-*` variable recoloring, 5 offline color presets (**SpotShield Green**, **AMOLED Obsidian**, **Nord Frost**, **Melo Monochrome**, **Midnight Violet**), custom `color.ini` import, and custom CSS/snippets.
- **Honest Playback & Capability Auditing**:
  - Reads Spotify's real `PlayerAPI` `restrictions` instead of simulating unsupported Free-tier toggles (`PlaybackCapabilities`).
  - Audits played track order against playlist sequence (`ShuffleOrderVerifier`), reports shuffle/Smart Shuffle/repeat restrictions cleanly (`RepeatController`), and exposes read-only live queue inspection (`QueueInspector`).
- **Background Playback & OxygenOS Controls**:
  - Runs [`PlaybackService`](app/src/main/java/com/spotshield/app/PlaybackService.kt) as a `mediaPlayback` foreground service exposing lock-screen and Bluetooth AVRCP `MediaSession` controls, `ACTION_AUDIO_BECOMING_NOISY` auto-pause on disconnect, `AudioDeviceCallback` headphone reconnect resume, and an **App Info** battery-optimization shortcut.
  - Visual upgrade-banner hiding CSS remains optional in Settings (`hideUpgradeBanners`); audio ad detection and muting are not included.

---

## Architecture Overview

| Module / Directory | Responsibility |
|---|---|
| `app/` | `MainActivity`, `PlayerHost` (`WebMessagePort` bridge), `ExtensionSandboxHost`, `PlaybackService`, `SpotShieldStore`, generated `assets/` |
| `core/` | Security & policy checks (`BridgeSecurityPolicy`, `ExtensionRiskScanner`, `WebViewPolicy`, `AuthSessionPolicy`, `DiagnosticsModel`) |
| `modules/` | Pure-Kotlin verification (`PlaybackCapabilities`, `ShuffleOrderVerifier`, `RepeatController`, `QueueInspector`) |
| `extension/` | `Spicetify` compat layer, out-of-page sandbox runtime, mobile Web UI adapter, themes, and local Dashboard SPA |
| `scripts/` | Zero-dependency JS bundler & adaptive icon generator (`build-bundle.mjs`) and static security scanner (`security-scan.mjs`) |
| `tests/` | Node.js unit/compatibility test suite (`tests/js/*.test.mjs`) |
| `.github/workflows/` | GitHub Actions CI & APK builds (`ci.yml`, `build.yml`) using Gradle `9.9.4`, AGP `9.5.3`, Kotlin `2.2.10`, Build Tools `36.0.0` |

---

## Documentation

- [Installation & Build Guide (Windows + Android)](docs/INSTALL_AND_BUILD.md)
- [Architecture Details](docs/ARCHITECTURE.md)
- [Feature Compatibility & Limitations](docs/FEATURE_COMPATIBILITY.md)
- [Real-Device Checklist (OnePlus 11 + Spotify Free)](docs/REAL_DEVICE_CHECKLIST.md)
- [Security Policy & WebView Boundaries](SECURITY.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Third-Party Notices & License Attribution](THIRD_PARTY_NOTICES.md)

---

## Quick Build & Checks

### Local Windows Build (requires JDK 17 + Android SDK 35 / Build-Tools 36.0.0 + Node.js 22)

```powershell
powershell -ExecutionPolicy Bypass -File .\Build-SpotShield.ps1
```

Outputs debug APK at `F:\SpotShield\release\Spotify.apk`.

### JS Bundle, Unit Tests & Security Scan (Node 22+)

```powershell
node scripts/build-bundle.mjs
node --test tests/js/core-and-package.test.mjs tests/js/playback-and-compat.test.mjs
node scripts/security-scan.mjs
```

### React Native Port (`feat/react-native`)

A side-by-side bare React Native (`0.89.1`, TypeScript) Android APK lives under `react-native/`, reusing `:core`, `:modules`, `PlayerHost` (`WebMessagePort` bridge), `ExtensionSandboxHost` (cookie-less isolated WebView), and `PlaybackService` (`mediaPlayback` FGS). The existing Kotlin app under `app/` remains untouched for rollback safety.

- Player mode uses a single clean header entry (`Settings` + `Reload`) with no overlapping floating pill over Spotify's Now Playing controls.
- Dashboard/Settings UI (`Themes`, `Colors`, `Plugins`, `Snippets`, `CSS`, `Library`, `Settings`), `MiniPlayer`, `NowPlayingModal`, `QueueSheetModal`, `ExtensionConsentModal`, `ColorIniModal`, `AddExtensionModal`, and `ItemCreatorModal` are built in React Native TypeScript.
- Local RN checks: `node scripts/build-bundle.mjs`, `npm --prefix react-native test -- --watchAll=false`, and `npx --prefix react-native tsc --noEmit`.
- Android APK builds run in GitHub Actions via [.github/workflows/react-native-apk.yml](.github/workflows/react-native-apk.yml) (outputs `Spotify.apk`).

### Installing Updates on Android

- On OnePlus/Android, the app displays as **Spotify** (package `com.spotshield.app`).
- Installing an APK signed with a different key (such as comparing two ephemeral GitHub Actions debug builds or local vs CI builds) triggers Android's `"package conflicts with an existing package"` error. Uninstall the existing `com.spotshield.app` build first (leave Play Store `com.spotify.music` untouched), or sign consistently via release keystore secrets configured in [app/build.gradle.kts](app/build.gradle.kts).

---

## License

Licensed under the [MIT License](LICENSE). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream attributions and references.