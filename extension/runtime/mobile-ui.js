/*
 * SpotShield Web — Mobile-Responsive Desktop Web Player UI Adapter
 * Adapts Spotify Desktop Web Player (open.spotify.com) onto phone viewports
 * (360/390/430 CSS px & landscape) without shrinking the desktop page or interrupting playback:
 *   - Bottom navigation dock with dedicated Library tab hosting Desktop Library Sidebar
 *   - Single-column playlist track rows with >=48dp touch menu trigger
 *   - Compact mini-player pinned above bottom navigation + reserved bottom scroll space
 *   - Queue bottom sheet keeping the active track pinned and visible
 *   - Short-screen-friendly Now Playing sheet with >=48dp transport targets & capability gating
 */
(function (root) {
  "use strict";

  const ICONS = {
    home: '<svg viewBox="0 0 24 24"><path d="M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33zm-2-1.732a3 3 0 0 1 3 0l7.5 4.33a2 2 0 0 1 1 1.732V21a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-6h-3v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7.577a2 2 0 0 1 1-1.732l7.5-4.33z"/></svg>',
    search: '<svg viewBox="0 0 24 24"><path d="M10.533 1.279c-5.18 0-9.407 4.14-9.407 9.279s4.226 9.279 9.407 9.279c2.234 0 4.29-.77 5.907-2.058l4.353 4.353a1 1 0 1 0 1.414-1.414l-4.344-4.344a9.157 9.157 0 0 0 2.077-5.816c0-5.14-4.226-9.28-9.407-9.28zm-7.407 9.279c0-4.006 3.302-7.279 7.407-7.279s7.407 3.273 7.407 7.279-3.302 7.279-7.407 7.279-7.407-3.273-7.407-7.28z"/></svg>',
    library: '<svg viewBox="0 0 24 24"><path d="M3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zM15.5 2.134A1 1 0 0 0 14 3v18a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6.464a1 1 0 0 0-.5-.866l-6-3.464zM9 2a1 1 0 0 0-1 1v18a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1z"/></svg>',
    queue: '<svg viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4zm13.5-1.5 4.5 3-4.5 3z"/></svg>',
    more: '<svg viewBox="0 0 24 24"><path d="M12 7a1.75 1.75 0 1 0 0-3.5A1.75 1.75 0 0 0 12 7zm0 6.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5zm0 6.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5z"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M6.3 8.3a1 1 0 0 1 1.4 0L12 12.6l4.3-4.3a1 1 0 1 1 1.4 1.4l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 0 1 0-1.4z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7A1 1 0 1 0 5.7 7.1l4.9 4.9-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 1 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4z"/></svg>',
    shuffle: '<svg viewBox="0 0 16 16"><path d="M13.151.922a.75.75 0 1 0-1.06 1.06L13.109 3H11.16a3.75 3.75 0 0 0-2.873 1.34l-6.173 7.356A2.25 2.25 0 0 1 .39 12.5H0V14h.391a3.75 3.75 0 0 0 2.873-1.34l6.173-7.356a2.25 2.25 0 0 1 1.724-.804h1.947l-1.017 1.018a.75.75 0 0 0 1.06 1.06L15.98 3.75 13.15.922zM13.151 9.078a.75.75 0 1 0-1.06 1.06l1.018 1.018H11.16a2.25 2.25 0 0 1-1.724-.804L8.248 8.936l-.973 1.16 1.11 1.324a3.75 3.75 0 0 0 2.874 1.34h1.848l-1.017 1.018a.75.75 0 0 0 1.06 1.06L15.98 11.75l-2.829-2.672zM.39 3.5H0V2h.391a3.75 3.75 0 0 1 2.873 1.34l1.11 1.324-.973 1.16-1.188-1.417A2.25 2.25 0 0 0 .39 3.5z"/></svg>',
    prev: '<svg viewBox="0 0 16 16"><path d="M3.3 1a.7.7 0 0 1 .7.7v5.15l9.95-5.744a.7.7 0 0 1 1.05.606v12.575a.7.7 0 0 1-1.05.607L4 9.149V14.3a.7.7 0 0 1-.7.7H1.7a.7.7 0 0 1-.7-.7V1.7a.7.7 0 0 1 .7-.7h1.6z"/></svg>',
    play: '<svg viewBox="0 0 16 16"><path d="M3 1.713a.7.7 0 0 1 1.05-.607l10.89 6.288a.7.7 0 0 1 0 1.212L4.05 14.894A.7.7 0 0 1 3 14.288V1.713z"/></svg>',
    pause: '<svg viewBox="0 0 16 16"><path d="M2.7 1a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7H2.7zm8 0a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-2.6z"/></svg>',
    next: '<svg viewBox="0 0 16 16"><path d="M12.7 1a.7.7 0 0 0-.7.7v5.15L2.05 1.107A.7.7 0 0 0 1 1.712v12.575a.7.7 0 0 0 1.05.607L12 9.149V14.3a.7.7 0 0 0 .7.7h1.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-1.6z"/></svg>',
    repeat: '<svg viewBox="0 0 16 16"><path d="M0 4.75A3.75 3.75 0 0 1 3.75 1h8.5A3.75 3.75 0 0 1 16 4.75v5a3.75 3.75 0 0 1-3.75 3.75H9.81l1.018 1.018a.75.75 0 1 1-1.06 1.06L6.939 12.75l2.829-2.828a.75.75 0 1 1 1.06 1.06L9.811 12h2.439a2.25 2.25 0 0 0 2.25-2.25v-5a2.25 2.25 0 0 0-2.25-2.25h-8.5A2.25 2.25 0 0 0 1.5 4.75v5A2.25 2.25 0 0 0 3.75 12H5v1.5H3.75A3.75 3.75 0 0 1 0 9.75v-5z"/></svg>',
    heart: '<svg viewBox="0 0 16 16"><path d="M15.724 4.22A4.313 4.313 0 0 0 12.192.814a4.269 4.269 0 0 0-3.622 1.13.837.837 0 0 1-1.14 0 4.272 4.272 0 0 0-6.21 5.855l5.916 7.05a1.128 1.128 0 0 0 1.727 0l5.916-7.05a4.228 4.228 0 0 0 .945-3.577z"/></svg>',
  };

  function createMobileUI(opts) {
    const getPlayer = opts?.getPlayer || (() => root.Spicetify?.Player);
    const getPlatform = opts?.getPlatform || (() => root.Spicetify?.Platform);
    const openLikedSongs = opts?.openLikedSongs || (() => {});
    const postOverlay = opts?.onOverlayChange || (() => {});
    const isPlayerHost = opts?.isPlayerHost || (() => true);

    let enabled = false;
    let activeTab = "home";
    let libraryOpen = false;
    let nowPlayingEl = null;
    let queueEl = null;
    let trackMenuEl = null;
    let bottomNavEl = null;
    let progressTimer = null;
    let lastOverlaySent = null;

    function fmtMs(ms) {
      const s = Math.max(0, Math.floor((ms || 0) / 1000));
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }

    function hasOpenOverlay() {
      return !!(
        (trackMenuEl && trackMenuEl.isConnected) ||
        (queueEl && queueEl.isConnected) ||
        (nowPlayingEl && nowPlayingEl.isConnected) ||
        libraryOpen ||
        document.getElementById("spotshield-liked-sheet") ||
        document.getElementById("spectra-modal")
      );
    }

    function notifyOverlayState() {
      const open = hasOpenOverlay();
      if (open !== lastOverlaySent) {
        lastOverlaySent = open;
        postOverlay(open);
      }
    }

    function getSessionCaps() {
      const P = getPlayer();
      const api = getPlatform()?.PlayerAPI;
      let raw = null;
      if (api && typeof api.getState === "function") {
        try { raw = api.getState(); } catch {}
      }
      const s = raw || (P && P.data) || {};
      const r = s.restrictions || {};
      const arr = (k1, k2) => Array.isArray(r[k1]) ? r[k1] : Array.isArray(r[k2]) ? r[k2] : [];
      const shuffleDenied = arr("disallowTogglingShuffleReasons", "disallow_toggling_shuffle_reasons");
      const repeatCtxDenied = arr("disallowTogglingRepeatContextReasons", "disallow_toggling_repeat_context_reasons");
      const repeatTrkDenied = arr("disallowTogglingRepeatTrackReasons", "disallow_toggling_repeat_track_reasons");
      const nextDenied = arr("disallowSkippingNextReasons", "disallow_skipping_next_reasons");
      const prevDenied = arr("disallowSkippingPrevReasons", "disallow_skipping_prev_reasons", "disallowSkippingPreviousReasons", "disallow_skipping_previous_reasons");
      const seekDenied = arr("disallowSeekingReasons", "disallow_seeking_reasons");
      const qViewDenied = arr("disallowViewingQueueReasons", "disallow_viewing_queue_reasons");
      const qInsertDenied = arr("disallowInsertingIntoNextTracksReasons", "disallow_inserting_into_next_tracks_reasons");
      const qAddDenied = arr("disallowAddToQueueReasons", "disallow_add_to_queue_reasons");
      const qSetDenied = arr("disallowSetQueueReasons", "disallow_set_queue_reasons");

      const item = s.item || {};
      const md = item.metadata || {};
      const domTitle = document.querySelector('[data-testid="now-playing-widget-v2"] [data-testid="context-item-link"], [data-testid="now-playing-widget"] [data-testid="context-item-info-title"]')?.textContent?.trim() || "";
      const domArtist = document.querySelector('[data-testid="now-playing-widget-v2"] [data-testid="now-playing-widget-v2-byline"], [data-testid="now-playing-widget"] [data-testid="context-item-info-subtitles"]')?.textContent?.trim() || "";
      const domArt = document.querySelector('[data-testid="now-playing-widget-v2"] [data-testid="cover-art-image"], [data-testid="now-playing-widget"] img')?.getAttribute("src") || "";
      const art = md.image_xlarge_url || md.image_large_url || md.image_url || item.album?.images?.[0]?.url || domArt || "";
      const artist = md.artist_name || (Array.isArray(item.artists) ? item.artists.map((a) => a && a.name).filter(Boolean).join(", ") : "") || domArtist;
      return {
        title: md.title || item.name || domTitle || "Not Playing",
        artist: artist || "Spotify",
        art,
        uri: item.uri || "",
        isPlaying: !s.isPaused,
        shuffle: !!(s.shuffle || s.options?.shuffling_context),
        repeat: typeof s.repeat === "number" ? s.repeat : (s.options?.repeating_track ? 2 : s.options?.repeating_context ? 1 : 0),
        progressMs: P && typeof P.getProgress === "function" ? (Number(P.getProgress()) || 0) : (Number(s.positionAsOfTimestamp) || 0),
        durationMs: Number(s.duration || item.duration?.milliseconds) || 0,
        canShuffle: typeof r.canToggleShuffle === "boolean" ? (r.canToggleShuffle && shuffleDenied.length === 0) : shuffleDenied.length === 0,
        shuffleReason: shuffleDenied.join(", "),
        canRepeat: (typeof r.canToggleRepeatContext === "boolean" ? r.canToggleRepeatContext : repeatCtxDenied.length === 0) || (typeof r.canToggleRepeatTrack === "boolean" ? r.canToggleRepeatTrack : repeatTrkDenied.length === 0),
        canRepeatTrack: typeof r.canToggleRepeatTrack === "boolean" ? (r.canToggleRepeatTrack && repeatTrkDenied.length === 0) : repeatTrkDenied.length === 0,
        repeatReason: (repeatCtxDenied.length && repeatTrkDenied.length) ? repeatCtxDenied.join(", ") : repeatTrkDenied.join(", "),
        canNext: typeof r.canSkipNext === "boolean" ? (r.canSkipNext && nextDenied.length === 0) : nextDenied.length === 0,
        canPrev: typeof r.canSkipPrevious === "boolean" ? (r.canSkipPrevious && prevDenied.length === 0) : prevDenied.length === 0,
        canSeek: typeof r.canSeek === "boolean" ? (r.canSeek && seekDenied.length === 0) : seekDenied.length === 0,
        canViewQueue: qViewDenied.length === 0,
        canAddQueue: (typeof r.canAddToQueue === "boolean" ? r.canAddToQueue : true) && qInsertDenied.length === 0 && qAddDenied.length === 0,
        canReorderQueue: qSetDenied.length === 0 && qInsertDenied.length === 0,
        queueReason: [...qViewDenied, ...qSetDenied, ...qAddDenied, ...qInsertDenied].filter(Boolean).join(", "),
      };
    }

    async function loadQueueList() {
      const api = getPlatform()?.PlayerAPI;
      const P = getPlayer();
      let rawNext = [];
      try {
        if (api && typeof api.getQueue === "function") {
          const q = await api.getQueue();
          rawNext = (q && (q.nextUp || q.nextTracks)) || [];
        } else if (api && api._queue && Array.isArray(api._queue.nextTracks)) {
          rawNext = api._queue.nextTracks;
        } else if (P && P.data && Array.isArray(P.data.nextTracks)) {
          rawNext = P.data.nextTracks;
        }
      } catch {}
      return rawNext.slice(0, 25).map((t) => {
        const md = (t && t.metadata) || {};
        return {
          uri: (t && t.uri) || "",
          title: md.title || (t && t.name) || "Unknown track",
          artist: md.artist_name || (Array.isArray(t?.artists) ? t.artists.map((a) => a && a.name).filter(Boolean).join(", ") : ""),
          explicit: !!(t && (t.provider === "queue" || md.provider === "queue")),
        };
      });
    }

    function getLeftSidebarEl() {
      return document.querySelector(".Root__left-sidebar, #Desktop_LeftSidebar_Id");
    }

    function setLibraryOpen(on) {
      libraryOpen = !!(enabled && on);
      if (document.documentElement) {
        document.documentElement.classList.toggle("spotshield-tab-library", libraryOpen);
      }
      if (libraryOpen) {
        activeTab = "library";
        closeQueueSheet();
        closeNowPlaying();
        const side = getLeftSidebarEl();
        if (side) {
          if (side.style && side.style.setProperty) side.style.setProperty("--left-sidebar-width", "100%");
          const exp = side.querySelector('button[aria-label*="Open Your Library"], button[aria-label*="Expand Your Library"]');
          if (exp) { try { exp.click(); } catch {} }
        }
      } else if (activeTab === "library") {
        activeTab = "home";
      }
      syncBottomNavState();
      notifyOverlayState();
    }

    function navigateSpotify(path) {
      setLibraryOpen(false);
      closeQueueSheet();
      closeNowPlaying();
      const hist = getPlatform()?.History;
      if (hist && typeof hist.push === "function") {
        try { hist.push(path); return; } catch {}
      }
      if (path === "/") {
        const homeBtn = document.querySelector('[data-testid="home-button"]');
        if (homeBtn) { homeBtn.click(); return; }
      }
      if (path === "/search") {
        const srch = document.querySelector('[data-testid="browse-button"], [data-testid="search-input"], a[href*="/search"]');
        if (srch) {
          if (srch.tagName === "INPUT") srch.focus();
          else srch.click();
          return;
        }
      }
      try {
        history.pushState({}, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      } catch {}
    }

    function syncBottomNavState() {
      if (!bottomNavEl) return;
      for (const b of bottomNavEl.querySelectorAll("button[data-tab]")) {
        const tab = b.dataset.tab;
        const on = (tab === "queue" && queueEl && queueEl.isConnected) ||
          (tab === "library" && libraryOpen) ||
          (!libraryOpen && !(queueEl && queueEl.isConnected) && activeTab === tab);
        b.classList.toggle("active", !!on);
        b.setAttribute("aria-pressed", String(!!on));
      }
    }

    function syncViewportVars() {
      if (!document.documentElement) return;
      if (document.head) {
        let meta = document.querySelector('meta[name="viewport"]');
        if (!meta) {
          meta = document.createElement("meta");
          meta.name = "viewport";
          document.head.prepend(meta);
        }
        const desired = "width=device-width, initial-scale=1, viewport-fit=cover";
        if (meta.getAttribute("content") !== desired) meta.setAttribute("content", desired);
      }
      const topbar = document.querySelector('[data-testid="global-nav-bar"]');
      if (topbar && topbar.getBoundingClientRect) {
        const h = Math.round(topbar.getBoundingClientRect().height);
        if (h >= 40 && h <= 100) {
          document.documentElement.style.setProperty("--ss-topbar-h", h + "px");
        }
      }
    }

    function ensureBottomNav() {
      if (!enabled || !isPlayerHost() || !document.body) {
        if (bottomNavEl) { bottomNavEl.remove(); bottomNavEl = null; }
        return;
      }
      if (bottomNavEl && bottomNavEl.isConnected) {
        syncBottomNavState();
        return;
      }
      const nav = document.createElement("nav");
      nav.id = "spotshield-bottom-nav";
      nav.setAttribute("aria-label", "Spotify mobile navigation");
      const tabs = [
        ["home", "Home", ICONS.home, () => { activeTab = "home"; navigateSpotify("/"); }],
        ["search", "Search", ICONS.search, () => { activeTab = "search"; navigateSpotify("/search"); }],
        ["library", "Library", ICONS.library, () => setLibraryOpen(!libraryOpen)],
        ["queue", "Queue", ICONS.queue, () => (queueEl && queueEl.isConnected ? closeQueueSheet() : openQueueSheet())],
      ];
      for (const [id, label, icon, onClick] of tabs) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.tab = id;
        b.setAttribute("aria-label", label);
        b.innerHTML = `${icon}<span>${label}</span>`;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          onClick();
        });
        nav.append(b);
      }
      document.body.append(nav);
      bottomNavEl = nav;
      syncBottomNavState();
    }

    function closeTrackMenu() {
      if (trackMenuEl) { trackMenuEl.remove(); trackMenuEl = null; }
      notifyOverlayState();
    }

    function openTrackMenu(row) {
      closeTrackMenu();
      const titleEl = row.querySelector('[data-testid="internal-track-link"], [aria-colindex="2"] a, [aria-colindex="2"] div[dir="auto"]');
      const artistEl = row.querySelector('[aria-colindex="2"] span a, [aria-colindex="2"] a[href*="/artist/"]');
      const trackLink = row.querySelector('a[href*="/track/"]');
      const m = String(trackLink?.getAttribute("href") || "").match(/\/track\/([A-Za-z0-9]+)/);
      const trackUri = m ? `spotify:track:${m[1]}` : "";
      const title = (titleEl?.textContent || "Track").trim();
      const artist = (artistEl?.textContent || "").trim();
      const caps = getSessionCaps();

      const ov = document.createElement("div");
      ov.id = "spotshield-track-menu";
      ov.setAttribute("role", "dialog");
      ov.setAttribute("aria-modal", "true");
      ov.innerHTML =
        '<div class="ss-sheet-card">' +
          '<div class="ss-menu-head"><div class="ss-menu-title"><strong></strong><span></span></div><button type="button" class="ss-icon-btn ss-menu-close" aria-label="Close">' + ICONS.close + "</button></div>" +
          '<div class="ss-menu-actions"></div>' +
        "</div>";
      ov.querySelector(".ss-menu-title strong").textContent = title;
      ov.querySelector(".ss-menu-title span").textContent = artist;
      ov.querySelector(".ss-menu-close").onclick = closeTrackMenu;
      ov.addEventListener("click", (ev) => { if (ev.target === ov) closeTrackMenu(); });

      const actBox = ov.querySelector(".ss-menu-actions");
      const addAction = (label, disabled, onClick) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ss-menu-item";
        if (disabled) b.disabled = true;
        b.textContent = label;
        b.onclick = () => { closeTrackMenu(); onClick(); };
        actBox.append(b);
      };

      addAction("Play Track", false, () => {
        if (trackUri && getPlayer()?.playUri) getPlayer().playUri(trackUri);
        else {
          const p = row.querySelector('button[data-testid="play-button"], [aria-colindex="2"] a');
          p?.click();
        }
      });
      const heartBtn = row.querySelector('button[aria-checked], button[aria-label*="Save"], button[aria-label*="Remove"]');
      if (heartBtn) {
        const saved = heartBtn.getAttribute("aria-checked") === "true";
        addAction(saved ? "Remove from Liked Songs" : "Save to Liked Songs", false, () => heartBtn.click());
      }
      addAction(
        caps.canAddQueue ? "Add to Queue" : "Add to Queue (Restricted on Free)",
        !caps.canAddQueue || !trackUri,
        () => {
          const api = getPlatform()?.PlayerAPI;
          if (api?.addToQueue && trackUri) api.addToQueue([{ uri: trackUri }]).catch(() => {});
        }
      );
      const nativeMore = row.querySelector('[data-testid="more-button"]');
      if (nativeMore) {
        addAction("More Spotify Options", false, () => nativeMore.click());
      }
      document.body.append(ov);
      trackMenuEl = ov;
      notifyOverlayState();
    }

    function ensureTrackRowsEnhanced() {
      if (!enabled || !isPlayerHost() || !document.body) return;
      for (const row of document.querySelectorAll('[data-testid="tracklist-row"]')) {
        if (row.dataset.ssEnhanced === "1") continue;
        row.dataset.ssEnhanced = "1";
        const col5 = row.querySelector('[aria-colindex="5"]') || row;
        if (!col5.querySelector(".ss-row-menu-btn")) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ss-row-menu-btn";
          b.setAttribute("aria-label", "Track actions menu");
          b.innerHTML = ICONS.more;
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            openTrackMenu(row);
          });
          col5.append(b);
        }
      }
    }

    function closeQueueSheet() {
      if (queueEl) { queueEl.remove(); queueEl = null; }
      syncBottomNavState();
      notifyOverlayState();
    }

    async function openQueueSheet() {
      if (!isPlayerHost() || !document.body) return;
      setLibraryOpen(false);
      closeQueueSheet();
      const caps = getSessionCaps();

      const ov = document.createElement("div");
      ov.id = "spotshield-queue-sheet";
      ov.setAttribute("role", "dialog");
      ov.setAttribute("aria-modal", "true");
      ov.innerHTML =
        '<div class="ss-queue-box">' +
          '<div class="ss-grabber" aria-hidden="true"></div>' +
          '<div class="ss-q-header"><h2>Queue</h2><button type="button" class="ss-icon-btn ss-q-close" aria-label="Close queue">' + ICONS.close + "</button></div>" +
          '<div class="ss-q-current">' +
            '<img class="ss-q-art" alt="" src="">' +
            '<div class="ss-q-nowmeta"><span class="ss-q-label">Now Playing</span><strong></strong><small></small></div>' +
            '<button type="button" class="ss-icon-btn ss-q-expand" aria-label="Open Now Playing">' + ICONS.down + '</button>' +
            '<button type="button" class="ss-ctrl-btn primary ss-q-play" aria-label="Play or Pause"></button>' +
          "</div>" +
          '<div class="ss-q-cap" id="ss-q-cap"></div>' +
          '<div class="ss-q-list" id="ss-q-list"><div class="ss-q-empty">Loading Spotify queue...</div></div>' +
        "</div>";

      ov.addEventListener("click", (ev) => { if (ev.target === ov) closeQueueSheet(); });
      ov.querySelector(".ss-q-close").onclick = closeQueueSheet;
      ov.querySelector(".ss-q-expand").onclick = () => { closeQueueSheet(); openNowPlaying(); };

      const artImg = ov.querySelector(".ss-q-art");
      if (caps.art) artImg.src = caps.art;
      else artImg.style.visibility = "hidden";
      ov.querySelector(".ss-q-nowmeta strong").textContent = caps.title;
      ov.querySelector(".ss-q-nowmeta small").textContent = caps.artist;

      const playBtn = ov.querySelector(".ss-q-play");
      playBtn.innerHTML = caps.isPlaying ? ICONS.pause : ICONS.play;
      playBtn.setAttribute("aria-label", caps.isPlaying ? "Pause" : "Play");
      playBtn.onclick = () => {
        getPlayer()?.togglePlay?.();
        setTimeout(() => {
          const c2 = getSessionCaps();
          playBtn.innerHTML = c2.isPlaying ? ICONS.pause : ICONS.play;
        }, 160);
      };

      const capEl = ov.querySelector("#ss-q-cap");
      const capParts = [];
      capParts.push(caps.canViewQueue ? "Live queue read: Available" : `Queue read restricted (${caps.queueReason || "session"})`);
      if (!caps.canAddQueue) capParts.push("Add/reorder: Restricted on Free");
      else if (!caps.canReorderQueue) capParts.push("Add allowed · Reorder restricted on Free");
      else capParts.push("Add to queue: Allowed");
      capEl.textContent = capParts.join(" · ");

      document.body.append(ov);
      queueEl = ov;
      syncBottomNavState();
      notifyOverlayState();

      const listEl = ov.querySelector("#ss-q-list");
      const items = await loadQueueList();
      if (!ov.isConnected) return;
      if (!items.length) {
        listEl.innerHTML = `<div class="ss-q-empty">${caps.canViewQueue ? "No upcoming tracks returned by this Spotify session." : "Queue list unavailable on this session."}</div>`;
        return;
      }
      listEl.innerHTML = "";
      items.forEach((entry) => {
        const row = document.createElement("div");
        row.className = "ss-q-row";
        row.innerHTML = '<div class="ss-q-row-text"><strong></strong><span></span></div>' +
          (entry.explicit ? '<span class="ss-q-tag">Queued</span>' : "");
        row.querySelector("strong").textContent = entry.title;
        row.querySelector("span").textContent = entry.artist || "";
        listEl.append(row);
      });
    }

    function updateNowPlayingView() {
      if (!nowPlayingEl || !nowPlayingEl.isConnected) return;
      const c = getSessionCaps();
      const img = nowPlayingEl.querySelector(".ss-np-art img");
      if (c.art && img.getAttribute("src") !== c.art) img.src = c.art;
      nowPlayingEl.querySelector(".ss-np-title").textContent = c.title;
      nowPlayingEl.querySelector(".ss-np-artist").textContent = c.artist;

      const curEl = nowPlayingEl.querySelector(".ss-np-cur");
      const durEl = nowPlayingEl.querySelector(".ss-np-dur");
      const seekEl = nowPlayingEl.querySelector(".ss-np-seek");
      curEl.textContent = fmtMs(c.progressMs);
      durEl.textContent = fmtMs(c.durationMs);
      seekEl.disabled = !c.canSeek;
      if (c.durationMs > 0 && document.activeElement !== seekEl) {
        seekEl.max = String(c.durationMs);
        seekEl.value = String(Math.min(c.durationMs, c.progressMs));
      }

      const playBtn = nowPlayingEl.querySelector('[data-np="play"]');
      playBtn.innerHTML = c.isPlaying ? ICONS.pause : ICONS.play;
      playBtn.setAttribute("aria-label", c.isPlaying ? "Pause" : "Play");

      const shufBtn = nowPlayingEl.querySelector('[data-np="shuffle"]');
      shufBtn.disabled = !c.canShuffle;
      shufBtn.classList.toggle("active", c.shuffle && c.canShuffle);
      shufBtn.title = c.canShuffle ? "Toggle Shuffle" : `Restricted (${c.shuffleReason || "Spotify Free"})`;

      const prevBtn = nowPlayingEl.querySelector('[data-np="prev"]');
      prevBtn.disabled = !c.canPrev;
      const nextBtn = nowPlayingEl.querySelector('[data-np="next"]');
      nextBtn.disabled = !c.canNext;

      const repBtn = nowPlayingEl.querySelector('[data-np="repeat"]');
      repBtn.disabled = !c.canRepeat;
      repBtn.classList.toggle("active", c.repeat > 0 && c.canRepeat);
      repBtn.dataset.repeatMode = String(c.repeat);
      const badge = repBtn.querySelector(".ss-rep-1");
      if (c.repeat === 2) {
        if (!badge) { const sp = document.createElement("span"); sp.className = "ss-rep-1"; sp.textContent = "1"; repBtn.append(sp); }
      } else if (badge) {
        badge.remove();
      }
      repBtn.title = c.canRepeat ? "Cycle Repeat" : `Restricted (${c.repeatReason || "Spotify Free"})`;

      const qBtn = nowPlayingEl.querySelector('[data-np="queue"]');
      qBtn.disabled = !c.canViewQueue && !c.uri;
      const capLine = nowPlayingEl.querySelector(".ss-np-caps");
      capLine.textContent = [
        c.canShuffle ? "Shuffle ready" : "Shuffle restricted",
        c.canRepeat ? (c.canRepeatTrack ? "Repeat All/One" : "Repeat All only") : "Repeat restricted",
        c.canViewQueue ? "Queue ready" : "Queue restricted",
      ].join(" · ");
    }

    function closeNowPlaying() {
      if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
      if (nowPlayingEl) { nowPlayingEl.remove(); nowPlayingEl = null; }
      notifyOverlayState();
    }

    function openNowPlaying() {
      if (!isPlayerHost() || !document.body) return;
      setLibraryOpen(false);
      closeQueueSheet();
      if (nowPlayingEl && nowPlayingEl.isConnected) { updateNowPlayingView(); return; }

      const el = document.createElement("div");
      el.id = "spotshield-now-playing";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "Now Playing");
      el.innerHTML =
        '<div class="ss-np-top">' +
          `<button type="button" class="ss-ctrl-btn" data-np="close" aria-label="Collapse Now Playing">${ICONS.down}</button>` +
          '<span class="ss-np-caps">Now Playing</span>' +
          `<button type="button" class="ss-ctrl-btn" data-np="queue" aria-label="Open Queue">${ICONS.queue}</button>` +
        "</div>" +
        '<div class="ss-np-body">' +
          '<div class="ss-np-art"><img alt="Album cover" src=""></div>' +
          '<div class="ss-np-panel">' +
            '<div class="ss-np-meta"><div class="ss-np-texts"><h2 class="ss-np-title"></h2><p class="ss-np-artist"></p></div>' +
            `<button type="button" class="ss-ctrl-btn" data-np="heart" aria-label="Save track">${ICONS.heart}</button></div>` +
            '<div class="ss-np-seek-box"><div class="ss-seek-wrap"><input type="range" class="ss-np-seek" min="0" max="100" value="0" aria-label="Seek track"></div>' +
            '<div class="ss-np-times"><span class="ss-np-cur">0:00</span><span class="ss-np-dur">0:00</span></div></div>' +
            '<div class="ss-np-controls">' +
              `<button type="button" class="ss-ctrl-btn" data-np="shuffle" aria-label="Shuffle">${ICONS.shuffle}</button>` +
              `<button type="button" class="ss-ctrl-btn" data-np="prev" aria-label="Previous track">${ICONS.prev}</button>` +
              `<button type="button" class="ss-ctrl-btn primary" data-np="play" aria-label="Play">${ICONS.play}</button>` +
              `<button type="button" class="ss-ctrl-btn" data-np="next" aria-label="Next track">${ICONS.next}</button>` +
              `<button type="button" class="ss-ctrl-btn" data-np="repeat" aria-label="Repeat">${ICONS.repeat}</button>` +
            "</div>" +
          "</div>" +
        "</div>";

      el.querySelector('[data-np="close"]').onclick = closeNowPlaying;
      el.querySelector('[data-np="queue"]').onclick = () => openQueueSheet();
      el.querySelector('[data-np="heart"]').onclick = () => getPlayer()?.toggleHeart?.();
      el.querySelector('[data-np="shuffle"]').onclick = () => { getPlayer()?.toggleShuffle?.(); setTimeout(updateNowPlayingView, 180); };
      el.querySelector('[data-np="prev"]').onclick = () => { getPlayer()?.back?.(); setTimeout(updateNowPlayingView, 220); };
      el.querySelector('[data-np="play"]').onclick = () => { getPlayer()?.togglePlay?.(); setTimeout(updateNowPlayingView, 150); };
      el.querySelector('[data-np="next"]').onclick = () => { getPlayer()?.next?.(); setTimeout(updateNowPlayingView, 220); };
      el.querySelector('[data-np="repeat"]').onclick = () => { getPlayer()?.toggleRepeat?.(); setTimeout(updateNowPlayingView, 180); };
      el.querySelector(".ss-np-seek").addEventListener("change", (ev) => {
        getPlayer()?.seek?.(Number(ev.target.value) || 0);
      });

      document.body.append(el);
      nowPlayingEl = el;
      updateNowPlayingView();
      progressTimer = setInterval(updateNowPlayingView, 800);
      if (typeof progressTimer.unref === "function") progressTimer.unref();
      notifyOverlayState();
    }

    function wireMiniPlayerTap() {
      const bar = document.querySelector('[data-testid="now-playing-bar"]');
      if (!bar || bar.dataset.ssWired === "1") return;
      bar.dataset.ssWired = "1";
      bar.addEventListener("click", (ev) => {
        if (!enabled) return;
        const target = ev.target && ev.target.closest ? ev.target : null;
        if (target && target.closest('button, a[href], [role="slider"], input')) return;
        openNowPlaying();
      });
    }

    let historyUnsub = false;
    function wireLibraryClicks() {
      const side = getLeftSidebarEl();
      if (side && side.dataset.ssWired !== "1") {
        side.dataset.ssWired = "1";
        side.addEventListener("click", (ev) => {
          if (!libraryOpen) return;
          const target = ev.target && ev.target.closest ? ev.target : null;
          if (!target) return;
          if (target.closest('button[aria-label*="Your Library"], button[aria-label*="Create"], button[aria-label*="Filter"], button[aria-label*="Clear"]')) return;
          const item = target.closest('a[href], [role="row"], [role="listitem"], [aria-posinset]');
          if (item) setTimeout(() => setLibraryOpen(false), 140);
        });
      }
      if (!historyUnsub) {
        const hist = getPlatform()?.History;
        if (hist && typeof hist.listen === "function") {
          historyUnsub = true;
          try { hist.listen(() => { if (libraryOpen) setLibraryOpen(false); }); } catch {}
        }
      }
    }

    function sync(isMobileOn) {
      enabled = !!isMobileOn;
      if (document.documentElement) {
        document.documentElement.classList.toggle("spotshield-mobile", enabled);
        if (!enabled) {
          document.documentElement.classList.remove("spotshield-tab-library");
          libraryOpen = false;
        }
      }
      if (!enabled) {
        closeTrackMenu();
        closeQueueSheet();
        closeNowPlaying();
        if (bottomNavEl) { bottomNavEl.remove(); bottomNavEl = null; }
        notifyOverlayState();
        return;
      }
      syncViewportVars();
      ensureBottomNav();
      ensureTrackRowsEnhanced();
      wireMiniPlayerTap();
      wireLibraryClicks();
      updateNowPlayingView();
    }

    function closeTopOverlay() {
      if (trackMenuEl && trackMenuEl.isConnected) { closeTrackMenu(); return true; }
      if (queueEl && queueEl.isConnected) { closeQueueSheet(); return true; }
      if (nowPlayingEl && nowPlayingEl.isConnected) { closeNowPlaying(); return true; }
      if (document.getElementById("spotshield-liked-sheet")) {
        document.getElementById("spotshield-liked-sheet").remove();
        notifyOverlayState();
        return true;
      }
      if (document.getElementById("spectra-modal")) {
        root.Spicetify?.PopupModal?.hide?.();
        notifyOverlayState();
        return true;
      }
      if (libraryOpen) { setLibraryOpen(false); return true; }
      return false;
    }

    return {
      sync,
      openNowPlaying,
      closeNowPlaying,
      openQueueSheet,
      closeQueueSheet,
      openTrackMenu,
      closeTrackMenu,
      setLibraryOpen,
      closeTopOverlay,
      hasOpenOverlay,
      openLikedSongs,
      updateNowPlayingView,
    };
  }

  const exported = { createMobileUI };
  root.SpotShieldMobileUI = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
