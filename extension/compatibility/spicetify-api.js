/*
 * SpotShield Web — Spicetify Compatibility API & Extension Sandbox Guards
 * Derived from Spectra runtime (MIT License, Copyright (c) 2026 Spectra contributors).
 * Provides window.Spicetify interfaces with isolated extension guards and zero native token leakage.
 */
(function (root) {
  "use strict";
  if (root.SpotShieldCompat) return;

  const LOG = "%c[SpotShield]";
  const LOG_STYLE = "color:#1ed760;font-weight:bold";
  const log = (...a) => console.log(LOG, LOG_STYLE, ...a);
  const warn = (...a) => console.warn(LOG, LOG_STYLE, ...a);

  const originalFetch = typeof window !== "undefined" ? window.fetch : null;
  const spotifyAuth = { authorization: null, clientToken: null, appPlatform: null, appVersion: null };

  function headerMap(h) {
    const out = {};
    if (!h) return out;
    try {
      if (Array.isArray(h)) for (const [k, v] of h) out[String(k).toLowerCase()] = String(v);
      else if (typeof h.forEach === "function") h.forEach((v, k) => { out[String(k).toLowerCase()] = String(v); });
      else for (const k of Object.keys(h)) out[k.toLowerCase()] = String(h[k]);
    } catch {}
    return out;
  }

  function noteSpotifyRequest(url, h) {
    let host;
    try { host = new URL(url, location.href).hostname; } catch { return; }
    if (!(host === "spotify.com" || host.endsWith(".spotify.com"))) return;
    if (h.authorization && /^Bearer \S+/i.test(h.authorization)) spotifyAuth.authorization = h.authorization;
    if (h["client-token"]) spotifyAuth.clientToken = h["client-token"];
    if (h["app-platform"]) spotifyAuth.appPlatform = h["app-platform"];
    if (h["spotify-app-version"]) spotifyAuth.appVersion = h["spotify-app-version"];
  }

  function installNetworkCapture() {
    if (typeof window === "undefined" || window.__spotshieldNetHooked) return;
    window.__spotshieldNetHooked = true;
    if (typeof originalFetch === "function") {
      window.fetch = function (input, init) {
        try {
          const url = typeof input === "string" ? input : input && input.url;
          const h = Object.assign(headerMap(input && typeof input === "object" ? input.headers : null), headerMap(init && init.headers));
          noteSpotifyRequest(url, h);
        } catch {}
        return originalFetch.apply(this, arguments);
      };
    }
    const XHR = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    if (XHR) {
      const open = XHR.open, setHeader = XHR.setRequestHeader;
      XHR.open = function (method, url) { this.__spotshieldUrl = url; return open.apply(this, arguments); };
      XHR.setRequestHeader = function (k, v) {
        try { noteSpotifyRequest(this.__spotshieldUrl, { [String(k).toLowerCase()]: String(v) }); } catch {}
        return setHeader.apply(this, arguments);
      };
    }
  }

  function createEmitter() {
    const map = new Map();
    return {
      on(t, fn) { if (!map.has(t)) map.set(t, new Set()); map.get(t).add(fn); },
      off(t, fn) { map.get(t)?.delete(fn); },
      emit(t, data) {
        const ev = { type: t, data };
        for (const fn of map.get(t) || []) { try { fn(ev); } catch (e) { warn(`${t} listener failed`, e); } }
      },
      count(t) { return map.get(t)?.size || 0; },
    };
  }

  const URI_TYPES = ["album", "artist", "playlist", "track", "episode", "show", "user", "collection", "folder", "genre", "station", "profile", "local"];
  class SpotShieldURI {
    constructor(type, id, extra) { this.type = type; this.id = id; Object.assign(this, extra || {}); }
    toURI() { return this.type === "collection" ? "spotify:user:@:collection" : `spotify:${this.type}:${this.id}`; }
    toString() { return this.toURI(); }
    toURL() { return `https://open.spotify.com/${this.type}/${this.id}`; }
    getPath() { return `/${this.type}/${this.id}`; }
    static from(v) {
      if (v instanceof SpotShieldURI) return v;
      const s = String(v || "");
      let m = s.match(/^spotify:(?:user:[^:]+:)?(\w+):([^:?]+)/);
      if (m) return new SpotShieldURI(m[1], m[2]);
      m = s.match(/open\.spotify\.com\/(?:intl-\w+\/)?(\w+)\/([A-Za-z0-9]+)/) || s.match(/^\/(\w+)\/([A-Za-z0-9]+)/);
      if (m) return new SpotShieldURI(m[1], m[2]);
      return null;
    }
    static fromString(v) { const u = SpotShieldURI.from(v); if (!u) throw new TypeError("Invalid URI: " + v); return u; }
    static isSameIdentity(a, b) { const x = SpotShieldURI.from(a), y = SpotShieldURI.from(b); return !!x && !!y && x.toURI() === y.toURI(); }
  }
  SpotShieldURI.Type = Object.fromEntries(URI_TYPES.map((t) => [t.toUpperCase(), t]));
  SpotShieldURI.Type.PLAYLIST_V2 = "playlist";
  for (const t of URI_TYPES) {
    const name = "is" + t[0].toUpperCase() + t.slice(1);
    SpotShieldURI[name] = (u) => SpotShieldURI.from(u)?.type === t;
    SpotShieldURI[t + "URI"] = (id) => new SpotShieldURI(t, id);
  }
  SpotShieldURI.isPlaylistV1OrV2 = SpotShieldURI.isPlaylist;

  function uriFromHref(href) {
    if (!href) return null;
    try {
      const u = new URL(href, location.origin);
      const hl = u.searchParams.get("highlight");
      if (hl && hl.startsWith("spotify:")) return hl;
      const parsed = SpotShieldURI.from(u.pathname);
      return parsed ? parsed.toURI() : null;
    } catch { return null; }
  }

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) if (c != null) n.append(c instanceof Node ? c : String(c));
    return n;
  }

  function onReady(fn) {
    if (typeof document === "undefined") return;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, { once: true });
    else fn();
  }

  const SVGIcons = {
    spectra: '<path d="M8 1.5a6.5 6.5 0 1 0 0 13 .75.75 0 0 0 .53-1.28 1.5 1.5 0 0 1 1.06-2.56h1.66A3.25 3.25 0 0 0 14.5 7.4 6.08 6.08 0 0 0 8 1.5zM4.25 8.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm1.75-3a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm4 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm2 3a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/>',
    shield: '<path d="M8 1L2 3.5V7.5C2 11.2 4.55 14.45 8 15.5C11.45 14.45 14 11.2 14 7.5V3.5L8 1ZM7.2 10.9L4.7 8.4L5.75 7.35L7.2 8.8L10.45 5.55L11.5 6.6L7.2 10.9Z"/>',
    play: '<path d="M3 1.713a.7.7 0 0 1 1.05-.607l10.89 6.288a.7.7 0 0 1 0 1.212L4.05 14.894A.7.7 0 0 1 3 14.288V1.713z"/>',
    pause: '<path d="M2.7 1a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7H2.7zm8 0a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-2.6z"/>',
    heart: '<path d="M1.69 2A4.582 4.582 0 0 1 8 2.023 4.583 4.583 0 0 1 11.88.817h.002a4.618 4.618 0 0 1 3.782 3.65v.003a4.543 4.543 0 0 1-1.011 3.84L9.35 14.629a1.765 1.765 0 0 1-2.093.464 1.762 1.762 0 0 1-.605-.463L1.348 8.309A4.582 4.582 0 0 1 1.689 2z"/>',
    "heart-active": '<path d="M1.69 2A4.582 4.582 0 0 1 8 2.023 4.583 4.583 0 0 1 11.88.817h.002a4.618 4.618 0 0 1 3.782 3.65v.003a4.543 4.543 0 0 1-1.011 3.84L9.35 14.629a1.765 1.765 0 0 1-2.093.464 1.762 1.762 0 0 1-.605-.463L1.348 8.309A4.582 4.582 0 0 1 1.689 2z"/>',
    shuffle: '<path d="M13.151.922a.75.75 0 1 0-1.06 1.06L13.109 3H11.16a3.75 3.75 0 0 0-2.873 1.34l-6.173 7.356A2.25 2.25 0 0 1 .39 12.5H0V14h.391a3.75 3.75 0 0 0 2.873-1.34l6.173-7.356a2.25 2.25 0 0 1 1.724-.804h1.947l-1.017 1.018a.75.75 0 0 0 1.06 1.06L15.98 3.75 13.15.922z"/>',
    check: '<path d="M15.53 2.47a.75.75 0 0 1 0 1.06L4.907 14.153.47 9.716a.75.75 0 0 1 1.06-1.06l3.377 3.376L14.47 2.47a.75.75 0 0 1 1.06 0z"/>',
    plus2px: '<path d="M14 7H9V2H7v5H2v2h5v5h2V9h5z"/>',
    "chart-up": '<path d="M1 14.5h14V16H0V0h1.5v14.5zM15.03 4.53l-1.06-1.06L9 8.44 6.5 5.94 2.47 9.97l1.06 1.06L6.5 8.06 9 10.56z"/>',
    gears: '<path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7 8a1 1 0 1 1 2 0 1 1 0 0 1-2 0z"/><path d="M6.6 0h2.8l.4 2.06a6 6 0 0 1 1.3.75l1.98-.68 1.4 2.42-1.58 1.38a6 6 0 0 1 0 1.5l1.58 1.38-1.4 2.42-1.98-.68a6 6 0 0 1-1.3.75L9.4 16H6.6l-.4-2.06a6 6 0 0 1-1.3-.75l-1.98.68-1.4-2.42 1.58-1.38a6 6 0 0 1 0-1.5L1.52 5.19l1.4-2.42 1.98.68a6 6 0 0 1 1.3-.75z" fill-opacity=".9"/>',
    search: '<path d="M7 1.75a5.25 5.25 0 1 0 0 10.5 5.25 5.25 0 0 0 0-10.5zM.25 7a6.75 6.75 0 1 1 12.096 4.12l3.184 3.185a.75.75 0 1 1-1.06 1.06L11.304 12.2A6.75 6.75 0 0 1 .25 7z"/>',
    lyrics: '<path d="M13.426 2.574a2.831 2.831 0 0 0-4.797 1.55l3.247 3.247a2.831 2.831 0 0 0 1.55-4.797zM10.5 8.118l-2.619-2.62A63303.13 63303.13 0 0 0 4.74 9.075L2.065 12.12a1.287 1.287 0 0 0 1.816 1.816l3.06-2.688 3.56-3.129zM7.12 4.094a4.331 4.331 0 1 1 4.786 4.786l-3.974 3.493-3.06 2.689a2.787 2.787 0 0 1-3.933-3.933l2.676-3.045 3.505-3.99z"/>',
    queue: '<path d="M15 15H1v-1.5h14V15zm0-4.5H1V9h14v1.5zm-14-7A2.5 2.5 0 0 1 3.5 1h9a2.5 2.5 0 0 1 0 5h-9A2.5 2.5 0 0 1 1 3.5zm2.5-1a1 1 0 0 0 0 2h9a1 1 0 1 0 0-2h-9z"/>',
  };

  function iconHTML(icon) {
    if (!icon) return "";
    if (typeof icon === "string" && icon.trim().startsWith("<svg")) return icon;
    if (typeof icon === "string" && SVGIcons[icon]) return `<svg viewBox="0 0 16 16">${SVGIcons[icon]}</svg>`;
    if (typeof icon === "string" && /<path|<g|<circle/.test(icon)) return `<svg viewBox="0 0 16 16">${icon}</svg>`;
    return "";
  }

  function createCompatEngine(runtimeState, onDomWatch) {
    installNetworkCapture();
    let privateRawPlatform = null;
    const q = (sel) => document.querySelector(sel);
    const clickTestId = (id) => { const b = q(`[data-testid="${id}"]`); if (b && !b.disabled) { b.click(); return true; } return false; };
    function isPlayableBtn(b) {
      if (!b || b.disabled) return false;
      if (b.closest && b.closest('[data-testid="tracklist-row"], [data-testid="card"]')) return false;
      return true;
    }
    function findControlButton(testIds, ariaPatterns) {
      for (const id of testIds) {
        const list = document.querySelectorAll ? document.querySelectorAll(`[data-testid="${id}"]`) : [];
        for (const b of list) {
          if (b && (!b.closest || !b.closest('[data-testid="tracklist-row"], [data-testid="card"]'))) return b;
        }
        const single = q(`[data-testid="${id}"]`);
        if (single) return single;
      }
      const roots = document.querySelectorAll('[data-testid="now-playing-bar"], footer, [role="contentinfo"], [role="dialog"], [data-testid*="now-playing"], main');
      const containers = roots.length ? Array.from(roots) : [document];
      if (document && containers[containers.length - 1] !== document) containers.push(document);
      for (const rootEl of containers) {
        const btns = rootEl.querySelectorAll ? rootEl.querySelectorAll("button[aria-label]") : [];
        for (const b of btns) {
          if (b.closest && b.closest('[data-testid="tracklist-row"], [data-testid="card"]')) continue;
          const lbl = b.getAttribute("aria-label") || "";
          if (ariaPatterns.some((re) => re.test(lbl))) return b;
        }
      }
      return null;
    }
    function clickTransportSibling(dir) {
      const playBtn = findControlButton(["control-button-playpause", "control-button-play", "control-button-pause", "play-pause-button"], [/^(Play|Pause)(\b|$)/i]);
      if (!playBtn || !playBtn.parentElement) return false;
      let cur = playBtn;
      for (let depth = 0; depth < 3 && cur && cur.parentElement; depth++) {
        const parent = cur.parentElement;
        const children = Array.from(parent.children || []).filter((el) => el && el.tagName && (el.tagName === "BUTTON" || (el.querySelector && el.querySelector("button"))));
        if (children.length >= 3 && children.length <= 7) {
          const idx = children.indexOf(cur);
          const targetIdx = dir === "next" ? idx + 1 : dir === "back" ? idx - 1 : -1;
          const slot = targetIdx >= 0 && targetIdx < children.length ? children[targetIdx] : null;
          const btn = slot ? (slot.tagName === "BUTTON" ? slot : slot.querySelector("button")) : null;
          if (isPlayableBtn(btn)) {
            btn.click();
            return true;
          }
        }
        cur = parent;
      }
      return false;
    }
    function clickPlayerControl(testIds, ariaPatterns, siblingDir) {
      for (const id of testIds) {
        if (clickTestId(id)) return true;
      }
      const b = findControlButton(testIds, ariaPatterns);
      if (isPlayableBtn(b)) {
        b.click();
        return true;
      }
      if (siblingDir) return clickTransportSibling(siblingDir);
      return false;
    }
    const playerEvents = createEmitter();

    function toastHost() {
      let h = document.getElementById("spectra-toasts");
      if (!h) { h = el("div", { id: "spectra-toasts" }); document.body.append(h); }
      return h;
    }

    function showNotification(message, isError, ms, action) {
      onReady(() => {
        const t = el("div", { class: "spectra-toast" + (isError ? " error" : ""), role: "status", id: action && action.id });
        if (message instanceof Node) t.append(message); else t.append(String(message));
        if (action) t.append(el("button", { onclick: () => { action.onClick(); t.remove(); } }, action.label));
        toastHost().append(t);
        if (!(ms === 0 && action)) setTimeout(() => t.remove(), ms || (action ? 10000 : 3200));
      });
    }

    let modalRoot = null;
    function modalEsc(e) { if (e.key === "Escape") { e.stopPropagation(); PopupModal.hide(); } }
    const PopupModal = {
      display({ title, content, isLarge } = {}) {
        PopupModal.hide();
        const body = el("div", { class: "spectra-modal-body" });
        const close = el("button", { "aria-label": "Close", onclick: () => PopupModal.hide(), html: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2.47 2.47a.75.75 0 0 1 1.06 0L8 6.94l4.47-4.47a.75.75 0 1 1 1.06 1.06L9.06 8l4.47 4.47a.75.75 0 1 1-1.06 1.06L8 9.06l-4.47 4.47a.75.75 0 0 1-1.06-1.06L6.94 8 2.47 3.53a.75.75 0 0 1 0-1.06z"/></svg>' });
        const wrap = el("div", { id: "spectra-modal", class: isLarge ? "large" : "", role: "dialog", "aria-modal": "true" },
          el("div", { class: "spectra-modal-box" }, el("header", {}, el("span", {}, title || ""), close), body));
        wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) PopupModal.hide(); });
        if (content && content.$$typeof && runtimeState.reactDOM) {
          const RD = runtimeState.reactDOM;
          if (RD.createRoot) { modalRoot = RD.createRoot(body); modalRoot.render(content); }
          else { RD.render(content, body); modalRoot = { unmount: () => RD.unmountComponentAtNode(body) }; }
        } else if (content instanceof Node) body.append(content);
        else body.innerHTML = content == null ? "" : String(content);
        document.body.append(wrap);
        document.addEventListener("keydown", modalEsc, true);
      },
      hide() {
        const m = document.getElementById("spectra-modal");
        if (modalRoot) { try { modalRoot.unmount(); } catch {} modalRoot = null; }
        if (m) m.remove();
        document.removeEventListener("keydown", modalEsc, true);
      },
    };

    function domPlayerState() {
      const md = navigator.mediaSession && navigator.mediaSession.metadata;
      const playBtn = findControlButton(["control-button-playpause", "control-button-play", "control-button-pause", "play-pause-button"], [/^(Play|Pause)(\b|$)/i]);
      const label = (playBtn && playBtn.getAttribute("aria-label")) || "";
      const media = mediaEl();
      const mediaPlaying = media ? (!media.paused && !media.ended) : false;
      const isPaused = playBtn ? !/pause/i.test(label) : (media ? !mediaPlaying : (navigator.mediaSession?.playbackState !== "playing"));
      const link = q('[data-testid="now-playing-widget"] a[href*="highlight="], [data-testid="context-item-link"]');
      const uri = uriFromHref(link && link.getAttribute("href"));
      const posEl = q('[data-testid="playback-position"]');
      const durEl = q('[data-testid="playback-duration"]');
      const toMs = (t) => {
        if (!t) return 0;
        const parts = t.textContent.trim().replace("-", "").split(":").map(Number);
        return parts.reduce((a, n) => a * 60 + (n || 0), 0) * 1000;
      };
      const art = md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src : null;
      const position = toMs(posEl) || (media && isFinite(media.currentTime) ? Math.round(media.currentTime * 1000) : 0);
      let duration = toMs(durEl) || (media && isFinite(media.duration) ? Math.round(media.duration * 1000) : 0);
      if (durEl && durEl.textContent.trim().startsWith("-")) duration += position;
      const shuffleBtn = findControlButton(["control-button-shuffle"], [/shuffle/i]);
      const repeatBtn = findControlButton(["control-button-repeat"], [/repeat/i]);
      const repeatChecked = repeatBtn?.getAttribute("aria-checked");
      const repeatMode = repeatChecked === "mixed" ? 2 : repeatChecked === "true" ? 1 : 0;
      return {
        item: md ? {
          uri, name: md.title, type: uri ? SpotShieldURI.from(uri)?.type : "track",
          metadata: { title: md.title, artist_name: md.artist, album_title: md.album, image_url: art, image_xlarge_url: art, image_large_url: art },
          artists: [{ name: md.artist }],
          album: { name: md.album, images: art ? [{ url: art }] : [] },
          duration: { milliseconds: duration },
        } : null,
        isPaused,
        duration,
        positionAsOfTimestamp: position,
        timestamp: Date.now(),
        shuffle: shuffleBtn?.getAttribute("aria-checked") === "true",
        repeat: repeatMode,
        _source: "dom",
      };
    }

    function playerAPI() { return runtimeState.platform && runtimeState.platform.PlayerAPI; }
    function currentState() {
      const api = playerAPI();
      if (api && typeof api.getState === "function") {
        try { const s = api.getState(); if (s) return s; } catch {}
      }
      return domPlayerState();
    }
    function currentProgress(s) {
      s = s || currentState();
      if (s._source === "dom") return s.positionAsOfTimestamp;
      const base = s.positionAsOfTimestamp || 0;
      if (s.isPaused || !s.timestamp) return base;
      return Math.min(base + (Date.now() - s.timestamp) * (s.speed || 1), s.duration || Infinity);
    }
    function mediaEl() { return q("video, audio"); }

    const Player = {
      get data() { return currentState(); },
      addEventListener(type, fn) { playerEvents.on(type, fn); startPlayerPolling(); },
      removeEventListener(type, fn) { playerEvents.off(type, fn); },
      dispatchEvent(ev) { playerEvents.emit(ev.type, ev.data); },
      isPlaying() { return !currentState().isPaused; },
      play() { const a = playerAPI(); if (a?.resume) { try { const r = a.resume(); if (r?.catch) r.catch(() => clickPlayerControl(["control-button-playpause", "control-button-play", "play-pause-button"], [/^(Play|Pause)(\b|$)/i])); return true; } catch {} } if (!Player.isPlaying()) { if (!clickPlayerControl(["control-button-playpause", "control-button-play", "play-pause-button"], [/^(Play|Pause)(\b|$)/i])) { const m = mediaEl(); if (m?.play) m.play().catch(() => {}); } } },
      pause() { const a = playerAPI(); if (a?.pause) { try { const r = a.pause(); if (r?.catch) r.catch(() => clickPlayerControl(["control-button-playpause", "control-button-pause", "play-pause-button"], [/^(Play|Pause)(\b|$)/i])); return true; } catch {} } if (Player.isPlaying()) { if (!clickPlayerControl(["control-button-playpause", "control-button-pause", "play-pause-button"], [/^(Play|Pause)(\b|$)/i])) { const m = mediaEl(); if (m?.pause) m.pause(); } } },
      togglePlay() { Player.isPlaying() ? Player.pause() : Player.play(); },
      next() { const fallback = () => clickPlayerControl(["control-button-skip-forward", "control-button-skip-next", "skip-forward-button", "next-button"], [/^(Next|Skip forward|Next track|Next song)/i], "next"); const a = playerAPI(); if (a?.skipToNext) { try { const r = a.skipToNext(); if (r?.catch) r.catch(fallback); return true; } catch {} } return fallback(); },
      back() { const fallback = () => clickPlayerControl(["control-button-skip-back", "control-button-skip-previous", "skip-back-button", "previous-button"], [/^(Previous|Skip back|Previous track|Previous song)/i], "back"); const a = playerAPI(); if (a?.skipToPrevious) { try { const r = a.skipToPrevious(); if (r?.catch) r.catch(fallback); return true; } catch {} } return fallback(); },
      getProgress() { return currentProgress(); },
      getDuration() { return currentState().duration || 0; },
      getProgressPercent() { const d = Player.getDuration(); return d ? Player.getProgress() / d : 0; },
      seek(p) {
        const d = Player.getDuration();
        const ms = p <= 1 ? p * d : p;
        const a = playerAPI();
        if (a?.seekTo) return a.seekTo(ms);
        const m = mediaEl(); if (m) m.currentTime = ms / 1000;
      },
      skipForward(ms = 15000) { Player.seek(Player.getProgress() + ms); },
      skipBack(ms = 15000) { Player.seek(Math.max(0, Player.getProgress() - ms)); },
      getVolume() {
        const pb = runtimeState.platform?.PlaybackAPI;
        if (pb?._volume != null) return pb._volume;
        const m = mediaEl(); return m ? m.volume : 1;
      },
      setVolume(v) {
        const pb = runtimeState.platform?.PlaybackAPI;
        if (pb?.setVolume) return pb.setVolume(v);
        const m = mediaEl(); if (m) m.volume = Math.max(0, Math.min(1, v));
      },
      increaseVolume() { Player.setVolume(Math.min(1, Player.getVolume() + 0.1)); },
      decreaseVolume() { Player.setVolume(Math.max(0, Player.getVolume() - 0.1)); },
      getMute() { return Player.getVolume() === 0; },
      toggleMute() { clickTestId("volume-bar-toggle-mute-button"); },
      getShuffle() { return !!currentState().shuffle; },
      setShuffle(b) { const a = playerAPI(); if (a?.setShuffle) return a.setShuffle(b); if (Player.getShuffle() !== !!b) return clickPlayerControl(["control-button-shuffle"], [/shuffle/i]); return false; },
      toggleShuffle() { Player.setShuffle(!Player.getShuffle()); },
      getRepeat() { const s = currentState(); return typeof s.repeat === "number" ? s.repeat : 0; },
      setRepeat(n) { const a = playerAPI(); if (a?.setRepeat) return a.setRepeat(n); return clickPlayerControl(["control-button-repeat"], [/repeat/i]); },
      toggleRepeat() { Player.setRepeat((Player.getRepeat() + 1) % 3); },
      getHeart() { return q('[data-testid="now-playing-widget"] button[aria-checked="true"]') != null; },
      toggleHeart() { q('[data-testid="now-playing-widget"] button[aria-checked]')?.click(); },
      playUri(uri, context, options) {
        const a = playerAPI();
        if (a?.play) return a.play({ uri }, context || {}, options || {});
        const u = SpotShieldURI.from(uri); if (u) location.assign(u.getPath());
      },
      formatTime(ms) {
        const s = Math.floor(ms / 1000);
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      },
    };
    Player.seekTo = Player.seek;

    let pollTimer = null, lastUri = null, lastPaused = null;
    function startPlayerPolling() {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        let s;
        try { s = currentState(); } catch { return; }
        const uri = s.item && (s.item.uri || s.item.metadata?.title);
        if (uri !== lastUri) { lastUri = uri; playerEvents.emit("songchange", s); }
        if (s.isPaused !== lastPaused) { lastPaused = s.isPaused; playerEvents.emit("onplaypause", s); }
        if (playerEvents.count("onprogress")) playerEvents.emit("onprogress", currentProgress(s));
      }, 300);
    }

    function internalAccessToken() {
      const P = privateRawPlatform;
      try {
        const authApi = P?.getAuthorizationAPI?.() || P?.AuthorizationAPI;
        const sess = P?.getSession?.() || P?.Session;
        const fromPlatform = sess?.accessToken || authApi?.getState?.()?.token?.accessToken ||
          authApi?._tokenProvider?.()?.accessToken;
        if (fromPlatform) return fromPlatform;
      } catch {}
      const a = spotifyAuth.authorization;
      return a && /^Bearer /i.test(a) ? a.slice(7) : null;
    }

    function isSpotifyHost(url) {
      try {
        const h = new URL(url, location.href).hostname;
        return h === "spotify.com" || h.endsWith(".spotify.com");
      } catch { return false; }
    }

    async function cosmos(method, url, body, headers) {
      if (!/^https?:/.test(url)) {
        if (url.startsWith("wg://") || url.startsWith("sp://")) {
          throw new Error(`SpotShield Web: ${url} is a Spotify Desktop internal endpoint and is unsupported on Web Player.`);
        }
        url = "https://api.spotify.com/v1/" + url.replace(/^\/+/, "");
      }
      const token = internalAccessToken();
      const h = Object.assign({}, headers || {});
      if (isSpotifyHost(url)) {
        if (token) h.Authorization = h.Authorization || `Bearer ${token}`;
        if (spotifyAuth.clientToken && !h["client-token"]) h["client-token"] = spotifyAuth.clientToken;
        if (spotifyAuth.appPlatform && !h["app-platform"]) h["app-platform"] = spotifyAuth.appPlatform;
        if (spotifyAuth.appVersion && !h["spotify-app-version"]) h["spotify-app-version"] = spotifyAuth.appVersion;
        if (!h.Accept && !h.accept) h.Accept = "application/json";
      }
      let payload = body;
      if (body && typeof body === "object" && !(body instanceof FormData) && !(body instanceof Blob)) {
        payload = JSON.stringify(body);
        h["Content-Type"] = h["Content-Type"] || "application/json";
      }
      if (method === "GET" && body && typeof body === "object") {
        const u = new URL(url);
        for (const [k, v] of Object.entries(body)) u.searchParams.set(k, v);
        url = u.href;
        payload = undefined;
      }
      const res = await originalFetch.call(window, url, { method, headers: h, body: payload });
      const text = await res.text();
      let data;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (!res.ok) { const e = new Error(`Cosmos ${method} ${url} -> ${res.status}`); e.status = res.status; e.body = data; throw e; }
      return data;
    }

    const CosmosAsync = {
      get: (u, b, h) => cosmos("GET", u, b, h),
      post: (u, b, h) => cosmos("POST", u, b, h),
      put: (u, b, h) => cosmos("PUT", u, b, h),
      del: (u, b, h) => cosmos("DELETE", u, b, h),
      patch: (u, b, h) => cosmos("PATCH", u, b, h),
      request: (m, u, b, h) => cosmos(m, u, b, h),
      resolve: (m, u, b, h) => cosmos(m, u, b, h).then((body) => ({ body, status: 200 })),
    };

    async function colorExtractor(uri) {
      let img = Player.data?.item?.metadata?.image_xlarge_url || Player.data?.item?.metadata?.image_url;
      if (uri && Player.data?.item?.uri && !SpotShieldURI.isSameIdentity(uri, Player.data.item.uri)) {
        try {
          const u = SpotShieldURI.from(uri);
          const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(u.toURL())}`).then((r) => r.json());
          img = r.thumbnail_url;
        } catch {}
      }
      if (img && img.startsWith("spotify:image:")) img = "https://i.scdn.co/image/" + img.split(":").pop();
      if (!img) throw new Error("No artwork available");
      const image = await new Promise((res, rej) => {
        const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = img;
      });
      const c = document.createElement("canvas"); c.width = c.height = 48;
      const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(image, 0, 0, 48, 48);
      const px = ctx.getImageData(0, 0, 48, 48).data;
      const buckets = new Map();
      for (let i = 0; i < px.length; i += 4) {
        const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
        const b = buckets.get(k) || { r: 0, g: 0, b: 0, n: 0 };
        b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2]; b.n++; buckets.set(k, b);
      }
      const cols = [...buckets.values()].map((b) => {
        const r = b.r / b.n, g = b.g / b.n, bl = b.b / b.n;
        const max = Math.max(r, g, bl), min = Math.min(r, g, bl);
        return { r, g, b: bl, n: b.n, sat: max ? (max - min) / max : 0, lum: (0.299 * r + 0.587 * g + 0.114 * bl) / 255 };
      });
      const hex = (c) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
      const pick = (score) => hex(cols.reduce((best, c) => (score(c) > score(best) ? c : best), cols[0]));
      return {
        PROMINENT: pick((c) => c.n),
        VIBRANT: pick((c) => c.sat * 2 + (1 - Math.abs(c.lum - 0.5)) + c.n / 400),
        DARK_VIBRANT: pick((c) => c.sat * 2 + (1 - c.lum) * 1.5 + c.n / 400),
        LIGHT_VIBRANT: pick((c) => c.sat * 2 + c.lum * 1.5 + c.n / 400),
        DESATURATED: pick((c) => (1 - c.sat) + c.n / 300),
        VIBRANT_NON_ALARMING: pick((c) => c.sat + (1 - Math.abs(c.lum - 0.45)) * 2 + c.n / 400),
      };
    }

    const topbarButtons = new Set();
    const playbarButtons = new Set();
    let topbarFloat = false;
    let visTimer = 0;

    function makeButton(cfg, extraClass) {
      const b = el("button", { class: "spectra-btn " + (extraClass || ""), "aria-label": cfg.label, title: cfg.label, html: iconHTML(cfg.icon) });
      b.addEventListener("click", (e) => { e.stopPropagation(); try { cfg.onClick && cfg.onClick(cfg.self); } catch (err) { warn("button click failed", err); } });
      return b;
    }

    function buttonClass(set, kind) {
      return class {
        constructor(label, icon, onClick, disabled = false, activeOrRight = false, registerOnCreate = true) {
          this._cfg = { label, icon, onClick, self: this };
          this._disabled = !!disabled;
          this._active = kind === "playbar" ? !!activeOrRight : false;
          this.isRight = kind === "topbar" ? !!activeOrRight : false;
          this.element = makeButton(this._cfg, "");
          this._render();
          if (kind === "playbar" ? registerOnCreate : true) this.register();
        }
        _render() {
          this.element.toggleAttribute("disabled", this._disabled);
          this.element.classList.toggle("active", this._active);
          this.element.setAttribute("aria-label", this._cfg.label);
          this.element.title = this._cfg.label;
          this.element.innerHTML = iconHTML(this._cfg.icon);
        }
        get label() { return this._cfg.label; } set label(v) { this._cfg.label = v; this._render(); }
        get icon() { return this._cfg.icon; } set icon(v) { this._cfg.icon = v; this._render(); }
        get onClick() { return this._cfg.onClick; } set onClick(v) { this._cfg.onClick = v; }
        get disabled() { return this._disabled; } set disabled(v) { this._disabled = !!v; this._render(); }
        get active() { return this._active; } set active(v) { this._active = !!v; this._render(); }
        register() { set.add(this); mountButtons(); }
        deregister() { set.delete(this); this.element.remove(); }
      };
    }

    function topbarSpot() {
      const nav = q('[data-testid="global-nav-bar"]');
      const home = nav && nav.querySelector('[data-testid="home-button"]');
      if (home) {
        let middle = home;
        while (middle.parentElement && middle.parentElement !== nav) middle = middle.parentElement;
        const right = middle.parentElement === nav && middle.nextElementSibling;
        if (right) {
          const row = right.children.length === 1 && right.firstElementChild.id !== "spectra-topbar" ? right.firstElementChild : right;
          const avatar = row.querySelector('[data-testid="user-widget-link"]');
          const first = row.firstElementChild === document.getElementById("spectra-topbar") ? row.firstElementChild.nextElementSibling : row.firstElementChild;
          return { parent: row, before: avatar && avatar.parentElement === row ? avatar : first };
        }
      }
      const back = q('[data-testid="top-bar-back-button"], button[aria-label="Go back"]');
      if (back && back.parentElement && back.parentElement.parentElement) return { parent: back.parentElement.parentElement, before: back.parentElement.nextElementSibling };
      return null;
    }

    function topbarHost() {
      let host = document.getElementById("spectra-topbar");
      if (!host) host = el("div", { id: "spectra-topbar", class: "spectra-topbar" });
      const spot = topbarFloat ? null : topbarSpot();
      if (spot) {
        host.classList.remove("floating");
        const before = spot.before === host ? host.nextElementSibling : spot.before;
        if (host.parentElement !== spot.parent || host.nextElementSibling !== before) spot.parent.insertBefore(host, before);
      } else if (!host.isConnected || !host.classList.contains("floating")) {
        host.classList.add("floating");
        try {
          const w = window.innerWidth || 0;
          const hit = document.elementFromPoint(Math.max(16, w - 30), 28);
          const blocker = hit && !host.contains(hit) && hit.closest && hit.closest("button, a[href], [role='button']");
          const avatar = q('[data-testid="user-widget-link"]');
          const avatarRight = avatar && w > 0 && avatar.getBoundingClientRect().right >= w - 72;
          host.classList.toggle("shift-left", !!(blocker || avatarRight));
        } catch {}
        document.body.append(host);
      }
      return host;
    }

    function hostVisible(host) {
      if (!host.isConnected) return false;
      if (host.checkVisibility && !host.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      const r = host.getBoundingClientRect();
      if (!(r.width >= 8 && r.height >= 8 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth)) return false;
      const b = host.querySelector("button") || host;
      const br = b.getBoundingClientRect();
      const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
      return !hit || host.contains(hit) || !!hit.closest("#spectra-menu, #spectra-modal, [role=dialog]");
    }

    function checkTopbarVisible() {
      if (visTimer) return;
      const bad = () => {
        const host = document.getElementById("spectra-topbar");
        return !!host && !topbarFloat && topbarButtons.size > 0 && !host.classList.contains("floating") && !hostVisible(host);
      };
      visTimer = setTimeout(() => {
        if (!bad()) { visTimer = 0; return; }
        visTimer = setTimeout(() => {
          visTimer = 0;
          if (bad()) { topbarFloat = true; mountButtons(); }
        }, 700);
      }, 250);
    }

    function playbarHost() {
      const anchor = q('[data-testid="volume-bar"]') || q('[data-testid="control-button-queue"]');
      if (!anchor) return null;
      let host = document.getElementById("spectra-playbar");
      if (!host) host = el("div", { id: "spectra-playbar", class: "spectra-playbar" });
      const row = anchor.parentElement;
      if (!row) return null;
      if (host.parentElement !== row) row.insertBefore(host, row.firstChild);
      return host;
    }

    function mountButtons() {
      onReady(() => {
        if (topbarButtons.size) {
          const host = topbarHost();
          for (const b of topbarButtons) if (b.element.parentElement !== host) host.append(b.element);
          checkTopbarVisible();
        }
        if (playbarButtons.size) {
          const host = playbarHost();
          if (host) for (const b of playbarButtons) if (b.element.parentElement !== host) host.append(b.element);
        }
      });
    }

    const menuItems = new Set();
    class MenuItem {
      constructor(name, isEnabled, onClick, icon) { this.name = name; this.isEnabled = !!isEnabled; this.onClick = onClick; this.icon = icon; }
      setState(v) { this.isEnabled = !!v; }
      setName(v) { this.name = v; }
      setIcon(v) { this.icon = v; }
      register() { menuItems.add(this); }
      deregister() { menuItems.delete(this); }
    }
    class SubMenu {
      constructor(name, items) { this.name = name; this.items = new Set(items || []); }
      addItem(i) { this.items.add(i); }
      removeItem(i) { this.items.delete(i); }
      register() { menuItems.add(this); }
      deregister() { menuItems.delete(this); }
    }

    function closeMenu() { document.getElementById("spectra-menu")?.remove(); document.removeEventListener("mousedown", outsideMenu, true); }
    function outsideMenu(e) { if (!e.target.closest("#spectra-menu")) closeMenu(); }

    function openMenu(anchorEl, items, title) {
      closeMenu();
      const menu = el("div", { id: "spectra-menu", role: "menu" });
      if (title) menu.append(el("div", { class: "label" }, title));
      const render = (list) => {
        for (const it of list) {
          if (it === "sep") { menu.append(el("div", { class: "sep" })); continue; }
          if (it instanceof SubMenu) {
            menu.append(el("div", { class: "label" }, it.name));
            render([...it.items]);
            continue;
          }
          const row = el("div", { class: "item", role: "menuitem", tabindex: "0" },
            el("span", {}, it.name),
            it.isEnabled ? el("span", { class: "check", html: iconHTML("check") }) : null);
          row.addEventListener("click", () => { closeMenu(); try { it.onClick && it.onClick(it); } catch (e) { warn(e); } });
          menu.append(row);
        }
      };
      render(items);
      document.body.append(menu);
      const r = anchorEl.getBoundingClientRect();
      const mw = menu.offsetWidth, mh = menu.offsetHeight;
      menu.style.left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw)) + "px";
      menu.style.top = Math.min(window.innerHeight - mh - 8, r.bottom + 6) + "px";
      setTimeout(() => document.addEventListener("mousedown", outsideMenu, true));
    }

    const contextItems = new Set();
    let lastContext = null;
    class ContextMenuItem {
      constructor(name, onClick, shouldAdd = () => true, icon, disabled = false) {
        this.name = name; this.onClick = onClick; this.shouldAdd = shouldAdd; this.icon = icon; this.disabled = disabled;
      }
      register() { contextItems.add(this); }
      deregister() { contextItems.delete(this); }
    }
    class ContextSubMenu {
      constructor(name, items, shouldAdd = () => true, disabled = false) {
        this.name = name; this.items = new Set(items || []); this.shouldAdd = shouldAdd; this.disabled = disabled;
      }
      addItem(i) { this.items.add(i); } removeItem(i) { this.items.delete(i); }
      register() { contextItems.add(this); } deregister() { contextItems.delete(this); }
    }

    function contextFromTarget(target) {
      if (!target || !target.closest) return null;
      const container = target.closest('[role="row"], [data-testid="tracklist-row"], [data-encore-id="card"], [data-testid="now-playing-widget"], li[role="listitem"], [aria-labelledby][role="group"], a[href]');
      if (!container) return null;
      const links = container.matches("a[href]") ? [container] : [...container.querySelectorAll("a[href]")];
      const order = ["track", "episode", "album", "playlist", "show", "artist", "user"];
      const uris = links.map((a) => uriFromHref(a.getAttribute("href"))).filter(Boolean);
      uris.sort((a, b) => order.indexOf(SpotShieldURI.from(a)?.type) - order.indexOf(SpotShieldURI.from(b)?.type));
      const ctx = uriFromHref(location.pathname);
      return uris.length ? { uris: [uris[0]], uids: [], contextUri: ctx || undefined } : (ctx ? { uris: [ctx], uids: [], contextUri: ctx } : null);
    }

    function installContextMenuHook() {
      const remember = (e) => { lastContext = contextFromTarget(e.target) || lastContext; };
      document.addEventListener("contextmenu", remember, true);
      document.addEventListener("click", (e) => {
        if (e.target.closest && e.target.closest('[data-testid="more-button"], button[aria-haspopup="menu"]')) remember(e);
      }, true);
      onDomWatch(() => {
        if (!contextItems.size) return;
        const menu = q('#context-menu ul[role="menu"], [data-testid="context-menu"] ul[role="menu"], [data-tippy-root] ul[role="menu"]');
        if (!menu || menu.dataset.spectra) return;
        menu.dataset.spectra = "1";
        const ctx = lastContext;
        if (!ctx) return;
        const template = menu.querySelector(':scope > li[role="presentation"]');
        const add = (item, parent) => {
          let ok = false;
          try { ok = item.shouldAdd(ctx.uris, ctx.uids, ctx.contextUri); } catch {}
          if (!ok) return;
          const items = item instanceof ContextSubMenu ? [...item.items] : [item];
          for (const it of items) {
            let ok2 = true;
            if (item instanceof ContextSubMenu) { try { ok2 = it.shouldAdd(ctx.uris, ctx.uids, ctx.contextUri); } catch { ok2 = false; } }
            if (!ok2) continue;
            const li = template ? template.cloneNode(true) : el("li", { role: "presentation" }, el("button", { role: "menuitem" }));
            const btn = li.querySelector("button, [role=menuitem]") || li;
            const textSpan = btn.querySelector("span") || btn;
            const label = item instanceof ContextSubMenu ? `${item.name}: ${it.name}` : it.name;
            btn.querySelectorAll("svg").forEach((s) => s.remove());
            textSpan.textContent = label;
            if (it.icon) btn.insertAdjacentHTML("afterbegin", iconHTML(it.icon));
            if (it.disabled) btn.setAttribute("aria-disabled", "true");
            btn.addEventListener("click", (e) => {
              e.preventDefault(); e.stopPropagation();
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
              document.body.click();
              try { it.onClick(ctx.uris, ctx.uids, ctx.contextUri); } catch (err) { warn("context item failed", err); }
            }, true);
            parent.append(li);
          }
        };
        for (const item of contextItems) add(item, menu);
      });
    }

    const shortcuts = [];
    function parseCombo(c) {
      if (typeof c === "object") return { key: String(c.key).toLowerCase(), ctrl: !!c.ctrl, shift: !!c.shift, alt: !!c.alt, meta: !!c.meta };
      const parts = String(c).toLowerCase().split("+");
      const key = parts.pop();
      const mod = (m) => parts.includes(m);
      return { key, ctrl: mod("ctrl") || (mod("mod") && !/mac/i.test(navigator.platform)), shift: mod("shift"), alt: mod("alt") || mod("option"), meta: mod("meta") || mod("command") || mod("cmd") || (mod("mod") && /mac/i.test(navigator.platform)) };
    }
    document.addEventListener("keydown", (e) => {
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      for (const s of shortcuts) {
        const c = s.combo;
        if (e.key.toLowerCase() === c.key && e.ctrlKey === c.ctrl && e.shiftKey === c.shift && e.altKey === c.alt && e.metaKey === c.meta) {
          try { if (s.cb(e) === false) e.preventDefault(); } catch (err) { warn(err); }
        }
      }
    });
    const Keyboard = {
      registerShortcut(combo, cb) { shortcuts.push({ combo: parseCombo(combo), cb, raw: combo }); },
      _deregisterShortcut(combo) {
        const c = parseCombo(combo);
        for (let i = shortcuts.length - 1; i >= 0; i--) if (JSON.stringify(shortcuts[i].combo) === JSON.stringify(c)) shortcuts.splice(i, 1);
      },
      KEYS: { ENTER: "Enter", ESCAPE: "Escape", SPACE: " ", ARROW_UP: "ArrowUp", ARROW_DOWN: "ArrowDown", ARROW_LEFT: "ArrowLeft", ARROW_RIGHT: "ArrowRight" },
    };
    Keyboard.deregisterShortcut = Keyboard._deregisterShortcut;
    const Mousetrap = {
      bind(keys, cb) { [].concat(keys).forEach((k) => Keyboard.registerShortcut(k, cb)); return Mousetrap; },
      unbind(keys) { [].concat(keys).forEach((k) => Keyboard._deregisterShortcut(k)); return Mousetrap; },
    };

    function getWebpackRequire() {
      const key = Object.getOwnPropertyNames(window).find((k) => /^(webpackChunk|rspackChunk)/.test(k) && Array.isArray(window[k]));
      if (!key) return null;
      let req = null;
      try { window[key].push([[Symbol("spotshield")], {}, (r) => { req = r; }]); } catch { return null; }
      return req;
    }

    function loadedModules(req) {
      const cache = req.c;
      if (cache) return Object.values(cache).map((m) => m && m.exports).filter(Boolean);
      const out = [];
      for (const id of Object.keys(req.m || {})) { try { out.push(req(id)); } catch {} }
      return out;
    }

    const safe = (pred) => (m) => { try { return !!pred(m); } catch { return false; } };

    function discoverReact() {
      const req = getWebpackRequire();
      if (!req) return false;
      const mods = loadedModules(req);
      const flat = [];
      for (const m of mods) {
        if (!m || (typeof m !== "object" && typeof m !== "function")) continue;
        flat.push(m);
        try { if (m.default && m.default !== m) flat.push(m.default); } catch {}
      }
      runtimeState.react = flat.find(safe((m) => m.createElement && m.useState && m.Component && m.version)) || null;
      runtimeState.reactDOM = flat.find(safe((m) => m.createPortal && (m.createRoot || m.render) && m.findDOMNode)) || null;
      runtimeState.jsx = flat.find(safe((m) => typeof m.jsx === "function" && typeof m.jsxs === "function" && m.Fragment)) || null;
      runtimeState.webpackRequire = req;
      runtimeState.graphqlDefs = {};
      const isDef = safe((v) => v && typeof v === "object" && v.operation && v.name && v.sha256Hash);
      for (const m of mods) {
        let vals;
        try { vals = m && typeof m === "object" ? Object.values(m) : []; } catch { continue; }
        for (const v of vals) if (isDef(v)) runtimeState.graphqlDefs[v.name] = v;
      }
      return !!runtimeState.react;
    }

    function discoverPlatform() {
      const roots = [document.getElementById("main"), document.querySelector(".Root"), document.body].filter(Boolean);
      let start = null;
      for (const r of roots) {
        for (const node of [r, ...r.children]) {
          const k = Object.keys(node).find((k) => k.startsWith("__reactContainer$") || k.startsWith("__reactFiber$"));
          if (k) { start = node[k]; break; }
        }
        if (start) break;
      }
      if (!start) return null;
      const isPlatform = (v) => v && typeof v === "object" &&
        (typeof v.getPlayerAPI === "function" || (typeof v.getRegistry === "function" && typeof v.getHistory === "function"));
      const stack = [start];
      let visited = 0;
      while (stack.length && visited < 8000) {
        const f = stack.pop();
        visited++;
        try {
          const p = f.memoizedProps;
          if (p && typeof p === "object") {
            if (isPlatform(p.platform)) return p.platform;
            if (p.value && typeof p.value === "object") {
              if (isPlatform(p.value)) return p.value;
              if (isPlatform(p.value.platform)) return p.value.platform;
            }
          }
        } catch {}
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
      return null;
    }

    function buildPlatform(raw) {
      privateRawPlatform = raw;
      const BLOCKED_APIS = new Set(["AuthorizationAPI", "Session", "Authorization"]);
      const P = {};
      const keys = new Set();
      for (let o = raw; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
        Object.getOwnPropertyNames(o).forEach((k) => keys.add(k));
      }
      for (const k of keys) {
        if (!/^get[A-Z]/.test(k) || typeof raw[k] !== "function") continue;
        const prop = k.slice(3);
        if (BLOCKED_APIS.has(prop)) continue;
        try { P[prop] = raw[k](); } catch {}
      }
      const reg = P.Registry;
      const map = reg && (reg._map instanceof Map ? reg._map : Object.values(reg).find((v) => v instanceof Map));
      if (map) {
        for (const sym of map.keys()) {
          const name = typeof sym === "symbol" ? sym.description : String(sym);
          if (!name || name in P || BLOCKED_APIS.has(name)) continue;
          let cached, done = false;
          Object.defineProperty(P, name, {
            configurable: true,
            enumerable: true,
            get() {
              if (!done) {
                done = true;
                try { cached = (reg.resolveNoThrow || reg.resolve).call(reg, sym); } catch { cached = undefined; }
              }
              return cached;
            },
          });
        }
      }
      return P;
    }

    function buildReactComponents() {
      const R = runtimeState.react;
      if (!R) return {};
      const h = R.createElement;
      const btn = (variant) => (props) => h("button", Object.assign({}, props, {
        style: Object.assign({
          border: "none", borderRadius: "999px", padding: "8px 24px", fontWeight: 700, cursor: "pointer",
          background: variant === "primary" ? "var(--spice-button)" : "transparent",
          color: variant === "primary" ? "#000" : "var(--spice-text)",
          boxShadow: variant === "secondary" ? "inset 0 0 0 1px var(--spice-subtext)" : "none",
        }, props.style || {}),
      }), props.children);
      return {
        TooltipWrapper: (p) => h("span", { title: typeof p.label === "string" ? p.label : undefined, style: { display: "contents" } }, p.children),
        ButtonPrimary: btn("primary"),
        ButtonSecondary: btn("secondary"),
        ButtonTertiary: btn("tertiary"),
        TextComponent: (p) => h(p.as || "span", { className: p.className, style: p.style }, p.children),
        Slider: (p) => h("input", { type: "range", min: p.min ?? 0, max: p.max ?? 1, step: p.step ?? 0.01, value: p.value, onChange: (e) => p.onDragMove && p.onDragMove(+e.target.value), onMouseUp: (e) => p.onDragEnd && p.onDragEnd(+e.target.value) }),
      };
    }

    /**
     * Strict extension permission sandbox.
     * Extensions NEVER receive auth tokens, cookies, or native Android bridge objects.
     */
    function createExtensionGuards(script) {
      const allow = new Set(Array.isArray(script.permissions) ? script.permissions : []);
      const name = String(script.name || "This extension");
      const LABEL = {
        playback: "control playback",
        library: "change your library",
        account: "read your profile",
        network: "connect to other sites",
        interface: "add to Spotify's interface",
        storage: "save settings",
      };
      const deny = (perm, detail) => {
        const e = new Error(`${name} lacks permission to ${LABEL[perm] || perm}${detail ? ` (${detail})` : ""}.`);
        warn(e.message);
        return e;
      };
      const spotifyHost = (u) => {
        try {
          const host = new URL(u, location.href).hostname;
          return host === location.hostname || /(^|\.)(spotify\.com|scdn\.co|spotifycdn\.com)$/.test(host);
        } catch { return true; }
      };
      const hostOf = (u) => { try { return new URL(u, location.href).hostname; } catch { return String(u); } };
      const net = (u) => allow.has("network") || spotifyHost(u);

      const fetchG = function (input, init) {
        const u = typeof input === "string" ? input : input && input.url;
        if (!net(u)) return Promise.reject(deny("network", hostOf(u)));
        return window.fetch(input, init);
      };
      class XHR extends XMLHttpRequest {
        open(method, u, ...rest) { if (!net(u)) throw deny("network", hostOf(u)); return super.open(method, u, ...rest); }
      }
      const wrapCtor = (Ctor) => Ctor && new Proxy(Ctor, {
        construct(t, args) { if (!net(args[0])) throw deny("network", hostOf(args[0])); return Reflect.construct(t, args); },
      });

      const memory = new Map();
      const memStore = {
        getItem: (k) => (memory.has(String(k)) ? memory.get(String(k)) : null),
        setItem: (k, v) => memory.set(String(k), String(v)),
        removeItem: (k) => memory.delete(String(k)),
        clear: () => memory.clear(),
        key: (i) => [...memory.keys()][i] ?? null,
        get length() { return memory.size; },
      };
      const storagePrefix = `spotshield-ext:${String(script.id || "ext")}:`;
      const scopedStorage = allow.has("storage") ? {
        getItem: (k) => window.localStorage.getItem(storagePrefix + k),
        setItem: (k, v) => window.localStorage.setItem(storagePrefix + k, String(v)),
        removeItem: (k) => window.localStorage.removeItem(storagePrefix + k),
        clear: () => {},
        key: (i) => memStore.key(i),
        get length() { return 0; },
      } : memStore;

      const READ_ONLY_PLAYER = new Set([
        "data", "origin", "getProgress", "getProgressPercent", "getDuration",
        "isPlaying", "getShuffle", "getRepeat", "getHeart", "getVolume", "getMute",
        "addEventListener", "removeEventListener", "dispatchEvent", "formatTime"
      ]);
      const blockedObject = (perm, label) => new Proxy(function () {}, {
        get(t, k) { if (k === Symbol.toPrimitive || k === "then") return undefined; throw deny(perm, `${label}.${String(k)}`); },
        apply() { throw deny(perm, label); },
        construct() { throw deny(perm, label); },
      });

      const guardPlatform = (P) => P && new Proxy(P, {
        get(t, k) {
          // Always block direct raw token/auth providers from extensions.
          if (k === "AuthorizationAPI" || k === "Session") return blockedObject("account", `Platform.${String(k)} (tokens protected)`);
          if (["LibraryAPI", "PlaylistAPI", "RootlistAPI", "CollectionAPI", "EnhanceAPI", "LocalFilesAPI", "ShowAPI"].includes(k) && !allow.has("library")) {
            return blockedObject("library", `Platform.${k}`);
          }
          if (["PlayerAPI", "PlaybackAPI"].includes(k) && !allow.has("playback")) {
            return blockedObject("playback", `Platform.${k}`);
          }
          if (["UserAPI", "ProfileAPI"].includes(k) && !allow.has("account")) {
            return blockedObject("account", `Platform.${k}`);
          }
          return Reflect.get(t, k);
        },
      });

      const S = window.Spicetify;
      const spicetifyG = S && new Proxy(S, {
        get(t, k) {
          const v = Reflect.get(t, k);
          if (k === "Player" && !allow.has("playback")) {
            return new Proxy(v, {
              get(pt, pk) {
                if (READ_ONLY_PLAYER.has(pk)) {
                  const x = Reflect.get(pt, pk);
                  return typeof x === "function" ? x.bind(pt) : x;
                }
                throw deny("playback", `Player.${String(pk)}`);
              },
            });
          }
          if (k === "Platform") return guardPlatform(v);
          if (k === "CosmosAsync" && v) {
            return new Proxy(v, {
              get(ct, ck) {
                if (["post", "put", "del", "patch"].includes(ck) && !allow.has("library")) return () => Promise.reject(deny("library", `CosmosAsync.${ck}`));
                if (ck === "get" || ck === "request" || ck === "resolve") {
                  const fn = Reflect.get(ct, ck);
                  return (...a) => {
                    const url = String(ck === "get" ? a[0] : a[1] || "");
                    if (/sp:\/\/oauth|\/v1\/me\b/.test(url)) return Promise.reject(deny("account", "Protected auth/account endpoint"));
                    if (ck !== "get" && !/^get$/i.test(String(a[0])) && !allow.has("library")) return Promise.reject(deny("library", `CosmosAsync.${ck}`));
                    return fn.apply(ct, a);
                  };
                }
                return Reflect.get(ct, ck);
              },
            });
          }
          if (["Topbar", "Playbar", "ContextMenu", "Menu", "PopupModal", "Panel"].includes(k) && !allow.has("interface")) return blockedObject("interface", k);
          if (k === "LocalStorage") {
            return {
              get: (key) => scopedStorage.getItem(key),
              set: (key, val) => scopedStorage.setItem(key, val),
              remove: (key) => scopedStorage.removeItem(key),
              clear: () => scopedStorage.clear(),
            };
          }
          return v;
        },
      });

      return [fetchG, XHR, wrapCtor(window.WebSocket), wrapCtor(window.EventSource), scopedStorage, spicetifyG];
    }

    function installSpicetify(version) {
      if (window.Spicetify && window.Spicetify.Player && !window.Spicetify.__spotshield) {
        log("External Spicetify detected — keeping existing runtime.");
        return;
      }
      const events = createEmitter();
      const S = window.Spicetify = window.Spicetify || {};
      Object.assign(S, {
        __spotshield: true,
        __spectra: true,
        Spectra: { version, isDesktop: false },
        Player,
        URI: SpotShieldURI,
        CosmosAsync,
        LocalStorage: {
          get: (k) => localStorage.getItem("spotshield-ls:" + k),
          set: (k, v) => localStorage.setItem("spotshield-ls:" + k, v),
          remove: (k) => localStorage.removeItem("spotshield-ls:" + k),
          clear: () => {},
        },
        showNotification: (m, isErr, ms) => showNotification(m, isErr, ms),
        Snackbar: { enqueueSnackbar: (m, o) => showNotification(m, o && o.variant === "error"), enqueueCustomSnackbar: (k) => showNotification(String(k)) },
        PopupModal,
        Topbar: { Button: buttonClass(topbarButtons, "topbar") },
        Playbar: { Button: buttonClass(playbarButtons, "playbar"), Widget: buttonClass(playbarButtons, "playbar") },
        Menu: { Item: MenuItem, SubMenu },
        ContextMenu: { Item: ContextMenuItem, SubMenu: ContextSubMenu },
        Keyboard,
        Mousetrap,
        SVGIcons,
        colorExtractor,
        Locale: { _locale: navigator.language, getLocale: () => navigator.language, get: (k) => k, getDictionary: () => ({}) },
        Events: {
          platformLoaded: { on: (fn) => (S.Platform && !S.Platform.__fallback ? fn() : events.on("platformLoaded", fn)) },
          webpackLoaded: { on: (fn) => (S.React ? fn() : events.on("webpackLoaded", fn)) },
        },
        GraphQL: { Definitions: {}, Request: undefined, QueryDefinitions: {} },
        Config: { version: "spotshield-" + version, current_theme: null, color_scheme: null, extensions: [], custom_apps: [] },
        AppTitle: { get: async () => document.title, set: async (t) => { document.title = t; }, reset: async () => {}, sub: () => ({ clear() {} }) },
        ReactComponent: {},
        ReactHook: {},
        getFontStyle: () => "",
      });
      runtimeState.spicetifyEvents = events;

      let disposed = false;
      let tries = 0;
      (function findReact() {
        if (disposed) return;
        let found = false;
        try { found = discoverReact(); } catch (e) { warn("React discovery error", e); }
        if (found) {
          S.React = runtimeState.react;
          S.ReactDOM = runtimeState.reactDOM;
          S.ReactJSX = runtimeState.jsx;
          S.Webpack = { require: runtimeState.webpackRequire };
          S.GraphQL.Definitions = runtimeState.graphqlDefs;
          S.GraphQL.QueryDefinitions = runtimeState.graphqlDefs;
          Object.assign(S.ReactComponent, buildReactComponents());
          events.emit("webpackLoaded");
          log(`React ${runtimeState.react.version} discovered`);
          return;
        }
        if (++tries < 20) {
          const tid = setTimeout(findReact, 500);
          if (tid && typeof tid.unref === "function") tid.unref();
        } else warn("React not found; extensions needing Spicetify.React will wait or skip.");
      })();

      let ptries = 0;
      (function findPlatform() {
        if (disposed) return;
        let raw = null;
        if (document.querySelector('#main, .Root, [data-testid="global-nav-bar"], [data-testid="now-playing-bar"], button')) {
          try { raw = discoverPlatform(); } catch (e) { warn("Platform discovery error", e); }
        }
        if (raw) {
          runtimeState.platform = buildPlatform(raw);
          S.Platform = runtimeState.platform;
          events.emit("platformLoaded");
          log("Spotify Platform discovered:", Object.keys(runtimeState.platform).length, "APIs");
          return;
        }
        ptries++;
        if (ptries === 8 && !S.Platform) {
          S.Platform = {
            __fallback: true,
            History: {
              push: (p) => { history.pushState({}, "", typeof p === "string" ? p : p.pathname); dispatchEvent(new PopStateEvent("popstate")); },
              replace: (p) => { history.replaceState({}, "", typeof p === "string" ? p : p.pathname); dispatchEvent(new PopStateEvent("popstate")); },
              goBack: () => history.back(), goForward: () => history.forward(),
              get location() { return { pathname: location.pathname, search: location.search, hash: location.hash }; },
              listen: (fn) => { const h = () => fn({ pathname: location.pathname }); addEventListener("popstate", h); return () => removeEventListener("popstate", h); },
            },
          };
        }
        if (ptries < 20) {
          const pid = setTimeout(findPlatform, ptries < 8 ? 600 : 1500);
          if (pid && typeof pid.unref === "function") pid.unref();
        }
      })();

      installContextMenuHook();
      return () => { disposed = true; };
    }

    const sandboxMenuItems = new Map();
    const sandboxTopbarButtons = new Map();
    async function handleSandboxRpc(op, args, permissions, onUiClick) {
      const allow = new Set(Array.isArray(permissions) ? permissions : []);
      const a = args || {};
      switch (op) {
        case "player.play":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          return !!Player.play();
        case "player.pause":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          return !!Player.pause();
        case "player.togglePlay":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          Player.togglePlay();
          return true;
        case "player.next":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          return !!Player.next();
        case "player.back":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          return !!Player.back();
        case "player.seek":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          Player.seek(Number(a.ms) || 0);
          return true;
        case "player.setShuffle":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          return !!Player.setShuffle(!!a.enabled);
        case "player.setRepeat":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          return !!Player.setRepeat(Number(a.mode) || 0);
        case "player.toggleHeart":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          Player.toggleHeart();
          return true;
        case "player.playUri":
          if (!allow.has("playback")) throw new Error("Missing playback permission");
          Player.playUri(String(a.uri || ""));
          return true;
        case "ui.notify":
          if (!allow.has("interface")) throw new Error("Missing interface permission");
          showNotification(String(a.message || ""), !!a.isError, Number(a.ms) || 3000);
          return true;
        case "ui.topbar": {
          if (!allow.has("interface")) throw new Error("Missing interface permission");
          const TopBtn = buttonClass(topbarButtons, "topbar");
          if (a.action === "register" && a.id) {
            if (!sandboxTopbarButtons.has(a.id)) {
              const btn = new TopBtn(String(a.label || "Extension"), String(a.icon || "shield"), () => {
                if (typeof onUiClick === "function") onUiClick(a.id);
              }, !!a.disabled);
              sandboxTopbarButtons.set(a.id, btn);
            }
          } else if (a.action === "deregister" && a.id && sandboxTopbarButtons.has(a.id)) {
            sandboxTopbarButtons.get(a.id).deregister();
            sandboxTopbarButtons.delete(a.id);
          }
          return true;
        }
        case "ui.menu": {
          if (!allow.has("interface")) throw new Error("Missing interface permission");
          if (a.action === "register" && a.id) {
            let item = sandboxMenuItems.get(a.id);
            if (!item) {
              item = new MenuItem(String(a.name || "Action"), !!a.isEnabled, () => {
                if (typeof onUiClick === "function") onUiClick(a.id);
              });
              item.register();
              sandboxMenuItems.set(a.id, item);
            } else {
              item.setName(String(a.name || item.name));
              item.setState(!!a.isEnabled);
            }
          } else if (a.action === "deregister" && a.id && sandboxMenuItems.has(a.id)) {
            sandboxMenuItems.get(a.id).deregister();
            sandboxMenuItems.delete(a.id);
          }
          return true;
        }
        case "ui.modal":
          if (!allow.has("interface")) throw new Error("Missing interface permission");
          if (a.action === "hide") { PopupModal.hide(); return true; }
          PopupModal.display({
            title: String(a.title || ""),
            content: el("div", { style: "white-space:pre-wrap" }, String(a.html || "").replace(/<[^>]+>/g, "")),
            isLarge: !!a.isLarge,
          });
          return true;
        case "library.getTracks":
          if (!allow.has("library")) throw new Error("Missing library permission");
          return await this.getLikedTracks(Number(a.offset) || 0, Math.min(50, Number(a.limit) || 50));
        case "library.getContents":
          if (!allow.has("library")) throw new Error("Missing library permission");
          if (runtimeState.platform?.PlaylistAPI?.getContents) {
            return await runtimeState.platform.PlaylistAPI.getContents(String(a.uri || ""));
          }
          return { items: [] };
        case "cosmos.get": {
          if (!allow.has("library")) throw new Error("Missing library permission");
          const url = String(a.url || "");
          if (/sp:\/\/oauth|\/v1\/me\b|accessToken/i.test(url)) throw new Error("Protected endpoint");
          return await CosmosAsync.get(url, a.query || undefined);
        }
        case "cosmos.mutate": {
          if (!allow.has("library")) throw new Error("Missing library permission");
          const url = String(a.url || "");
          if (/sp:\/\/oauth|\/v1\/me\b|accessToken/i.test(url)) throw new Error("Protected endpoint");
          const method = String(a.method || "POST").toUpperCase();
          if (!["POST", "PUT", "DELETE"].includes(method)) throw new Error("Unsupported method");
          return await CosmosAsync.request(method, url, a.body || undefined);
        }
        default:
          throw new Error(`Unsupported RPC operation: ${op}`);
      }
    }

    return {
      Player,
      SpotShieldURI,
      CosmosAsync,
      PopupModal,
      showNotification,
      MenuItem,
      SubMenu,
      menuItems,
      topbarButtons,
      playbarButtons,
      openMenu,
      mountButtons,
      resetTopbarFloat: () => { topbarFloat = false; },
      installSpicetify,
      createExtensionGuards,
      handleSandboxRpc,
      async getLikedTracks(offset = 0, limit = 50) {
        const lib = runtimeState.platform?.LibraryAPI;
        if (lib && typeof lib.getTracks === "function") {
          try {
            const res = await lib.getTracks({ offset, limit });
            if (res && Array.isArray(res.items)) {
              return {
                consumed: res.items.length,
                total: typeof res.totalLength === "number" ? res.totalLength : res.items.length,
                items: res.items.map((t) => ({
                  uri: t.uri || "",
                  id: SpotShieldURI.from(t.uri)?.id || "",
                  name: t.name || "Unknown track",
                  artists: Array.isArray(t.artists) ? t.artists.map((a) => a && a.name).filter(Boolean).join(", ") : "",
                  album: t.album?.name || "",
                  art: t.album?.images?.[0]?.url || "",
                  durationMs: t.duration?.milliseconds || 0,
                })).filter((x) => x.uri || x.name),
              };
            }
          } catch {}
        }
        const data = await cosmos("GET", "me/tracks", { limit, offset });
        const rows = Array.isArray(data?.items) ? data.items : [];
        return {
          consumed: rows.length,
          total: typeof data?.total === "number" ? data.total : rows.length,
          items: rows.map((entry) => {
            const t = entry && entry.track ? entry.track : entry;
            if (!t) return null;
            const imgs = t.album?.images || [];
            return {
              uri: t.uri || (t.id ? `spotify:track:${t.id}` : ""),
              id: t.id || SpotShieldURI.from(t.uri)?.id || "",
              name: t.name || "Unknown track",
              artists: Array.isArray(t.artists) ? t.artists.map((a) => a && a.name).filter(Boolean).join(", ") : "",
              album: t.album?.name || "",
              art: (imgs[1] || imgs[0])?.url || "",
              durationMs: t.duration_ms || 0,
            };
          }).filter(Boolean),
        };
      },
      playLikedTrack(uris, index = 0) {
        const list = Array.isArray(uris) ? uris.filter(Boolean) : [];
        const target = list[index] || list[0];
        if (!target) return false;
        const a = playerAPI();
        if (a && typeof a.play === "function") {
          try {
            if (list.length > 1) {
              const p = a.play({ uris: list }, {}, { skipTo: { index, uri: target } });
              if (p && typeof p.catch === "function") p.catch(() => Player.playUri(target));
              return true;
            }
          } catch {}
        }
        Player.playUri(target);
        return true;
      },
      authDiagnostics: () => ({
        hasToken: !!internalAccessToken(),
        hasClientToken: !!spotifyAuth.clientToken,
        appPlatform: spotifyAuth.appPlatform || null,
      }),
    };
  }

  const exported = {
    SpotShieldURI,
    createEmitter,
    createCompatEngine,
    SVGIcons,
    iconHTML,
    el,
    onReady,
    uriFromHref,
  };
  root.SpotShieldCompat = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
