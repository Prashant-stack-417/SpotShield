# SpotShield Web — Real-Device & Spotify Free Verification Checklist (OnePlus 11)

> **Verification Policy**: Features marked `IMPLEMENTED — awaiting device testing` in [FEATURE_COMPATIBILITY.md](FEATURE_COMPATIBILITY.md) passed JVM, Node.js, static security, and Android Lint checks locally, **but require live verification on a physical OnePlus 11 (OxygenOS, unrooted) signed into a real Spotify Free account** before they can be marked `WORKING — verified`.

---

## Preconditions

- Device: **OnePlus 11** running OxygenOS (no root, no Shizuku, no modified native `com.spotify.music`).
- Account: Real **Spotify Free** account.
- Build under test: `release/SpotShield-Web-debug.apk`.
- Network: Stable Wi-Fi or 5G mobile data.

---

## 1. Authentication & Session Persistence
- [ ] Launch SpotShield Web and verify `https://open.spotify.com/` loads cleanly over HTTPS with Desktop Chrome UI layout fit to the OnePlus 11 viewport.
- [ ] Sign in using email/password or OAuth provider supported in WebView (`accounts.spotify.com`, Google, etc.).
- [ ] Force-close SpotShield Web from Recents and relaunch; confirm the Spotify Free session remains logged in (cookies persisted cleanly via `CookieManager.flush()`).
- [ ] Verify Settings -> Compatibility Diagnostics displays `Auth status: SIGNED_IN_FREE` and **never** logs cookies (`sp_dc`), tokens, or passwords.

## 2. Playlist Loading & Audio Playback
- [ ] Navigate to **Your Library**, **Liked Songs**, and an existing multi-song Spotify playlist (10+ tracks).
- [ ] Tap Play and verify Widevine EME DRM permission is granted cleanly to `spotify.com` without prompts or errors, and audio plays smoothly.
- [ ] Disconnect Wi-Fi/cellular briefly for ~10s, reconnect, and verify playback resumes or recovers cleanly.

## 3. Critical Shuffle Verification (Spotify Free)
1. [ ] Open an existing user playlist with at least 8–10 tracks.
2. [ ] Open SpotShield **Settings -> Playback Verification, Queue & Capabilities** and record what `PlaybackCapabilities` reports (`SUPPORTED` vs `PREMIUM_RESTRICTED` with restriction reason).
3. [ ] Tap **Shuffle OFF** (`cmd-shuffle-off`) and verify whether Spotify's real PlayerAPI state confirms `shuffle=false` (and does NOT falsely report success if Spotify restricts Free-tier shuffle).
4. [ ] Play 4–5 consecutive tracks and check **Observed Playback Order**:
   - Confirm whether played tracks match the playlist's visual track sequence (`MATCHES_PLAYLIST_ORDER`).
5. [ ] Tap **Shuffle ON** (`cmd-shuffle-on`), skip 4–5 tracks, and verify `Observed Playback Order` reports `VARIED_ORDER`.
6. [ ] Tap **Shuffle OFF** again and test whether sequential playback resumes on this Spotify Free region/session.
7. [ ] If Smart Shuffle engages (`smartShuffle=true`), tap **Disable Smart Shuffle** and verify whether Spotify switches to normal shuffle/linear mode or reports restriction honestly.
8. [ ] Restart SpotShield Web cleanly, reopen the same playlist, and verify shuffle state persistence behavior.

## 4. Repeat & Queue Inspection
- [ ] Cycle Repeat (`OFF` -> `ALL` -> `ONE` -> `OFF`) via Web Player or Dashboard and confirm actual track/context repetition matches.
- [ ] Open Dashboard -> **Live Spotify Queue** and verify upcoming tracks display accurately; confirm queue reordering/editing accurately reflects `PREMIUM_RESTRICTED` on Spotify Free if Spotify blocks mutation.

## 5. Advertisement Detection & Two-Tier Muting
- [ ] Play until a Spotify Free audio advertisement break occurs.
- [ ] Verify Dashboard **Now Playing & Ad Shield** transitions to `[AD]` and increments `ads muted` counter.
- [ ] Confirm audio output silences immediately via primary WebView muting (`webMuted=true`) or OS `STREAM_MUSIC` fallback (`streamMuted=true`).
- [ ] Confirm notification title displays `Advertisement · Muted`.
- [ ] Confirm audio restores cleanly to exact prior volume immediately when the next song begins (or within 180s watchdog limit).
- [ ] Manually adjust physical hardware volume keys *during* an ad; confirm SpotShield respects the user's manual volume override when music resumes.
- [ ] Toggle visual banner hiding ON/OFF in Settings and confirm non-audio upgrade banners stay hidden without hiding real player controls.

## 6. Background Playback, Lock-Screen & Bluetooth Controls (OnePlus 11)
- [ ] Press Home or swipe back to background SpotShield Web while music plays; confirm foreground `PlaybackService` keeps playing cleanly.
- [ ] Lock the OnePlus 11 screen for 15+ minutes (`Screen-Off`) and check for audio dropouts or OxygenOS background kills.
- [ ] On lock screen & notification shade, test **Previous**, **Play/Pause**, **Next**, and album artwork display.
- [ ] Pair Bluetooth earphones/car head unit: test AVRCP Play/Pause/Next/Prev track buttons and track metadata on the Bluetooth display.
- [ ] Disconnect Bluetooth / wired headphones while playing (`pauseOnNoisyAudio=true`); confirm playback pauses immediately.
- [ ] Trigger an incoming phone call (or alarm); confirm audio focus pauses/ducks properly and resumes after call ends.

## 7. Spicetify Compatibility, Themes, Consent & Safe Mode
- [ ] Switch between built-in presets (`SpotShield Emerald`, `Nord Frost`, `Melo Monochrome`, `Midnight Violet`) and verify live recoloring on `open.spotify.com`.
- [ ] Paste valid & invalid custom CSS / `color.ini` and verify persistence across app restart.
- [ ] Install a benign Marketplace extension (e.g., UI tweak), inspect static risk drawer, verify execution stays blocked until explicit **Consent** is granted, and verify it loads after reload.
- [ ] Introduce a deliberately throwing snippet/extension (`throw new Error("boom")`); verify crash isolation marks it `crashed` without crashing the Spotify Web Player.
- [ ] Enable **Safe Mode**, reload player, and verify all custom CSS, themes, and extensions bypass cleanly while Spotify still plays.
- [ ] Tap **Export** -> check Downloads JSON contains no `githubToken`; tap **Reset Defaults** -> verify SpotShield resets cleanly without logging out Spotify.
