# Contributing to SpotShield Web

Thank you for helping improve SpotShield Web! Please follow these architectural, security, and verification standards before submitting pull requests.

## Branch Workflow

- Open pull requests targeting `main` (the Kotlin shell) or `feat/react-native` (the React Native `0.89.1` Android shell).
- Keep commits linear and clean (`git rebase main` instead of redundant merge commits).
- Required GitHub Actions checks (`SpotShield JS Runtime and Security Scan`, `SpotShield Android Build and Lint`, and `RN Verify & Debug APK` when touching `react-native/`) must pass before merging.

## Engineering & Integrity Rules

1. **Preserve Authentic Spotify Playback**:
   - Do not fake shuffle, repeat, or queue controls with an independent local player queue.
   - Surface Spotify Web Player `restrictions` honestly (`SUPPORTED`, `PREMIUM_RESTRICTED`, `UNSUPPORTED_BY_SESSION`, `NO_ACTIVE_SESSION`).
2. **Security Boundaries**:
   - Never disable TLS/SSL certificate validation or permit `usesCleartextTraffic="true"`.
   - Never expose authentication tokens, Spotify cookies (`sp_dc`, `sp_key`), GitHub tokens, or privileged Android APIs to `open.spotify.com` or Spicetify extensions.
   - All third-party JavaScript extensions must run behind explicit user consent and crash isolation.
3. **License Hygiene**:
   - SpotShield Web is MIT-licensed. Do **not** copy GPL or LGPL code into this repository. Record any MIT attributions in `THIRD_PARTY_NOTICES.md`.
4. **Device vs Automated Honesty**:
   - Never claim a Spotify Free or OxygenOS behavior is verified unless tested on real hardware with a real account. Distinguish JVM/Node automated checks from device checks in `docs/FEATURE_COMPATIBILITY.md`.

## Local Verification Commands

```powershell
# Bundle JS assets, run all JVM & JS tests, Android Lint, security scan, and output release APK
powershell -ExecutionPolicy Bypass -File .\Build-SpotShield.ps1
```
