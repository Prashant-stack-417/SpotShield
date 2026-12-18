---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: "**Target:** Android app running Spotify Web Player with Spicetify extension support."
current_phase: 05
status: unknown
last_updated: "2026-12-18T05:29:02.670Z"
progress:
  total_phases: 10
  completed_phases: 0
  total_plans: 6
  completed_plans: 6
  percent: 100
current_phase_name: dashboard-ui-settings
---

# STATE.md

## Project Status

**Current Phase:** 05
**Overall Progress:** ~85%
**Milestone:** SpotShield Web v1.0

---

## Phase Status Summary

| Phase | Name | Status | Progress |
|-------|------|--------|----------|
| 1 | Foundation & Core WebView Bridge | ✅ Complete | 100% |
| 2 | Spicetify Extension Runtime | ✅ Complete | 100% |
| 3 | Mobile-Responsive UI & Theming | ✅ Complete | 100% |
| 4 | Playback Service & Capability Auditing | ✅ Complete | 100% |
| 5 | Dashboard UI & Settings | 🔄 In Progress | 60% |
| 6 | CI/CD, Build & Distribution | 🔄 In Progress | 80% |
| 7 | Documentation & Polish | ⏳ Pending | 70% |

---

## Recent Decisions & Context

### 2026-12-16: WebMessageChannel Handshake Reliability Fix

**Issue:** Buttons using native bridge (openDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap, playerCommand) failed silently while pure-JS buttons worked.
**Root Cause:** WebMessageChannel handshake between player WebView (JS) and native Android (PlayerHost.kt) not guaranteed to complete. Native set `playerPort` immediately but JS `bridgePort` only after handshake. No ACK, retry, or timeout.
**Fix:** Added handshake ACK from JS to native, retry logic (3s timeout, 3 retries), re-handshake on page navigation, periodic health checks (JS 5s, Native 10s). Added `handshakeAck` to BridgeSecurityPolicy allowlist.
**Files Changed:** `extension/runtime/android-player-glue.js`, `app/src/main/java/com/spotshield/app/PlayerHost.kt`, `core/src/main/java/com/spotshield/core/security/BridgeSecurityPolicy.kt`, `app/src/main/assets/spotshield-player.js` (rebuilt)

### 2026-12-16: Ad Detection & Muting Removed

**Decision:** Removed `AdDetector`, `VolumeGuardLogic`, `AdMuteCoordinatorLogic`, JS mute logic. Kept `PlaybackService` controls and upgrade-banner hide CSS.
**Reason:** Unreliable detection, maintenance burden, not core to Spicetify-on-Android value prop.
**Impact:** Simplified codebase, reduced permissions, faster builds.

---

## Active Blockers

None currently.

---

## Key Technical Context

### Bridge Architecture

- **Player WebView** (`open.spotify.com`): Uses `WebMessageChannel` (API 28+), no `addJavascriptInterface`
- **Dashboard WebView** (`appassets.androidplatform.net`): Uses `addJavascriptInterface` (DashboardBridge)
- **Extension Sandbox WebView** (`appassets.androidplatform.net`): Separate WebView, RPC via `WebMessageChannel` to PlayerHost

### Extension Security Model

- Extensions run out-of-page in `ExtensionSandboxHost`
- Explicit user consent required (enable/disable toggle)
- Static risk scan via `ExtensionRiskScanner` before load
- Safe Mode bypasses all third-party extensions
- Blocked: cookies, auth tokens, `AuthorizationAPI`, `Session`, `/v1/me`, native Android bridges
- `BridgeSecurityPolicy` allowlist for player bridge message types

### Theming Pipeline

1. User selects preset or imports `color.ini`
2. `SpotShieldCore.compilePayload()` generates CSS variables
3. `css-map.json` translates Spicetify selectors to Spotify Web Player selectors
4. Injected via `window.__spotshieldAndroidApply(state, cssMap, remote)`
5. Live recoloring via `--spice-*` CSS custom properties

### Playback Capability Auditing

- Reads real `PlayerAPI.restrictions` (honest Free-tier state)
- `ShuffleOrderVerifier`: compares played order vs playlist sequence
- `RepeatController`: reports shuffle/Smart Shuffle/repeat restrictions
- `QueueInspector`: read-only live queue snapshot
- No simulated toggles — UI reflects actual API capabilities

---

## Next Actions

1. **Complete Phase 5 Dashboard:**
   - Theme/color preview and selection
   - Extension management UI
   - CSS/snippet editor with syntax highlighting
   - Settings persistence

2. **Complete Phase 6 CI/CD:**
   - Release signing configuration
   - Version bump automation

3. **Begin Phase 7 Polish:**
   - Accessibility audit
   - Performance profiling on low-end devices
   - Error handling review

---

## Git State

- **Branch:** main
- **Last Commit:** 98b474a (refactor: remove ad detection and ad muting)
- **Working Tree:** Clean
- **Unpushed:** No

---

## Environment

- **Build:** Windows PowerShell + Gradle 9.9.4 + AGP 9.5.3 + Kotlin 2.2.10
- **Test:** Node.js 22+ (Jest-like test runner via `node --test`)
- **Target Device:** OnePlus 11 (Android 14), API 28+
- **Spotify Tier:** Free (primary test), Premium (verification)
