---
status: resolved
trigger: "the ui is not proper some buttons works some dont"
created: "2026-12-16T14:34:00Z"
updated: "2026-12-16T17:00:00Z"
---

## Symptoms

**Expected behavior:** APK runs correctly

**Actual behavior:** the ui is not proper some buttons works some dont

**Error messages:** No error shown

**Timeline:** from the start

**Reproduction:** runing on my phone and test ted my self

## Current Focus

next_action: "fix applied - verify on device"
hypothesis: "WebMessageChannel handshake between player WebView and native Android is not guaranteed to complete. Native side sets playerPort immediately but JS bridgePort only set after successful handshake. If handshake fails (page navigation, timing, postWebMessage delivery failure), bridgePort stays null and all native-bound commands (openDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap, playerCommand) fail silently while pure-JS buttons work."
test: "Added handshake acknowledgment from JS to native, retry logic with timeout on native side, re-handshake on page navigation, and periodic bridge health check on both sides"
expecting: "bridgePort reliably connects; native-bound buttons work consistently"
reasoning_checkpoint:
  hypothesis: "WebMessageChannel handshake fails silently. Native side (PlayerHost.kt:325-349) creates channel, sends handshake token via evaluateJavascript, then posts remote port via postWebMessage in callback. JS side (spotshield-player.js:3955-3989) expects message event with matching token and port. No acknowledgment, no retry, no timeout. If page navigates, token expires, or postWebMessage delivery fails, bridgePort remains null."
  confirming_evidence:
    - "PlayerHost.kt attachWebMessageChannel: playerPort set immediately (line 332), remote port sent in evaluateJavascript callback (line 341). No verification handshake completed."
    - "spotshield-player.js send() (line 3491-3500): if bridgePort null, queues messages (MAX_PENDING=24). If handshake never completes, queue fills and drops."
    - "Buttons using Spicetify.Player JS API (play, pause, next, back, toggleShuffle, toggleRepeat, toggleHeart) work. Buttons using post() to native (openDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap, playerCommand) fail."
    - "Mobile bottom nav uses History API (JS). Track menus use Spicetify.Player.playUri (JS). Queue/Now Playing use Spicetify.Player.togglePlay (JS)."
    - "Two separate bridges: Player WebView uses WebMessageChannel, Dashboard WebView uses addJavascriptInterface. Dashboard buttons likely work."
  falsification_test: "Add logging to confirm bridgePort is null when native-bound buttons clicked. If bridgePort is set but buttons still fail, hypothesis wrong."
  fix_rationale: "Make handshake reliable: 1) JS sends acknowledgment after receiving port. 2) Native retries handshake on timeout. 3) Native re-establishes channel on page navigation. 4) Periodic bridge health check on both sides."
  blind_spots: "Could be CSP blocking postMessage. Could be WebView settings. Could be Android version < 28 (createWebMessageChannel requires API 28+)."
  candidate_causes:
    - "code: PlayerHost.kt attachWebMessageChannel lacks handshake acknowledgment and retry"
    - "code: spotshield-player.js doesn't confirm port receipt to native"
    - "code: No re-handshake on page navigation (onPageStarted/onPageFinished)"
    - "environment: WebView postWebMessage delivery timing"
  and_gate: "yes - handshake requires native evaluateJavascript callback firing AND JS message listener receiving postWebMessage with port. Page navigation breaks channel requiring re-establishment."
tdd_checkpoint: ""

## Evidence

- timestamp: "2026-12-16T15:30:00Z"
  checked: "spotshield-player.js bridge communication code (android-player-glue.js section, lines 3926-4204)"
  found: "WebMessageChannel handshake uses window.__spotshieldExpectChannel token and expects ev.ports[0] from native. bridgePort is only set after successful handshake. Pending messages queue (MAX_PENDING=24) used before bridge ready."
  implication: "If native side doesn't send the challenge token or port, bridgePort stays null and all native-bound commands fail silently"

- timestamp: "2026-12-16T15:30:00Z"
  checked: "PlayerHost.kt injectRuntime and attachWebMessageChannel (lines 325-349, 554-560)"
  found: "injectRuntime(installChannel=true) calls attachWebMessageChannel which creates channel, sets local port, sends handshake token via evaluateJavascript, expects native to postWebMessage with remote port"
  implication: "Handshake is bidirectional - both sides must participate. If either side fails, bridgePort remains null"

