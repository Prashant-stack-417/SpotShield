# Third-Party Notices and License Attribution

SpotShield Web is distributed under the **MIT License** (see [LICENSE](LICENSE)).

To avoid license contamination across incompatible copyleft and permissive upstream projects, SpotShield Web strictly separates **derived/adapted MIT code** from **conceptual architectural references**. No GPL-3.0 or LGPL-2.1 source code has been copied into this repository.

## 1. Derived / Adapted MIT Components

### Spectra (`yooblueyyy/spectra-spotify`)
- **License**: MIT License
- **Attribution**: Copyright (c) 2026 Spectra contributors
- **Scope Used**:
  - `extension/compatibility/classmatch.js` (self-healing CSS class discovery)
  - Architectural foundation for `PlayerHost` WebView lifecycle (`MutableContextWrapper`), isolated local `appassets.androidplatform.net` Dashboard WebView, stylesheet `adoptedStyleSheets` cascading, live CSS variable recoloring, Spicetify compatibility shims, and Marketplace GitHub search & package validation.
- **Deliberate Omissions**:
  - Spectra's hidden-API audio focus bypass (`SpectraFocusFreeAudioManager`) and incoming-call override (`CallKeeper`) were intentionally omitted in favor of public Android `AudioManager` audio focus and noisy-audio disconnect handling.

### Rxri Spicetify Extensions / Adblock (`rxri/spicetify-extensions`)
- **License**: MIT License
- **Scope Inspected**: Audited CSS hide selectors for non-audio web upgrade prompts/billboards (only non-audio visual CSS banner hiding rules adapted cleanly in `spotshield-runtime.js`). Desktop Electron/CEF APIs (`sp://ads/v1/*`, `ProductStateAPI`, `RemoteConfigDebugAPI`) were **not** copied because they do not operate on `open.spotify.com` in Android WebView.

---

## 2. Conceptual References (No Source Code Copied)

The following repositories were inspected for architecture, edge cases, and compatibility limits; **no source files were copied**:

| Project | Repository | License | How Referenced |
|---|---|---|---|
| Spicetify CLI | `spicetify/cli` | LGPL-2.1 | Studied `Spicetify` API surface (`Player`, `Platform`, `PopupModal`, `Menu`, `LocalStorage`) and dynamic runtime fetch of `css-map.json` from GitHub. |
| Spicetify Marketplace | `spicetify/marketplace` | GPL-3.0 / Apache-2.0 / MIT | Consumed public JSON manifests (`resources/blacklist.json`, `resources/snippets.json`) and GitHub topic query conventions over HTTPS. |
| Hush | `coldMEW/Hush` | GPL-3.0 | Conceptual insights on ad metadata classification, `STREAM_MUSIC` mute ownership guards, and Android 15 background media restrictions. |
| Melo | `aarush-io/melo` | GPL-3.0 | Conceptual patterns for `ACTION_AUDIO_BECOMING_NOISY`, `AudioDeviceCallback`, and clean monochrome palette inspiration (`Melo Monochrome` built-in preset). |
| Morphe Patches | `spicetify/morphe-patches` | GPL-3.0 | Architectural comparison confirming native APK bytecode patching cannot be used in a non-root standalone WebView app. |

---

## 3. Build Toolchain and Runtime Dependencies

- **Android SDK & WebView**: Provided by Android / Android Open Source Project and system WebView updates.
- **Kotlin Standard Library & Gradle JVM Plugin**: Apache-2.0 License (`org.jetbrains.kotlin`, Kotlin 2.0.21).
- **JUnit 4** (`junit:junit:4.13.2`, test-only): Eclipse Public License 1.0 (not packaged into APK).
