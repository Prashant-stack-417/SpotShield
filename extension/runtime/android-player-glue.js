/*
 * SpotShield Web — Lightweight Android WebView Glue
 * Bridges Spicetify state & media-notification commands cleanly without blocking playback
 * or polling the DOM/Spotify API every second.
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

  // Lightweight MediaSession lock-screen / Bluetooth command forwarder
  window.__spotshieldCommand = (cmd) => {
    const action = typeof cmd === "string" ? cmd : (cmd && cmd.action) || "";
    try {
      if (action === "openLikedSongs") {
        window.__spotshield?.openLikedSongs?.();
        return;
      }
      const S = window.Spicetify;
      if (!S || !S.Player) return;
      switch (action) {
        case "play": S.Player.play(); break;
        case "pause": S.Player.pause(); break;
        case "toggle": S.Player.togglePlay(); break;
        case "next": S.Player.next(); break;
        case "prev": S.Player.back(); break;
        default:
          if (action.startsWith("seek:")) {
            S.Player.seek(parseInt(action.substring(5), 10) || 0);
          }
      }
    } catch {}
  };

  let lastTrackKey = "";
  let lastDiagKey = "";
  let lastButton = null;
  let hookedPlayerEvents = false;

  function pushTrack() {
    const S = window.Spicetify;
    if (!S || !S.Player) return;
    const d = S.Player.data || {};
    const it = d.item;
    if (!it) return;
    const md = it.metadata || {};
    const info = {
      type: "track",
      title: md.title || it.name || "",
      artist: md.artist_name || (it.artists || []).map((a) => a && a.name).filter(Boolean).join(", ") || "",
      album: md.album_title || (it.album && it.album.name) || "",
      art: md.image_xlarge_url || md.image_large_url || md.image_url || "",
      playing: !d.isPaused,
      duration: +d.duration || 0,
      position: (() => { try { return +S.Player.getProgress() || 0; } catch { return 0; } })(),
    };
    const key = [info.title, info.artist, info.playing, info.art].join("\u0001");
    if (key !== lastTrackKey) {
      lastTrackKey = key;
      send(info);
    }
  }

  setInterval(() => {
    const S = window.Spicetify;
    if (S && S.Player && !hookedPlayerEvents) {
      hookedPlayerEvents = true;
      try {
        S.Player.addEventListener("songchange", pushTrack);
        S.Player.addEventListener("onplaypause", pushTrack);
      } catch {}
    }
    pushTrack();

    const btn = document.querySelector('#spectra-topbar button[aria-label^="SpotShield"]');
    const present = !!(btn && btn.isConnected && btn.getBoundingClientRect().width >= 8);
    if (present !== lastButton) {
      lastButton = present;
      send({ type: "chrome", spectraButton: present });
    }

    const rt = window.__spotshield;
    if (rt && typeof rt.diagnostics === "function") {
      const diag = rt.diagnostics();
      const dKey = JSON.stringify(diag);
      if (dKey !== lastDiagKey) {
        lastDiagKey = dKey;
        send({ type: "diagnostics", diagnostics: diag });
      }
    }
  }, 2500);
})();
