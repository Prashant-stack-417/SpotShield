/*
 * SpotShield Web — Web Player Controller, Ad Observer & Shuffle/Repeat/Queue Auditor
 * Inspects actual Spotify Web Player PlayerAPI restrictions and DOM controls;
 * never simulates fake toggles or substitutes a local queue.
 */
(function (root) {
  "use strict";
  if (root.SpotShieldPlayback) return;

  const AD_EXACT_LABELS = new Set([
    "advertisement", "advertisements", "spotify advertisement", "spotify ad",
    "advertising", "publicidad", "publicité", "werbung", "pubblicità",
    "reklam", "विज्ञापन", "જાહેરાત", "anuncio", "anúncio", "advertentie",
    "reklama", "mainos", "annonse", "annons", "iklan", "quảng cáo",
    "реклама", "広告", "광고", "广告", "廣告", "إعلان", "פרסומת", "โฆษณา",
  ]);
  const MULTI_AD_RE = /^(?:advertisement|spotify advertisement|spotify ad|publicidad|werbung|publicité|pubblicità|reklam|विज्ञापन|જાહેરાત)\s*(?:[·•\-|:(\s]+\s*(?:ad\s*)?\d+\s*(?:of|\/)\s*\d+\)?)$/i;

  function classifySignal(signal) {
    const s = signal || {};
    if (s.explicitAd) return { kind: "AD", reason: "Explicit ad flag" };
    if (String(s.webItemType || "").toLowerCase() === "ad" || String(s.webProvider || "").toLowerCase() === "ad") {
      return { kind: "AD", reason: "Web player ad item type" };
    }
    const ids = [s.mediaId, s.uri].map((x) => String(x || "").trim().toLowerCase());
    if (ids.some((x) => x.startsWith("spotify:ad:") || x.startsWith("spotify:advertisement:"))) {
      return { kind: "AD", reason: "Spotify ad URI" };
    }
    if (ids.some((x) => x.startsWith("spotify:track:") || x.startsWith("spotify:episode:"))) {
      return { kind: "CONTENT", reason: "Track or episode URI" };
    }
    const title = String(s.title || "").trim().toLowerCase();
    const artist = String(s.artist || "").trim().toLowerCase();
    if (AD_EXACT_LABELS.has(title) || MULTI_AD_RE.test(title)) {
      return { kind: "AD", reason: "Ad title match" };
    }
    if (!title && (AD_EXACT_LABELS.has(artist) || MULTI_AD_RE.test(artist))) {
      return { kind: "AD", reason: "Ad artist match" };
    }
    return title ? { kind: "CONTENT", reason: "Non-empty track title" } : { kind: "UNKNOWN", reason: "Empty metadata" };
  }

  function extractRestrictions(playerState) {
    const r = (playerState && playerState.restrictions) || {};
    const arr = (k) => (Array.isArray(r[k]) ? r[k].map(String) : []);
    return {
      disallowShuffleReasons: arr("disallowTogglingShuffleReasons"),
      disallowRepeatContextReasons: arr("disallowTogglingRepeatContextReasons"),
      disallowRepeatTrackReasons: arr("disallowTogglingRepeatTrackReasons"),
      disallowSkipNextReasons: arr("disallowSkippingNextReasons"),
      disallowSkipPrevReasons: arr("disallowSkippingPrevReasons"),
      disallowSeekReasons: arr("disallowSeekingReasons"),
      disallowInsertQueueReasons: arr("disallowInsertingIntoNextTracksReasons").concat(arr("disallowAddToQueueReasons")),
      disallowViewQueueReasons: arr("disallowViewingQueueReasons"),
    };
  }

  function createWebPlayerController(runtimeState, compat, sendToNative) {
    let adMutedInPage = false;
    let savedMediaVol = 1;
    let savedPlayerVol = null;
    let lastAdKey = "";
    let adCount = 0;

    function playerAPI() {
      return runtimeState.platform && runtimeState.platform.PlayerAPI;
    }

    function playbackAPI() {
      return runtimeState.platform && runtimeState.platform.PlaybackAPI;
    }

    function q(sel) {
      return typeof document !== "undefined" ? document.querySelector(sel) : null;
    }

    function qa(sel) {
      return typeof document !== "undefined" ? [...document.querySelectorAll(sel)] : [];
    }

    function readRawState() {
      const api = playerAPI();
      if (api && typeof api.getState === "function") {
        try {
          const s = api.getState();
          if (s) return s;
        } catch {}
      }
      return compat.Player.data || {};
    }

    function readAdAndTrackSignal(rawState) {
      const s = rawState || readRawState();
      const it = s.item || {};
      const md = it.metadata || {};
      const msMd = typeof navigator !== "undefined" && navigator.mediaSession && navigator.mediaSession.metadata;
      const adDom = q('[data-testid="ad-info"], [data-testid="context-item-info-ad"]');
      const explicitAd = md.is_advertisement === true || md.is_advertisement === "true" || !!adDom;
      const title = md.title || it.name || (msMd && msMd.title) || "";
      const artist = md.artist_name || (it.artists || []).map((a) => a && a.name).filter(Boolean).join(", ") || (msMd && msMd.artist) || "";
      const album = md.album_title || (it.album && it.album.name) || (msMd && msMd.album) || "";
      const art = md.image_xlarge_url || md.image_large_url || md.image_url ||
        (msMd && msMd.artwork && msMd.artwork.length ? msMd.artwork[msMd.artwork.length - 1].src : "") || "";
      const uri = it.uri || "";
      const signal = {
        title,
        artist,
        album,
        art,
        uri,
        mediaId: uri,
        explicitAd,
        webItemType: it.type || "",
        webProvider: it.provider || "",
      };
      const cls = classifySignal(signal);
      return { signal, classification: cls, rawState: s };
    }

    function setMediaMuted(muted) {
      const mediaEls = qa("audio, video");
      let touched = false;
      for (const m of mediaEls) {
        try {
          if (muted) {
            if (!adMutedInPage && !m.muted && m.volume > 0) savedMediaVol = m.volume;
            m.muted = true;
            m.volume = 0;
          } else {
            m.muted = false;
            m.volume = Math.max(0.05, Math.min(1, savedMediaVol || 1));
          }
          touched = true;
        } catch {}
      }
      const pb = playbackAPI();
      if (pb && typeof pb.setVolume === "function") {
        try {
          if (muted) {
            if (savedPlayerVol == null && typeof pb._volume === "number" && pb._volume > 0) savedPlayerVol = pb._volume;
            pb.setVolume(0);
          } else if (savedPlayerVol != null) {
            pb.setVolume(savedPlayerVol);
            savedPlayerVol = null;
          }
          touched = true;
        } catch {}
      }
      adMutedInPage = muted;
      return touched;
    }

    function evaluateAds(adMutingEnabled) {
      const { signal, classification, rawState } = readAdAndTrackSignal();
      const playing = !rawState.isPaused;
      const isAd = classification.kind === "AD";

      if (isAd && playing) {
        const key = `${signal.uri}|${signal.title}`;
        if (key !== lastAdKey) {
          lastAdKey = key;
          adCount++;
        }
        if (adMutingEnabled) {
          setMediaMuted(true);
        } else if (adMutedInPage) {
          setMediaMuted(false);
        }
      } else {
        if (!isAd) lastAdKey = "";
        if (adMutedInPage) setMediaMuted(false);
      }

      return {
        inAd: isAd,
        playing,
        adMutedInPage,
        adCount,
        reason: classification.reason,
        signal,
        rawState,
      };
    }

    async function readQueueEntries() {
      const api = playerAPI();
      let items = [];
      try {
        let qRes = api && typeof api.getQueue === "function" ? api.getQueue() : null;
        if (qRes && typeof qRes.then === "function") qRes = await qRes;
        if (qRes) items = [].concat(qRes.queued || [], qRes.nextUp || [], qRes.nextTracks || []);
      } catch {}
      if (!items.length) {
        try {
          const internal = api && api._queue && (api._queue._queue || api._queue._state);
          if (internal) items = [].concat(internal.nextTracks || internal.queued || []);
        } catch {}
      }
      if (!items.length) {
        const s = readRawState();
        items = s.nextItems || s.next_tracks || [];
      }
      return items.map((it) => {
        const md = it.metadata || {};
        const uri = it.uri || "";
        const artists = (it.artists || []).map((x) => x && x.name).filter(Boolean).join(", ");
        return {
          uri,
          title: it.name || md.title || "",
          artist: artists || md.artist_name || "",
          queued: it.provider === "queue" || md.is_queued === "true",
        };
      }).filter((t) => /^spotify:(track|episode):/.test(t.uri)).slice(0, 15);
    }

    async function readPlaylistTrackOrder(contextUri) {
      if (contextUri && /^spotify:playlist:/i.test(contextUri)) {
        const plApi = runtimeState.platform && runtimeState.platform.PlaylistAPI;
        if (plApi && typeof plApi.getContents === "function") {
          try {
            const res = await plApi.getContents(contextUri, { limit: 100 });
            const items = (res && res.items) || [];
            if (items.length) return items.map((t) => t.uri).filter(Boolean);
          } catch {}
        }
      }
      // Fallback: collect visible track rows from current playlist DOM.
      const rows = qa('[data-testid="tracklist-row"] a[href*="/track/"]');
      const uris = [];
      const seen = new Set();
      for (const a of rows) {
        const u = compat.uriFromHref(a.getAttribute("href"));
        if (u && !seen.has(u)) { seen.add(u); uris.push(u); }
      }
      return uris;
    }

    async function buildCapabilitySnapshot() {
      const { signal, classification, rawState } = readAdAndTrackSignal();
      const restrictions = extractRestrictions(rawState);
      const shuffleBtn = q('[data-testid="control-button-shuffle"]');
      const repeatBtn = q('[data-testid="control-button-repeat"]');
      const nextBtn = q('[data-testid="control-button-skip-forward"]');
      const queue = await readQueueEntries().catch(() => []);
      const accountProduct = (runtimeState.platform && runtimeState.platform.UserAPI &&
        (runtimeState.platform.UserAPI._product_state_service?._cache?.product ||
         runtimeState.platform.UserAPI._product_state?._cache?.product)) || "";

      return {
        hasSession: !!(rawState && (rawState.item || rawState.context || playerAPI())),
        playing: !rawState.isPaused,
        inAd: classification.kind === "AD",
        detectionKind: classification.kind,
        detectionReason: classification.reason,
        title: signal.title,
        artist: signal.artist,
        uri: signal.uri,
        contextUri: (rawState.context && rawState.context.uri) || "",
        shuffle: !!(rawState.shuffle || shuffleBtn?.getAttribute("aria-checked") === "true"),
        smartShuffle: !!rawState.smartShuffle,
        repeat: typeof rawState.repeat === "number" ? rawState.repeat : 0,
        shuffleButtonDisabled: !!(shuffleBtn && (shuffleBtn.disabled || shuffleBtn.getAttribute("aria-disabled") === "true")),
        repeatButtonDisabled: !!(repeatBtn && (repeatBtn.disabled || repeatBtn.getAttribute("aria-disabled") === "true")),
        nextButtonDisabled: !!(nextBtn && (nextBtn.disabled || nextBtn.getAttribute("aria-disabled") === "true")),
        restrictions,
        queue,
        accountProduct: String(accountProduct || ""),
        playerApiReady: !!playerAPI(),
      };
    }

    async function setShuffleVerified(targetEnabled) {
      const before = await buildCapabilitySnapshot();
      if (!before.hasSession) return { ok: false, reason: "No active Spotify playback session" };
      if (before.inAd) return { ok: false, reason: "Blocked during advertisement" };
      if (before.restrictions.disallowShuffleReasons.length || before.shuffleButtonDisabled) {
        return {
          ok: false,
          reason: "Restricted by Spotify (" + (before.restrictions.disallowShuffleReasons[0] || "button disabled") + ")",
          shuffle: before.shuffle,
          smartShuffle: before.smartShuffle,
        };
      }
      const api = playerAPI();
      let invoked = false;
      if (api && typeof api.setShuffle === "function") {
        try {
          await api.setShuffle(!!targetEnabled);
          invoked = true;
        } catch {
          try {
            await api.setShuffle({ value: !!targetEnabled });
            invoked = true;
          } catch {}
        }
      }
      if (!invoked) {
        const btn = q('[data-testid="control-button-shuffle"]');
        if (btn && !btn.disabled) {
          btn.click();
          invoked = true;
        }
      }
      if (!invoked) return { ok: false, reason: "Shuffle control not exposed in this session" };
      await new Promise((r) => setTimeout(r, 400));
      const after = await buildCapabilitySnapshot();
      const verified = after.shuffle === !!targetEnabled && !after.smartShuffle;
      return {
        ok: verified,
        shuffle: after.shuffle,
        smartShuffle: after.smartShuffle,
        reason: verified
          ? `Spotify shuffle is now ${after.shuffle ? "ON" : "OFF"}`
          : `Spotify reverted or kept shuffle=${after.shuffle}, smartShuffle=${after.smartShuffle}`,
      };
    }

    async function disableSmartShuffleVerified() {
      const before = await buildCapabilitySnapshot();
      if (!before.smartShuffle) return { ok: true, smartShuffle: false, shuffle: before.shuffle, reason: "Smart Shuffle is already off" };
      // Cycle or explicitly set shuffle=false.
      const res = await setShuffleVerified(false);
      if (!res.smartShuffle) return res;
      const btn = q('[data-testid="control-button-shuffle"]');
      if (btn && !btn.disabled) {
        btn.click();
        await new Promise((r) => setTimeout(r, 400));
      }
      const after = await buildCapabilitySnapshot();
      return {
        ok: !after.smartShuffle,
        shuffle: after.shuffle,
        smartShuffle: after.smartShuffle,
        reason: !after.smartShuffle ? "Smart Shuffle disabled" : "Spotify kept Smart Shuffle active (Free tier lock)",
      };
    }

    async function setRepeatVerified(targetMode) {
      const mode = Number(targetMode) || 0;
      const before = await buildCapabilitySnapshot();
      if (!before.hasSession) return { ok: false, reason: "No active Spotify playback session" };
      if (before.inAd) return { ok: false, reason: "Blocked during advertisement" };
      if (mode === 2 && before.restrictions.disallowRepeatTrackReasons.length) {
        return { ok: false, repeat: before.repeat, reason: "Repeat One restricted by Spotify" };
      }
      if (mode === 1 && before.restrictions.disallowRepeatContextReasons.length) {
        return { ok: false, repeat: before.repeat, reason: "Repeat All restricted by Spotify" };
      }
      const api = playerAPI();
      let invoked = false;
      if (api && typeof api.setRepeat === "function") {
        try { await api.setRepeat(mode); invoked = true; } catch {
          try { await api.setRepeat({ value: mode }); invoked = true; } catch {}
        }
      }
      if (!invoked) {
        const btn = q('[data-testid="control-button-repeat"]');
        if (btn && !btn.disabled) { btn.click(); invoked = true; }
      }
      if (!invoked) return { ok: false, repeat: before.repeat, reason: "Repeat control unavailable" };
      await new Promise((r) => setTimeout(r, 400));
      const after = await buildCapabilitySnapshot();
      return {
        ok: after.repeat === mode,
        repeat: after.repeat,
        reason: after.repeat === mode ? `Repeat set to mode ${mode}` : `Spotify reported repeat=${after.repeat}`,
      };
    }

    async function addToQueueVerified(uri) {
      const snap = await buildCapabilitySnapshot();
      if (!snap.hasSession) return { ok: false, reason: "No active session" };
      if (snap.restrictions.disallowInsertQueueReasons.length) {
        return { ok: false, reason: "Queue modification restricted by Spotify" };
      }
      const api = playerAPI();
      if (!api || typeof api.addToQueue !== "function") {
        return { ok: false, reason: "PlayerAPI.addToQueue unavailable" };
      }
      try {
        await api.addToQueue([{ uri }]);
        return { ok: true, reason: "Added to Spotify queue" };
      } catch (e) {
        return { ok: false, reason: String(e && e.message || e) };
      }
    }

    return {
      evaluateAds,
      setMediaMuted,
      buildCapabilitySnapshot,
      readPlaylistTrackOrder,
      setShuffleVerified,
      disableSmartShuffleVerified,
      setRepeatVerified,
      addToQueueVerified,
    };
  }

  const exported = {
    AD_EXACT_LABELS,
    classifySignal,
    extractRestrictions,
    createWebPlayerController,
  };
  root.SpotShieldPlayback = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
