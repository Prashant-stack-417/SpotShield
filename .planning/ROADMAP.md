# ROADMAP.md

## Milestone: SpotShield Web v1.0

**Target:** Android app running Spotify Web Player with Spicetify extension support.

---

## Phase 1: Foundation & Core WebView Bridge ✓

**Status:** Complete
**Goal:** Reliable WebView + WebMessageChannel bridge with handshake protocol

### Deliverables

- [x] `PlayerHost` with `WebMessageChannel` bridge (API 28+)
- [x] Handshake protocol: token challenge → port exchange → `handshakeAck`
- [x] Retry logic: 3s timeout, 3 retries on native side
- [x] Re-handshake on page navigation (`onPageStarted`/`onPageCommitVisible`/`onPageFinished`)
- [x] Periodic health checks (JS 5s, Native 10s)
- [x] `BridgeSecurityPolicy` allowlist (`handshakeAck` added)
- [x] Pending message queue (max 24) flush after handshake

### Verification

- [x] Bridge survives page navigation, reload, 10min idle
- [x] Handshake success rate > 99% on stable load

---

## Phase 2: Spicetify Extension Runtime ✓

**Status:** Complete
**Goal:** Isolated out-of-page extension sandbox with Spicetify API compat

### Deliverables

- [x] `ExtensionSandboxHost` (separate WebView at `appassets.androidplatform.net`)
- [x] RPC over `WebMessageChannel` between sandbox and player
- [x] Spicetify API shims: `Player`, `Platform`, `React`, `ReactDOM`, `Menu`, `ContextMenu`, `PopupModal`, `LocalStorage`, `showNotification`, `CosmosAsync`, `Topbar`, `Playbar`, `Keyboard`, `Mousetrap`, `URI`
- [x] `ExtensionRiskScanner` static analysis
- [x] User consent flow (enable/disable per extension)
- [x] Safe Mode (core only)
- [x] Security isolation: block auth tokens, `AuthorizationAPI`, `/v1/me`, native bridges

### Verification

- [x] Third-party extension loads, calls Spicetify APIs, UI modifications visible
- [x] Security scan passes in CI

---

## Phase 3: Mobile-Responsive UI & Theming ✓

**Status:** Complete
**Goal:** Phone-optimized Spotify Web Player with theming

### Deliverables

- [x] Mobile CSS injection (`__spotshieldMobileCss`)
- [x] Bottom navigation bar (Home, Search, Library, Settings)
- [x] Library tab with Liked Songs hub
- [x] Single-column tracklists with ≥48dp row menus
- [x] Mini-player pinned above bottom nav
- [x] Queue bottom sheet with current track pinned
- [x] Now Playing overlay with swipe gestures
- [x] 5 built-in color presets
- [x] Live `--spice-*` CSS variable recoloring
- [x] Custom `color.ini` import
- [x] Custom CSS/snippets injection
- [x] `SpectraClassMatch` + `css-map.json` selector translation

### Verification

- [x] All UI components functional on OnePlus 11 (portrait/landscape)
- [x] Themes apply instantly without reload

---

## Phase 4: Playback Service & Capability Auditing ✓

**Status:** Complete
**Goal:** Background playback with honest capability reporting

### Deliverables

- [x] `PlaybackService` foreground `mediaPlayback` service
- [x] `MediaSession` for lock-screen + Bluetooth AVRCP
- [x] `ACTION_AUDIO_BECOMING_NOISY` auto-pause
- [x] `AudioDeviceCallback` headphone reconnect resume
- [x] Battery optimization shortcut in App Info
- [x] `PlaybackCapabilities`: read real `PlayerAPI` restrictions
- [x] `ShuffleOrderVerifier`: audit track order vs playlist
- [x] `RepeatController`: shuffle/Smart Shuffle/repeat restrictions
- [x] `QueueInspector`: read-only live queue
- [x] Upgrade banner hiding CSS (optional setting)

### Verification

- [x] MediaSession controls work on lock screen and Bluetooth
- [x] Shuffle order audit reports mismatches correctly
- [x] Free-tier restrictions honored (no simulated toggles)

---

## Phase 5: Dashboard UI & Settings

**Status:** In Progress
**Goal:** Local dashboard for theme/extension/setting management

### Deliverables

- [x] Dashboard WebView at `appassets.androidplatform.net`
- [x] Sections: Themes, Colors, Plugins, Snippets, CSS, Library, Settings
- [ ] Theme/color preview and selection
- [ ] Extension management (enable/disable, configure)
- [ ] CSS/snippet editor with syntax highlighting
- [ ] Settings: user agent mode, safe mode, upgrade banner toggle

### Verification

- [ ] Dashboard accessible from player topbar button
- [ ] All settings persist and apply correctly

---

## Phase 6: CI/CD, Build & Distribution

**Status:** In Progress
**Goal:** Reliable automated builds and release pipeline

### Deliverables

- [x] GitHub Actions CI (`ci.yml`) — lint, test, security scan
- [x] GitHub Actions Build (`build.yml`) — debug APK artifacts
- [x] Local Windows build script (`Build-SpotShield.ps1`)
- [x] JS bundler (`scripts/build-bundle.mjs`)
- [x] Security scanner (`scripts/security-scan.mjs`)
- [x] Node.js unit tests (`tests/js/*.test.mjs`)
- [ ] Release signing configuration (keystore secrets)
- [ ] Play Store / F-Droid preparation
- [ ] Version bump automation

### Verification

- [x] CI passes on every push
- [x] Debug APK installs and runs on device
- [ ] Release APK signed consistently

---

## Phase 7: Documentation & Polish

**Status:** Pending
**Goal:** Complete docs and production hardening

### Deliverables

- [x] README.md
- [x] ARCHITECTURE.md
- [x] FEATURE_COMPATIBILITY.md
- [x] REAL_DEVICE_CHECKLIST.md
- [x] SECURITY.md
- [x] CONTRIBUTING.md
- [x] THIRD_PARTY_NOTICES.md
- [x] INSTALL_AND_BUILD.md
- [ ] Error handling & user-facing messages review
- [ ] Accessibility audit (TalkBack, contrast)
- [ ] Performance profiling on low-end devices
- [ ] Crash reporting integration (optional)

### Verification

- [ ] All docs accurate and up to date
- [ ] No critical accessibility issues
- [ ] App stable on target devices

---

## Phase Dependencies

```
Phase 1 (Foundation) → Phase 2 (Extensions) → Phase 3 (UI/Theming)
                                        ↓
Phase 4 (Playback) ←─────────────────────┘
                                        ↓
Phase 5 (Dashboard) ← Phase 2, 3, 4
                                        ↓
Phase 6 (CI/CD) ← All phases
                                        ↓
Phase 7 (Docs/Polish) ← All phases
```

### Phase 8: 5

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 7
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 8 to break down)

### Phase 9: 5

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 8
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 9 to break down)

### Phase 10: 5 Dashboard UI & Settings Local dashboard for theme/extension/setting management

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 9
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 10 to break down)

---

## Success Criteria (v1.0 Release)

1. App launches, loads Spotify Web Player, user signs in and plays music
2. All mobile UI components functional (bottom nav, library, tracklists, mini-player, queue, now-playing)
3. Built-in themes + custom color.ini/CSS work
4. Third-party extensions load, call Spicetify APIs, modify UI
5. MediaSession controls work on lock screen + Bluetooth
6. Shuffle order audit accurate
7. Bridge survives navigation/reload/idle
8. CI builds debug APK; security scan passes
9. Documentation complete
