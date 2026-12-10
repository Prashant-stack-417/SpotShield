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
  if (!Compat) return;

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
  const lastCss = {};
  const SHEET_ORDER = ["responsive", "colors", "theme", "hotfix", "snippets", "custom", "ui"];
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
    const val = String(css || "");
    if (lastCss[slot] === val) return;
    lastCss[slot] = val;
    const { imports, rest } = splitImports(val);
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

  function ensureViewportMeta() {
    whenHead(() => {
      let meta = document.querySelector('meta[name="viewport"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "viewport";
        document.head.prepend(meta);
      }
      const desired = "width=device-width, initial-scale=1, viewport-fit=cover";
      if (meta.getAttribute("content") !== desired) meta.setAttribute("content", desired);
    });
  }

  // ------------------------------------------------------------------ Mobile Controls & Swipe Skip
  const MOBILE_ICONS = {
    shuffle: '<svg viewBox="0 0 16 16"><path d="M13.151.922a.75.75 0 1 0-1.06 1.06L13.109 3H11.16a3.75 3.75 0 0 0-2.873 1.34l-6.173 7.356A2.25 2.25 0 0 1 .39 12.5H0V14h.391a3.75 3.75 0 0 0 2.873-1.34l6.173-7.356a2.25 2.25 0 0 1 1.724-.804h1.947l-1.017 1.018a.75.75 0 0 0 1.06 1.06L15.98 3.75 13.15.922zM13.151 9.078a.75.75 0 1 0-1.06 1.06l1.018 1.018H11.16a2.25 2.25 0 0 1-1.724-.804L8.248 8.936l-.973 1.16 1.11 1.324a3.75 3.75 0 0 0 2.874 1.34h1.848l-1.017 1.018a.75.75 0 0 0 1.06 1.06L15.98 11.75l-2.829-2.672zM.39 3.5H0V2h.391a3.75 3.75 0 0 1 2.873 1.34l1.11 1.324-.973 1.16-1.188-1.417A2.25 2.25 0 0 0 .39 3.5z"/></svg>',
    prev: '<svg viewBox="0 0 16 16"><path d="M3.3 1a.7.7 0 0 1 .7.7v5.15l9.95-5.744a.7.7 0 0 1 1.05.606v12.575a.7.7 0 0 1-1.05.607L4 9.149V14.3a.7.7 0 0 1-.7.7H1.7a.7.7 0 0 1-.7-.7V1.7a.7.7 0 0 1 .7-.7h1.6z"/></svg>',
    play: '<svg viewBox="0 0 16 16"><path d="M3 1.713a.7.7 0 0 1 1.05-.607l10.89 6.288a.7.7 0 0 1 0 1.212L4.05 14.894A.7.7 0 0 1 3 14.288V1.713z"/></svg>',
    pause: '<svg viewBox="0 0 16 16"><path d="M2.7 1a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7H2.7zm8 0a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-2.6z"/></svg>',
    next: '<svg viewBox="0 0 16 16"><path d="M12.7 1a.7.7 0 0 0-.7.7v5.15L2.05 1.107A.7.7 0 0 0 1 1.712v12.575a.7.7 0 0 0 1.05.607L12 9.149V14.3a.7.7 0 0 0 .7.7h1.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-1.6z"/></svg>',
    repeat: '<svg viewBox="0 0 16 16"><path d="M0 4.75A3.75 3.75 0 0 1 3.75 1h8.5A3.75 3.75 0 0 1 16 4.75v5a3.75 3.75 0 0 1-3.75 3.75H9.81l1.018 1.018a.75.75 0 1 1-1.06 1.06L6.939 12.75l2.829-2.828a.75.75 0 1 1 1.06 1.06L9.811 12h2.439a2.25 2.25 0 0 0 2.25-2.25v-5a2.25 2.25 0 0 0-2.25-2.25h-8.5A2.25 2.25 0 0 0 1.5 4.75v5A2.25 2.25 0 0 0 3.75 12H5v1.5H3.75A3.75 3.75 0 0 1 0 9.75v-5z"/></svg>',
    shield: '<svg viewBox="0 0 16 16"><path d="M8 1L2 3.5V7.5C2 11.2 4.55 14.45 8 15.5C11.45 14.45 14 11.2 14 7.5V3.5L8 1ZM7.2 10.9L4.7 8.4L5.75 7.35L7.2 8.8L10.45 5.55L11.5 6.6L7.2 10.9Z"/></svg>',
  };

  let mobileControlsEl = null;
  let mobileControlsTimer = null;
  let mobileControlsEnabled = false;
  let swipeEnabled = false;
  let swipeInstalled = false;
  let swipeToastEl = null;
  let swipeToastTimer = null;
  let lastBottomOffset = -1;

  function isPlayerHost() {
    try {
      const h = (location.hostname || "").toLowerCase();
      return h.endsWith("spotify.com") && !h.startsWith("accounts.");
    } catch { return false; }
  }

  function hasVisibleControl(sel) {
    const el = document.querySelector(sel);
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 10 && r.height >= 10;
  }

  function showSwipeToast(label) {
    Compat.onReady(() => {
      if (!document.body) return;
      if (!swipeToastEl || !swipeToastEl.isConnected) {
        swipeToastEl = document.createElement("div");
        swipeToastEl.id = "spotshield-swipe-toast";
        swipeToastEl.setAttribute("aria-live", "polite");
        document.body.append(swipeToastEl);
      }
      swipeToastEl.textContent = label;
      swipeToastEl.classList.add("show");
      if (swipeToastTimer) clearTimeout(swipeToastTimer);
      swipeToastTimer = setTimeout(() => { if (swipeToastEl) swipeToastEl.classList.remove("show"); }, 950);
    });
  }

  function computeBottomOffset() {
    const vh = window.innerHeight || 0;
    if (!vh) return 74;
    let minTop = vh;
    const bars = document.querySelectorAll('footer, [data-testid="now-playing-bar"], nav[aria-label*="Main"]');
    for (const bar of bars) {
      if (!bar.isConnected) continue;
      const r = bar.getBoundingClientRect();
      if (r.height >= 24 && r.bottom >= vh - 24 && r.top > vh * 0.52) {
        if (r.top < minTop) minTop = r.top;
      }
    }
    if (minTop < vh) return Math.max(12, Math.min(168, Math.round(vh - minTop + 10)));
    return 74;
  }

  function updateMobileControlsUI() {
    if (!mobileControlsEnabled || !isPlayerHost() || !document.body) {
      if (mobileControlsEl) { mobileControlsEl.remove(); mobileControlsEl = null; }
      return;
    }
    const nativeSkipVisible =
      hasVisibleControl('[data-testid="control-button-skip-forward"], [data-testid="now-playing-bar"] button[aria-label^="Next"]') &&
      hasVisibleControl('[data-testid="control-button-skip-back"], [data-testid="now-playing-bar"] button[aria-label^="Previous"]');
    if (nativeSkipVisible) {
      if (mobileControlsEl) { mobileControlsEl.remove(); mobileControlsEl = null; }
      return;
    }
    if (!mobileControlsEl || !mobileControlsEl.isConnected) {
      const bar = document.createElement("div");
      bar.id = "spotshield-mobile-controls";
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "SpotShield playback controls");
      const mkBtn = (role, label, html, onClick) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.role = role;
        b.setAttribute("aria-label", label);
        b.innerHTML = html;
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onClick();
          setTimeout(updateMobileControlsUI, 160);
        });
        return b;
      };
      const refs = {};
      const shuffleNode = mkBtn("shuffle", "Shuffle", MOBILE_ICONS.shuffle, () => window.Spicetify?.Player?.toggleShuffle?.());
      const prevNode = mkBtn("prev", "Previous track", MOBILE_ICONS.prev, () => window.Spicetify?.Player?.back?.());
      const playNode = mkBtn("play", "Play or Pause", MOBILE_ICONS.play, () => {
        const P = window.Spicetify?.Player;
        if (!P) return;
        if (P.isPlaying()) P.pause();
        else if (!P.play() && !hasVisibleControl('[data-testid="control-button-playpause"], [data-testid="play-pause-button"]')) {
          const heroPlay = document.querySelector('[data-testid="action-bar-row"] [data-testid="play-button"]');
          if (heroPlay && !heroPlay.disabled) heroPlay.click();
        }
      });
      playNode.classList.add("primary");
      const nextNode = mkBtn("next", "Next track", MOBILE_ICONS.next, () => window.Spicetify?.Player?.next?.());
      const repeatNode = mkBtn("repeat", "Repeat", MOBILE_ICONS.repeat, () => window.Spicetify?.Player?.toggleRepeat?.());
      const settingsNode = mkBtn("settings", "SpotShield Settings & Marketplace", MOBILE_ICONS.shield, () => post("openDashboard"));
      settingsNode.dataset.spotshieldOpen = "true";
      refs.shuffle = shuffleNode;
      refs.play = playNode;
      refs.repeat = repeatNode;
      bar._spotshieldRefs = refs;
      bar.append(shuffleNode, prevNode, playNode, nextNode, repeatNode, settingsNode);
      document.body.append(bar);
      mobileControlsEl = bar;
      lastBottomOffset = -1;
    }

    const offset = computeBottomOffset();
    if (Math.abs(offset - lastBottomOffset) > 4) {
      lastBottomOffset = offset;
      mobileControlsEl.style.setProperty("--spotshield-bottom-offset", offset + "px");
    }

    const P = window.Spicetify?.Player;
    const playing = !!(P && P.isPlaying());
    const shuffle = !!(P && P.getShuffle());
    const repeat = P ? P.getRepeat() : 0;

    const refs = mobileControlsEl._spotshieldRefs || {};
    const shuffleBtn = refs.shuffle || mobileControlsEl.querySelector('[data-role="shuffle"]');
    const playBtn = refs.play || mobileControlsEl.querySelector('[data-role="play"]');
    const repeatBtn = refs.repeat || mobileControlsEl.querySelector('[data-role="repeat"]');

    if (shuffleBtn) {
      shuffleBtn.classList.toggle("active", shuffle);
      shuffleBtn.setAttribute("aria-pressed", String(shuffle));
    }
    if (playBtn) {
      const iconHtml = playing ? MOBILE_ICONS.pause : MOBILE_ICONS.play;
      if (playBtn.dataset.playing !== String(playing)) {
        playBtn.dataset.playing = String(playing);
        playBtn.innerHTML = iconHtml;
        playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
      }
    }
    if (repeatBtn) {
      repeatBtn.classList.toggle("active", repeat > 0);
      repeatBtn.setAttribute("aria-label", repeat === 2 ? "Repeat one" : repeat === 1 ? "Repeat all" : "Repeat off");
      if (repeat === 2 && !refs.repeatBadge) {
        const sp = document.createElement("span");
        sp.className = "ss-badge";
        sp.textContent = "1";
        repeatBtn.append(sp);
        refs.repeatBadge = sp;
      } else if (repeat !== 2 && refs.repeatBadge) {
        refs.repeatBadge.remove();
        refs.repeatBadge = null;
      }
    }
  }

  function syncMobileControls(on) {
    mobileControlsEnabled = !!on;
    Compat.onReady(updateMobileControlsUI);
    if (mobileControlsEnabled && !mobileControlsTimer) {
      mobileControlsTimer = setInterval(updateMobileControlsUI, 1500);
      if (typeof mobileControlsTimer.unref === "function") mobileControlsTimer.unref();
      window.addEventListener("resize", updateMobileControlsUI, { passive: true });
    } else if (!mobileControlsEnabled && mobileControlsTimer) {
      clearInterval(mobileControlsTimer);
      mobileControlsTimer = null;
      window.removeEventListener("resize", updateMobileControlsUI);
      updateMobileControlsUI();
    }
  }

  function hasHorizontalScrollAncestor(target) {
    let cur = target;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.matches && cur.matches('[data-testid="now-playing-bar"], footer, #spotshield-mobile-controls')) return false;
      if (cur.scrollWidth > cur.clientWidth + 12) {
        try {
          const ox = getComputedStyle(cur).overflowX;
          if (ox === "auto" || ox === "scroll") return true;
        } catch {}
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function installPlaybackSwipe(on) {
    swipeEnabled = !!on;
    if (swipeInstalled || typeof window === "undefined") return;
    swipeInstalled = true;

    let tracking = false;
    let moved = false;
    let inBar = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let startTime = 0;
    let lastSwipeAt = 0;

    window.addEventListener("touchstart", (e) => {
      if (!swipeEnabled || !isPlayerHost() || !e.touches || e.touches.length !== 1) { tracking = false; return; }
      const t = e.touches[0];
      const w = window.innerWidth || 0;
      if (t.clientX < 32 || (w > 0 && t.clientX > w - 32)) { tracking = false; return; }
      const target = e.target && e.target.closest ? e.target : null;
      if (target && target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"], #spectra-modal')) {
        tracking = false;
        return;
      }
      if (target && hasHorizontalScrollAncestor(target)) { tracking = false; return; }
      tracking = true;
      moved = false;
      inBar = !!(target && target.closest('[data-testid="now-playing-bar"], footer, #spotshield-mobile-controls'));
      startX = lastX = t.clientX;
      startY = lastY = t.clientY;
      startTime = Date.now();
    }, { passive: true });

    window.addEventListener("touchmove", (e) => {
      if (!tracking || !e.touches || e.touches.length !== 1) { tracking = false; return; }
      const t = e.touches[0];
      lastX = t.clientX;
      lastY = t.clientY;
      moved = true;
      const dx = lastX - startX;
      const dy = lastY - startY;
      if (Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(dx)) tracking = false;
    }, { passive: true });

    const finishSwipe = () => {
      if (!tracking || !moved) { tracking = false; return; }
      const dx = lastX - startX;
      const dy = lastY - startY;
      const elapsed = Date.now() - startTime;
      const wasInBar = inBar;
      tracking = false;
      const minDist = wasInBar ? 42 : 68;
      if (elapsed > 750 || Math.abs(dx) < minDist || Math.abs(dx) < Math.abs(dy) * 1.45) return;
      const now = Date.now();
      if (now - lastSwipeAt < 350) return;
      lastSwipeAt = now;
      if (dx < 0) {
        window.Spicetify?.Player?.next?.();
        showSwipeToast("Next track");
      } else {
        window.Spicetify?.Player?.back?.();
        showSwipeToast("Previous track");
      }
      setTimeout(updateMobileControlsUI, 180);
    };

    window.addEventListener("touchend", finishSwipe, { passive: true });
    window.addEventListener("touchcancel", () => { tracking = false; }, { passive: true });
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

    ensureViewportMeta();
    setSheet("ui", UI_CSS);
    setSheet("responsive", pb.mobileResponsiveLayout !== false ? (root.__spotshieldMobileCss || MOBILE_CSS) : "");
    syncMobileControls(mobileView);
    installPlaybackSwipe(mobileView);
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
        try { updateMobileControlsUI(); } catch {}
        if (safeMode) {
          compat.showNotification("SpotShield Safe Mode is active (extensions & themes disabled).", false, 5000);
        } else if (scripts.length) {
          loadScripts(scripts);
        }
      });
    } else {
      Compat.onReady(() => { ensureTopbarButton(payload.topbarButton !== false, safeMode); updateMobileControlsUI(); });
      Compat.onReady(() => {
        const existing = document.getElementById("spectra-reload-toast");
        if (key === lastScriptsKey) { if (existing) existing.remove(); return; }
        if (existing) return;
        compat.showNotification("Extension or Safe Mode changes take effect after reloading Spotify.", false, 0, { label: "Reload", onClick: () => location.reload(), id: "spectra-reload-toast" });
      });
    }
    if (compat.topbarButtons.length || compat.playbarButtons.length || payload.topbarButton !== false) {
      watchDOM(compat.mountButtons);
    }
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
    diagnostics,
    syncMobileControls,
    installPlaybackSwipe,
  };
  root.__spectra = root.__spotshield;

  if (root.__spotshieldPendingPayload) {
    const p = root.__spotshieldPendingPayload;
    delete root.__spotshieldPendingPayload;
    apply(p);
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
