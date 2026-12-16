# SpotShield Web — Build & Installation Guide

## Quick Install (Prebuilt Debug APK)

1. Copy `release\SpotShield-Web-debug.apk` to your **OnePlus 11** (Android / OxygenOS).
2. Enable **Install unknown apps** for your file manager or browser.
3. Tap `SpotShield-Web-debug.apk` and install.
4. On first launch, sign in with your existing Spotify account (`open.spotify.com`).
5. **Recommended OxygenOS Battery Setting** (for uninterrupted background & screen-off playback on OnePlus 11):
   - Open the **SpotShield Web** Dashboard (shield button) -> **Settings** -> **App Info** -> **Battery usage** -> enable **Allow background activity** (or **Unrestricted**).

---

## Building on Windows (`F:\SpotShield`)

### Prerequisites
- **JDK 17** (for example Temurin JDK 17 at `F:\SpotShield-tools\jdk-17` or Android Studio's JBR)
- **Android SDK** with `platforms;android-35` and `build-tools;36.0.0` (e.g., `F:\SpotShield-tools\android-sdk` or `%LOCALAPPDATA%\Android\Sdk`)
- **Gradle 9.9.4** (auto-downloaded and SHA-256 verified by `Build-SpotShield.ps1` if not already at `F:\SpotShield-tools\gradle-9.9.4`)
- **Node.js 20+** (to regenerate `app/src/main/assets/spotshield-player.js` from `extension/` sources)

### Build, Test & Stage Debug APK

```powershell
powershell -ExecutionPolicy Bypass -File .\Build-SpotShield.ps1
```

This script runs:
1. `node scripts/build-bundle.mjs` (bundles JS runtime, copies Dashboard UI, generates mipmap PNG icons)
2. `gradle --no-daemon :core:test :modules:test :app:testDebugUnitTest :app:lintDebug :app:assembleDebug`
3. `node --test tests/js/core-and-package.test.mjs tests/js/playback-and-compat.test.mjs`
4. `node scripts/security-scan.mjs`
5. Stages the APK at `F:\SpotShield\release\SpotShield-Web-debug.apk`.

To skip tests and build the APK quickly:

```powershell
powershell -ExecutionPolicy Bypass -File .\Build-SpotShield.ps1 -SkipTests
```

---

## Release Build Instructions (Signed Production APK)

Unsigned/debug APKs are for testing and CI verification. Never commit keystores (`.jks`, `.keystore`) or passwords (`keystore.properties`) into Git (already excluded by `.gitignore`).

1. Generate an upload/signing keystore outside the repository (e.g., `%USERPROFILE%\spotshield-release.jks`):
   ```powershell
   keytool -genkeypair -v -keystore "$env:USERPROFILE\spotshield-release.jks" -keyalg RSA -keysize 2048 -validity 10000 -alias spotshield
   ```
2. Build an unsigned release APK via Gradle:
   ```powershell
   gradle --no-daemon :app:assembleRelease
   ```
3. Sign with Android Build-Tools `apksigner`:
   ```powershell
   F:\SpotShield-tools\android-sdk\build-tools\36.0.0\apksigner.bat sign `
     --ks "$env:USERPROFILE\spotshield-release.jks" `
     --ks-key-alias spotshield `
     --out F:\SpotShield\release\SpotShield-Web-release-signed.apk `
     F:\SpotShield\app\build\outputs\apk\release\app-release-unsigned.apk
   ```
4. Verify the signature before distributing:
   ```powershell
   F:\SpotShield-tools\android-sdk\build-tools\36.0.0\apksigner.bat verify --verbose F:\SpotShield\release\SpotShield-Web-release-signed.apk
   ```
