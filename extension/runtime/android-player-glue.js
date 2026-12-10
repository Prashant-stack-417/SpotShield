/*
 * SpotShield Web — Lightweight Android WebView Glue
 * Bridges Spicetify state & media-notification commands cleanly without blocking playback
 * or polling the DOM/Spotify API every second.
 */
(function () {
  "use strict";
  if (window.__spotshieldAndroidGlue) return;
  window.__spotshieldAndroidGlue = true;

  let bridgePort = null;
  const pendingMsgs = [];
  const MAX_PENDING = 24;

  const send = (obj) => {
    try {
      const raw = JSON.stringify(obj);
      if (bridgePort) {
        bridgePort.postMessage(raw);
      } else {
        if (pendingMsgs.length >= MAX_PENDING) pendingMsgs.shift();
        pendingMsgs.push(raw);
      }
    } catch {}
  };

  window.addEventListener("message", (ev) => {
    if (ev.origin !== "https://open.spotify.com") return;
    if (ev.data === "__spotshield_channel__" && ev.ports && ev.ports[0]) {
      if (bridgePort) try { bridgePort.close(); } catch {}
      bridgePort = ev.ports[0];
      bridgePort.onmessage = (mEv) => {
        try {
          const msg = JSON.parse(String(mEv.data || "{}"));
          if (msg.type === "cmd" && msg.cmd) {
            window.__spotshieldCommand?.(msg.cmd);
          } else if (msg.type === "rpc") {
            const c = window.__spotshield?.compat;
            if (!c || typeof c.handleSandboxRpc !== "function") {
              send({ type: "rpcResult", reqId: msg.reqId, error: "Player compat not ready" });
              return;
            }
            c.handleSandboxRpc(msg.op, msg.args || {}, msg.permissions || [], (handlerId) => {
              send({ type: "rpcResult", uiClick: handlerId });
            }).then((result) => {
              send({ type: "rpcResult", reqId: msg.reqId, result });
            }).catch((err) => {
              send({ type: "rpcResult", reqId: msg.reqId, error: err && err.message ? err.message : String(err) });
            });
          }
        } catch {}
      };
      bridgePort.start();
      while (pendingMsgs.length) {
        bridgePort.postMessage(pendingMsgs.shift());
      }
    }
  });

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

  const controller = globalThis.SpotShieldPlaybackController
    ? globalThis.SpotShieldPlaybackController.createWebPlayerController({ send: sendPlaybackDelta })
    : null;

  let lastTrackKey = "";
  let lastAdKey = "";
  let lastPlaybackKey = "";
  let lastDiagKey = "";
  let lastButton = null;
  let hookedPlayerEvents = false;
  let lastControlResult = null;

  function sendPlaybackDelta(obj) {
    if (!obj || typeof obj !== "object") return;
    if (obj.type === "adState") {
      const aKey = [obj.kind, obj.isPlaying, obj.uri, obj.title, obj.explicitAd].join("\u0001");
      if (aKey === lastAdKey) return;
      lastAdKey = aKey;
      send(obj);
      return;
    }
    if (obj.type === "playbackState") {
      const payload = lastControlResult ? Object.assign({ lastControlResult }, obj) : obj;
      const pKey = JSON.stringify(payload);
      if (pKey === lastPlaybackKey) return;
      lastPlaybackKey = pKey;
      send(payload);
      return;
    }
    send(obj);
  }

  function refreshPlaybackSoon() {
    if (controller) controller.publishTelemetry().catch(() => {});
  }

  // Lightweight MediaSession lock-screen / Bluetooth + Verified Playback command forwarder
  window.__spotshieldCommand = (cmd) => {
    const action = typeof cmd === "string" ? cmd : (cmd && cmd.action) || "";
    try {
      if (action === "openLikedSongs") {
        window.__spotshield?.openLikedSongs?.();
        return;
      }
      if (action === "mute-web") {
        controller?.applyWebMute?.(true);
        return;
      }
      if (action === "unmute-web") {
        controller?.applyWebMute?.(false);
        return;
      }
      if (action === "cmd-refresh-playback") {
        refreshPlaybackSoon();
        return;
      }
      if (action === "cmd-shuffle-on" && controller) {
        controller.setShuffleVerified(true).then((r) => { lastControlResult = r; lastPlaybackKey = ""; refreshPlaybackSoon(); });
        return;
      }
      if (action === "cmd-shuffle-off" && controller) {
        controller.setShuffleVerified(false).then((r) => { lastControlResult = r; lastPlaybackKey = ""; refreshPlaybackSoon(); });
        return;
      }
      if (action.startsWith("cmd-repeat-") && controller) {
        const mode = parseInt(action.substring(11), 10) || 0;
        controller.setRepeatVerified(mode).then((r) => { lastControlResult = r; lastPlaybackKey = ""; refreshPlaybackSoon(); });
        return;
      }
      if (action.startsWith("cmd-add-queue:") && controller) {
        const uri = action.substring(14);
        controller.addToQueueVerified(uri).then((r) => { lastControlResult = r; lastPlaybackKey = ""; refreshPlaybackSoon(); });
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
      refreshPlaybackSoon();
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
