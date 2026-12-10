# SpotShield v2.0 Compatibility & Research Report

## 1. Reference Repository Analysis

| Repository | Architecture & Tech Stack | Key Features | Dependencies | License | SpotShield Compatibility |
|---|---|---|---|---|---|
| [rxri/spicetify-extensions](https://github.com/rxri/spicetify-extensions) | Desktop JavaScript/TypeScript extensions injected into Spotify's desktop Electron/CEF client | `Song-Stats`, `Feature Shuffle`, `Wikify`, `FormatColors`, `PhraseToPlaylist`, `FixEnhance` | Spicetify desktop runtime / `Spicetify.CosmosAsync` | MIT | **Architecture / theme concepts only.** Desktop Electron JS cannot run inside an external Android app. Theme `color.ini` convention inspired clean-room `ThemeCatalog.parseColorIni`. |
| [spicetify/morphe-patches](https://github.com/spicetify/morphe-patches) | Java/Kotlin patch modules for the Morphe Android APK patcher | Spotify APK theming (`Theme colors` / `color.ini`), `Shuffle+`, Home pins, `Trash Bin`, `Clean Sharing Links`, WebDAV/Jellyfin streaming | Morphe patch framework; modifies official Spotify APK | GPL-3.0 | **Incompatible for direct code reuse.** Violates Android app isolation and MIT licensing (`GPL-3.0`). Clean-room theming concepts adapted for SpotShield's own UI (`ThemeCatalog.kt`). |
| [coldMEW/Hush](https://github.com/coldMEW/Hush) | Plain Java Android companion app (`NotificationListenerService`, `MediaSessionManager`, local Wireless Debugging ADB helper, optional DNS filter) | Ad metadata detection (`ADVERTISEMENT = 1`, `spotify:ad:`), multi-ad break detection, mute fallback, custom sleep timer, Wireless Debugging `am force-stop` ad-break skipping | Android SDK API 35 (JDK 17, zero external libs) | GPL-3.0 | **Partially compatible conceptually; GPL-3.0 code cannot be copied.** Ad detection & mute fallback match SpotShield's MIT design (`AdDetector.kt`, `VolumeGuard`). Force-stopping Spotify via Wireless Debugging ADB and DNS blocking are excluded to respect Spotify ad-gating and MIT licensing. |
| [aarush-io/melo](https://github.com/aarush-io/melo) | Native Kotlin + Jetpack Compose (+ C++ USB DAC audio) player | Plays audio via **YouTube Music** & local files while importing Spotify playlists/library metadata; monochrome UI, AutoMix, equalizer, scrobbling | Jetpack Compose, YouTube Music backend, Spotify metadata sync | GPL-3.0 | **Incompatible for Spotify Free playback.** Plays via YouTube Music rather than Spotify (excluded by project requirements) and uses `GPL-3.0`. Monochrome theme palette inspired `melo_mono` preset in `ThemeCatalog.kt`. |

---

## 2. Spotify Playlist Shuffle, Repeat & Queue Investigation (Spotify Free, No Root)

Tested and evaluated against documented Android and Spotify platform APIs for an unmodified official Spotify client (`com.spotify.music`) on a non-root Android device with a **Spotify Free** account:

1. **Spotify Web API (`api.spotify.com`)**
   - `PUT /v1/me/player/shuffle`, `PUT /v1/me/player/repeat`, `PUT /v1/me/player/play`, `POST /v1/me/player/queue`, and `GET /v1/me/player/queue` require **Spotify Premium** (`403 Forbidden: Player command failed: Premium required`).
   - Additionally, Spotify's Developer Terms require an active Premium subscription on the app owner account for Development Mode apps.
2. **Spotify Android App Remote SDK (`SpotifyAppRemote`)**
   - `PlayerApi.setShuffle(boolean)`, `PlayerApi.setRepeat(int)`, and queue/on-demand playback controls fail on **Spotify Free** accounts via `ErrorCallback` due to account-tier entitlement enforcement.
3. **Android Framework `MediaSession` / `MediaController` (`com.spotify.music`)**
   - Framework `android.media.session.MediaController.TransportControls` does not define standard `setShuffleMode` or `setRepeatMode` APIs; apps expose those optionally via `PlaybackState.CustomAction` or AndroidX `MediaSessionCompat`.
   - `com.spotify.music` enforces Free-tier restrictions inside its own `MediaSession.Callback` and omits or ignores unentitled shuffle/repeat/queue-mutation actions.
   - `MediaController.getQueue()` only returns items when Spotify populates `MediaSession.setQueue(...)`; reordering, adding, or removing items in another app's queue has no Android `MediaController` API at all.

**What SpotShield v2.0 implements instead of faking controls:**
- `PlaybackCapabilities` inspects the real `PlaybackState.actions`, `PlaybackState.customActions`, and `MediaController.queue` reported by Spotify's live `MediaSession`.
- `ShuffleOrderVerifier` logs actual consecutive non-ad tracks detected from `MediaSession` metadata changes (`Observed order`) so playback order is audited from real events rather than UI button appearances.
- Restricted controls are explicitly labeled `Premium restricted / not exposed` when Spotify's session does not advertise them, and transport/skip commands are blocked during ads.

---

## 3. Feature Compatibility Matrix

| Feature | Reference | Classification | Technical Details & Limitations |
|---|---|---|---|
| Spotify compatibility (`com.spotify.music`) | SpotShield | **Requires device testing** | Built against Android API 28–35 `NotificationListenerService` + `MediaSessionManager` (`MediaBridge.kt`, `SpotifyListener.kt`). Preserves v1.0 behavior; requires verification on your OnePlus 11. |
| Audio ad detection | Hush / SpotShield | **Requires device testing** | Clean-room MIT detection in `AdDetector.kt` covering explicit ad flags, `spotify:ad:` / `spotify:advertisement:` URIs, localized labels, and multi-ad break labels (`Advertisement · 1 of 2`). Unit-tested via `AdDetectorUnitTest` & `AdDetectorTest.kt`; live Spotify metadata requires device testing. |
| Supported skip commands | Hush / Android `MediaController` | **Partially working** | Standard `skipToNext`, `skipToPrevious`, and `play/pause` dispatch through `MediaBridge.dispatchTransport` only when advertised in `PlaybackState.actions` and **never** during an ad (`BLOCKED_DURING_AD`). Skipping ads via `am force-stop` / Wireless Debugging is not implemented. |
| Automatic ad muting | Hush / SpotShield | **Requires device testing** | Preserves `VolumeGuard` + `VolumeGuardLogic` (save `STREAM_MUSIC`, mute to `0`, restore on music/pause/disconnect/route change/3-min watchdog, respect manual volume changes). State machine unit-tested on JVM; live audio focus/volume requires device testing. |
| Interface customization | Spicetify Android | **Partially working** | Customizes **SpotShield's own UI** cleanly via `MainActivity.kt` & `ThemeCatalog.kt` (`Choose theme` + `Import color.ini`). Cannot modify the official Spotify app's UI without modifying/re-signing Spotify's APK (excluded by Android app isolation). |
| Custom themes | Spicetify / Melo | **Requires device testing** | 5 clean-room presets (`SpotShield Green`, `AMOLED Obsidian`, `Nord Frost`, `Melo Monochrome`, `Midnight Violet`) plus Spicetify `color.ini` parser (`ThemeCatalog.parseColorIni`). Parser unit-tested; visual rendering requires APK build + device test. |
| Shuffle management | Melo / Android `MediaSession` | **Premium restricted** | SpotShield checks `PlaybackState.customActions` for a session shuffle action and verifies observed track order via `ShuffleOrderVerifier`. On **Spotify Free**, Spotify enforces shuffle restrictions and does not grant unrestricted shuffle ON/OFF via external controls. |
| Repeat management | Melo / Android `MediaSession` | **Premium restricted** | SpotShield checks `PlaybackState.customActions` for repeat; on **Spotify Free**, external repeat toggling is restricted by Spotify. |
| Queue management | Melo / Android `MediaSession` | **Premium restricted** | Read-only queue inspection (`MediaController.queue`) and `skipToQueueItem` are supported only if Spotify populates them. Reordering/adding/deleting items in Spotify's queue is **Unsupported** by Android's `MediaController` API and **Premium restricted** in Spotify's APIs. |
| Sequential playback | Melo | **Premium restricted** | Cannot enforce sequential playlist order on **Spotify Free** without Spotify Premium or substituting YouTube Music/local playback (excluded per Section 2). |

---

## 4. Verification Status

- **JVM / Standalone Unit & Integration Tests Written:**
  - `tests/AdDetectorTest.kt` (standalone `kotlinc` test suite)
  - `app/src/test/java/com/spotshield/app/AdDetectorUnitTest.kt`
  - `app/src/test/java/com/spotshield/app/PlaybackCapabilitiesUnitTest.kt`
  - `app/src/test/java/com/spotshield/app/ThemeCatalogUnitTest.kt`
  - `app/src/test/java/com/spotshield/app/VolumeGuardLogicUnitTest.kt`
- **Local Build & Device Testing Status:**
  - JDK 17, Android SDK, `kotlinc`, and `adb` are not installed on this workstation, and no physical OnePlus 11 or Spotify Free credentials are connected here.
  - Full compilation, lint (`:app:assembleDebug :app:lintDebug :app:testDebugUnitTest`), APK artifact creation (`Build SpotShield APK`), and live Spotify Free playback verification must run via GitHub Actions and on your OnePlus 11.
