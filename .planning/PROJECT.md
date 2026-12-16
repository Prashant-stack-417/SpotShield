# PROJECT.md

## Project Identity

**Name:** SpotShield Web
**Package:** `com.spotshield.app`
**Version:** 1.0.0
**Platform:** Android (API 28+)
**Language:** Kotlin (primary), JavaScript (extension runtime)

## Core Value

Run Spicetify-compatible extensions on Android without root, Shizuku, or modified Spotify APK. Embeds official Spotify Web Player (`https://open.spotify.com/`) in Android System WebView with isolated extension runtime.

## Architecture

- **PlayerHost**: WebView + WebMessageChannel bridge to JS extension runtime
- **ExtensionSandboxHost**: Out-of-page sandbox for third-party JS extensions (RPC over WebMessageChannel)
- **PlaybackService**: Foreground `mediaPlayback` service with MediaSession for lock-screen/Bluetooth AVRCP controls
- **SpotShieldStore**: Persistent state (themes, extensions, settings)
- **Core Security**: BridgeSecurityPolicy, ExtensionRiskScanner, WebViewPolicy, AuthSessionPolicy

## Key Capabilities

1. **Official Spotify Web Player** — Persistent login, Widevine DRM, OAuth popup handling
2. **Mobile-Responsive UI** — Bottom nav, Library tab, tracklist menus, mini-player, queue/now-playing sheets
3. **Spicetify Compatibility** — Player, Platform, React, CosmosAsync, Topbar, Playbar, Menu, ContextMenu, PopupModal, LocalStorage, Keyboard, Mousetrap, URI
4. **Isolated Extension Runtime** — Explicit consent, static risk scanning, Safe Mode, blocks auth tokens/APIs
5. **Theming** — 5 offline presets, custom color.ini, live CSS variable recoloring, custom CSS/snippets
6. **Playback Auditing** — Real PlayerAPI restrictions, shuffle order verification, queue inspection
7. **Background Playback** — Foreground service, auto-pause on headphone disconnect, battery optimization shortcut

## Tech Stack

- Kotlin 2.2.10
- Gradle 9.9.4, AGP 9.5.3
- Android Build Tools 36.0.0
- Node.js 22+ (build scripts, tests)
- WebView (API 28+ WebMessageChannel)

## Distribution

- GitHub Actions CI/CD (debug APKs)
- Local Windows build via PowerShell script
- Potential Play Store / F-Droid future

## Out of Scope (v1)

- Audio ad detection/muting (removed)
- Podcast-specific features
- Social features (friend activity, shared queues)
- Lyrics
- Spotify Connect / device switching
- CarThing integration
- Offline/cached playback

## Target Audience

Power users wanting Spicetify customization on Android without root.

## Current State

- Core architecture implemented
- WebView bridge with handshake reliability fix (WebMessageChannel ACK + retry)
- Extension sandbox operational
- Themes, mobile UI, playback service working
- CI/CD configured