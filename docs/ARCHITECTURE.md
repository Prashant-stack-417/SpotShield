# SpotShield Web Architecture

SpotShield Web integrates the official Spotify Web Player inside a hardened Android `WebView` with a Spicetify-compatible customization runtime, read/audit playback verification, two-tier ad muting, and an isolated local configuration dashboard.

## Repository Layout

```text
SpotShield/
├── app/                         # Android host application (MainActivity, PlayerHost, PlaybackService, SpotShieldStore)
│   └── src/main/assets/         # Generated JS runtime bundle + offline Dashboard WebView assets
├── core/                        # Pure-Kotlin security, browser policy, redaction, and diagnostics module
│   └── src/main/java/com/spotshield/core/
│       ├── browser/             # WebViewPolicy (HTTPS/domain/DRM/desktop UA/asset sanitization)
│       ├── authentication/      # AuthSessionPolicy (account tier classification + secret redaction)
│       ├── security/            # BridgeSecurityPolicy + ExtensionRiskScanner
│       └── diagnostics/         # DiagnosticsSnapshot formatter
├── modules/                     # Pure-Kotlin playback, shuffle audit, ad detection, and mute coordination
│   └── src/main/java/com/spotshield/modules/
│       ├── ads/                 # AdDetector, VolumeGuardLogic, AdMuteCoordinatorLogic
│       ├── shuffle/             # ShuffleOrderVerifier (compares real played tracks vs playlist order)
│       ├── repeat/              # RepeatController
│       ├── queue/               # QueueInspector (read-only live Spotify queue audit)
│       └── mediasession/        # PlaybackCapabilities (WebRestrictions + MediaSession evaluation)
├── extension/                   # JavaScript runtime, Spicetify API shim, themes, and Dashboard UI
│   ├── themes/                  # core-colors.js (presets, color.ini parser, payload compiler) + mobile-responsive.css
│   ├── compatibility/           # classmatch.js (MIT) + spicetify-api.js (Spicetify compat + permission proxy)
│   ├── playback/                # web-player-controller.js (verified shuffle/repeat/queue/ad evaluation)
│   ├── runtime/                 # spotshield-runtime.js + android-player-glue.js
│   └── marketplace/             # Dashboard SPA (index.html, dashboard.css, dashboard.js, creator.js, package.js, android-shim.js)
├── scripts/
│   ├── build-bundle.mjs         # Zero-dependency Node bundler + PNG mipmap launcher icon generator
│   └── security-scan.mjs        # Static security & hygiene scanner
├── tests/                       # Standalone kotlinc detector suite + Node.js JS/extension compat tests
└── docs/                        # Feature compatibility matrix, device verification checklist, build & install guides
```

## Origin Isolation & Process Model

1. **Long-Lived `PlayerHost` (`open.spotify.com`)**:
   - Owns a `MutableContextWrapper` so WebView survives `MainActivity` backgrounding and orientation changes while `PlaybackService` runs as a `mediaPlayback` foreground service.
   - Injects `spotshield-player.js` idempotently into `open.spotify.com` with `githubToken` stripped from state.
2. **Isolated Local Dashboard (`appassets.androidplatform.net`)**:
   - Served solely from bundled Android assets; never touches remote HTML.
   - Exposes `SpotShieldNative` to store settings atomically in `filesDir/spotshield.json`, dispatch verified commands to the player, read live capabilities/diagnostics, and export backups to Downloads.
3. **Two-Tier Advertisement Muting**:
   - **Primary**: In-page muting of `<audio>` / `<video>` elements and `PlaybackAPI` (`0` during ads, restored on music resume).
   - **Fallback**: Android `AudioManager.STREAM_MUSIC` guard (`VolumeGuardLogic`) with manual volume-change preservation and a 180-second safety watchdog.
