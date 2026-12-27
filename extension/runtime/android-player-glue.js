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
              const error = err?.status === 429 ? "Spotify is limiting requests. Try again later."
                : err?.status === 401 ? "Sign in to Spotify to continue."
                : err?.status === 403 ? "Spotify has restricted this action for this session."
                : err?.status ? "Spotify could not load this content. Try the Web Player."
                : err?.message || "Player request failed.";
              send({ type: "rpcResult", reqId: msg.reqId, error });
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

  function normalizeArtUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("data:")) return "";
    if (trimmed.startsWith("spotify:image:")) {
      const id = trimmed.split(":").pop();
      return id ? "https://i.scdn.co/image/" + id : "";
    }
    if (trimmed.startsWith("spotify:mosaic:")) {
      const ids = trimmed.slice("spotify:mosaic:".length).split(":").filter(Boolean).slice(0, 4);
      if (ids.length === 4) return "https://mosaic.scdn.co/300/" + ids.join("");
      if (ids[0]) return "https://i.scdn.co/image/" + ids[0];
      return "";
    }
    return /^https:\/\//i.test(trimmed) ? trimmed : "";
  }

  function pickArt(images) {
    if (!images) return "";
    if (typeof images === "string") return normalizeArtUrl(images);
    const list = Array.isArray(images)
      ? images
      : Array.isArray(images.sources)
        ? images.sources
        : Array.isArray(images.items)
          ? images.items
          : [];
    if (!list.length) return "";
    // Prefer a medium-sized artwork (around 300px) when multiple sizes exist.
    const candidates = [list[1], list[0], list[2], list[list.length - 1]].filter(Boolean);
    for (const entry of candidates) {
      const url = typeof entry === "string" ? entry : (entry.url || entry.src || entry.uri || "");
      const norm = normalizeArtUrl(url);
      if (norm) return norm;
    }
    return "";
  }

  function normUriFromHref(href) {
    const m = String(href || "").match(/\/(playlist|album|artist|track)\/([A-Za-z0-9]+)/);
    return m ? `spotify:${m[1]}:${m[2]}` : "";
  }

  function findCardImage(el) {
    let cur = el;
    for (let depth = 0; cur && depth < 5; depth++, cur = cur.parentElement) {
      const imgs = cur.querySelectorAll ? cur.querySelectorAll("img") : [];
      for (const img of imgs) {
        const src = normalizeArtUrl(img.currentSrc || img.getAttribute("src") || "");
        if (src) return src;
      }
      if (cur.matches && cur.matches('[data-testid*="card"], [role="listitem"], [role="row"], li, main')) break;
    }
    return "";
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
      const img = findCardImage(a);
      const rawText = (a.getAttribute("title") || a.getAttribute("aria-label") || a.textContent || "").trim().replace(/\s+/g, " ");
      const title = rawText.slice(0, 120);
      if (!title) continue;
      seen.add(uri);
      out.push({ uri, id: uri.split(":")[2] || "", kind, title, subtitle: kind[0].toUpperCase() + kind.slice(1), art: img, durationMs: 0 });
    }
    return out;
  }

  function scrapeDomArtMap() {
    const map = new Map();
    const links = document.querySelectorAll('a[href*="/playlist/"], a[href*="/album/"], a[href*="/artist/"]');
    for (const a of links) {
      const uri = normUriFromHref(a.getAttribute("href") || "");
      if (!uri || map.has(uri)) continue;
      const img = findCardImage(a);
      if (img) map.set(uri, img);
    }
    return map;
  }

  function pushUniqueItem(items, seenUris, seenTitles, item, dedupeTitle) {
    if (!item || !item.uri || seenUris.has(item.uri)) return;
    const titleKey = String(item.title || "").trim().toLowerCase();
    if (dedupeTitle && titleKey && seenTitles.has(`${item.kind}:${titleKey}`)) return;
    seenUris.add(item.uri);
    if (titleKey) seenTitles.add(`${item.kind}:${titleKey}`);
    items.push(item);
  }

  function extractPlaylistItem(p) {
    const uri = p.uri || (p.id ? `spotify:playlist:${p.id}` : "");
    return {
      uri,
      id: p.id || uri.split(":")[2] || "",
      kind: p.type === "album" ? "album" : "playlist",
      title: p.name || "Playlist",
      subtitle: p.owner?.name || p.owner?.display_name || (p.type === "album" ? "Album" : "Playlist"),
      art: pickArt(p.images) || pickArt(p.coverArt) || "",
      durationMs: 0,
    };
  }

  function patchMissingArtFromDom(items) {
    const needPatch = items.some((x) => !x.art && x.kind !== "liked");
    if (!needPatch) return items;
    const domArt = scrapeDomArtMap();
    for (const item of items) {
      if (!item.art && domArt.has(item.uri)) {
        item.art = domArt.get(item.uri);
      }
    }
    return items;
  }

  function openPlayerPath(platform, path) {
    // Preserve the active stream and the native message port during navigation.
    if (typeof platform?.History?.push === "function") {
      platform.History.push(path);
    } else if (window.history?.pushState) {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      setTimeout(() => location.assign(path), 100);
    }
  }

  async function handleUiCatalog(op, args) {
    const c = window.__spotshield?.compat;
    const S = window.Spicetify;
    const plat = window.__spotshield?.state?.platform || S?.Platform || {};
    const cosmos = S?.CosmosAsync;
    const limit = Math.max(1, Math.min(50, Number(args.limit) || 24));
    const offset = Math.max(0, Number(args.offset) || 0);

    const signedOut = document.querySelector('[data-testid="login-button"], [data-testid="login-btn"]');
    if (signedOut && ["home", "library", "likedTracks", "recents"].includes(op)) {
      throw new Error("Sign in to load your playlists and listening history.");
    }
    if (op === "webSearch") {
      const query = String(args.query || "").trim();
      if (!query) throw new Error("Enter a search term.");
      openPlayerPath(plat, "/search/" + encodeURIComponent(query));
      return {ok: true};
    }
    if (op === "recents") {
      if (!cosmos?.get) throw new Error("Listening history unavailable.");
      const data = await cosmos.get("me/player/recently-played", { limit: 50 });
      const items = (data?.items || []).map(row => row.track).filter(t => t?.uri).map(t => ({
        uri: t.uri, id: t.id, kind: "track", title: t.name,
        subtitle: (t.artists || []).map(a => a.name).join(", "),
        art: pickArt(t.album?.images), durationMs: t.duration_ms,
      }));
      return { items, total: items.length };
    }

    if (op === "home") {
      const items = [];
      const seenUris = new Set();
      const seenTitles = new Set();

      // Always include Liked Songs as the first quick tile.
      pushUniqueItem(items, seenUris, seenTitles, {
        uri: "spotify:collection:tracks",
        id: "liked",
        kind: "liked",
        title: "Liked Songs",
        subtitle: "Saved tracks in your Spotify library",
        art: "",
        durationMs: 0,
      }, false);

      // Prefer RootlistAPI (reliable inside Spotify Desktop Web without extra OAuth scopes).
      if (plat.RootlistAPI?.getContents) {
        try {
          const root = await plat.RootlistAPI.getContents();
          const list = Array.isArray(root?.items) ? root.items : [];
          for (const p of list) {
            if (!p || p.type === "folder" || !p.uri) continue;
            pushUniqueItem(items, seenUris, seenTitles, extractPlaylistItem(p), false);
          }
        } catch {}
      }

      if (cosmos?.get) {
        if (items.length < 10) {
          try {
            const pl = await cosmos.get("me/playlists", { limit: 24 });
            for (const p of (pl?.items || [])) {
              if (!p || !p.uri) continue;
              pushUniqueItem(items, seenUris, seenTitles, extractPlaylistItem(p), false);
            }
          } catch {}
        }
      }

      if (items.length < 10) {
        for (const card of scrapeDomCards(document.querySelector("main") || document, 28)) {
          pushUniqueItem(items, seenUris, seenTitles, card, false);
        }
      }
      if (items.length === 1 && !plat.RootlistAPI && !document.querySelector('[data-testid="user-widget-link"], [data-testid="user-widget-avatar"]')) {
        throw new Error("Sign in or open the Web Player to finish connecting.");
      }
      patchMissingArtFromDom(items);
      return { items: items.slice(0, 40), total: items.length };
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
      const seenUris = new Set(["spotify:collection:tracks"]);
      const seenTitles = new Set();
      const albums = args.kind === "album";
      if (!albums && plat.RootlistAPI?.getContents) {
        try {
          const root = await plat.RootlistAPI.getContents();
          const visit = (entries) => {
            for (const p of entries || []) {
              if (p?.type === "folder") visit(p.items || p.children);
              else if (p?.uri) pushUniqueItem(items, seenUris, seenTitles, extractPlaylistItem(p), false);
            }
          };
          visit(root.items);
        } catch {}
      }
      if (items.length === 1 && cosmos?.get) {
        try {
          const data = await cosmos.get(albums ? "me/albums" : "me/playlists", { limit, offset });
          for (const row of data.items || []) {
            const p = row?.album || row;
            if (p?.uri) pushUniqueItem(items, seenUris, seenTitles, extractPlaylistItem(p), false);
          }
          if (albums || offset) items.shift();
          return {items, nextOffset: offset + data.items.length, total: data.total};
        } catch (error) {
          if (albums || offset) throw error;
        }
      }
      if (albums) throw new Error("Albums unavailable in this session.");
      if (items.length === 1) {
        const side = document.querySelector("#Desktop_LeftSidebar_Id, .Root__left-sidebar, nav");
        for (const card of scrapeDomCards(side || document, 35)) {
          pushUniqueItem(items, seenUris, seenTitles, card, false);
        }
      }
      const page = items.slice(offset, offset + limit);
      patchMissingArtFromDom(page);
      return { items: page, nextOffset: offset + page.length, total: items.length };
    }

    if (op === "likedTracks") {
      if (!c?.getLikedTracks) throw new Error("Liked Songs loader not ready.");
      const page = await c.getLikedTracks(offset, limit);
      return {
        uri: "spotify:collection:tracks",
        title: "Liked Songs",
        subtitle: "",
        art: "",
        total: page.total || page.items.length,
        nextOffset: offset + (page.consumed ?? page.items.length),
        items: (page.items || []).filter(t => t.uri).map((t) => ({
          uri: t.uri || "",
          id: t.id || "",
          kind: "track",
          title: t.name || "Track",
          subtitle: t.artists || t.album || "",
          art: normalizeArtUrl(t.art || ""),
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
          let meta = null;
          if (plat.PlaylistAPI?.getMetadata) {
            try { meta = await plat.PlaylistAPI.getMetadata(uri); } catch {}
          }
          let res = null;
          let pagedServerSide = false;
          try {
            res = await plat.PlaylistAPI.getContents(uri, { offset, limit });
            pagedServerSide = true;
          } catch {
            res = await plat.PlaylistAPI.getContents(uri);
          }
          const allRows = Array.isArray(res?.items) ? res.items : [];
          const rows = pagedServerSide && Number(res?.offset) === offset
            ? allRows.slice(0, limit)
            : allRows.length > limit
              ? allRows.slice(offset, offset + limit)
              : allRows;
          const cleanTracks = rows.map((t) => ({
            uri: t?.uri || "",
            id: (t?.uri || "").split(":")[2] || "",
            kind: "track",
            title: t?.name || "Track",
            subtitle: (t?.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
            art: pickArt(t?.album?.images) || pickArt(t?.album?.coverArt) || pickArt(t?.albumOfTrack?.coverArt),
            durationMs: Number(t?.duration?.milliseconds || t?.duration_ms) || 0,
          })).filter((x) => x.uri);
          const resolvedArt =
            pickArt(meta?.images) ||
            pickArt(meta?.coverArt) ||
            pickArt(res?.images) ||
            pickArt(res?.coverArt) ||
            normalizeArtUrl(args.art || "") ||
            scrapeDomArtMap().get(uri) ||
            "";
          const total = typeof res?.totalLength === "number" ? res.totalLength : (typeof meta?.totalLength === "number" ? meta.totalLength : allRows.length);
          return {
            uri,
            title: meta?.name || res?.name || args.title || "Playlist",
            subtitle: meta?.description || "",
            art: resolvedArt,
            total,
            nextOffset: offset + rows.length,
            items: cleanTracks,
          };
        } catch {}
      }
      if (cosmos?.get) {
        const endpoint = kind === "album" ? `albums/${id}/tracks` : `playlists/${id}/tracks`;
        const data = await cosmos.get(endpoint, { limit: 50, offset });
        if (kind === "album") {
          const rows = data?.items || [];
          const albumArt = args.art || "";
          return {
            uri,
            title: data?.name || args.title || "Album",
            subtitle: (data?.artists || []).map((a) => a?.name).filter(Boolean).join(", "),
            art: albumArt,
            total: Number(data?.total) || rows.length,
            nextOffset: offset + rows.length,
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
          nextOffset: offset + rows.length,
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
      const data = await cosmos.get("search", { q, type: "track,playlist,album,artist", limit: Math.min(10, limit) });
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

    if (op === "profile") {
      let title = "";
      let art = "";
      try {
        if (plat.UserAPI?.getUser) {
          const u = await plat.UserAPI.getUser();
          title = String(u?.displayName || u?.display_name || u?.username || "").trim();
          art = pickArt(u?.images);
        }
      } catch {}
      if (!title || !art) {
        try {
          const btn = document.querySelector('[data-testid="user-widget-link"], [data-testid="user-widget-avatar"]');
          if (btn) {
            if (!title) title = String(btn.getAttribute("aria-label") || btn.getAttribute("title") || "").trim();
            const img = btn.querySelector ? btn.querySelector("img") : null;
            if (!art && img) art = normalizeArtUrl(img.currentSrc || img.getAttribute("src") || "");
          }
        } catch {}
      }
      return { title: title || "SpotShield", art, items: [], total: 0 };
    }

    if (op === "artist") {
      const id = /^spotify:artist:([a-zA-Z0-9]+)$/.exec(args.uri)?.[1];
      if (!id) throw new Error("Invalid artist.");
      openPlayerPath(plat, "/artist/" + id);
      return { ok: true };
    }

    if (op === "control" || op === "play") {
      const player = S?.Player;
      if (!player) throw new Error("Player not ready.");
      let confirmed;
      if (op === "play") {
        const api = plat.PlayerAPI;
        const uri = String(args.uri || "");
        if (!uri || !api?.play) throw new Error("Track playback unavailable. Open the Spotify Web Player.");
        if (args.contextUri) {
          await api.play({ uri: args.contextUri }, {}, { skipTo: { uri } });
        } else if (args.uris?.length > 1) {
          await api.play({ uris: args.uris }, {}, { skipTo: { index: args.index, uri } });
        } else {
          await api.play({ uri });
        }
        confirmed = () => player.data?.item?.uri === uri && player.isPlaying();
      } else {
        const cmd = String(args.cmd || "");
        if (controller && /^cmd-(shuffle-(on|off)|repeat-[012])$/.test(cmd)) {
          lastControlResult = cmd.startsWith("cmd-repeat-")
            ? await controller.setRepeatVerified(Number(cmd.slice(-1)))
            : await controller.setShuffleVerified(cmd.endsWith("-on"));
          refreshPlaybackSoon();
          if (!lastControlResult.ok) throw new Error(lastControlResult.reason || "Spotify restricted this action.");
          return { ok: true };
        }
        const before = player.data?.item;
        const progress = player.getProgress();
        if (cmd === "toggle") {
          const playing = player.isPlaying();
          await player.togglePlay();
          confirmed = () => player.isPlaying() !== playing;
        } else if (cmd === "prev" || cmd === "next") {
          await (cmd === "next" ? player.next() : player.back());
          confirmed = () => {
            const item = player.data?.item;
            return !!item && (item.uri !== before?.uri || item.uid !== before?.uid ||
              (progress > 2000 && player.getProgress() < 1500));
          };
        } else if (/^seek:\d+$/.test(cmd)) {
          const target = Number(cmd.slice(5));
          await player.seek(target === 1 ? 0 : target);
          confirmed = () => Math.abs(player.getProgress() - target) < 1500;
        } else throw new Error("Unsupported control.");
      }
      for (let attempt = 0; attempt < 24; attempt++) {
        if (confirmed()) {
          pushTrack(true);
          refreshPlaybackSoon();
          return { ok: true };
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      pushTrack(true);
      throw new Error("Spotify did not confirm playback. Check the Web Player.");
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
