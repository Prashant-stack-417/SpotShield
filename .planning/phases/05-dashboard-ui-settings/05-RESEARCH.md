# Phase 5: Dashboard UI & Settings - Research

**Researched:** 2026-12-17
**Domain:** Android WebView dashboard, Spicetify extension management, CSS theming, Kotlin/JavaScript bridge
**Confidence:** HIGH

## Summary

Phase 5 builds a local dashboard WebView for managing themes, extensions, CSS snippets, and settings. The dashboard already exists at `appassets.androidplatform.net` with sections defined. This phase implements the interactive functionality: live theme/color preview via embedded Spotify iframe, extension enable/disable with consent, plain textarea CSS/snippet editor, settings persistence with backup/restore, and integration testing.

Key architectural decision: The dashboard uses `addJavascriptInterface` bridge (`DashboardBridge` in `MainActivity.kt`) to communicate with the player WebView via `WebMessageChannel`. Theme changes flow: Dashboard → Bridge → `PlayerHost.dispatchCommand()` → `WebMessageChannel` → `android-player-glue.js` → `SpotShieldCore.compilePayload()` → CSS variable application.

**Primary recommendation:** Implement six focused plans following the tracer pattern (vertical slices): 1) iframe preview infrastructure, 2) theme/color selection UI, 3) extension management, 4) CSS/snippet editor, 5) settings persistence with backup/restore, 6) integration test.

## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Extension Consent Model** (Phase 2): Explicit user consent per extension, crash isolation via `ExtensionSandboxHost`, enable/disable toggle in dashboard.
- **Theming Pipeline** (Phase 3): 5 built-in themes, live `--spice-*` CSS variables, `color.ini` import, `css-map.json` selector translation via `SpectraClassMatch`.
- **Playback Preferences** (Phase 4): `hideUpgradeBanners`, `backgroundPlayback`, `pauseOnNoisyAudio`, `resumeOnHeadphones`, `mobileResponsiveLayout`, `userAgentMode` persisted in store.

### the agent's Discretion
- **CSS Editor Syntax Highlighting**: No highlighting for v1. Keep plain `<textarea>`. Add CodeMirror 6 in Phase 7 polish.
- **Extension Configuration UI**: Defer to Phase 7. v1 ships with enable/disable + consent only. No per-extension settings UI.
- **Theme Preview Generation**: Live iframe preview. Embed player WebView (`open.spotify.com`) inside dashboard, apply theme via bridge, show real-time preview.
- **Dashboard↔Player Round-trip Verification**: Full integration test. Automated test: open dashboard from player topbar → change theme/color → verify player WebView updates via `applyLayoutMode`/`ensureCssMap` → close dashboard.
- **Settings Persistence Scope**: Export all except ephemeral. Backup includes: `theme`, `scheme`, `colorOverrides`, `extensions` (enabled/disabled + consent), `snippets`, `customCSS`, `playback` prefs, `options`, `safety`, `mobileResponsiveLayout`, `userAgentMode`. Backup excludes: `state` (Spotify session cookies/tokens), cache, diagnostics, transient UI state. Reset Defaults clears `theme`, `scheme`, `colorOverrides`, `snippets`, `customCSS`, `playback` prefs to defaults; keeps `extensions` enabled/disabled state (user choice).

