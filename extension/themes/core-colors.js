/*
 * SpotShield Web — Core Palette, Theme & State Compiler
 * Portions derived from Spectra (MIT License, Copyright (c) 2026 Spectra contributors).
 * Exposes globalThis.SpotShieldCore (and globalThis.SpectraCore for compatibility).
 */
(function (root) {
  "use strict";

  const API_BASE = "";
  const REMOTE_TTL = 5 * 60 * 1000;

  // Spicetify base palette (missing scheme keys fall back to these).
  const BASE_COLORS = {
    "text": "ffffff",
    "subtext": "b3b3b3",
    "main": "121212",
    "main-elevated": "242424",
    "highlight": "1a1a1a",
    "highlight-elevated": "2a2a2a",
    "sidebar": "000000",
    "player": "181818",
    "card": "282828",
    "shadow": "000000",
    "selected-row": "ffffff",
    "button": "1db954",
    "button-active": "1ed760",
    "button-disabled": "535353",
    "tab-active": "333333",
    "notification": "4687d6",
    "notification-error": "e22134",
    "misc": "7f7f7f",
  };
  const COLOR_ORDER = Object.keys(BASE_COLORS);

  const BUILTIN_PRESETS = [
    {
      id: "spotshield_classic",
      name: "SpotShield Green",
      description: "Default dark green shield theme",
      schemes: {
        Default: {
          main: "101411",
          "main-elevated": "19241d",
          sidebar: "0b0f0c",
          player: "131a15",
          card: "19241d",
          highlight: "1f2b23",
          button: "1ed760",
          "button-active": "1fdf64",
          text: "ffffff",
          subtext: "aebcb2",
        },
      },
    },
    {
      id: "amoled_obsidian",
      name: "AMOLED Obsidian",
      description: "True black OLED surface for OnePlus 11",
      schemes: {
        OLED: {
          main: "000000",
          "main-elevated": "101010",
          sidebar: "000000",
          player: "080808",
          card: "121212",
          highlight: "1a1a1a",
          button: "1ed760",
          "button-active": "1fdf64",
          text: "ffffff",
          subtext: "a7a7a7",
        },
      },
    },
    {
      id: "nord_frost",
      name: "Nord Frost",
      description: "Cool slate palette inspired by Spicetify Nord",
      schemes: {
        Nord: {
          main: "1b2028",
          "main-elevated": "242b35",
          sidebar: "151920",
          player: "202630",
          card: "2e3440",
          highlight: "3b4252",
          button: "88c0d0",
          "button-active": "8fbcbb",
          text: "eceff4",
          subtext: "d8dee9",
        },
      },
    },
    {
      id: "melo_mono",
      name: "Melo Monochrome",
      description: "High-contrast monochrome palette inspired by Melo",
      schemes: {
        Monochrome: {
          main: "0d0d0d",
          "main-elevated": "181818",
          sidebar: "050505",
          player: "121212",
          card: "1c1c1c",
          highlight: "242424",
          button: "ffffff",
          "button-active": "e5e5e5",
          text: "ffffff",
          subtext: "9e9e9e",
        },
      },
    },
    {
      id: "midnight_violet",
      name: "Midnight Violet",
      description: "Deep indigo surface with soft violet accent",
      schemes: {
        Violet: {
          main: "100e17",
          "main-elevated": "1b1726",
          sidebar: "0b0910",
          player: "15121f",
          card: "231e33",
          highlight: "272238",
          button: "b388ff",
          "button-active": "c7a4ff",
          text: "f5f3ff",
          subtext: "b8b0cc",
        },
      },
    },
  ];

  const DEFAULT_STATE = {
    version: 3,
    enabled: true,
    theme: null,
    scheme: null,
    colorOverrides: {},
    snippets: [],
    extensions: [], // [{ id, name, code, enabled, consented, version, source, description, permissions, crashCount, lastError }]
    customCSS: "",
    creator: { key: "", name: "", bio: "", link: "" },
    creations: [],
    favorites: [],
    playback: {
      adMutingEnabled: true,
      streamMuteFallback: false,
      hideUpgradeBanners: true,
      backgroundPlayback: true,
      pauseOnNoisyAudio: true,
      resumeOnHeadphones: false,
      mobileResponsiveLayout: true,
      userAgentMode: "mobile_view",
    },
    safety: {
      safeMode: false,
      consentedExtensionIds: [],
      disabledCrashedExtensions: [],
    },
    options: {
      recolorSpotify: true,
      classCompat: true,
      shim: true,
      topbarButton: true,
      githubToken: "",
      updateServer: "",
    },
  };

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function normalizeState(saved) {
    const out = clone(DEFAULT_STATE);
    if (!saved || typeof saved !== "object") return out;
    for (const k of Object.keys(out)) {
      if (!(k in saved)) continue;
      const def = out[k];
      const val = saved[k];
      if (def && typeof def === "object" && !Array.isArray(def) && val && typeof val === "object" && !Array.isArray(val)) {
        out[k] = Object.assign(def, val);
      } else {
        out[k] = val;
      }
    }
    if (!Array.isArray(out.snippets)) out.snippets = [];
    if (!Array.isArray(out.extensions)) out.extensions = [];
    if (!Array.isArray(out.creations)) out.creations = [];
    if (!Array.isArray(out.favorites)) out.favorites = [];
    if (!Array.isArray(out.safety.consentedExtensionIds)) out.safety.consentedExtensionIds = [];
    if (!Array.isArray(out.safety.disabledCrashedExtensions)) out.safety.disabledCrashedExtensions = [];
    return out;
  }

  function normalizeHex(raw) {
    if (raw == null) return null;
    let s = String(raw).trim();
    s = s.split(/[;#\s]/).filter(Boolean)[0] || s.trim();
    s = s.replace(/^#/, "");
    const rgb = s.match(/^(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})$/);
    if (rgb) {
      return rgb.slice(1, 4).map((n) => Math.min(255, +n).toString(16).padStart(2, "0")).join("");
    }
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((c) => c + c).join("");
    if (/^[0-9a-f]{8}$/i.test(s)) s = s.slice(0, 6);
    if (!/^[0-9a-f]{6}$/i.test(s)) return null;
    return s.toLowerCase();
  }

  function hexToRgb(hex) {
    const n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /**
   * Parse a Spicetify color.ini into { schemeName: { key: "rrggbb" } }.
   * Also supports sectionless key=value snippets via a "Default" fallback section.
   */
  function parseColorIni(text) {
    const schemes = {};
    let current = null;
    for (const rawLine of String(text || "").split(/\r?\n/)) {
      const line = rawLine.replace(/^\uFEFF/, "").trim();
      if (!line || line.startsWith(";") || line.startsWith("//") || line.startsWith("#")) continue;
      const sec = line.match(/^\[([^\]]+)\]/);
      if (sec) {
        current = sec[1].trim();
        schemes[current] = schemes[current] || {};
        continue;
      }
      const kv = line.match(/^([\w-]+)\s*=\s*(.+)$/);
      if (!kv) continue;
      const hex = normalizeHex(kv[2]);
      if (!hex) continue;
      if (!current) {
        current = "Default";
        schemes[current] = schemes[current] || {};
      }
      schemes[current][kv[1].trim().toLowerCase()] = hex;
    }
    for (const k of Object.keys(schemes)) if (!Object.keys(schemes[k]).length) delete schemes[k];
    return schemes;
  }

  function resolvePalette(state) {
    const palette = Object.assign({}, BASE_COLORS);
    const theme = state.theme;
    if (theme && theme.schemes) {
      const names = Object.keys(theme.schemes);
      const name = state.scheme && theme.schemes[state.scheme] ? state.scheme : names[0];
      if (name) Object.assign(palette, theme.schemes[name]);
    }
    for (const [k, v] of Object.entries(state.colorOverrides || {})) {
      const hex = normalizeHex(v);
      if (hex) palette[k] = hex;
    }
    return palette;
  }

  function paletteToCSS(palette) {
    const lines = [];
    const keys = COLOR_ORDER.concat(Object.keys(palette).filter((k) => !COLOR_ORDER.includes(k)));
    for (const k of keys) {
      const hex = normalizeHex(palette[k]);
      if (!hex) continue;
      lines.push(`  --spice-${k}: #${hex};`);
      lines.push(`  --spice-rgb-${k}: ${hexToRgb(hex).join(",")};`);
    }
    return `:root {\n${lines.join("\n")}\n}\n`;
  }

  function hasCustomColors(state) {
    return !!((state.theme && state.theme.schemes && Object.keys(state.theme.schemes).length) ||
      Object.keys(state.colorOverrides || {}).length);
  }

  /**
   * Compile stored state into the runtime payload pushed into open.spotify.com.
   * Honors Safe Mode, user consent for extensions, and crash-disabled lists.
   */
  function compilePayload(stateIn, remote, opts) {
    const state = normalizeState(stateIn);
    const palette = resolvePalette(state);
    const platform = (opts && opts.platform) || "android";
    const safeMode = !!(state.safety && state.safety.safeMode);
    const consentedSet = new Set((state.safety && state.safety.consentedExtensionIds) || []);
    const crashedDisabledSet = new Set((state.safety && state.safety.disabledCrashedExtensions) || []);
    const blocked = new Set(remote && Array.isArray(remote.blockedExtensions) ? remote.blockedExtensions : []);
    const scripts = [];

    if (!safeMode && state.enabled) {
      if (state.theme && Array.isArray(state.theme.scripts)) {
        for (const s of state.theme.scripts) {
          if (s && s.code && (state.theme.builtIn || consentedSet.has("theme:" + state.theme.id))) {
            scripts.push({
              id: "theme:" + s.name,
              name: `${state.theme.name} / ${s.name}`,
              code: s.code,
              permissions: Array.isArray(s.permissions) ? s.permissions.slice() : ["interface", "storage"],
            });
          }
        }
      }
      for (const ext of state.extensions) {
        const hasConsent = !!ext.consented || consentedSet.has(ext.id);
        if (ext.enabled && hasConsent && ext.code && !blocked.has(ext.id) && !crashedDisabledSet.has(ext.id)) {
          scripts.push({
            id: ext.id,
            name: ext.name,
            version: ext.version || "1.0.0",
            code: ext.code,
            permissions: Array.isArray(ext.permissions) ? ext.permissions.slice() : ["interface", "playback", "library", "storage"],
          });
        }
      }
    }

    const active = !!state.enabled && !safeMode;
    return {
      v: 2,
      enabled: active,
      safeMode,
      recolor: active && !!state.options.recolorSpotify && hasCustomColors(state),
      classCompat: active && !!state.options.classCompat,
      shim: state.options.shim !== false,
      topbarButton: state.options.topbarButton !== false,
      playback: Object.assign({}, state.playback),
      colorsCSS: active ? paletteToCSS(palette) : "",
      themeCSS: active && state.theme ? state.theme.css || "" : "",
      themeName: active && state.theme ? state.theme.name : null,
      schemeName: active && state.theme ? state.scheme : null,
      snippetsCSS: active
        ? state.snippets.filter((s) => s.enabled).map((s) => `/* ${String(s.title).replace(/\*\//g, "")} */\n${s.code}`).join("\n\n")
        : "",
      customCSS: active ? state.customCSS || "" : "",
      hotfixCSS: "",
      classMapExtra: remote && remote.classMap && typeof remote.classMap === "object" ? remote.classMap : null,
      scripts,
      apiBase: apiBase(state),
      platform,
    };
  }

  function absolutizeCSS(css, baseUrl) {
    if (!baseUrl) return css;
    const fix = (u) => {
      const t = u.trim().replace(/^['"]|['"]$/g, "");
      if (!t || /^(data:|https?:|\/\/|#|var\()/i.test(t)) return null;
      try { return new URL(t, baseUrl).href; } catch { return null; }
    };
    return String(css)
      .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => {
        const abs = fix(u);
        return abs ? `url("${abs}")` : m;
      })
      .replace(/@import\s+(['"])([^'"]+)\1/g, (m, q, u) => {
        const abs = fix(u);
        return abs ? `@import "${abs}"` : m;
      });
  }

  function cdnBase(owner, repo, branch, dir) {
    const d = dir ? dir.replace(/^\/+|\/+$/g, "") + "/" : "";
    return `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${d}`;
  }

  function rawUrl(owner, repo, branch, path) {
    if (/^https?:\/\//i.test(path)) return path;
    return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${String(path).replace(/^\.?\/+/, "")}`;
  }

  function uid(prefix) {
    return (prefix || "id") + "-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function apiBase(state) {
    const custom = state && state.options && state.options.updateServer;
    return String(custom && /^https:\/\//.test(custom) ? custom : API_BASE).replace(/\/+$/, "");
  }

  const exported = {
    API_BASE,
    REMOTE_TTL,
    apiBase,
    BASE_COLORS,
    COLOR_ORDER,
    BUILTIN_PRESETS,
    DEFAULT_STATE,
    normalizeState,
    normalizeHex,
    hexToRgb,
    parseColorIni,
    resolvePalette,
    paletteToCSS,
    compilePayload,
    absolutizeCSS,
    cdnBase,
    rawUrl,
    uid,
    clone,
  };

  root.SpotShieldCore = exported;
  root.SpectraCore = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
