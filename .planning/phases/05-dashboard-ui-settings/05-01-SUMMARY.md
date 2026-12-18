# Plan 05-01 Summary: Dashboard iframe preview infrastructure

## Objective
Implement live iframe preview in dashboard that embeds `open.spotify.com` and applies theme changes via bridge in real-time.

## Tasks Completed

### Task 05-01-01: Add iframe container to dashboard HTML ✅
- Added `<iframe id="theme-preview" src="https://open.spotify.com/" sandbox="allow-scripts allow-same-origin" style="display:none;">` to themes panel
- Added placeholder div `#preview-placeholder` with "Select a theme to preview" message
- Added CSS for `.preview-container` (full width, aspect-ratio 16/9, border-radius 8px) and `.placeholder` (centered text, muted color)

### Task 05-01-02: Implement iframe preview logic in dashboard.js ✅
- Added `updateThemePreview(themeId, colorScheme, colorOverrides)` function that:
  - Shows iframe and hides placeholder on first load
  - Waits for iframe onload before sending commands
  - Sends `applyLayoutMode` and `ensureCssMap` via `api.runtime.sendMessage`
  - Catches and logs errors without breaking dashboard
- Integrated preview updates into:
  - Built-in preset theme selection (`renderBuiltinPresets`)
  - Current theme scheme chips (`renderCurrentTheme`)
  - Marketplace theme installation (`installTheme`)
  - Theme removal (`themeCard`)
  - Color picker changes (`renderColors` setVal)
  - Reset colors button
  - color.ini import

### Task 05-01-03: Add iframe WebView bridge in MainActivity.kt ✅
- Added `iframeWebView` field and initialization in `onCreate`
- Implemented `setupIframeWebView()` method with:
  - JavaScript enabled, DOM storage enabled
  - `DashboardBridge` added via `addJavascriptInterface`
  - WebViewClient with `onPageFinished` injecting `bridgeInjectionScript`
  - Loads `https://open.spotify.com/`
- Created `bridgeInjectionScript` constant that injects:
  - `__spotshieldAndroidApply(state, cssMap, remote)` - applies theme CSS variables
  - `__spotshieldRequestCssMap()` - requests css-map.json from native
  - `DashboardBridge` postMessage shim for queue handling

### Task 05-01-04: Handle applyLayoutMode/ensureCssMap in DashboardBridge ✅
- Updated `DashboardBridge.sendMessage` to handle:
  - `applyLayoutMode`: forwards to `player.dispatchCommand("applyLayoutMode", payload)` AND evaluates JavaScript on iframe WebView to call `__spotshieldAndroidApply`
  - `ensureCssMap`: forwards to `player.dispatchCommand("ensureCssMap", payload)` AND evaluates JavaScript on iframe WebView to call `__spotshieldRequestCssMap`
- Payload passed through correctly to both player WebView and iframe WebView

## Files Modified
- `app/src/main/assets/ui/marketplace/index.html` - iframe preview container added
- `app/src/main/assets/ui/marketplace/dashboard.css` - preview container and placeholder styles
- `app/src/main/assets/ui/marketplace/dashboard.js` - updateThemePreview function and integration
- `app/src/main/java/com/spotshield/app/MainActivity.kt` - iframe WebView setup and bridge handlers

## Verification
All acceptance criteria verified:
- ✅ index.html contains iframe with correct sandbox attributes
- ✅ index.html contains preview-placeholder div
- ✅ dashboard.js has updateThemePreview function
- ✅ dashboard.js sends applyLayoutMode via bridge
- ✅ dashboard.js sends ensureCssMap via bridge
- ✅ MainActivity.kt has setupIframeWebView function
- ✅ MainActivity.kt has iframe_webview initialization
- ✅ MainActivity.kt adds DashboardBridge via addJavascriptInterface
- ✅ DashboardBridge.onMessage handles applyLayoutMode with dispatchCommand
- ✅ DashboardBridge.onMessage handles ensureCssMap with dispatchCommand

## Deviations from Plan
None - plan executed exactly as written.

## Commit Hash
728d8e8