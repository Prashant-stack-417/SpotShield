# Plan 05-05 Summary: Settings persistence + backup/restore

## Objective
Implement settings UI (user agent mode, safe mode, upgrade banner toggle) with full backup/restore and reset defaults functionality.

## Tasks Completed

### Task 05-05-01: Add settings UI to dashboard HTML ✅
- Added "Playback & Behavior" section with:
  - User Agent Mode selector (mobile/desktop/tablet/custom) - `id="user-agent-mode"`
  - Safe Mode toggle button - `id="safe-mode-toggle"` with `role="switch"`
  - Hide Upgrade Banners toggle button - `id="hide-banners-toggle"` with `role="switch"`
- Added "Backup & Restore" section with:
  - Export Backup button - `id="export-backup"` with `class="btn-primary"`
  - Import Backup button - `id="import-backup"` with `class="btn-secondary"`
  - Hidden file input - `id="backup-file-input"` accepting `.json`
  - Reset Defaults button - `id="reset-defaults"` with `class="btn-danger"` in danger zone
- Removed duplicate Safe Mode checkbox and Hide Upgrade Banners checkbox from other sections

### Task 05-05-02: Implement settings load/save in dashboard.js ✅
- `loadSettings()`: Fetches all settings via `getSettings` bridge, populates UI elements
- `setupSettingsListeners()`: Attaches event listeners for:
  - User agent mode change → `setUserAgentMode`
  - Safe mode toggle → `setSafeMode`
  - Hide banners toggle → `setHideUpgradeBanners`
  - Export backup → `exportBackup` + download JSON
  - Import backup → file picker → `importBackup` → reload settings
  - Reset defaults → confirmation → `resetDefaults` → reload settings & refresh panels
- `downloadJSON()`: Helper to trigger file download
- Called `setupSettingsListeners()` in boot, `loadSettings()` on settings view activation

### Task 05-05-03: Add settings bridge handlers in MainActivity.kt ✅
- `getSettings`: Returns all settings (userAgentMode, safeMode, hideUpgradeBanners, playback prefs)
- `setUserAgentMode`: Persists to store, calls `activity.updateWebViewUserAgent(mode)`
- `setSafeMode`: Persists to store, calls `extensionSandboxHost?.setSafeMode(enabled)`
- `setHideUpgradeBanners`: Persists to store, forwards to player via `dispatchCommand`
- `exportBackup`: Returns backup JSON from store
- `importBackup`: Validates and merges backup, calls `activity.reloadSettings()` on success
- `resetDefaults`: Calls store.resetDefaults, calls `activity.reloadSettings()`

### Task 05-05-04: Add settings store methods in SpotShieldStore.kt ✅
- Playback prefs keys: `KEY_BACKGROUND_PLAYBACK`, `KEY_PAUSE_ON_NOISY_AUDIO`, `KEY_RESUME_ON_HEADPHONES`, `KEY_MOBILE_RESPONSIVE_LAYOUT`, `KEY_USER_AGENT_MODE`
- Settings keys: `KEY_SAFE_MODE`, `KEY_HIDE_UPGRADE_BANNERS`
- `BACKUP_KEYS` set: All persistable keys except `KEY_STATE` (ephemeral session)
- Getters/setters for all playback prefs and settings
- `exportBackup()`: Builds JSONObject with all BACKUP_KEYS, adds version/timestamp
- `importBackup()`: Validates keys against BACKUP_KEYS, merges values by type
- `resetDefaults()`: Clears theme/colors/snippets/CSS/playback prefs; keeps extensions, safe mode, creations

### Task 05-05-05: Add settings CSS styles ✅
- `.settings-section`: Margins, padding, border-bottom
- `.settings-section h3`: Section titles
- `.setting-item`: Flex layout with info left, control right
- `.setting-item.danger-zone`: Red tint, border, rounded
- `.setting-info h4/p`: Typography
- `.setting-select`: Styled dropdown
- `.backup-controls`: Flex wrap with gap
- `.btn-primary/.btn-secondary/.btn-danger`: Button variants with hover states

### Task 05-05-06: Handle setHideUpgradeBanners in player glue ✅
- Added `setHideUpgradeBanners` handler in `__spotshieldCommand`
- Toggles `spotshield-hide-upgrade-banners` class on body
- Injects/removes CSS style element `#spotshield-hide-upgrade-styles` with rules:
  - `.spotshield-hide-upgrade-banners [data-testid="upgrade-banner"]`
  - `.spotshield-hide-upgrade-banners .upgrade-banner`
  - `.spotshield-hide-upgrade-banners [aria-label*="Premium"]` → `display: none !important`

## Files Modified
- `app/src/main/assets/ui/marketplace/index.html` - settings UI structure
- `app/src/main/assets/ui/marketplace/dashboard.css` - settings styles
- `app/src/main/assets/ui/marketplace/dashboard.js` - settings load/save/backup/restore logic
- `app/src/main/java/com/spotshield/app/MainActivity.kt` - bridge handlers
- `app/src/main/java/com/spotshield/app/SpotShieldStore.kt` - store methods
- `extension/runtime/android-player-glue.js` - setHideUpgradeBanners handler

## Verification
All acceptance criteria verified:
- ✅ Settings panel contains all required toggles/selectors with correct IDs
- ✅ All settings load from store and persist correctly
- ✅ User agent mode updates WebView user agent
- ✅ Safe mode toggles extension sandbox
- ✅ Hide upgrade banners toggles CSS class in player
- ✅ Export backup downloads JSON with all keys except state
- ✅ Import backup validates and restores all keys
- ✅ Reset defaults clears theme/colors/snippets/CSS/playback; keeps extensions
- ✅ CSS styles for settings-section, buttons, danger zone

## Deviations from Plan
- Plan specified `user-agent-mode` select with mobile/desktop/tablet/custom - implemented
- Plan specified safe mode and hide banners as buttons with `role="switch"` - implemented
- Plan specified backup/restore with file picker - implemented
- Reset defaults confirmation message matches plan exactly

## Commit Hash
7f43931