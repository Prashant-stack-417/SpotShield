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

  // Native WebView messages have no web sender origin. Bind each transfer to
  // the exact player document and a fresh, single-use native challenge.
  let expectedChannel = null;
  let handshakeTimeout = null;
  window.__spotshieldExpectChannel = token => { expectedChannel = token; };
  window.addEventListener("message", (ev) => {
    if (location.origin !== "https://open.spotify.com" || window !== top) return;
    if (expectedChannel && ev.data === expectedChannel && ev.ports?.[0]) {
      if (handshakeTimeout) { clearTimeout(handshakeTimeout); handshakeTimeout = null; }
      expectedChannel = null;
      if (bridgePort) try { bridgePort.close(); } catch {}
      bridgePort = ev.ports[0];
      bridgePort.onmessage = (mEv) => {
        try {
          const msg = JSON.parse(String(mEv.data || "{}"));
          if (msg.type === "cmd" && msg.cmd) {
            window.__spotshieldCommand?.(msg.cmd);
          } else if (msg.type === "uiCatalog") {
            handleUiCatalog(msg.op, msg.args || {}).then((result) => {
              send({ type: "rpcResult", reqId: msg.reqId, result });
            }).catch((err) => {
              send({ type: "rpcResult", reqId: msg.reqId, error: err && err.message ? err.message : String(err) });
            });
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
      // Acknowledge successful handshake to native
      send({ type: "handshakeAck", version: 1 });
      while (pendingMsgs.length) {
        bridgePort.postMessage(pendingMsgs.shift());
      }
    }
  });

  // Periodic bridge health check - re-request channel if bridgePort lost
  setInterval(() => {
    if (!bridgePort && expectedChannel === null) {
      // Signal native to re-init handshake by clearing any stale state
      window.__spotshieldExpectChannel = token => { expectedChannel = token; };
    }
  }, 5000);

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

  function injectSnippets(snippets) {
    let styleEl = document.getElementById('spotshield-snippets');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'spotshield-snippets';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = snippets;
  }

  function injectCustomCSS(customCSS) {
    let styleEl = document.getElementById('spotshield-custom-css');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'spotshield-custom-css';
      styleEl.setAttribute('data-priority', 'highest');
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = customCSS;
  }

  const controller = globalThis.SpotShieldPlaybackController
    ? globalThis.SpotShieldPlaybackController.createWebPlayerController({ send: sendPlaybackDelta })
    : null;

  let lastTrackKey = "";
  let lastPlaybackKey = "";
  let lastDiagKey = "";
  let lastButton = null;
  let hookedPlayerEvents = false;
  let lastControlResult = null;

  function sendPlaybackDelta(obj) {
    if (!obj || typeof obj !== "object") return;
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

  function pickArt(images) {
    if (!Array.isArray(images) || !images.length) return "";
    const raw = (images[1] && images[1].url) || (images[0] && images[0].url) || "";
    if (typeof raw === "string" && raw.startsWith("spotify:image:")) {
      return "https://i.scdn.co/image/" + raw.split(":").pop();
    }
    return typeof raw === "string" ? raw : "";
  }

  function normUriFromHref(href) {
    const m = String(href || "").match(/\/(playlist|album|artist|track)\/([A-Za-z0-9]+)/);
    return m ? `spotify:${m[1]}:${m[2]}` : "";
  }

  function scrapeDomCards(scope, limit) {
    const out = [];
    const seen = new Set();
    const root = scope || document;
    const links = root.querySelectorAll('a[href*="/playlist/"], a[href*="/album/"], a[href*="/artist/"]');
    for (const a of links) {
      if (out.length >= limit) break;
      const href = a.getAttribute("href") || "";
      const uri = normUriFromHref(href);
      if (!uri || seen.has(uri)) continue;
      const kind = uri.split(":")[1] || "playlist";
      const card = a.closest('[data-testid*="card"], [role="listitem"], [role="row"], li, div') || a;
      const img = card.querySelector("img")?.getAttribute("src") || "";
      const rawText = (a.getAttribute("title") || a.textContent || "").trim().replace(/\s+/g, " ");
      const title = rawText.slice(0, 120);
      if (!title) continue;
      seen.add(uri);
      out.push({ uri, id: uri.split(":")[2] || "", kind, title, subtitle: kind[0].toUpperCase() + kind.slice(1), art: img, durationMs: 0 });
    }
    return out;
  }

  async function handleUiCatalog(op, args) {
    const c = window.__spotshield?.compat;
    const S = window.Spicetify;
    const plat = window.__spotshield?.state?.platform || S?.Platform || {};
    const cosmos = S?.CosmosAsync;
    const limit = Math.max(1, Math.min(50, Number(args.limit) || 24));
    const offset = Math.max(0, Number(args.offset) || 0);

    if (op === "home") {
      const items = [];
      const seen = new Set();
      if (cosmos?.get) {
        try {
          const rp = await cosmos.get("me/player/recently-played", { limit: 12 });
          const rows = Array.isArray(rp?.items) ? rp.items : [];
          for (const row of rows) {
            const t = row?.track;
            if (!t) continue;
            const uri = t.uri || (t.id ? `spotify:track:${t.id}` : "");
            if (!uri || seen.has(uri)) continue;
            seen.add(uri);
            items.push({
              uri,
              id: t.id || "",
              kind: "track",
              title: t.name || "Track",
              subtitle: (t.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
              art: pickArt(t.album?.images),
              durationMs: Number(t.duration_ms) || 0,
            });
          }
        } catch {}
        try {
          const pl = await cosmos.get("me/playlists", { limit: 12 });
          const rows = Array.isArray(pl?.items) ? pl.items : [];
          for (const p of rows) {
            if (!p || !p.uri || seen.has(p.uri)) continue;
            seen.add(p.uri);
            items.push({
              uri: p.uri,
              id: p.id || "",
              kind: "playlist",
              title: p.name || "Playlist",
              subtitle: p.owner?.display_name || "Playlist",
              art: pickArt(p.images),
              durationMs: 0,
            });
          }
        } catch {}
      }
      if (items.length < 6) {
        for (const card of scrapeDomCards(document.querySelector("main") || document, 20)) {
          if (!seen.has(card.uri)) { seen.add(card.uri); items.push(card); }
        }
      }
      return { items: items.slice(0, 32), total: items.length };
    }

    if (op === "library") {
      const items = [
        {
          uri: "spotify:collection:tracks",
          id: "liked",
          kind: "liked",
          title: "Liked Songs",
          subtitle: "Saved tracks in your Spotify library",
          art: "",
          durationMs: 0,
        },
      ];
      const seen = new Set(["spotify:collection:tracks"]);
      if (plat.RootlistAPI?.getContents) {
        try {
          const root = await plat.RootlistAPI.getContents();
          const list = Array.isArray(root?.items) ? root.items : [];
          for (const p of list) {
            if (!p || p.type === "folder" || !p.uri || seen.has(p.uri)) continue;
            seen.add(p.uri);
            items.push({
              uri: p.uri,
              id: p.uri.split(":")[2] || "",
              kind: p.type === "album" ? "album" : "playlist",
              title: p.name || "Playlist",
              subtitle: p.owner?.name || (p.type === "album" ? "Album" : "Playlist"),
              art: pickArt(p.images),
              durationMs: 0,
            });
          }
        } catch {}
      }
      if (items.length === 1 && cosmos?.get) {
        try {
          const pl = await cosmos.get("me/playlists", { limit: 50 });
          for (const p of (pl?.items || [])) {
            if (!p || !p.uri || seen.has(p.uri)) continue;
            seen.add(p.uri);
            items.push({
              uri: p.uri,
              id: p.id || "",
              kind: "playlist",
              title: p.name || "Playlist",
              subtitle: p.owner?.display_name || "Playlist",
              art: pickArt(p.images),
              durationMs: 0,
            });
          }
        } catch {}
      }
      if (items.length === 1) {
        const side = document.querySelector("#Desktop_LeftSidebar_Id, .Root__left-sidebar, nav");
        for (const card of scrapeDomCards(side || document, 30)) {
          if (!seen.has(card.uri)) { seen.add(card.uri); items.push(card); }
        }
      }
      return { items, total: items.length };
    }

    if (op === "likedTracks") {
      if (!c?.getLikedTracks) throw new Error("Liked Songs loader not ready.");
      const page = await c.getLikedTracks(offset, limit);
      return {
        uri: "spotify:collection:tracks",
        title: "Liked Songs",
        subtitle: `${page.total || page.items.length} saved songs`,
        art: "",
        total: page.total || page.items.length,
        items: (page.items || []).map((t) => ({
          uri: t.uri || "",
          id: t.id || "",
          kind: "track",
          title: t.name || "Track",
          subtitle: t.artists || t.album || "",
          art: t.art || "",
          durationMs: Number(t.durationMs) || 0,
        })),
      };
    }

    if (op === "playlistTracks") {
      const uri = String(args.uri || "");
      const m = uri.match(/^spotify:(playlist|album):([A-Za-z0-9]+)$/);
      if (!m) throw new Error("Unsupported playlist/album URI.");
      const kind = m[1];
      const id = m[2];
      if (kind === "playlist" && plat.PlaylistAPI?.getContents) {
        try {
          const res = await plat.PlaylistAPI.getContents(uri);
          const rows = Array.isArray(res?.items) ? res.items : [];
          return {
            uri,
            title: res?.name || args.title || "Playlist",
            subtitle: `${rows.length} tracks`,
            art: pickArt(res?.images) || args.art || "",
            total: typeof res?.totalLength === "number" ? res.totalLength : rows.length,
            items: rows.slice(0, 80).map((t) => ({
              uri: t?.uri || "",
              id: (t?.uri || "").split(":")[2] || "",
              kind: "track",
              title: t?.name || "Track",
              subtitle: (t?.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
              art: pickArt(t?.album?.images),
              durationMs: Number(t?.duration?.milliseconds || t?.duration_ms) || 0,
            })).filter((x) => x.uri),
          };
        } catch {}
      }
      if (cosmos?.get) {
        const endpoint = kind === "album" ? `albums/${id}` : `playlists/${id}/tracks`;
        const data = await cosmos.get(endpoint, { limit: 50, offset });
        if (kind === "album") {
          const rows = Array.isArray(data?.tracks?.items) ? data.tracks.items : [];
          const albumArt = pickArt(data?.images);
          return {
            uri,
            title: data?.name || args.title || "Album",
            subtitle: (data?.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
            art: albumArt,
            total: Number(data?.total_tracks) || rows.length,
            items: rows.map((t) => ({
              uri: t?.uri || "",
              id: t?.id || "",
              kind: "track",
              title: t?.name || "Track",
              subtitle: (t?.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
              art: albumArt,
              durationMs: Number(t?.duration_ms) || 0,
            })).filter((x) => x.uri),
          };
        }
        const rows = Array.isArray(data?.items) ? data.items : [];
        return {
          uri,
          title: args.title || "Playlist",
          subtitle: `${data?.total || rows.length} tracks`,
          art: args.art || "",
          total: Number(data?.total) || rows.length,
          items: rows.map((r) => {
            const t = r?.track || r;
            return {
              uri: t?.uri || "",
              id: t?.id || "",
              kind: "track",
              title: t?.name || "Track",
              subtitle: (t?.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
              art: pickArt(t?.album?.images),
              durationMs: Number(t?.duration_ms) || 0,
            };
          }).filter((x) => x.uri),
        };
      }
      throw new Error("Playlist data unavailable in current mode.");
    }

    if (op === "search") {
      const q = String(args.query || "").trim();
      if (!q) return { items: [], total: 0 };
      if (!cosmos?.get) throw new Error("Search requires Desktop Web session.");
      const data = await cosmos.get("search", { q, type: "track,playlist,album,artist", limit: Math.min(20, limit) });
      const items = [];
      for (const t of (data?.tracks?.items || [])) {
        if (!t?.uri) continue;
        items.push({
          uri: t.uri,
          id: t.id || "",
          kind: "track",
          title: t.name || "Track",
          subtitle: (t.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
          art: pickArt(t.album?.images),
          durationMs: Number(t.duration_ms) || 0,
        });
      }
      for (const p of (data?.playlists?.items || [])) {
        if (!p?.uri) continue;
        items.push({
          uri: p.uri,
          id: p.id || "",
          kind: "playlist",
          title: p.name || "Playlist",
          subtitle: p.owner?.display_name || "Playlist",
          art: pickArt(p.images),
          durationMs: 0,
        });
      }
      for (const a of (data?.albums?.items || [])) {
        if (!a?.uri) continue;
        items.push({
          uri: a.uri,
          id: a.id || "",
          kind: "album",
          title: a.name || "Album",
          subtitle: (a.artists || []).map((x) => x?.name).filter(Boolean).join(", "),
          art: pickArt(a.images),
          durationMs: 0,
        });
      }
      for (const ar of (data?.artists?.items || [])) {
        if (!ar?.uri) continue;
        items.push({
          uri: ar.uri,
          id: ar.id || "",
          kind: "artist",
          title: ar.name || "Artist",
          subtitle: "Artist",
          art: pickArt(ar.images),
          durationMs: 0,
        });
      }
      return { items, total: items.length };
    }

    if (op === "play") {
      const api = plat.PlayerAPI;
      const uri = String(args.uri || "");
      const uris = Array.isArray(args.uris) ? args.uris.filter(Boolean) : [];
      const index = Math.max(0, Number(args.index) || 0);
      if (uris.length > 0 && c?.playLikedTrack) {
        c.playLikedTrack(uris, index);
        setTimeout(() => pushTrack(true), 250);
        return { ok: true };
      }
      if (!uri) throw new Error("Missing Spotify URI.");
      if (args.contextUri && api?.play) {
        await api.play({ uri: String(args.contextUri) }, {}, { skipTo: { uri } });
      } else if (S?.Player?.playUri) {
        await S.Player.playUri(uri);
      } else if (api?.play) {
        await api.play({ uri });
      }
      setTimeout(() => pushTrack(true), 250);
      return { ok: true };
    }

    throw new Error("Unsupported catalog operation.");
  }

  // Lightweight MediaSession lock-screen / Bluetooth + Verified Playback command forwarder
  window.__spotshieldCommand = (cmd) => {
    const action = typeof cmd === "string" ? cmd : (cmd && cmd.action) || "";
    const payload = cmd && cmd.payload ? cmd.payload : {};
    try {
      if (action === "applySnippets") {
        injectSnippets(payload.snippets);
        return;
      }
      if (action === "applyCustomCSS") {
        injectCustomCSS(payload.customCSS);
        return;
      }
      if (action === "setHideUpgradeBanners") {
        document.body.classList.toggle('spotshield-hide-upgrade-banners', payload.enabled);
        if (payload.enabled) {
          let styleEl = document.getElementById('spotshield-hide-upgrade-styles');
          if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'spotshield-hide-upgrade-styles';
            document.head.appendChild(styleEl);
          }
          styleEl.textContent = `
            .spotshield-hide-upgrade-banners [data-testid="upgrade-banner"],
            .spotshield-hide-upgrade-banners .upgrade-banner,
            .spotshield-hide-upgrade-banners [aria-label*="Premium"] {
                display: none !important;
            }
          `;
        } else {
          const styleEl = document.getElementById('spotshield-hide-upgrade-styles');
          if (styleEl) styleEl.remove();
        }
        return;
      }
      if (action === "openLikedSongs") {
        window.__spotshield?.openLikedSongs?.();
        return;
      }
      if (action === "cmd-close-overlay") {
        window.__spotshield?.mobileUI?.closeTopOverlay?.();
        return;
      }
      if (action === "cmd-viewport-sync") {
        const isMob = window.__spotshield?.isMobileLayout?.() === true;
        window.__spotshield?.mobileUI?.sync?.(isMob);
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
      const hasPlayerApi = !!(window.__spotshield?.state?.platform?.PlayerAPI);
      const mobile = !hasPlayerApi ? mobilePlayer() : null;
      if (mobile && ["play","pause","toggle","next","prev"].includes(action)) {
        if (action === "next" || action === "prev") {
          const skip = action === "next" ? byId("npv-skip-forward-button") || byId("control-button-skip-forward") : byId("npv-skip-previous-button") || byId("control-button-skip-back");
          if (skip && !skip.disabled) skip.click();
          else S?.Player?.[action === "next" ? "next" : "back"]?.();
        } else if (action === "toggle" || mobile.playing !== (action === "play")) {
          mobile.button.click();
        }
        setTimeout(pushTrack, 200);
        return;
      }
      if (!S || !S.Player) return;
      switch (action) {
        case "play": S.Player.play(); break;
        case "pause": S.Player.pause(); break;
        case "toggle": S.Player.togglePlay(); break;
        case "next": S.Player.next(); break;
        case "prev": S.Player.back(); break;
        default:
          if (action.startsWith("seek:")) {
            const targetMs = Math.max(0, parseInt(action.substring(5), 10) || 0);
            S.Player.seek(targetMs);
            setTimeout(() => pushTrack(true), 120);
            setTimeout(() => pushTrack(true), 600);
          }
      }
    } catch {}
  };

  const byId = id => document.querySelector('[data-testid="' + id + '"]');
  function mobilePlayer() {
    const desktop = byId("now-playing-widget");
    const bar = byId("floating-now-playing-bar") || desktop;
    if (!bar) return null;
    const full = byId("npv-play-button") || byId("control-button-playpause");
    const compact = bar.querySelector('[data-test-id="play-pause-button"]');
    const button = full || compact;
    if (!button) return null;
    const label = button.getAttribute("aria-label");
    let playing;
    if (/^(Play|Pause)$/i.test(label || "")) playing = /^pause$/i.test(label);
    else {
      // The compact control currently exposes only its play triangle / pause bars.
      const path = button.querySelector("path")?.getAttribute("d") || "";
      if (/^M5\.7 3a/i.test(path)) playing = true;
      else if (/^m7\.05 3\.606/i.test(path)) playing = false;
      else return null;
    }
    return { button, bar, playing, desktop: !!desktop };
  }
  function clockMs(value) {
    return /^\d+(:\d{2})+$/.test(value) ? value.split(":").reduce((v,n) => v*60+Number(n),0)*1000 : 0;
  }
  let lastSentPos = -1;
  function pushTrack(forcePos = false) {
    const S = window.Spicetify;
    const d = S && S.Player && S.Player.data;
    const it = d && d.item;
    if (it) {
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
      const posMoved = forcePos || lastSentPos < 0 || Math.abs(info.position - lastSentPos) >= 1500;
      if (key !== lastTrackKey || posMoved) {
        const metaChanged = key !== lastTrackKey;
        lastTrackKey = key;
        lastSentPos = info.position;
        send(info);
        if (metaChanged) refreshPlaybackSoon();
      }
      return;
    }
    const mobile = mobilePlayer();
    if (!mobile) return;
    const lines = mobile.bar.innerText.trim().split(/\n+/);
    const times = mobile.desktop ? [byId("playback-position")?.textContent, byId("playback-duration")?.textContent] : byId("npv-progress-bar-time-labels")?.innerText.trim().split(/\s+/) || [];
    const info = {type:"track", title:lines[0] || "", artist:lines.slice(1).join(", "),
      art:mobile.bar.querySelector("img")?.src || "", playing:mobile.playing,
      duration:clockMs(times[1] || ""), position:clockMs(times[0] || "")};
    const key = JSON.stringify([info.title,info.artist,info.playing,info.duration]);
    const posMoved = forcePos || lastSentPos < 0 || Math.abs(info.position - lastSentPos) >= 1500;
    if (key !== lastTrackKey || posMoved) {
      const metaChanged = key !== lastTrackKey;
      lastTrackKey = key;
      lastSentPos = info.position;
      send(info);
      if (metaChanged) refreshPlaybackSoon();
    }
  }

  setInterval(() => {
    const S = window.Spicetify;
    if (S && S.Player && !hookedPlayerEvents) {
      hookedPlayerEvents = true;
      try {
        S.Player.addEventListener("songchange", () => pushTrack(true));
        S.Player.addEventListener("onplaypause", () => pushTrack(true));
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
