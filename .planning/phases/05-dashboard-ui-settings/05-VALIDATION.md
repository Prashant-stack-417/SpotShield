---
phase: "05"
slug: "dashboard-ui-settings"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-17"
---

# Phase 05 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | JUnit 4 + Espresso + UI Automator (Android instrumented) |
| **Config file** | `app/build.gradle.kts` (testOptions.unitTests, android.testInstrumentationRunner) |
| **Quick run command** | `./gradlew :app:testDebugUnitTest` |
| **Full suite command** | `./gradlew :app:connectedAndroidTest` |
| **Estimated runtime** | ~120 seconds |

---

## Sampling Rate

- **After every task commit:** Run `./gradlew :app:testDebugUnitTest`
- **After every plan wave:** Run `./gradlew :app:connectedAndroidTest`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 180 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 05-01-01 | 01 | 1 | FR-7.3 | T-05-01 | Bridge allowlist enforced | integration | `connectedAndroidTest -PtestFilter=ThemePreviewTest` | ❌ W0 | ⬜ pending |
| 05-02-01 | 02 | 1 | FR-7.3 | T-05-02 | Color scheme validation | integration | `connectedAndroidTest -PtestFilter=ColorSelectionTest` | ❌ W0 | ⬜ pending |
| 05-03-01 | 03 | 2 | FR-7.4 | T-05-03 | Consent required for enable | integration | `connectedAndroidTest -PtestFilter=ExtensionManagementTest` | ❌ W0 | ⬜ pending |
| 05-04-01 | 04 | 2 | FR-7.5 | T-05-04 | Input sanitized on save | unit | `testDebugUnitTest --tests CssEditorTest` | ❌ W0 | ⬜ pending |
| 05-05-01 | 05 | 3 | FR-7.6 | T-05-05 | Ephemeral excluded from backup | integration | `connectedAndroidTest -PtestFilter=SettingsPersistenceTest` | ❌ W0 | ⬜ pending |
| 05-06-01 | 06 | 3 | AC-5.10 | T-05-06 | End-to-end bridge verified | e2e | `connectedAndroidTest -PtestFilter=DashboardIntegrationTest` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `app/src/androidTest/java/com/spotshield/app/ThemePreviewTest.kt` — covers FR-7.3, AC-5.3
- [ ] `app/src/androidTest/java/com/spotshield/app/ColorSelectionTest.kt` — covers FR-7.3, AC-5.4
- [ ] `app/src/androidTest/java/com/spotshield/app/ExtensionManagementTest.kt` — covers FR-7.4, AC-5.5
- [ ] `app/src/test/java/com/spotshield/app/CssEditorTest.kt` — covers FR-7.5, AC-5.6
- [ ] `app/src/androidTest/java/com/spotshield/app/SettingsPersistenceTest.kt` — covers FR-7.6, AC-5.7, AC-5.8, AC-5.9
- [ ] `app/src/androidTest/java/com/spotshield/app/DashboardIntegrationTest.kt` — covers AC-5.10
- [ ] Framework config: Ensure `androidTest` dependencies in `app/build.gradle.kts`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual theme preview accuracy | FR-7.3 | Visual regression requires human eye | Open dashboard, select each theme, verify iframe preview matches player |
| Extension consent UX flow | FR-7.4 | User interaction required | Enable extension, verify consent dialog appears, verify deny blocks enable |
| Backup/restore across app reinstall | FR-7.6 | Requires full app uninstall/install | Export backup, uninstall app, reinstall, import backup, verify all settings restored |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 180s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending