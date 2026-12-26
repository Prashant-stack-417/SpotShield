# SpotShield Web

**SpotShield Web** (`v1.0.0`, package `com.spotshield.app`) is a standalone, non-root Android APK that runs the official Spotify Web Player (`https://open.spotify.com/`) inside an Android System WebView with an isolated Spicetify-compatible customization runtime, mobile-responsive layout adaptation, live capability auditing, and background media playback tuned for **Android**.

> No root access, Shizuku, modified `com.spotify.music` APK, or external app switching is required.

---

## Key Capabilities

- **Official Spotify Web Player & Persistent Login**: Streams directly over HTTPS with `spotify.com`-scoped Widevine DRM, OAuth popup handling (`accounts.spotify.com`), and persistent `CookieManager` storage.
- **Pure Spotify Mobile App UI & Optional Adapters**:
  - **Default (`native_mobile_ua`)**: Loads Spotify's untouched official mobile web UI with `mobileResponsiveLayout: false`, `hideUpgradeBanners: false`, `recolorSpotify: false`, and `topbarButton: false`.
  - **Optional modes in Settings**: Switch anytime to **Desktop Full** (`desktop`) for full desktop streaming and Spicetify hooks, or **Mobile Adapter** (`mobile_view`) for the phone-adapted desktop layout (Library tab, track action sheet, queue bottom sheet, and Now Playing sheet).
  - **Dashboard (`appassets.androidplatform.net`) / RN Screens**: `Themes`, `Colors`, `Plugins`, `Snippets`, `CSS`, `Library`, and `Settings`.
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
| `.github/workflows/` | GitHub Actions CI & APK builds (`ci.yml`, `build.yml` for Kotlin `app/`; `react-native-apk.yml` for RN `Spotify.apk` with `arm64-v8a,armeabi-v7a`, Gradle cache, and optional release signing) |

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

### React Native App (`react-native/`)

The bare React Native (`0.89.1`, TypeScript) Android APK (`v1.0.0`) lives under `react-native/` on `main`, reusing `:core`, `:modules`, `PlayerHost` (`WebMessagePort` bridge), `ExtensionSandboxHost` (cookie-less isolated WebView), and `PlaybackService` (`mediaPlayback` FGS). The Kotlin shell under `app/` remains alongside it.

- Player mode uses a single clean header entry (`Settings` + `Reload`) with no overlapping floating pill over Spotify's Now Playing controls.
- Full Spicetify Marketplace loads all official `spicetify/cli/contents/Extensions` scripts plus paginated community `topic:spicetify-extensions` repositories (themes and snippets uncapped).
- Dashboard/Settings UI (`Themes`, `Colors`, `Plugins`, `Snippets`, `CSS`, `Library`, `Settings`), `MiniPlayer`, `NowPlayingModal` (with accurate `measureInWindow` seek scrubbing and optimistic position sync), `QueueSheetModal`, `ExtensionConsentModal`, `ColorIniModal`, `AddExtensionModal`, and `ItemCreatorModal` are built in React Native TypeScript.
- Local RN checks: `node scripts/build-bundle.mjs`, `npm --prefix react-native test`, and `react-native/node_modules/.bin/tsc -p react-native/tsconfig.json --noEmit`.
- Android APK builds run in GitHub Actions via [.github/workflows/react-native-apk.yml](.github/workflows/react-native-apk.yml):
  - Download **`Spotify.apk`** (`React Native Android APK` workflow) for the React Native app.
  - **`Spotify-APK`** (`Build SpotShield APK` workflow) is the legacy Kotlin `app/` shell.

### Installing Updates on Android

- On Android, the app displays as **Spotify** (package `com.spotshield.app`, `v1.0.0`).
- Installing an APK signed with a different key (such as comparing two ephemeral GitHub Actions debug builds or local vs CI builds) triggers Android's `"package conflicts with an existing package"` error. Uninstall the existing `com.spotshield.app` build first (leave Play Store `com.spotify.music` untouched), or sign consistently via `SPOTSHIELD_KEYSTORE_*` GitHub Secrets (supported by both [app/build.gradle.kts](app/build.gradle.kts) and [react-native/android/app/build.gradle](react-native/android/app/build.gradle)).

---

## License

Licensed under the [MIT License](LICENSE). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream attributions and references.