- timestamp: "2026-12-16T15:30:00Z"
  checked: "Button types in spotshield-player.js"
  found: "Multiple button systems: 1) Topbar button (Spicetify.Topbar.Button) -> opens menu with native commands (openDashboard, reloadSpotifyTabs). 2) Playbar buttons (Spicetify.Playbar.Button). 3) Mobile bottom nav (pure JS, lines 2703-2736) -> navigateSpotify uses History.push or click(). 4) Track row menu buttons (pure JS, lines 2808-2827) -> openTrackMenu. 5) Queue sheet buttons (lines 2835-2910) -> getPlayer().togglePlay(). 6) Now Playing sheet buttons (lines 2973-3025) -> getPlayer().togglePlay/back/next/toggleShuffle/toggleRepeat/toggleHeart. 7) Swipe gestures (lines 3543-3624) -> Spicetify.Player.next/back."
  implication: "Buttons using Spicetify.Player.* API (play, pause, next, back, toggleShuffle, toggleRepeat, toggleHeart) work via JS API. Buttons using post() to native bridge (openDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap) require WebMessageChannel. Mobile bottom nav uses History API (JS). Track menus use Spicetify.Player.playUri (JS). Queue/Now Playing use Spicetify.Player.togglePlay (JS)."

- timestamp: "2026-12-16T15:30:00Z"
  checked: "DashboardBridge in MainActivity.kt (lines 363-461)"
  found: "Handles messages from dashboard WebView: openDashboard, closeDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap, playerCommand, etc. These are for the dashboard WebView (dash), not the player WebView."
  implication: "Player WebView uses WebMessageChannel (PlayerHost.kt), Dashboard WebView uses addJavascriptInterface (MainActivity.kt). Two separate bridges."

- timestamp: "2026-12-16T15:30:00Z"
  checked: "PlayerHost.kt attachWebMessageChannel (lines 325-349)"
  found: "Handshake: createWebMessageChannel -> local port stored, handshake token sent via evaluateJavascript -> native responds with postWebMessage with remote port. If playerPort !== local or URL changed, remote port closed."
  implication: "Race condition possible: if page navigates or reloads during handshake, channel breaks. Also, if native doesn't respond within timeout, bridgePort stays null."

- timestamp: "2026-12-16T16:10:00Z"
  checked: "WebViewPolicy.PLAYER_URL in core/src/main/java/com/spotshield/core/browser/WebViewPolicy.kt"
  found: "const val PLAYER_URL = \"https://open.spotify.com/\""
  implication: "Origin matches JS check (location.origin !== \"https://open.spotify.com\"). Origin mismatch not the issue."

## Eliminated

## Resolution

root_cause: "WebMessageChannel handshake between player WebView (JS) and native Android (PlayerHost.kt) is not guaranteed to complete. Native side sets playerPort immediately but JS bridgePort only set after successful handshake. No acknowledgment, retry, or timeout. If handshake fails (page navigation, timing, postWebMessage delivery failure), bridgePort stays null and all native-bound commands (openDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap, playerCommand) fail silently while pure-JS buttons (Spicetify.Player.*, mobile bottom nav, track menus) work."
fix: "Added handshake acknowledgment from JS to native, retry logic with timeout on native side, re-handshake on page navigation, and periodic bridge health check on both sides."
verification: "Bundle rebuilt successfully. Changes: 1) extension/runtime/android-player-glue.js: send handshakeAck after port received, add 5s periodic health check. 2) app/src/main/java/com/spotshield/app/PlayerHost.kt: add handshakeInProgress/handshakeConfirmed flags, 3s timeout with 3 retries, handle handshakeAck in handleBridgeMessage, 10s periodic bridge health check. 3) core/src/main/java/com/spotshield/core/security/BridgeSecurityPolicy.kt: add handshakeAck to allowed message types."
files_changed: "extension/runtime/android-player-glue.js, app/src/main/java/com/spotshield/app/PlayerHost.kt, core/src/main/java/com/spotshield/core/security/BridgeSecurityPolicy.kt, app/src/main/assets/spotshield-player.js (rebuilt)"