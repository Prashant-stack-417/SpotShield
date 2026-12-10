# SpotShield 2.0.0

A standalone Kotlin Android companion for the official Spotify app (`com.spotify.music`), designed for Android 9+ (API 28+) including OnePlus 11 without root. SpotShield mutes Spotify audio advertisements automatically, inspects real `MediaSession` playback capabilities without faking restricted Premium controls, tracks observed playback order, and supports custom UI themes (including Spicetify `color.ini` palette import).

SpotShield is an **ad muter and session companion**, not a modified Spotify APK. Advertisements still play for their normal duration; it does not intercept network traffic, force-stop Spotify, skip ads, remove in-app Spotify banners, or bypass Spotify Free shuffle/repeat/queue restrictions.

## What's new in v2.0

- **Modular Kotlin architecture** (MIT-licensed, clean-room implementation):
  - `AdDetector.kt`: Conservative ad classification (explicit ad flags, `spotify:ad:` / `spotify:advertisement:` URIs, localized labels, and multi-ad break labels like `Advertisement · 1 of 2`).
  - `PlaybackCapabilities.kt` & `ShuffleOrderVerifier`: Evaluates actual `PlaybackState` actions, `CustomAction`s, and `MediaSession` queue availability, and records observed track order rather than faking toggle UI states.
  - `MediaBridge.kt`: Isolates `MediaSessionManager` and `MediaController.TransportControls` dispatch, blocking skip/mode requests during ads.
  - `VolumeGuardLogic.kt` & `State.kt`: Testable volume save/mute/restore state machine plus preference persistence.
  - `ThemeCatalog.kt`: Built-in themes (`SpotShield Green`, `AMOLED Obsidian`, `Nord Frost`, `Melo Monochrome`, `Midnight Violet`) plus Spicetify `color.ini` palette import for SpotShield's UI.
- **Compatibility analysis:** See [COMPATIBILITY_REPORT.md](COMPATIBILITY_REPORT.md) for the reference repository audit (`rxri/spicetify-extensions`, `spicetify/morphe-patches`, `coldMEW/Hush`, `aarush-io/melo`) and Spotify Free restriction findings.

## Build an APK using GitHub Actions (no Android Studio required)

1. Push commits to `main` (or trigger **Actions → Build SpotShield APK → Run workflow** on GitHub).
2. Both workflows run automatically:
   - **SpotShield CI** (`.github/workflows/ci.yml`): compiles and runs `tests/AdDetectorTest.kt` via `kotlinc`, plus `gradle --no-daemon :app:assembleDebug :app:lintDebug :app:testDebugUnitTest`.
   - **Build SpotShield APK** (`.github/workflows/build.yml`): builds `app/build/outputs/apk/debug/app-debug.apk` and uploads it as the `SpotShield-APK` artifact.
3. Open the completed **Build SpotShield APK** run on GitHub, download **SpotShield-APK** at the bottom of the page, and extract `app-debug.apk`.

## Local build on Windows

Install JDK 17, Android SDK Platform 35, Android SDK Build-Tools 35.0.0, and Gradle 8.9 (or run `.\Build-SpotShield.ps1` once JDK 17 and Android SDK 35 are installed). From the project root:

```powershell
gradle --no-daemon :app:assembleDebug :app:lintDebug :app:testDebugUnitTest
```

APK output: `app/build/outputs/apk/debug/app-debug.apk`.

## Install and set up on OnePlus 11 (OxygenOS)

1. Transfer `app-debug.apk` to your phone and open it to install.
   - **If Google Play Protect blocks installation** (*"App blocked to protect your device"* due to `BIND_NOTIFICATION_LISTENER_SERVICE`):
     - **Option A (Recommended):** Install via USB debugging from a PC using `adb install app-debug.apk`.
     - **Option B (On-phone):** Open **Google Play Store → Profile icon → Play Protect → Settings (gear icon)**, temporarily turn off **Scan apps with Play Protect**, install `app-debug.apk`, and **immediately turn Scan apps with Play Protect back on**.
2. Open SpotShield and tap **Grant notification access**, then attempt to toggle **Allow notification access** on.
3. If OxygenOS displays **"App was denied access"** (Restricted settings):
   - Tap **Close**.
   - Open **Settings → Apps → App management → SpotShield**.
   - Tap **⋮** (top-right corner) → **Allow restricted settings**, and confirm with your fingerprint or PIN.
   - Return to SpotShield → **Grant notification access** and turn **Allow notification access** on.
4. Check **Settings → Apps → App management → SpotShield → Battery usage** and permit background activity so OxygenOS keeps the listener alive.
5. Return to SpotShield, tap **Start protection**, and open the official Spotify app.
6. **Stop & restore volume** disables monitoring and restores the previous media volume. If the app is force-stopped while muted, use your phone's volume buttons or reopen SpotShield and tap **Stop & restore volume**.

## Behavior and limitations

- Uses Android's `NotificationListenerService`, `MediaSessionManager`, and `AudioManager` (`MODIFY_AUDIO_SETTINGS`). Zero internet permission, no root, no VPN/DNS filtering, no Spotify APK modification, and no account credentials or tokens stored.
- **Spotify Free limitations:** Spotify enforces free-tier shuffle, repeat, ad-skipping, and queue modification restrictions inside `com.spotify.music` and its backend APIs. SpotShield reports those capabilities honestly as `Premium restricted / not exposed` when unavailable and audits actual playback order via the **Observed order** display.
- Media volume is device-wide (`STREAM_MUSIC`), not per-app. Muting pauses automatically if another active media app is playing, Spotify is casting, audio output devices change, or a 3-minute safety watchdog expires.

## Testing

Standalone pure-Kotlin detector check (requires `kotlinc` and Java):

```sh
kotlinc app/src/main/java/com/spotshield/app/AdDetector.kt tests/AdDetectorTest.kt -include-runtime -d detector-tests.jar
java -jar detector-tests.jar
```

Full JVM unit & integration tests (requires JDK 17 + Android SDK):

```sh
gradle --no-daemon :app:testDebugUnitTest
```
