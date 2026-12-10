# SpotShield Web

**SpotShield Web** is a standalone, non-root Android APK that runs the official Spotify Web Player (`https://open.spotify.com/`) inside a security-hardened Android System WebView with an integrated Spicetify-compatible customization engine, honest Spotify Free playback/shuffle verification, two-tier advertisement muting, and background media playback tailored for **OnePlus 11 (OxygenOS)**.

> No root access, Shizuku, modified native `com.spotify.music` APK, or external companion app switching is required.

---

## Key Capabilities

- **Official Spotify Web Player + Persistent Sessions**: Streams audio directly from Spotify over HTTPS using WebView Widevine DRM (`spotify.com`-scoped) and persistent `CookieManager` storage.
- **Integrated Spicetify Compatibility Runtime**:
  - Supports web-compatible Spicetify APIs (`Spicetify.Player`, `Platform`, `React`, `ReactDOM`, `Menu`, `ContextMenu`, `PopupModal`, `LocalStorage`, `showNotification`, `CosmosAsync`, `Topbar`, `Playbar`, `Keyboard`, `Mousetrap`, `URI`).
  - Includes **SpectraClassMatch** + runtime `css-map.json` selector translation, live CSS variable (`--spice-*`) recoloring, 5 built-in color presets (`SpotShield Emerald`, `Nord Frost`, `Melo Monochrome`, `Midnight Violet`, `Spotify Dark`), custom CSS snippets, and **OnePlus 11 portrait responsive layout rules**.
  - Enforces **explicit user consent**, **static risk scanning**, **crash isolation**, **Safe Mode recovery**, and strict isolation blocking `AuthorizationAPI`, `Session`, tokens, and cookies from third-party scripts.
- **Verified Shuffle, Repeat & Queue Auditing**:
  - Reads Spotify's real `PlayerAPI` capability restrictions (`disallowTogglingShuffleReasons`, etc.) instead of faking unsupported controls.
  - Compares played non-ad track URIs against playlist order (`ShuffleOrderVerifier`) and exposes Smart Shuffle disabling + read-only queue inspection (`QueueInspector`).
- **Two-Tier Advertisement Protection**:
  - Detects web player ad signals cleanly (`AdDetector`) and mutes in-page `<audio>`/`<video>` + `PlaybackAPI` automatically, with an optional `AudioManager.STREAM_MUSIC` `VolumeGuard` fallback + manual volume override protection + 180s failsafe watchdog.
- **Background Playback & OxygenOS Controls**:
  - Runs as a `mediaPlayback` foreground service (`PlaybackService`) with lock-screen & Bluetooth AVRCP `MediaSession` controls, public `AudioManager` focus handling, noisy disconnect auto-pause, headphone reconnect resumption, and a OnePlus Battery Optimization (`App Info`) shortcut.

---

## Documentation

- [Feature Compatibility Report & Limitations](docs/FEATURE_COMPATIBILITY.md)
- [Real-Device Verification Checklist (OnePlus 11 + Spotify Free)](docs/REAL_DEVICE_CHECKLIST.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Installation & Build Instructions (Windows + Android)](docs/INSTALL_AND_BUILD.md)
- [Security Policy & WebView Boundaries](SECURITY.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Third-Party Notices & License Attribution](THIRD_PARTY_NOTICES.md)

---

## Quick Build (Windows)

```powershell
powershell -ExecutionPolicy Bypass -File .\Build-SpotShield.ps1
```

Outputs verified debug APK at:
`F:\SpotShield\release\SpotShield-Web-debug.apk`

See [docs/INSTALL_AND_BUILD.md](docs/INSTALL_AND_BUILD.md) for prerequisite SDK details and release APK signing instructions.

---

## License

Licensed under the [MIT License](LICENSE). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream MIT attributions and architectural references.
