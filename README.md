# SpotShield 1.0.0

A standalone Kotlin Android companion for the official Spotify app, designed for Android 9+ (API 28+) including OnePlus 11. This is an ad **muter**, not a modified Spotify APK. Advertisements still play for their normal duration. It does not intercept traffic, skip ads, remove banners, or unlock Premium. Spotify's terms may prohibit ad avoidance; use at your own discretion.

## Build an APK using GitHub Actions (no Android Studio required)

1. Extract the ZIP. Create a new GitHub repository named `SpotShield` (private is fine).
2. From the extracted `SpotShield` directory, run the following in PowerShell or a terminal with Git installed. Replace `YOUR_USERNAME` with your GitHub username. The repository should be empty, or you will need to reconcile its existing commits.

```sh
git init
git add .
git commit -m "Initial SpotShield app"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/SpotShield.git
git push -u origin main
```

3. In GitHub, open Actions → Build SpotShield APK. The push starts a build, or select Run workflow. If disabled, enable Actions in the repository settings.
4. After a successful run, download the `SpotShield-APK` artifact and extract `app-debug.apk`. GitHub may require login. This is a debug-signed build; rebuilding on a different runner may change the signing key, so later updates may require uninstalling the earlier build.

## Local build on Windows

Install Android Studio, Android SDK Platform 35, Android SDK Build Tools 35.0.0, and use JDK 17. Open the extracted SpotShield folder as a project. The project deliberately does not ship a Gradle wrapper JAR or distribution; configure Android Studio to use Gradle 8.9, or install Gradle 8.9 separately and place its `bin` folder on PATH. Set `ANDROID_HOME` to your Android SDK folder (usually `%LOCALAPPDATA%\Android\Sdk`) or create `local.properties` using the SDK location. From the project root:

```powershell
gradle :app:assembleDebug
```

APK output: `app/build/outputs/apk/debug/app-debug.apk`.

You can optionally generate a wrapper using `gradle wrapper --gradle-version 8.9` and thereafter run `./gradlew assembleDebug` (Windows: `.\gradlew.bat assembleDebug`). No paid libraries or API keys needed.

## Install and set up on OnePlus 11

1. Transfer the APK to the phone. Open it with Files and allow installation from that source if prompted. Only install builds you trust.
2. Open SpotShield and tap Grant notification access. Enable SpotShield in the system list. On some Android versions, sideloaded apps require Settings → Apps → SpotShield → three-dot menu → Allow restricted settings before notification access can be enabled. Menu names differ with OxygenOS versions.
3. If the listener is interrupted, check Settings → Apps → SpotShield → Battery usage / App battery management and permit background activity or unrestricted battery usage where available.
4. Return to SpotShield and tap Start protection. Open the official Spotify app and play music. Keep Spotify media notifications enabled.
5. Stop & restore volume disables monitoring and attempts to restore the previous media volume. If the app is force-stopped or killed while muted, use your device volume buttons or reopen SpotShield and tap Stop & restore volume.

## Behavior and limitations

- Uses Android's system-bound NotificationListenerService and MediaSessionManager, with callbacks and a one-second fallback poll while enabled. No persistent foreground-service notification is used. OxygenOS or Android may disconnect the listener; this has not been tested on a physical phone.
- Only Spotify (`com.spotify.music`) metadata and its active media notification are inspected. Explicit ad flags, Spotify ad IDs, or exact localized advertisement labels can trigger muting. Known track/episode IDs prevent ambiguous label matches unless an explicit ad flag exists. Unknown metadata is left untouched.
- Media volume is a device-wide stream, not Spotify-only. Muting is skipped if another active media session is playing or Spotify is casting; other audio not represented by media sessions may still be affected. Audio route changes are handled on a best-effort basis. Calls and alarm streams are not intentionally modified.
- Saved volume is restored when normal playback resumes, playback pauses/stops, the listener disconnects, or the user stops protection. A three-minute watchdog attempts to restore volume for a stuck ad. Manual nonzero volume changes are respected. Force-stops, OS process termination, changed audio routes or volume policies can still prevent or alter restoration.
- Ad episode count is local and can count the same ad twice if playback pauses or sessions change. It is not a count of skipped advertisements.
- No internet permission, VPN, DNS filter, root, account login, analytics or third-party dependencies at runtime. Android notification access is broad, so grant it only if you trust the code.
- Detection is not guaranteed: Spotify may change metadata or not identify an ad. Spotify is not affiliated with this project.

## Testing

The standalone detector can be tested using Kotlin CLI and Java, without Android SDK:

```sh
kotlinc app/src/main/java/com/spotshield/app/AdDetector.kt tests/AdDetectorTest.kt -include-runtime -d detector-tests.jar
java -jar detector-tests.jar
```

Before relying on the app, test on a phone: normal tracks, ads, pausing mid-ad, stopping protection, changing volume manually, playing another media app, headphones/Bluetooth, screen lock, notification permission revocation, and force-stop/reopen. Use a low listening volume initially.

Build and validation status: the detector tests were executed in the authoring environment. The full Android build and device tests could not be run there because Android SDK/Gradle and network access were unavailable. The GitHub workflow is provided but has not been executed.

## Sources for platform behavior

- https://developer.android.com/reference/android/media/session/MediaSessionManager
- https://developer.android.com/reference/android/service/notification/NotificationListenerService
- https://developer.android.com/reference/android/media/AudioManager
- https://developer.android.com/build/releases/agp-8-7-0-release-notes

Source is independent, using Android platform APIs. No Spotify code is bundled.