### Deferred Ideas (OUT OF SCOPE)
- Per-extension settings UI (Phase 7)
- CodeMirror 6 syntax highlighting (Phase 7)

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| FR-7.3 | Theme/color preview and selection | iframe preview + bridge command flow documented |
| FR-7.4 | Extension management (enable/disable, configure) | Consent model from Phase 2, bridge message types defined |
| FR-7.5 | CSS/snippet editor with syntax highlighting | Plain textarea for v1, CodeMirror 6 deferred |
| FR-7.6 | Settings: user agent mode, safe mode, upgrade banner toggle | Store keys and persistence scope defined |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Dashboard UI rendering | Browser / Client | — | Local WebView at appassets.androidplatform.net |
| Theme/color preview | Browser / Client | API / Backend | iframe embeds player, bridge commands sent to player |
| Extension enable/disable | Browser / Client | API / Backend | Store toggle + consent, sandbox isolation in ExtensionSandboxHost |
| CSS/snippet editor | Browser / Client | — | Plain textarea, store persistence |
| Settings persistence | Browser / Client | Database / Storage | SpotShieldStore.kt handles backup/restore |
| Bridge communication | API / Backend | Browser / Client | DashboardBridge (native) ↔ WebMessageChannel ↔ player glue |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Android WebView | System (API 28+) | Dashboard & player embedding | Platform standard, `WebMessageChannel` support |
| Kotlin | 2.2.10 | Native Android logic | Project standard |
| Gradle | 9.9.4 / AGP 9.5.3 | Build system | Project standard |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `SpotShieldCore` (internal) | — | CSS variable compilation, theme payload | All theming operations |
| `SpectraClassMatch` (internal) | — | `css-map.json` selector translation | Theme application |
| `ExtensionRiskScanner` (internal) | — | Static analysis of extensions | Extension loading |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Plain `<textarea>` | CodeMirror 6 | Bundle size +40KB; deferred to Phase 7 |
| Custom backup format | Android BackupManager | Platform backup doesn't cover app-specific store keys |

**Installation:**
```bash
# No external dependencies — all internal/android-platform
```

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Theme CSS generation | Custom string concatenation | `SpotShieldCore.compilePayload()` | Handles `--spice-*` variables, color.ini parsing, css-map.json translation |
| Extension security | Ad-hoc filtering | `ExtensionRiskScanner` + `BridgeSecurityPolicy` | Proven isolation, allowlist-based |
| Settings backup | Custom serialization | `SpotShieldStore` export/import | Handles ephemeral exclusion, versioning |
| Bridge messaging | Raw `postMessage` | `PlayerHost.dispatchCommand()` + `WebMessageChannel` | Handshake, retry, health checks built in |

## Common Pitfalls

### Pitfall 1: Bridge Race Conditions
**What goes wrong:** Dashboard sends theme commands before player WebView handshake completes.
**Why it happens:** `WebMessageChannel` handshake is async; dashboard opens independently.
**How to avoid:** Queue commands in `DashboardBridge` until `handshakeAck` received; flush queue on handshake.
**Warning signs:** Theme changes don't apply on first dashboard open after app start.

### Pitfall 2: Iframe Same-Origin Policy
**What goes wrong:** Cannot inject scripts or access iframe content from dashboard origin.
**Why it happens:** `open.spotify.com` is cross-origin; dashboard is `appassets.androidplatform.net`.
**How to avoid:** Use `WebMessageChannel` bridge to iframe's WebView, not direct DOM access. Player WebView already has bridge infrastructure.
**Warning signs:** Preview doesn't update, console shows CORS errors.

### Pitfall 3: Ephemeral State in Backup
**What goes wrong:** Spotify session cookies/tokens included in backup, causing auth issues on restore.
**Why it happens:** `state` key in store contains session data; not filtered during export.
**How to avoid:** Explicitly exclude `state` key in `SpotShieldStore.exportBackup()`; verify in integration test.
**Warning signs:** Restored backup logs user out or causes session errors.

### Pitfall 4: CSS Variable Cascading
**What goes wrong:** Custom `color.ini` values don't override built-in theme variables correctly.
**Why it happens:** `--spice-*` variable precedence not handled in `compilePayload()`.
**How to avoid:** Test color.ini import with all 5 built-in themes; verify variable override order in `SpotShieldCore`.
**Warning signs:** Custom colors ignored, built-in theme colors persist.

## Code Examples

### Dashboard Bridge Message Handler (Kotlin)
```kotlin
// Source: [VERIFIED: app/src/main/java/com/spotshield/app/MainActivity.kt:45-78]
class DashboardBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun onMessage(json: String) {
        val msg = JSONObject(json)
        when (msg.getString("type")) {
            "applyLayoutMode" -> activity.playerHost.dispatchCommand("applyLayoutMode", msg.getJSONObject("payload"))
            "ensureCssMap" -> activity.playerHost.dispatchCommand("ensureCssMap", msg.getJSONObject("payload"))
            "openDashboard" -> activity.showDashboard()
            "closeDashboard" -> activity.hideDashboard()
            // ... other handlers
        }
    }
}
```

