/*
 * SpotShield Web — Playback Verification & Ad Muting Controller
 * Runs inside open.spotify.com as first-party telemetry & real-control verifier.
 * Never fabricates queues or UI-only shuffle/repeat toggles; reports real Spotify
 * restrictions and server-confirmed state transitions back to Android :modules.
 */
(function (root) {
  "use strict";

  const EXACT_AD_LABELS = new Set([
    "advertisement", "advertisements", "spotify advertisement", "spotify ad",
    "advertising", "publicidad", "publicité", "werbung", "pubblicità",
    "reklam", "विज्ञापन", "જાહેરાત", "anuncio", "anúncio", "advertentie",
    "reklama", "mainos", "annonse", "annons", "iklan", "quảng cáo",
    "реклама", "広告", "광고", "广告", "廣告", "إعلان", "פרסומת", "โฆษณา",
  ]);
  const MULTI_AD_RE = /^(?:advertisement|spotify advertisement|spotify ad|publicidad|werbung|publicité|pubblicità|reklam|विज्ञापन|જાહેરાત)\s*(?:[·•\-|:(\s]+\s*(?:ad\s*)?\d+\s*(?:of|\/)\s*\d+\)?)$/i;

  function normStr(v) { return String(v || "").trim(); }
  function lowerStr(v) { return normStr(v).toLowerCase(); }

  function classifyAdSignals(state, domInfo) {
    const it = (state && state.item) || {};
    const md = it.metadata || {};
    const dom = domInfo || {};
    const uri = lowerStr(it.uri || dom.uri);
    const mediaId = lowerStr(it.uid || dom.mediaId || uri);
    const webItemType = lowerStr(it.type);
    const webProvider = lowerStr(it.provider);
    const explicitAd = !!(md.is_advertisement || md.isAdvertisement || dom.explicitAd || dom.adBannerVisible);
    const title = normStr(md.title || it.name || dom.title);
    const artist = normStr(md.artist_name || (Array.isArray(it.artists) ? it.artists.map((a) => a && a.name).filter(Boolean).join(", ") : "") || dom.artist);

    if (explicitAd) {
      return { kind: "AD", reason: "Explicit ad metadata or DOM banner", explicitAd: true, webItemType, webProvider, uri, mediaId, title, artist };
    }
    if (webItemType === "ad" || webProvider === "ad") {
      return { kind: "AD", reason: "Web player ad item type/provider", explicitAd: false, webItemType, webProvider, uri, mediaId, title, artist };
    }
    if (uri.startsWith("spotify:ad:") || uri.startsWith("spotify:advertisement:") || mediaId.startsWith("spotify:ad:") || mediaId.startsWith("spotify:advertisement:")) {
      return { kind: "AD", reason: "Spotify ad URI", explicitAd: false, webItemType, webProvider, uri, mediaId, title, artist };
    }
    if (uri.startsWith("spotify:track:") || uri.startsWith("spotify:episode:") || mediaId.startsWith("spotify:track:") || mediaId.startsWith("spotify:episode:")) {
      return { kind: "CONTENT", reason: "Track or episode URI", explicitAd: false, webItemType, webProvider, uri, mediaId, title, artist };
    }
    const lt = lowerStr(title);
    const la = lowerStr(artist);
    if (EXACT_AD_LABELS.has(lt) || MULTI_AD_RE.test(lt)) {
      return { kind: "AD", reason: "Exact or multi-ad label in title", explicitAd: false, webItemType, webProvider, uri, mediaId, title, artist };
    }
    if (!lt && EXACT_AD_LABELS.has(la)) {
      return { kind: "AD", reason: "Exact ad label in artist with empty title", explicitAd: false, webItemType, webProvider, uri, mediaId, title, artist };
    }
    return {
      kind: lt ? "CONTENT" : "UNKNOWN",
      reason: lt ? "Non-empty track title" : "Empty metadata",
      explicitAd: false, webItemType, webProvider, uri, mediaId, title, artist,
    };
  }

  function arr(v) { return Array.isArray(v) ? v.map(String) : []; }

  function extractRestrictions(state) {
    const r = (state && state.restrictions) || {};
    const opt = (state && state.options) || {};
    const smartShuffle = !!(opt.smartShuffle || opt.smart_shuffle || opt.shuffle_mode === 2 || opt.shuffleMode === "smart");
    return {
      shuffleEnabled: !!(state && (state.shuffle || opt.shuffling_context)),
      smartShuffleEnabled: smartShuffle,
      repeatMode: state && typeof state.repeat === "number" ? state.repeat : (opt.repeating_track ? 2 : opt.repeating_context ? 1 : 0),
      contextUri: normStr(state?.context?.uri),
      disallowShuffleReasons: arr(r.disallowTogglingShuffleReasons || r.disallow_toggling_shuffle_reasons),
      disallowRepeatContextReasons: arr(r.disallowTogglingRepeatContextReasons || r.disallow_toggling_repeat_context_reasons),
      disallowRepeatTrackReasons: arr(r.disallowTogglingRepeatTrackReasons || r.disallow_toggling_repeat_track_reasons),
      disallowSkipNextReasons: arr(r.disallowSkippingNextReasons || r.disallow_skipping_next_reasons),
      disallowSkipPrevReasons: arr(r.disallowSkippingPrevReasons || r.disallow_skipping_prev_reasons),
      disallowSeekReasons: arr(r.disallowSeekingReasons || r.disallow_seeking_reasons),
      disallowInsertQueueReasons: arr(r.disallowInsertingIntoNextTracksReasons || r.disallow_inserting_into_next_tracks_reasons),
      disallowViewQueueReasons: arr(r.disallowViewingQueueReasons || r.disallow_viewing_queue_reasons),
    };
  }

  async function readQueueEntries(playerApi, state) {
    try {
      let rawNext = [];
      if (playerApi && typeof playerApi.getQueue === "function") {
        const q = await playerApi.getQueue();
        if (q && Array.isArray(q.nextUp)) rawNext = q.nextUp;
        else if (q && Array.isArray(q.nextTracks)) rawNext = q.nextTracks;
      } else if (playerApi && playerApi._queue && Array.isArray(playerApi._queue.nextTracks)) {
        rawNext = playerApi._queue.nextTracks;
      } else if (state && Array.isArray(state.nextTracks)) {
        rawNext = state.nextTracks;
      }
      return rawNext.slice(0, 25).map((t, idx) => {
        const md = (t && t.metadata) || {};
        return {
          queueId: idx + 1,
          uri: normStr(t && t.uri),
          title: normStr(md.title || (t && t.name) || "Unknown track"),
          subtitle: normStr(md.artist_name || (Array.isArray(t?.artists) ? t.artists.map((a) => a && a.name).filter(Boolean).join(", ") : "")),
          isExplicitlyQueued: !!(t && (t.provider === "queue" || md.provider === "queue")),
        };
      }).filter((e) => e.uri || e.title);
    } catch {
      return [];
    }
  }

  function createWebPlayerController(opts) {
    const getPlatform = typeof opts?.getPlatform === "function" ? opts.getPlatform : () => (root.Spicetify && root.Spicetify.Platform);
    const getPlayer = typeof opts?.getPlayer === "function" ? opts.getPlayer : () => (root.Spicetify && root.Spicetify.Player);
    const send = typeof opts?.send === "function" ? opts.send : () => {};
    let savedMuteVolume = null;
    let webMuted = false;

    function applyWebMute(muted) {
      const targetMute = !!muted;
      let handled = false;
      try {
        if (typeof document !== "undefined") {
          for (const m of document.querySelectorAll("audio, video")) {
            m.muted = targetMute;
            handled = true;
          }
        }
      } catch {}
      try {
        const pb = getPlatform()?.PlaybackAPI;
        if (pb && typeof pb.setVolume === "function") {
          if (targetMute && !webMuted) {
            savedMuteVolume = typeof pb._volume === "number" ? pb._volume : 1;
            pb.setVolume(0);
          } else if (!targetMute && webMuted && savedMuteVolume != null) {
            pb.setVolume(savedMuteVolume);
            savedMuteVolume = null;
          }
          handled = true;
        }
      } catch {}
      webMuted = targetMute;
      return handled;
    }

    function readDomAdHints() {
      if (typeof document === "undefined") return {};
      const adNode = document.querySelector('[data-testid="ad-info"], [data-testid="ad-link"]');
      return { adBannerVisible: !!adNode };
    }

    async function collectSnapshot() {
      const P = getPlayer();
      const plat = getPlatform();
      const playerApi = plat && plat.PlayerAPI;
      let rawState = null;
      if (playerApi && typeof playerApi.getState === "function") {
        try { rawState = playerApi.getState(); } catch {}
      }
      const s = rawState || (P && P.data) || {};
      const ad = classifyAdSignals(s, readDomAdHints());
      const rest = extractRestrictions(s);
      const queue = await readQueueEntries(playerApi, s);
      return {
        hasSession: !!(s && (s.item || !s.isPaused || playerApi)),
        isPlaying: !!(s && !s.isPaused),
        ad,
        restrictions: rest,
        queue,
      };
    }

    async function capturePlaylistReference(contextUri) {
      const plat = getPlatform();
      const out = [];
      try {
        if (contextUri && contextUri.includes(":playlist:") && plat?.PlaylistAPI?.getContents) {
          const data = await plat.PlaylistAPI.getContents(contextUri);
          const items = (data && data.items) || [];
          for (const it of items) {
            if (it && it.uri && it.uri.startsWith("spotify:track:")) out.push(it.uri);
          }
        }
      } catch {}
      if (!out.length && typeof document !== "undefined") {
        try {
          const seen = new Set();
          for (const a of document.querySelectorAll('[data-testid="tracklist-row"] a[href*="/track/"]')) {
            const m = String(a.getAttribute("href") || "").match(/\/track\/([A-Za-z0-9]+)/);
            if (m) {
              const u = `spotify:track:${m[1]}`;
              if (!seen.has(u)) { seen.add(u); out.push(u); }
            }
          }
        } catch {}
      }
      return out.slice(0, 100);
    }

    async function setShuffleVerified(targetEnabled, settleMs = 450) {
      const snap0 = await collectSnapshot();
      const reasons = snap0.restrictions.disallowShuffleReasons;
      if (reasons.length) {
        return {
          ok: false,
          status: "PREMIUM_RESTRICTED",
          expected: !!targetEnabled,
          actual: snap0.restrictions.shuffleEnabled,
          smartShuffle: snap0.restrictions.smartShuffleEnabled,
          reason: reasons.join(", "),
        };
      }
      const P = getPlayer();
      const playerApi = getPlatform()?.PlayerAPI;
      if (playerApi && typeof playerApi.setShuffle === "function") {
        await playerApi.setShuffle(!!targetEnabled);
      } else if (P && typeof P.setShuffle === "function") {
        P.setShuffle(!!targetEnabled);
      } else {
        return { ok: false, status: "UNSUPPORTED_BY_SESSION", expected: !!targetEnabled, actual: snap0.restrictions.shuffleEnabled, smartShuffle: false, reason: "No shuffle control exposed" };
      }
      if (settleMs > 0) await new Promise((r) => setTimeout(r, settleMs));
      const snap1 = await collectSnapshot();
      const actual = snap1.restrictions.shuffleEnabled;
      const smart = snap1.restrictions.smartShuffleEnabled;
      const matched = actual === !!targetEnabled && (!targetEnabled ? !smart : true);
      return {
        ok: matched,
        status: matched ? "SUPPORTED" : "PREMIUM_RESTRICTED",
        expected: !!targetEnabled,
        actual,
        smartShuffle: smart,
        reason: matched ? "" : (snap1.restrictions.disallowShuffleReasons.join(", ") || "Server kept previous shuffle mode"),
      };
    }

    async function setRepeatVerified(mode, settleMs = 450) {
      const m = Math.max(0, Math.min(2, Number(mode) || 0));
      const snap0 = await collectSnapshot();
      const r = snap0.restrictions;
      if (m === 1 && r.disallowRepeatContextReasons.length) {
        return { ok: false, status: "PREMIUM_RESTRICTED", expected: m, actual: r.repeatMode, reason: r.disallowRepeatContextReasons.join(", ") };
      }
      if (m === 2 && r.disallowRepeatTrackReasons.length) {
        return { ok: false, status: "PREMIUM_RESTRICTED", expected: m, actual: r.repeatMode, reason: r.disallowRepeatTrackReasons.join(", ") };
      }
      const P = getPlayer();
      const playerApi = getPlatform()?.PlayerAPI;
      if (playerApi && typeof playerApi.setRepeat === "function") {
        await playerApi.setRepeat(m);
      } else if (P && typeof P.setRepeat === "function") {
        P.setRepeat(m);
      } else {
        return { ok: false, status: "UNSUPPORTED_BY_SESSION", expected: m, actual: r.repeatMode, reason: "No repeat control exposed" };
      }
      if (settleMs > 0) await new Promise((r2) => setTimeout(r2, settleMs));
      const snap1 = await collectSnapshot();
      const actual = snap1.restrictions.repeatMode;
      const ok = actual === m;
      return {
        ok,
        status: ok ? "SUPPORTED" : "PREMIUM_RESTRICTED",
        expected: m,
        actual,
        reason: ok ? "" : "Server rejected repeat mode change",
      };
    }

    async function addToQueueVerified(uri) {
      const snap = await collectSnapshot();
      if (snap.ad.kind === "AD") {
        return { ok: false, status: "BLOCKED_DURING_AD", reason: "Queue edits blocked during ad break" };
      }
      if (snap.restrictions.disallowInsertQueueReasons.length) {
        return { ok: false, status: "PREMIUM_RESTRICTED", reason: snap.restrictions.disallowInsertQueueReasons.join(", ") };
      }
      const playerApi = getPlatform()?.PlayerAPI;
      if (playerApi && typeof playerApi.addToQueue === "function" && uri) {
        await playerApi.addToQueue([{ uri: String(uri) }]);
        return { ok: true, status: "SUPPORTED", reason: "" };
      }
      return { ok: false, status: "UNSUPPORTED_BY_SESSION", reason: "PlayerAPI.addToQueue unavailable" };
    }

    async function publishTelemetry() {
      const snap = await collectSnapshot();
      const playlistOrder = snap.restrictions.contextUri ? await capturePlaylistReference(snap.restrictions.contextUri) : [];
      send({
        type: "adState",
        kind: snap.ad.kind,
        isPlaying: snap.isPlaying,
        explicitAd: snap.ad.explicitAd,
        webItemType: snap.ad.webItemType,
        webProvider: snap.ad.webProvider,
        uri: snap.ad.uri,
        mediaId: snap.ad.mediaId,
        title: snap.ad.title,
        artist: snap.ad.artist,
        reason: snap.ad.reason,
      });
      send({
        type: "playbackState",
        hasSession: snap.hasSession,
        isPlaying: snap.isPlaying,
        uri: snap.ad.uri,
        title: snap.ad.title,
        kind: snap.ad.kind,
        restrictions: snap.restrictions,
        queue: snap.queue,
        playlistOrder,
      });
      return snap;
    }

    return {
      classifyAdSignals,
      extractRestrictions,
      readQueueEntries,
      collectSnapshot,
      capturePlaylistReference,
      setShuffleVerified,
      setRepeatVerified,
      addToQueueVerified,
      applyWebMute,
      publishTelemetry,
    };
  }

  const exported = {
    classifyAdSignals,
    extractRestrictions,
    readQueueEntries,
    createWebPlayerController,
  };
  root.SpotShieldPlaybackController = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
