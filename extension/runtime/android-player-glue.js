/*
 * SpotShield Web — Android WebView Glue
 * Runs inside open.spotify.com and bridges telemetry & user-requested playback commands
 * with PlayerHost.java/kt without exposing native settings or tokens to the page.
 */
(function () {
  "use strict";
  if (window.__spotshieldAndroidGlue) return;
  window.__spotshieldAndroidGlue = true;

  const send = (obj) => {
    try {
      if (window.SpotShieldAndroid && typeof window.SpotShieldAndroid.post === "function") {
        window.SpotShieldAndroid.post(JSON.stringify(obj));
      }
    } catch {}
  };

  window.__spotshieldHost = (json) => {
    try {
      const m = JSON.parse(json);
      if (m && m.type) send(m);
    } catch {}
  };

  window.__spotshieldAndroidApply = (state, cssMap, remote) => {
    const p = window.SpotShieldCore.compilePayload(state, remote || null, { platform: "android" });
    p.cssMap = cssMap || null;
    if (window.__spotshield) window.__spotshield.apply(p);
    else window.__spotshieldPendingPayload = p;
  };
  window.__spectraAndroidApply = window.__spotshieldAndroidApply;

  // Command handler called by Android (MediaSession controls or Settings panel).
  window.__spotshieldCommand = async (cmd) => {
    const rt = window.__spotshield;
    const S = window.Spicetify;
    if (!rt || !rt.playback) return { ok: false, reason: "Runtime not ready" };
    const pb = rt.playback;
    const action = typeof cmd === "string" ? cmd : (cmd && cmd.action) || "";
    try {
      switch (action) {
        case "play": S && S.Player && S.Player.play(); return { ok: true };
        case "pause": S && S.Player && S.Player.pause(); return { ok: true };
        case "toggle": S && S.Player && S.Player.togglePlay(); return { ok: true };
        case "next": S && S.Player && S.Player.next(); return { ok: true };
        case "prev": S && S.Player && S.Player.back(); return { ok: true };
        case "setShuffle": return await pb.setShuffleVerified(!!(cmd && cmd.value));
        case "disableSmartShuffle": return await pb.disableSmartShuffleVerified();
        case "setRepeat": return await pb.setRepeatVerified(cmd && cmd.value);
        case "addToQueue": return await pb.addToQueueVerified(cmd && cmd.uri);
        case "refreshState": {
          await pushCapabilitiesAndOrder();
          return { ok: true };
        }
        default:
          if (action.startsWith("seek:")) {
            S && S.Player && S.Player.seek(parseInt(action.substring(5), 10) || 0);
            return { ok: true };
          }
          return { ok: false, reason: "Unknown command" };
      }
    } catch (e) {
      return { ok: false, reason: String(e && e.message || e) };
    }
  };

  const visible = (b) => {
    if (!b || !b.isConnected) return false;
    if (b.checkVisibility && !b.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = b.getBoundingClientRect();
    if (!(r.width >= 8 && r.height >= 8 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth)) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !hit || b.contains(hit) || !!hit.closest("#spectra-menu, #spectra-modal, [role=dialog]");
  };

  let lastButton = null, misses = 0;
  setInterval(() => {
    const mobileBtn = document.querySelector('#spotshield-mobile-nav button[data-spotshield-open="true"]');
    const topBtn = document.querySelector('#spectra-topbar button[aria-label^="SpotShield"]');
    const shown = visible(mobileBtn) || visible(topBtn);
    misses = shown ? 0 : misses + 1;
    const present = misses < 2;
    if (present !== lastButton) { lastButton = present; send({ type: "chrome", spectraButton: present }); }
  }, 1500);

  let lastTrackKey = "";
  let lastCapKey = "";
  let lastAdSent = null;
  let lastDiagKey = "";

  async function pushCapabilitiesAndOrder() {
    const rt = window.__spotshield;
    if (!rt || !rt.playback) return;
    const snap = await rt.playback.buildCapabilitySnapshot();
    const playlistOrder = snap.contextUri ? await rt.playback.readPlaylistTrackOrder(snap.contextUri) : [];
    const payload = Object.assign({ type: "playbackState", playlistOrder: playlistOrder.slice(0, 100) }, snap);
    const key = JSON.stringify([snap.hasSession, snap.playing, snap.inAd, snap.uri, snap.shuffle, snap.smartShuffle, snap.repeat, snap.restrictions, snap.queue.length, snap.accountProduct]);
    if (key !== lastCapKey) {
      lastCapKey = key;
      send(payload);
    }
  }

  setInterval(async () => {
    const rt = window.__spotshield;
    const S = window.Spicetify;
    if (!rt || !rt.playback) return;
    const pbCfg = (rt.state.payload && rt.state.payload.playback) || {};
    const adState = rt.playback.evaluateAds(pbCfg.adMutingEnabled !== false);

    if (adState.inAd !== lastAdSent || adState.adMutedInPage) {
      lastAdSent = adState.inAd;
      send({
        type: "adState",
        inAd: adState.inAd,
        playing: adState.playing,
        webMuted: adState.adMutedInPage,
        adCount: adState.adCount,
        reason: adState.reason,
        title: adState.signal.title,
        artist: adState.signal.artist,
        uri: adState.signal.uri,
      });
    }

    if (S && S.Player) {
      const s = adState.rawState || {};
      const it = s.item;
      if (it || adState.signal.title) {
        const info = {
          type: "track",
          title: adState.signal.title || "",
          artist: adState.signal.artist || "",
          album: adState.signal.album || "",
          art: adState.signal.art || "",
          uri: adState.signal.uri || "",
          contextUri: (s.context && s.context.uri) || "",
          inAd: adState.inAd,
          shuffle: !!s.shuffle,
          smartShuffle: !!s.smartShuffle,
          repeat: typeof s.repeat === "number" ? s.repeat : 0,
          playing: !s.isPaused,
          duration: +s.duration || 0,
          position: (() => { try { return +S.Player.getProgress() || 0; } catch { return 0; } })(),
        };
        const key = [info.title, info.artist, info.playing, info.inAd, info.art, info.shuffle, info.smartShuffle, info.repeat].join("\u0001");
        if (key !== lastTrackKey) {
          lastTrackKey = key;
          send(info);
        }
      }
    }

    await pushCapabilitiesAndOrder();

    const diag = rt.diagnostics();
    const dKey = JSON.stringify(diag);
    if (dKey !== lastDiagKey) {
      lastDiagKey = dKey;
      send({ type: "diagnostics", diagnostics: diag });
    }
  }, 1000);
})();
