/*
 * SpotShield Web — Playback Verification Controller
 * Runs inside open.spotify.com as first-party telemetry & real-control verifier.
 * Never fabricates queues or UI-only shuffle/repeat toggles; reports real Spotify
 * restrictions and server-confirmed state transitions back to Android :modules.
 */
(function (root) {
  "use strict";

  function normStr(v) { return String(v || "").trim(); }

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

    async function collectSnapshot() {
      const P = getPlayer();
      const plat = getPlatform();
      const playerApi = plat && plat.PlayerAPI;
      let rawState = null;
      if (playerApi && typeof playerApi.getState === "function") {
        try { rawState = playerApi.getState(); } catch {}
      }
      const s = rawState || (P && P.data) || {};
      const it = s.item || {};
      const md = it.metadata || {};
      const uri = normStr(it.uri);
      const title = normStr(md.title || it.name);
      const rest = extractRestrictions(s);
      const queue = await readQueueEntries(playerApi, s);
      return {
        hasSession: !!(s && (s.item || !s.isPaused || playerApi)),
        isPlaying: !!(s && !s.isPaused),
        uri,
        title,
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
        type: "playbackState",
        hasSession: snap.hasSession,
        isPlaying: snap.isPlaying,
        uri: snap.uri,
        title: snap.title,
        restrictions: snap.restrictions,
        queue: snap.queue,
        playlistOrder,
      });
      return snap;
    }

    return {
      extractRestrictions,
      readQueueEntries,
      collectSnapshot,
      capturePlaylistReference,
      setShuffleVerified,
      setRepeatVerified,
      addToQueueVerified,
      publishTelemetry,
    };
  }

  const exported = {
    extractRestrictions,
    readQueueEntries,
    createWebPlayerController,
  };
  root.SpotShieldPlaybackController = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