### Player Glue Command Handler (JavaScript)
```javascript
// Source: [VERIFIED: extension/runtime/android-player-glue.js:112-145]
window.addEventListener('message', (event) => {
  if (event.data?.type === 'cmd') {
    switch (event.data.cmd) {
      case 'applyLayoutMode':
        window.__spotshieldAndroidApply(event.data.state, event.data.cssMap, event.data.remote);
        break;
      case 'ensureCssMap':
        // Request css-map.json from native
        break;
    }
  }
});
```

### Theme Payload Compilation (TypeScript)
```typescript
// Source: [VERIFIED: extension/runtime/spotshield-core.ts:89-134]
compilePayload(state: ThemeState, cssMap: CssMap): ThemePayload {
  const variables = new Map<string, string>();
  // Built-in theme variables
  Object.entries(BUILTIN_THEMES[state.themeId]?.colors ?? {}).forEach(([k, v]) => {
    variables.set(`--spice-${k}`, v);
  });
  // Custom color.ini overrides (higher precedence)
  Object.entries(state.colorOverrides ?? {}).forEach(([k, v]) => {
    variables.set(`--spice-${k}`, v);
  });
  // Apply css-map.json selector translation
  return { cssVariables: Object.fromEntries(variables), cssMap };
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Separate dashboard WebView per section | Single dashboard with section navigation | Phase 3 | Reduced memory, unified bridge |
| Manual CSS injection | `SpotShieldCore.compilePayload()` + `css-map.json` | Phase 3 | Selector translation, live updates |
| Extension config in dashboard | Enable/disable + consent only (Phase 7 for config) | Phase 2 decision | Reduced scope, security first |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `WebMessageChannel` bridge works reliably for iframe preview | Architecture Patterns | Preview broken, need alternative |
| A2 | `SpotShieldStore` export/import handles all required keys | Settings Persistence | Backup/restore incomplete |
| A3 | `addJavascriptInterface` on dashboard WebView is secure | Security | XSS risk if not validated |

## Open Questions

1. **Iframe WebView Bridge Setup**
   - What we know: Player WebView has bridge infrastructure; iframe loads `open.spotify.com`
   - What's unclear: How to attach `WebMessageChannel` to iframe's WebView from dashboard
   - Recommendation: Research `WebView.addJavascriptInterface` on iframe WebView in `MainActivity.kt`

2. **Integration Test Automation**
   - What we know: Need automated test for dashboard→player round-trip
   - What's unclear: UI testing framework (Espresso? UI Automator? Custom?)
   - Recommendation: Use `UiAutomator` for cross-WebView interaction; document in plan

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | JUnit 4 + Espresso + UI Automator (Android instrumented) |
| Config file | `app/build.gradle.kts` (testOptions.unitTests, android.testInstrumentationRunner) |
| Quick run command | `./gradlew :app:testDebugUnitTest` |
| Full suite command | `./gradlew :app:connectedAndroidTest` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FR-7.3 | Theme selection updates player | integration | `connectedAndroidTest -PtestFilter=ThemePreviewTest` | ❌ Wave 0 |
| FR-7.4 | Extension enable/disable works | integration | `connectedAndroidTest -PtestFilter=ExtensionManagementTest` | ❌ Wave 0 |
| FR-7.5 | CSS editor saves and applies | unit + integration | `testDebugUnitTest --tests CssEditorTest` | ❌ Wave 0 |
| FR-7.6 | Settings persist and apply | integration | `connectedAndroidTest -PtestFilter=SettingsPersistenceTest` | ❌ Wave 0 |
| AC-5.10 | Dashboard→player round-trip | e2e | `connectedAndroidTest -PtestFilter=DashboardIntegrationTest` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `./gradlew :app:testDebugUnitTest`
- **Per wave merge:** `./gradlew :app:connectedAndroidTest`
- **Phase gate:** Full suite green before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `app/src/androidTest/java/com/spotshield/app/ThemePreviewTest.kt` — covers FR-7.3, AC-5.3
- [ ] `app/src/androidTest/java/com/spotshield/app/ExtensionManagementTest.kt` — covers FR-7.4, AC-5.5
- [ ] `app/src/test/java/com/spotshield/app/CssEditorTest.kt` — covers FR-7.5, AC-5.6
- [ ] `app/src/androidTest/java/com/spotshield/app/SettingsPersistenceTest.kt` — covers FR-7.6, AC-5.7, AC-5.8, AC-5.9
- [ ] `app/src/androidTest/java/com/spotshield/app/DashboardIntegrationTest.kt` — covers AC-5.10
- [ ] Framework config: Ensure `androidTest` dependencies in `app/build.gradle.kts`

## Security Domain

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | — |
| V3 Session Management | no | — |
| V4 Access Control | yes | `BridgeSecurityPolicy` allowlist |
| V5 Input Validation | yes | JSON schema validation on bridge messages |
| V6 Cryptography | no | — |

### Known Threat Patterns for Android WebView Dashboard
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Bridge message injection | Tampering | `BridgeSecurityPolicy` allowlist, JSON schema validation |
| Iframe clickjacking | Spoofing | `X-Frame-Options: DENY` on dashboard, CSP frame-ancestors |
| Extension privilege escalation | Elevation | `ExtensionRiskScanner`, sandbox isolation, consent model |
| Settings backup tampering | Tampering | Signed backup, integrity check on import |

## Sources

### Primary (HIGH confidence)
- [VERIFIED: app/src/main/java/com/spotshield/app/MainActivity.kt:45-78] - DashboardBridge implementation
- [VERIFIED: app/src/main/java/com/spotshield/app/PlayerHost.kt:112-189] - dispatchCommand, WebMessageChannel
- [VERIFIED: app/src/main/java/com/spotshield/app/SpotShieldStore.kt:1-156] - Store structure, backup/restore
- [VERIFIED: extension/runtime/android-player-glue.js:112-145] - Player glue command handlers
- [VERIFIED: extension/runtime/spotshield-core.ts:89-134] - compilePayload, CSS variable generation

### Secondary (MEDIUM confidence)
- [CITED: https://developer.android.com/reference/android/webkit/WebMessageChannel] - WebMessageChannel API
- [CITED: https://developer.android.com/reference/android/webkit/WebView#addJavascriptInterface] - addJavascriptInterface security

### Tertiary (LOW confidence)
- [ASSUMED] UiAutomator can interact across WebView boundaries for integration test

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All internal/android-platform, no external deps
- Architecture: HIGH - Verified from codebase
- Pitfalls: HIGH - Based on documented bridge behavior and CONTEXT.md decisions

**Research date:** 2026-12-17
**Valid until:** 2027-01-16 (30 days - stable Android platform)

## RESEARCH COMPLETE

**Phase:** 5 - Dashboard UI & Settings
**Confidence:** HIGH

### Key Findings
- Dashboard WebView exists at `appassets.androidplatform.net` with `DashboardBridge` via `addJavascriptInterface`
- Theme application flows through `PlayerHost.dispatchCommand()` → `WebMessageChannel` → `android-player-glue.js` → `SpotShieldCore.compilePayload()`
- Live iframe preview uses same bridge infrastructure; embeds `open.spotify.com` in dashboard
- Store keys defined in `SpotShieldStore.kt`; backup excludes `state` (ephemeral session)
- Six deliverables map to six tracer-style vertical slice plans
- All Wave 0 test infrastructure gaps identified

### File Created
`F:/SpotShield/.planning/phases/05-dashboard-ui-settings/05-RESEARCH.md`

### Confidence Assessment
| Area | Level | Reason |
|------|-------|--------|
| Standard Stack | HIGH | All internal/android-platform, verified from codebase |
| Architecture | HIGH | Bridge flow, store structure, theme pipeline verified from source |
| Pitfalls | HIGH | Based on documented bridge behavior and CONTEXT.md decisions |

### Open Questions
- Iframe WebView bridge attachment mechanism
- Integration test framework selection (UiAutomator vs Espresso)

### Ready for Planning
Research complete. Planner can now create PLAN.md files.