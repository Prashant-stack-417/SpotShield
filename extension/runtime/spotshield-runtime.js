/*
 * SpotShield Web — Main Page Runtime
 * Derived from Spectra runtime (MIT License, Copyright (c) 2026 Spectra contributors).
 * Handles style cascade, live CSS recoloring, class compatibility, Safe Mode,
 * consented & crash-isolated Spicetify extensions, and diagnostic hooks.
 */
(function (root) {
  "use strict";
  if (root.__spotshield) return;

  const VERSION = "3.0.0";
  const Compat = root.SpotShieldCompat;
  const PlaybackMod = root.SpotShieldPlayback;
  if (!Compat || !PlaybackMod) return;

  const state = {
    payload: null,
    cssMap: null,
    reverseMap: null,
    scriptsLoaded: false,
    loadedScriptIds: [],
    extensionStatuses: {}, // id -> { id, name, version, status: "loaded"|"crashed"|"skipped", error }
    react: null,
    reactDOM: null,
    jsx: null,
    platform: null,
    spicetifyEvents: null,
  };

  function whenRoot(fn) {
    if (document.documentElement) return fn();
    const mo = new MutationObserver(() => {
      if (document.documentElement) { mo.disconnect(); fn(); }
    });
    mo.observe(document, { childList: true });
  }
  function whenHead(fn) {
    if (document.head) return fn();
    const mo = new MutationObserver(() => {
      if (document.head) { mo.disconnect(); fn(); }
    });
    mo.observe(document, { childList: true, subtree: true });
  }

  const domWatchers = new Set();
  let domScheduled = false;
  let domObserver = null;
  function ensureDomObserver() {
    if (domObserver || !document.body) {
      if (!document.body) Compat.onReady(ensureDomObserver);
      return;
    }
    domObserver = new MutationObserver(() => {
      if (domScheduled) return;
      domScheduled = true;
      requestAnimationFrame(() => {
        domScheduled = false;
        for (const fn of domWatchers) {
          try { fn(); } catch (e) { console.warn("[SpotShield] DOM watcher failed", e); }
        }
      });
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
  }
  function watchDOM(fn) {
    domWatchers.add(fn);
    ensureDomObserver();
    try { fn(); } catch {}
    return () => domWatchers.delete(fn);
  }

  const compat = Compat.createCompatEngine(state, watchDOM);

  // ------------------------------------------------------------------ Style manager
  const sheets = {};
  const SHEET_ORDER = ["responsive", "adhide", "colors", "theme", "hotfix", "snippets", "custom", "ui"];
  const supportsAdopted = typeof Document !== "undefined" && "adoptedStyleSheets" in Document.prototype && "replaceSync" in CSSStyleSheet.prototype;
  let importStyleEl = null;
  const importsBySlot = {};

  function splitImports(css) {
    const imports = [];
    const rest = String(css || "").replace(/@import\s+(?:url\()?\s*['"]?[^'");]+['"]?\s*\)?[^;]*;/g, (m) => {
      imports.push(m);
      return "";
    });
    return { imports, rest };
  }

  function syncAdopted() {
    const ours = new Set(Object.values(sheets));
    const foreign = document.adoptedStyleSheets.filter((s) => !ours.has(s));
    const mine = SHEET_ORDER.map((k) => sheets[k]).filter(Boolean);
    document.adoptedStyleSheets = [...foreign, ...mine];
  }

  function setSheet(slot, css) {
    const { imports, rest } = splitImports(css);
    importsBySlot[slot] = imports;
    whenHead(() => {
      const allImports = SHEET_ORDER.flatMap((s) => importsBySlot[s] || []).join("\n");
      if (allImports) {
        if (!importStyleEl) {
          importStyleEl = document.createElement("style");
          importStyleEl.id = "spotshield-imports";
        }
        if (importStyleEl.textContent !== allImports) importStyleEl.textContent = allImports;
        if (!importStyleEl.isConnected) document.head.prepend(importStyleEl);
      } else if (importStyleEl) {
        importStyleEl.remove();
      }
      if (supportsAdopted) {
        let sheet = sheets[slot];
        if (!sheet) sheet = sheets[slot] = new CSSStyleSheet();
        try { sheet.replaceSync(rest); } catch (e) { console.warn(`[SpotShield] CSS error in ${slot}`, e); }
        syncAdopted();
      } else {
        let s = document.getElementById("spotshield-" + slot);
        if (!s) { s = document.createElement("style"); s.id = "spotshield-" + slot; document.head.append(s); }
        s.textContent = rest;
      }
    });
  }

  const UI_CSS = `
  #spectra-toasts{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);z-index:2147483000;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none}
  .spectra-toast{pointer-events:auto;font:500 14px/1.4 system-ui,sans-serif;color:#fff;background:var(--spice-notification,#4687d6);padding:10px 16px;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.45);max-width:min(560px,90vw);display:flex;gap:12px;align-items:center}
  .spectra-toast.error{background:var(--spice-notification-error,#e22134)}
  .spectra-toast button{all:unset;cursor:pointer;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.18)}
  #spectra-modal{position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,.6);display:grid;place-items:center}
  #spectra-modal .spectra-modal-box{background:var(--spice-main-elevated,#242424);color:var(--spice-text,#fff);border-radius:12px;width:min(520px,92vw);max-height:85vh;display:flex;flex-direction:column;box-shadow:0 16px 48px rgba(0,0,0,.6);font-family:system-ui,sans-serif}
  #spectra-modal.large .spectra-modal-box{width:min(920px,94vw)}
  #spectra-modal header{display:flex;align-items:center;justify-content:space-between;padding:18px 20px 8px;font-size:18px;font-weight:700}
  #spectra-modal header button{all:unset;cursor:pointer;width:32px;height:32px;display:grid;place-items:center;border-radius:50%;color:var(--spice-subtext,#b3b3b3)}
  #spectra-modal .spectra-modal-body{padding:8px 20px 20px;overflow:auto}
  .spectra-topbar{display:flex;gap:4px;align-items:center;margin-inline:8px;flex:none!important;pointer-events:auto!important}
  .spectra-topbar .spectra-btn{flex:none!important;width:32px!important;min-width:32px!important;height:32px!important;padding:0!important;margin:0!important}
  .spectra-topbar.floating{position:fixed!important;top:12px!important;right:14px!important;z-index:2147481000!important;display:flex!important}
  .spectra-btn{all:unset;box-sizing:border-box;cursor:pointer;width:32px;height:32px;display:grid;place-items:center;border-radius:50%;color:var(--spice-subtext,#b3b3b3);background:rgba(0,0,0,.42)}
  .spectra-btn.active{color:var(--spice-button,#1ed760)}
  .spectra-btn[disabled]{opacity:.4;pointer-events:none}
  .spectra-btn svg{width:16px;height:16px;fill:currentColor}
  .spectra-playbar{display:inline-flex;gap:2px;align-items:center}
  #spectra-menu{position:fixed;z-index:2147482500;min-width:220px;max-width:320px;background:var(--spice-main-elevated,#282828);color:var(--spice-text,#fff);border-radius:6px;padding:4px;box-shadow:0 16px 24px rgba(0,0,0,.35);font:400 14px/1 system-ui,sans-serif}
  #spectra-menu .item{display:flex;align-items:center;gap:10px;padding:12px;border-radius:3px;cursor:pointer;justify-content:space-between}
  #spectra-menu .item:hover{background:rgba(var(--spice-rgb-text,255,255,255),.1)}
  #spectra-menu .item .check{color:var(--spice-button,#1ed760)}
  #spectra-menu .sep{height:1px;background:rgba(var(--spice-rgb-text,255,255,255),.1);margin:4px 0}
  #spectra-menu .label{padding:10px 12px 6px;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--spice-subtext,#b3b3b3)}
  `;

  const AD_HIDE_CSS = `
  [data-testid="signup-bar"], [data-testid="hpto-parent-container"], [data-testid="hpto-native"],
  [data-testid="home-ad-card"], [data-testid="home-ads-container"], [data-testid*="home-ad-"],
  [data-testid="billboard-minimized"], [data-testid="billboard-image-link"],
  #leaderboard-ad-element, #view-billboard-ad,
  .main-leaderboardComponent-container, .main-topBar-UpgradeButton,
  a[href^="https://www.spotify.com/premium/"] { display: none !important; }
  `;

  const MOBILE_CSS = `
  @media (max-width: 900px) {
    html, body { overflow-x: hidden !important; }
    [data-testid="global-nav-bar"] { padding-inline: 8px !important; gap: 6px !important; }
    [data-testid="now-playing-bar"] { min-height: 70px !important; padding-inline: 8px !important; }
    [data-testid="volume-bar"] { max-width: 88px !important; }
  }
  `;

  // ------------------------------------------------------------------ Live CSS recoloring
  const COLOR_PATCHES = [
    [/#(181818|212121)\b/gi, "var(--spice-player)"],
    [/#282828\b/gi, "var(--spice-card)"],
    [/#(242424|1f1f1f)\b/gi, "var(--spice-main-elevated)"],
    [/#121212\b/gi, "var(--spice-main)"],
    [/#1a1a1a\b/gi, "var(--spice-highlight)"],
    [/#2a2a2a\b/gi, "var(--spice-highlight-elevated)"],
    [/#(000|000000)\b/gi, "var(--spice-sidebar)"],
    [/#ffffff([0-9a-f]{2})\b/gi, (m, a) => `rgba(var(--spice-rgb-text),${+(parseInt(a, 16) / 255).toFixed(3)})`],
    [/#fff([0-9a-f])\b/gi, (m, a) => `rgba(var(--spice-rgb-text),${+(parseInt(a, 16) / 15).toFixed(3)})`],
    [/#(fff|ffffff|f8f8f8)\b/gi, "var(--spice-text)"],
    [/:white(?=[;}!\s])/gi, ":var(--spice-text)"],
    [/#(b3b3b3|a7a7a7)\b/gi, "var(--spice-subtext)"],
    [/#(1db954|1877f2)\b/gi, "var(--spice-button)"],
    [/#(1ed760|1fdf64|169c46)\b/gi, "var(--spice-button-active)"],
    [/#535353\b/gi, "var(--spice-button-disabled)"],
    [/#(333|333333)\b/gi, "var(--spice-tab-active)"],
    [/#7f7f7f\b/gi, "var(--spice-misc)"],
    [/#(4687d6|2e77d0)\b/gi, "var(--spice-notification)"],
    [/#(e22134|cd1a2b)\b/gi, "var(--spice-notification-error)"],
    [/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/gi, "rgba(var(--spice-rgb-text),"],
    [/rgba\(18,18,18,([\d.]+)\)/g, "rgba(var(--spice-rgb-main),$1)"],
    [/rgba\(40,40,40,([\d.]+)\)/g, "rgba(var(--spice-rgb-card),$1)"],
    [/rgba\(0,0,0,([\d.]+)\)/g, "rgba(var(--spice-rgb-shadow),$1)"],
    [/hsla\(0,0%,100%,\.9\)/g, "rgba(var(--spice-rgb-text),.9)"],
    [/hsla\(0,0%,100%,([\d.]+)\)/g, "rgba(var(--spice-rgb-selected-row),$1)"],
  ];

  function recolorCSS(css, baseHref) {
    let out = css;
    for (const [re, rep] of COLOR_PATCHES) out = out.replace(re, rep);
    return out.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => {
      if (/^(data:|https?:|\/\/|#)/i.test(u)) return m;
      try { return `url("${new URL(u, baseHref).href}")`; } catch { return m; }
    });
  }

  const recolorCache = new Map();
  const recolored = new Map();
  let recolorActive = false;
  let headObserver = null;

  function isSpotifyStylesheet(link) {
    if (!link.href || link.dataset.spectraSkip != null) return false;
    try {
      const u = new URL(link.href);
      return u.origin === location.origin || /(^|\.)spotifycdn\.com$|(^|\.)scdn\.co$/.test(u.hostname);
    } catch { return false; }
  }

  async function recolorLink(link) {
    if (recolored.has(link) || !isSpotifyStylesheet(link)) return;
    const placeholder = document.createElement("style");
    placeholder.dataset.spectraRecolor = link.href;
    recolored.set(link, placeholder);
    try {
      if (!recolorCache.has(link.href)) {
        recolorCache.set(link.href, fetch(link.href, { cache: "force-cache", credentials: "omit" })
          .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
          .then((css) => recolorCSS(css, link.href)));
      }
      const css = await recolorCache.get(link.href);
      if (!recolorActive || recolored.get(link) !== placeholder) return;
      placeholder.textContent = css;
      link.after(placeholder);
      link.disabled = true;
    } catch {
      recolorCache.delete(link.href);
      recolored.delete(link);
    }
  }

  function setRecolor(on) {
    if (on === recolorActive) return;
    recolorActive = on;
    whenHead(() => {
      if (on) {
        document.querySelectorAll('link[rel="stylesheet"]').forEach(recolorLink);
        headObserver = new MutationObserver((muts) => {
          for (const m of muts) for (const n of m.addedNodes) {
            if (n.nodeName === "LINK" && n.rel === "stylesheet" && (n.sheet || n.href)) recolorLink(n);
          }
        });
        headObserver.observe(document.head, { childList: true });
      } else {
        if (headObserver) headObserver.disconnect();
        headObserver = null;
        for (const [link, style] of recolored) { style.remove(); link.disabled = false; }
        recolored.clear();
      }
    });
  }

  // ------------------------------------------------------------------ Class-name compat
  function setCssMap(map) {
    if (!map || typeof map !== "object" || state.cssMap === map) return;
    state.cssMap = map;
    const rev = {};
    for (const [hashed, readable] of Object.entries(map)) (rev[readable] = rev[readable] || []).push(hashed);
    state.reverseMap = rev;
  }

  const CLASS_RE = /\.(-?[_a-zA-Z][\w-]*)/g;
  function mapThemeCSS(css) {
    const rev = state.reverseMap;
    if (!rev || !css) return css || "";
    const protectedChunks = [];
    const masked = css.replace(/url\([^)]*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (m) => {
      protectedChunks.push(m);
      return `\u0000${protectedChunks.length - 1}\u0000`;
    });
    const mapped = masked.replace(CLASS_RE, (m, name) => {
      const hashes = rev[name];
      if (!hashes) return m;
      return `:is(.${name},${hashes.map((h) => "." + h).join(",")})`;
    });
    return mapped.replace(/\u0000(\d+)\u0000/g, (m, i) => protectedChunks[+i]);
  }

  let classObserver = null;
  function tagElement(node) {
    const map = state.cssMap;
    if (!node.classList) return;
    for (const c of node.classList) {
      const r = map[c];
      if (r && !node.classList.contains(r)) node.classList.add(r);
    }
  }
  function tagTree(rootNode) {
    if (rootNode.nodeType !== 1) return;
    tagElement(rootNode);
    const all = rootNode.getElementsByTagName("*");
    for (let i = 0; i < all.length; i++) tagElement(all[i]);
  }
  function setDomClassCompat(on) {
    if (!!classObserver === on || !state.cssMap) return;
    if (!on) { classObserver.disconnect(); classObserver = null; return; }
    Compat.onReady(() => {
      tagTree(document.body);
      const pending = new Set();
      let scheduled = false;
      classObserver = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === "attributes") pending.add(m.target);
          else for (const n of m.addedNodes) if (n.nodeType === 1) pending.add(n);
        }
        if (scheduled) return;
        scheduled = true;
        queueMicrotask(() => {
          scheduled = false;
          for (const n of pending) n.isConnected && (n === document.body ? tagElement(n) : tagTree(n));
          pending.clear();
        });
      });
      classObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    });
  }

  // ------------------------------------------------------------------ Crash-isolated Extension Loader
  const guardBox = {};
  function reportExtensionError(script, errorMsg) {
    state.extensionStatuses[script.id] = {
      id: script.id,
      name: script.name,
      version: script.version || "1.0.0",
      status: "crashed",
      error: String(errorMsg || "Unknown runtime error").slice(0, 300),
    };
    post("extensionError", state.extensionStatuses[script.id]);
  }

  function runScript(script) {
    return new Promise((resolve) => {
      const tag = `spotshield-ext/${String(script.name).replace(/[^\w.-]+/g, "_")}.js`;
      const label = String(script.name).replace(/["\\]/g, "");
      const slot = "g" + Math.random().toString(36).slice(2);
      guardBox[slot] = compat.createExtensionGuards(script);
      root.__spotshieldGuards = guardBox;
      root.__spotshieldOnExtError = (id, msg) => {
        const target = (state.payload?.scripts || []).find((x) => x.id === id) || script;
        reportExtensionError(target, msg);
      };

      const body = `(function(fetch,XMLHttpRequest,WebSocket,EventSource,localStorage,Spicetify){\n${script.code}\n}).apply(window,(function(g){var a=g["${slot}"];delete g["${slot}"];return a})(window.__spotshieldGuards));`;
      const code = `try{\n${body}\n}catch(e){console.error("[SpotShield] extension \\"${label}\\" crashed:",e);window.__spotshieldOnExtError&&window.__spotshieldOnExtError(${JSON.stringify(script.id)},e&&e.message||String(e));}\n//# sourceURL=${tag}`;

      try {
        const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        const s = document.createElement("script");
        s.src = url;
        s.dataset.spotshieldExtension = script.id;
        s.onload = () => {
          URL.revokeObjectURL(url);
          if (!state.extensionStatuses[script.id]) {
            state.extensionStatuses[script.id] = { id: script.id, name: script.name, version: script.version || "1.0.0", status: "loaded", error: "" };
          }
          resolve(true);
        };
        s.onerror = () => {
          URL.revokeObjectURL(url);
          try {
            (0, eval)(code);
            if (!state.extensionStatuses[script.id]) {
              state.extensionStatuses[script.id] = { id: script.id, name: script.name, version: script.version || "1.0.0", status: "loaded", error: "" };
            }
            resolve(true);
          } catch (e) {
            reportExtensionError(script, e && e.message);
            resolve(false);
          }
        };
        (document.head || document.documentElement).append(s);
      } catch {
        try { (0, eval)(code); resolve(true); } catch (e2) { reportExtensionError(script, e2 && e2.message); resolve(false); }
      }
    });
  }

  async function loadScripts(scripts) {
    const t0 = Date.now();
    while (!state.react && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 100));
    for (const s of scripts) {
      const ok = await runScript(s);
      if (ok) state.loadedScriptIds.push(s.id);
    }
  }

  // ------------------------------------------------------------------ Topbar button & Messaging
  function post(type, data) {
    if (typeof window.__spotshieldHost === "function") {
      try { window.__spotshieldHost(JSON.stringify(Object.assign({ type }, data || {}))); } catch {}
    }
  }

  function ensureViewportMeta(enableMobile) {
    whenHead(() => {
      let meta = document.querySelector('meta[name="viewport"]');
      if (enableMobile) {
        if (!meta) {
          meta = document.createElement("meta");
          meta.name = "viewport";
          document.head.prepend(meta);
        }
        const desired = "width=device-width, initial-scale=1, maximum-scale=5, viewport-fit=cover";
        if (meta.getAttribute("content") !== desired) meta.setAttribute("content", desired);
      }
    });
  }

  let mobileNavEl = null;
  let drawerBackdropEl = null;
  function setLibraryDrawer(open) {
    document.documentElement.classList.toggle("spotshield-drawer-open", !!open);
  }
  function navigateSpotify(route, selector) {
    setLibraryDrawer(false);
    const hist = window.Spicetify && window.Spicetify.Platform && window.Spicetify.Platform.History;
    if (hist && typeof hist.push === "function") {
      try { hist.push(route); return; } catch {}
    }
    const target = selector && document.querySelector(selector);
    if (target) { target.click(); return; }
    try { history.pushState({}, "", route); dispatchEvent(new PopStateEvent("popstate")); } catch { location.assign(route); }
  }
  function syncMobileNavigation(enableMobile, safeMode) {
    document.documentElement.classList.toggle("spotshield-mobile-view", !!enableMobile);
    if (!enableMobile) {
      setLibraryDrawer(false);
      if (mobileNavEl) { mobileNavEl.remove(); mobileNavEl = null; }
      if (drawerBackdropEl) { drawerBackdropEl.remove(); drawerBackdropEl = null; }
      return;
    }
    ensureViewportMeta(true);
    Compat.onReady(() => {
      if (!drawerBackdropEl || !drawerBackdropEl.isConnected) {
        drawerBackdropEl = document.createElement("div");
        drawerBackdropEl.id = "spotshield-drawer-backdrop";
        drawerBackdropEl.onclick = () => setLibraryDrawer(false);
        document.body.append(drawerBackdropEl);
      }
      if (!mobileNavEl || !mobileNavEl.isConnected) {
        const nav = document.createElement("nav");
        nav.id = "spotshield-mobile-nav";
        nav.setAttribute("aria-label", "Spotify Mobile Navigation");
        const mkTab = (id, label, pathD, onClick, isSpotShield) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.dataset.tab = id;
          if (isSpotShield) {
            btn.dataset.spotshieldOpen = "true";
            btn.setAttribute("aria-label", safeMode ? "SpotShield (Safe Mode)" : "SpotShield Settings");
          }
          btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${pathD}"/></svg><span>${label}</span>`;
          btn.onclick = onClick;
          return btn;
        };
        nav.append(
          mkTab("home", "Home", "M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33z", () => navigateSpotify("/", '[data-testid="home-button"], a[href="/"]')),
          mkTab("search", "Search", "M10.533 1.279c-5.18 0-9.407 4.14-9.407 9.279s4.226 9.279 9.407 9.279c2.234 0 4.29-.77 5.907-2.058l4.353 4.353a1 1 0 1 0 1.414-1.414l-4.344-4.344a9.157 9.157 0 0 0 2.077-5.816c0-5.14-4.226-9.28-9.407-9.28zm-7.407 9.279c0-4.006 3.302-7.28 7.407-7.28s7.407 3.274 7.407 7.28-3.302 7.279-7.407 7.279-7.407-3.273-7.407-7.28z", () => {
            navigateSpotify("/search", 'a[href="/search"]');
            setTimeout(() => { const inp = document.querySelector('[data-testid="search-input"]'); if (inp) inp.focus(); }, 150);
          }),
          mkTab("library", "Library", "M3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zM15.5 2.134A1 1 0 0 0 14 3v18a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6.464a1 1 0 0 0-.5-.866l-6-3.464zM9 2a1 1 0 0 0-1 1v18a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1z", () => {
            const sidebar = document.querySelector("#Desktop_LeftSidebar_Id, .Root__nav-bar");
            if (sidebar) setLibraryDrawer(!document.documentElement.classList.contains("spotshield-drawer-open"));
            else navigateSpotify("/collection", 'a[href="/collection"]');
          }),
          mkTab("liked", "Liked", "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z", () => navigateSpotify("/collection/tracks", 'a[href="/collection/tracks"]')),
          mkTab("spotshield", "SpotShield", "M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-1.5 14.5l-3.5-3.5 1.41-1.41L10.5 12.67l5.09-5.09L17 9l-6.5 6.5z", () => {
            setLibraryDrawer(false);
            post("openDashboard");
          }, true)
        );
        document.body.append(nav);
        mobileNavEl = nav;
      }
      const leftBar = document.querySelector("#Desktop_LeftSidebar_Id, .Root__nav-bar");
      if (leftBar && !leftBar.dataset.spotshieldDrawerHooked) {
        leftBar.dataset.spotshieldDrawerHooked = "1";
        leftBar.addEventListener("click", (e) => {
          if (e.target && e.target.closest("a[href], [role='row'], [data-testid='rootlist-item']")) {
            setTimeout(() => setLibraryDrawer(false), 120);
          }
        });
      }
      const p = location.pathname || "/";
      mobileNavEl.querySelectorAll("button[data-tab]").forEach((b) => {
        const t = b.dataset.tab;
        const active = (t === "home" && p === "/") ||
          (t === "search" && p.startsWith("/search")) ||
          (t === "liked" && p.startsWith("/collection/tracks"));
        if (b.classList.contains("active") !== !!active) b.classList.toggle("active", !!active);
      });
    });
  }

  let spotshieldButton = null;
  function ensureTopbarButton(on, safeMode) {
    if (!on) { if (spotshieldButton) spotshieldButton.deregister(); spotshieldButton = null; return; }
    if (spotshieldButton || !window.Spicetify?.Topbar) return;
    spotshieldButton = new window.Spicetify.Topbar.Button(safeMode ? "SpotShield (Safe Mode)" : "SpotShield", "shield", (self) => {
      const items = [...compat.menuItems];
      const base = [
        new compat.MenuItem("Open SpotShield Settings & Marketplace", false, () => post("openDashboard")),
        new compat.MenuItem("Reload Spotify Web Player", false, () => location.reload()),
      ];
      compat.openMenu(self.element, items.length ? [...items, "sep", ...base] : base, safeMode ? "SpotShield · Safe Mode" : "SpotShield Web");
    });
  }

  const playbackController = PlaybackMod.createWebPlayerController(state, compat, post);
  let lastScriptsKey = null;
  let lastLooksKey = null;

  function apply(payload) {
    if (!payload || typeof payload !== "object") return;
    if (!document.documentElement) return whenRoot(() => apply(payload));
    state.payload = payload;
    if (payload.cssMap || payload.classMapExtra) setCssMap(Object.assign({}, payload.cssMap || {}, payload.classMapExtra || {}));

    const safeMode = !!payload.safeMode;
    const on = payload.enabled !== false && !safeMode;
    const pb = payload.playback || {};
    const mobileView = pb.mobileResponsiveLayout !== false && pb.userAgentMode !== "desktop";
    document.documentElement.classList.toggle("spectra", on);
    document.documentElement.classList.toggle("spotshield", on);
    document.documentElement.dataset.spectraTheme = on && payload.themeName ? payload.themeName : "";

    setSheet("ui", UI_CSS);
    setSheet("responsive", mobileView ? (root.__spotshieldMobileCss || MOBILE_CSS) : "");
    setSheet("adhide", !safeMode && pb.hideAdBanners !== false ? AD_HIDE_CSS : "");
    setSheet("colors", on ? payload.colorsCSS || "" : "");
    setSheet("theme", on ? mapThemeCSS(payload.themeCSS) : "");
    setSheet("hotfix", on ? mapThemeCSS(payload.hotfixCSS || "") : "");
    setSheet("snippets", on ? mapThemeCSS(payload.snippetsCSS) : "");
    setSheet("custom", on ? mapThemeCSS(payload.customCSS) : "");
    setRecolor(on && !!payload.recolor);

    const looksKey = [on, safeMode, payload.themeCSS, payload.snippetsCSS, payload.customCSS].map((s) => String(s || "").length).join("|") + (payload.themeName || "");
    if (looksKey !== lastLooksKey) { lastLooksKey = looksKey; compat.resetTopbarFloat(); }

    const scripts = on ? payload.scripts || [] : [];
    setDomClassCompat(on && payload.classCompat && scripts.length > 0);

    if (window.Spicetify && window.Spicetify.__spotshield) {
      window.Spicetify.Config.current_theme = payload.themeName || null;
      window.Spicetify.Config.color_scheme = payload.schemeName || null;
      window.Spicetify.Config.extensions = scripts.map((s) => s.name);
    }

    const key = scripts.map((s) => s.id + ":" + s.code.length).join("|");
    if (!state.scriptsLoaded) {
      state.scriptsLoaded = true;
      lastScriptsKey = key;
      if (payload.shim !== false) {
        try { compat.installSpicetify(VERSION); } catch (e) { console.warn("[SpotShield] compat setup failed", e); }
      }
      Compat.onReady(() => {
        try { ensureTopbarButton(payload.topbarButton !== false, safeMode); } catch {}
        try { syncMobileNavigation(mobileView, safeMode); } catch {}
        if (safeMode) {
          compat.showNotification("SpotShield Safe Mode is active (extensions & themes disabled).", false, 5000);
        } else if (scripts.length) {
          loadScripts(scripts);
        }
      });
    } else {
      Compat.onReady(() => {
        ensureTopbarButton(payload.topbarButton !== false, safeMode);
        syncMobileNavigation(mobileView, safeMode);
      });
      Compat.onReady(() => {
        const existing = document.getElementById("spectra-reload-toast");
        if (key === lastScriptsKey) { if (existing) existing.remove(); return; }
        if (existing) return;
        compat.showNotification("Extension or Safe Mode changes take effect after reloading Spotify.", false, 0, { label: "Reload", onClick: () => location.reload(), id: "spectra-reload-toast" });
      });
    }
    watchDOM(() => {
      compat.mountButtons();
      const curPb = state.payload && state.payload.playback;
      if (curPb && curPb.mobileResponsiveLayout !== false && curPb.userAgentMode !== "desktop") {
        syncMobileNavigation(true, !!(state.payload && state.payload.safeMode));
      }
    });
  }

  function diagnostics() {
    const auth = compat.authDiagnostics();
    return {
      version: VERSION,
      reactDetected: !!state.react,
      reactVersion: state.react ? String(state.react.version || "") : "",
      platformDetected: !!(state.platform && !state.platform.__fallback),
      playerApiReady: !!(state.platform && state.platform.PlayerAPI),
      cssMapEntries: state.cssMap ? Object.keys(state.cssMap).length : 0,
      safeMode: !!(state.payload && state.payload.safeMode),
      activeTheme: (state.payload && state.payload.themeName) || "",
      extensions: Object.values(state.extensionStatuses),
      authStatus: auth,
    };
  }

  root.__spotshield = {
    version: VERSION,
    apply,
    state,
    recolorCSS,
    mapThemeCSS,
    playback: playbackController,
    diagnostics,
  };
  root.__spectra = root.__spotshield;

  if (root.__spotshieldPendingPayload) {
    const p = root.__spotshieldPendingPayload;
    delete root.__spotshieldPendingPayload;
    apply(p);
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
