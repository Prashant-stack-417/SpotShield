# GSD Debug Knowledge Base

Resolved debug sessions. Used by `gsd-debugger` to surface known-pattern hypotheses at the start of new investigations.

---

## ui-buttons-not-working — Some UI buttons work, some don't in Spotify WebView player
- **Date:** 2026-12-16
- **Error patterns:** buttons not working, WebMessageChannel, bridge communication, native commands failing
- **Root cause(s):** WebMessageChannel handshake between player WebView (JS) and native Android (PlayerHost.kt) is not guaranteed to complete. Native side sets playerPort immediately but JS bridgePort only set after successful handshake. No acknowledgment, retry, or timeout. If handshake fails (page navigation, timing, postWebMessage delivery failure), bridgePort stays null and all native-bound commands (openDashboard, reloadSpotifyTabs, applyLayoutMode, ensureCssMap, playerCommand) fail silently while pure-JS buttons (Spicetify.Player.*, mobile bottom nav, track menus) work.
- **Fix:** Added handshake acknowledgment from JS to native, retry logic with timeout on native side, re-handshake on page navigation, and periodic bridge health check on both sides.
- **Files changed:** extension/runtime/android-player-glue.js, app/src/main/java/com/spotshield/app/PlayerHost.kt, core/src/main/java/com/spotshield/core/security/BridgeSecurityPolicy.kt, app/src/main/assets/spotshield-player.js (rebuilt)
- **Why not caught:** No gate existed for this class (WebMessageChannel handshake reliability). No integration test verified native bridge commands after page navigation.
- **Recurrence guard:** Handshake acknowledgment protocol + retry logic + periodic health checks on both JS and native sides. Added "handshakeAck" message type to BridgeSecurityPolicy allowlist.

---