/* SpotShield Web Dashboard — Playback, Themes, Extensions (with Consent), Snippets, CSS & Diagnostics */
(function () {
  "use strict";
  const api = globalThis.spotshieldHost || globalThis.spectraHost;
  const Core = globalThis.SpotShieldCore || globalThis.SpectraCore;
  const Pkg = globalThis.SpotShieldPackage || globalThis.SpectraPackage;

  const OFFICIAL = { owner: "spicetify", repo: "spicetify-themes", branch: "master" };
  const MARKET = { owner: "spicetify", repo: "marketplace", branch: "main" };
  const BLACKLIST_URL = `https://raw.githubusercontent.com/${MARKET.owner}/${MARKET.repo}/${MARKET.branch}/resources/blacklist.json`;
  const SNIPPETS_URL = `https://raw.githubusercontent.com/${MARKET.owner}/${MARKET.repo}/${MARKET.branch}/resources/snippets.json`;
  const CACHE_TTL = 6 * 60 * 60 * 1000;

  let S = Core.normalizeState(null);
  let lastWritten = null;
  const hooks = {};
  const viewHooks = {};
  const renderers = [];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(n.style, v);
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k in n && typeof v !== "string") n[k] = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c instanceof Node ? c : String(c));
    return n;
  }

  function toast(msg, isError, action) {
    const t = h("div", { class: "toast" + (isError ? " error" : ""), role: isError ? "alert" : "status" }, h("span", {}, msg));
    if (action) t.append(h("button", { onclick: () => { t.remove(); action.onClick(); } }, action.label));
    $("#toasts").append(t);
    setTimeout(() => t.remove(), isError ? 6000 : action ? 5500 : 2800);
  }

  async function busy(btn, label, fn) {
    const old = [...btn.childNodes];
    btn.disabled = true;
    btn.textContent = label;
    try { return await fn(); }
    finally { btn.disabled = false; btn.replaceChildren(...old); }
  }

  async function save() {
    lastWritten = JSON.stringify(S);
    await api.storage.local.set({ state: S });
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const saveSoon = debounce(save, 160);

  // ------------------------------------------------------------------ Network helpers
  async function ghFetch(url, as = "json") {
    const headers = {};
    if (S.options && S.options.githubToken && url.startsWith("https://api.github.com/")) headers.Authorization = `Bearer ${S.options.githubToken}`;
    const res = await fetch(url, { headers });
    if ((res.status === 403 || res.status === 429) && url.includes("api.github.com")) {
      throw new Error("GitHub API rate limit reached. Add an optional GitHub token in Settings to raise it.");
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return as === "json" ? res.json() : res.text();
  }

  function rawFromGithubUrl(u) {
    const m = String(u || "").match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/);
    return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : u;
  }

  async function cached(key, fn, ttl = CACHE_TTL) {
    const k = "spotshield-cache:" + key;
    try {
      const hit = JSON.parse(localStorage.getItem(k) || "null");
      if (hit && Date.now() - hit.t < ttl) return hit.v;
    } catch {}
    const v = await fn();
    try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), v })); } catch {}
    return v;
  }

  async function pool(items, n, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) { const idx = i++; try { out[idx] = await fn(items[idx], idx); } catch { out[idx] = null; } }
    }));
    return out;
  }

  let blacklistP = null;
  function blacklist() {
    blacklistP = blacklistP || cached("blacklist", async () => {
      const j = await ghFetch(BLACKLIST_URL);
      return (j.repos || []).filter((r) => r.startsWith("http")).map((r) => r.toLowerCase().replace(/\/$/, ""));
    }).catch(() => []);
    return blacklistP;
  }

  function normalizeEntry(e, repo, kind, official) {
    if (!e || typeof e !== "object" || !e.name) return null;
    const branch = e.branch || repo.branch;
    const raw = (p) => (p ? Core.rawUrl(repo.owner, repo.repo, branch, p) : null);
    const item = {
      kind,
      key: `${repo.owner}/${repo.repo}:${e.name}`,
      name: String(e.name),
      description: String(e.description || ""),
      authors: Array.isArray(e.authors) ? e.authors.filter((a) => a && a.name) : [{ name: repo.owner, url: `https://github.com/${repo.owner}` }],
      tags: Array.isArray(e.tags) ? e.tags.map(String).slice(0, 6) : [],
      preview: raw(e.preview),
      readme: raw(e.readme),
      owner: repo.owner, repo: repo.repo, branch,
      stars: repo.stars || 0,
      official: !!official,
      url: `https://github.com/${repo.owner}/${repo.repo}`,
    };
    if (kind === "theme") {
      if (!e.usercss && !e.schemes) return null;
      item.usercss = e.usercss || null;
      item.schemes = e.schemes || null;
      item.include = Array.isArray(e.include) ? e.include : [];
    } else {
      if (!e.main) return null;
      item.main = e.main;
    }
    return item;
  }

  // ------------------------------------------------------------------ UI primitives
  function initials(name) { return name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase() || "?"; }
  function placeholder(name) {
    let hue = 140;
    for (const ch of String(name)) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
    const ph = h("div", { class: "ph", "aria-hidden": "true" }, h("i", { class: "ph-side" }), h("i", { class: "ph-main" }), h("i", { class: "ph-bar" }), h("b", {}, initials(String(name))));
    ph.style.setProperty("--h", String(hue));
    return ph;
  }
  function mediaEl(item, onClick, cls) {
    const media = h("div", { class: cls || "card-media", onclick: onClick }, placeholder(item.name || item.title || "?"));
    if (item.preview) {
      const img = h("img", { loading: "lazy", alt: "", referrerpolicy: "no-referrer" });
      img.addEventListener("load", () => { img.classList.add("loaded"); media.querySelector(".ph")?.remove(); });
      img.addEventListener("error", () => img.remove());
      img.src = item.preview;
      media.prepend(img);
    }
    return media;
  }
  function authorLine(item) {
    const a = item.authors && item.authors[0];
    return h("div", { class: "card-meta" },
      a ? h("span", {}, "by ", a.name) : null,
      item.stars ? h("span", {}, "★ ", item.stars) : null);
  }
  const empty = (title, text) => h("div", { class: "empty" }, h("strong", {}, title), h("div", { class: "muted small" }, text || ""));
  function openDrawer(...content) { $("#drawer-content").replaceChildren(...content.filter(Boolean)); $("#drawer").hidden = false; }
  function closeDrawer() { $("#drawer").hidden = true; }
  $("#drawer-close").onclick = closeDrawer;
  $("#drawer").addEventListener("mousedown", (e) => { if (e.target.id === "drawer") closeDrawer(); });

  function filterItems(list, q) {
    q = String(q || "").trim().toLowerCase();
    if (!q) return list;
    return list.filter((i) => [i.name, i.title, i.description, ...(i.authors || []).map((a) => a.name)].join(" ").toLowerCase().includes(q));
  }

  // ------------------------------------------------------------------ THEMES
  const themeList = { official: [], community: [], page: 0, total: 0, loading: false };

  async function updateThemePreview(themeId, colorScheme, colorOverrides) {
    const iframe = document.getElementById('theme-preview');
    const placeholder = document.getElementById('preview-placeholder');
    
    if (!iframe.contentWindow) {
      iframe.style.display = 'block';
      placeholder.style.display = 'none';
      await new Promise(resolve => iframe.onload = resolve);
    }
    
    try {
      await api.runtime.sendMessage({ type: 'applyLayoutMode', themeId, colorScheme, colorOverrides });
      await api.runtime.sendMessage({ type: 'ensureCssMap' });
    } catch (err) {
      console.error('Theme preview failed:', err);
    }
  }

  function renderBuiltinPresets() {
    // Built-in presets are now rendered as static HTML buttons in the theme-presets section
    // This function intentionally left empty to avoid duplication
    $("#builtin-themes").replaceChildren();
  }

  function renderCurrentTheme() {
    const box = $("#current-theme");
    if (!S.theme) {
      box.replaceChildren(h("div", { class: "now" },
        h("div", { class: "now-art" }, placeholder("Stock")),
        h("div", {}, h("div", { class: "muted small" }, "Active Theme"), h("h2", {}, "Stock Spotify"), h("div", { class: "muted small" }, "Pick a built-in preset or Marketplace theme below."))));
      document.querySelectorAll('.theme-preset').forEach(b => b.classList.remove('active'));
      return;
    }
    const t = S.theme;
    const names = Object.keys(t.schemes || {});
    
    // Sync static theme preset buttons
    const themeId = t.id?.replace('builtin:', '') || '';
    document.querySelectorAll('.theme-preset').forEach(b => b.classList.toggle('active', b.dataset.themeId === themeId));
    
    box.replaceChildren(h("div", { class: "now" },
      h("div", { class: "now-art" }, t.preview ? h("img", { src: t.preview, alt: "" }) : placeholder(t.name)),
      h("div", {},
        h("div", { class: "state live" }, S.enabled ? "Applied live" : "Engine off"),
        h("h2", {}, t.name),
      names.length > 1 ? h("div", { class: "scheme-chips" }, ...names.slice(0, 8).map((n) => h("button", {
        class: "chip" + ((S.scheme || names[0]) === n ? " on" : ""),
        onclick: async () => { S.scheme = n; S.colorOverrides = {}; await save(); renderCurrentTheme(); renderColors(); await updateThemePreview(S.theme?.id || '', n, S.colorOverrides || {}); },
      }, n))) : null),
      h("div", { class: "now-actions" },
        h("button", { class: "btn ghost small", onclick: () => switchView("colors") }, "Edit Colors"),
        h("button", { class: "btn link small", onclick: async () => { S.theme = null; S.scheme = null; S.colorOverrides = {}; await save(); renderThemes(); renderColors(); await updateThemePreview('', 'auto', {}); } }, "Remove"))));
  }

  async function installTheme(item) {
    const raw = (p) => Core.rawUrl(item.owner, item.repo, item.branch, p);
    const [cssRaw, ini] = await Promise.all([
      item.usercss ? ghFetch(raw(item.usercss), "text") : "",
      item.schemes ? ghFetch(raw(item.schemes), "text").catch(() => "") : "",
    ]);
    const dir = item.usercss && item.usercss.includes("/") ? item.usercss.slice(0, item.usercss.lastIndexOf("/")) : "";
    const base = Core.cdnBase(item.owner, item.repo, item.branch, dir);
    const schemes = Core.parseColorIni(ini);
    S.theme = { id: item.key, name: item.name, css: Core.absolutizeCSS(cssRaw, base), schemes, scripts: [], preview: item.preview, url: item.url, authors: item.authors, installedAt: Date.now() };
    S.scheme = Object.keys(schemes)[0] || null;
    S.colorOverrides = {};
    await save();
    renderThemes(); renderColors();
    await updateThemePreview(S.theme.id, S.scheme || 'auto', S.colorOverrides || {});
    toast(`${item.name} applied`);
  }

  function themeCard(item) {
    const applied = S.theme && S.theme.id === item.key;
    const btn = h("button", { class: "btn " + (applied ? "ghost" : "primary") + " small" }, applied ? "Remove" : "Apply");
    btn.onclick = () => applied
      ? (S.theme = null, S.scheme = null, save().then(async () => { renderThemes(); renderColors(); await updateThemePreview('', 'auto', {}); }))
      : busy(btn, "Loading", () => installTheme(item).catch((e) => toast(`Could not install ${item.name}: ${e.message}`, true)));
    return h("div", { class: "card" + (applied ? " applied" : "") },
      mediaEl(item, () => {}),
      h("div", { class: "card-body" },
        h("div", { class: "card-title" }, h("span", {}, item.name), applied ? h("span", { class: "state live" }, "Applied") : null),
        authorLine(item),
        item.description ? h("div", { class: "card-desc" }, item.description) : null,
        h("div", { class: "card-actions" }, btn)));
  }

  function renderThemes() {
    renderBuiltinPresets();
    renderCurrentTheme();
    const q = $("#theme-search").value;
    const off = filterItems(themeList.official, q);
    const com = filterItems(themeList.community, q);
    if (themeList.official.length) $("#official-themes").replaceChildren(...(off.length ? off.map(themeCard) : [empty("No matching official themes")]));
    if (themeList.community.length || themeList.page) $("#community-themes").replaceChildren(...(com.length ? com.map(themeCard) : [empty("No matching community themes")]));
    $("#official-count").textContent = themeList.official.length ? `${themeList.official.length} available` : "";
    $("#community-count").textContent = themeList.community.length ? `${themeList.community.length} loaded` : "";
    $("#more-themes").hidden = !themeList.page || themeList.page * 30 >= themeList.total;
  }

  async function loadOfficialThemes() {
    try {
      const list = await cached("official-themes", () => ghFetch(Core.rawUrl(OFFICIAL.owner, OFFICIAL.repo, OFFICIAL.branch, "manifest.json")));
      themeList.official = list.map((e) => normalizeEntry(e, OFFICIAL, "theme", true)).filter(Boolean);
      renderThemes();
    } catch (e) { $("#official-themes").replaceChildren(h("div", { class: "error-box" }, `Could not load official themes: ${e.message}`)); }
  }

  async function loadCommunityThemes() {
    if (themeList.loading) return;
    themeList.loading = true;
    try {
      const page = themeList.page + 1;
      const res = await cached(`com-themes:${page}`, () => ghFetch(`https://api.github.com/search/repositories?q=${encodeURIComponent("topic:spicetify-themes")}&sort=stars&order=desc&per_page=30&page=${page}`));
      const bl = await blacklist();
      const repos = (res.items || []).filter((r) => !r.archived && !bl.includes(r.html_url.toLowerCase()));
      const entries = await pool(repos, 6, async (r) => {
        const repo = { owner: r.owner.login, repo: r.name, branch: r.default_branch, stars: r.stargazers_count };
        const m = await ghFetch(Core.rawUrl(repo.owner, repo.repo, repo.branch, "manifest.json"));
        return [].concat(m).map((e) => normalizeEntry(e, repo, "theme", false)).filter(Boolean);
      });
      themeList.page = page;
      themeList.total = res.total_count || 0;
      const seen = new Set(themeList.community.map((x) => x.key));
      themeList.community.push(...entries.flat().filter(Boolean).filter((x) => !seen.has(x.key)));
      renderThemes();
    } catch (e) {
      if (!themeList.page) $("#community-themes").replaceChildren(h("div", { class: "error-box" }, `Could not load community themes: ${e.message}`));
    } finally { themeList.loading = false; }
  }

  $("#import-color-ini").onclick = () => {
    const ta = h("textarea", { class: "input mono", placeholder: "[Custom]\nmain = 000000\ncard = 121212\nbutton = 1ed760\ntext = ffffff" });
    const applyBtn = h("button", { class: "btn primary" }, "Apply color.ini");
    applyBtn.onclick = async () => {
      const schemes = Core.parseColorIni(ta.value);
      const keys = Object.keys(schemes);
      if (!keys.length) return toast("No valid hex colors found in color.ini", true);
      S.theme = { id: "custom_ini", name: "Imported color.ini", builtIn: true, css: "", schemes, scripts: [], installedAt: Date.now() };
      S.scheme = keys[0];
      S.colorOverrides = {};
      await save();
      renderThemes(); renderColors(); closeDrawer();
      await updateThemePreview(S.theme.id, S.scheme, S.colorOverrides || {});
      toast("Imported color.ini applied");
    };
    openDrawer(h("h2", {}, "Import Spicetify color.ini"), h("div", { class: "field" }, h("label", {}, "Paste color.ini"), ta), applyBtn);
  };
  $("#theme-search").addEventListener("input", debounce(renderThemes, 120));
  $("#more-themes").onclick = (e) => busy(e.currentTarget, "Loading", loadCommunityThemes);

  function setupThemeSelection() {
    document.querySelectorAll('.theme-preset').forEach(btn => {
      btn.addEventListener('click', () => {
        const themeId = btn.dataset.themeId;
        selectTheme(themeId);
      });
    });

    document.getElementById('color-scheme').addEventListener('change', (e) => {
      selectColorScheme(e.target.value);
    });
  }

  async function selectTheme(themeId) {
    document.querySelectorAll('.theme-preset').forEach(b => b.classList.remove('active'));
    document.querySelector(`[data-theme-id="${themeId}"]`)?.classList.add('active');

    const preset = Core.BUILTIN_PRESETS.find(p => p.id === themeId);
    if (preset) {
      const schemeName = Object.keys(preset.schemes)[0];
      S.theme = { id: "builtin:" + preset.id, name: preset.name, builtIn: true, css: "", schemes: preset.schemes, scripts: [], installedAt: Date.now() };
      S.scheme = schemeName;
      S.colorOverrides = {};
      await save();
      renderThemes(); renderColors();
      
      // Send to native bridge for persistence and player update
      await api.runtime.sendMessage({ 
        type: 'setTheme', 
        payload: { themeId: S.theme.id, colorScheme: S.scheme, colorOverrides: S.colorOverrides } 
      });
    }
  }

  async function selectColorScheme(scheme) {
    const themeId = document.querySelector('.theme-preset.active')?.dataset.themeId || 'spotshield_classic';
    const preset = Core.BUILTIN_PRESETS.find(p => p.id === themeId);
    if (preset && preset.schemes[scheme]) {
      S.scheme = scheme;
      S.colorOverrides = {};
      await save();
      renderColors(); renderCurrentTheme();
      
      // Send to native bridge for persistence and player update
      await api.runtime.sendMessage({ 
        type: 'setColorScheme', 
        payload: { scheme } 
      });
    }
  }

  // Initialize theme selection on boot
  setupThemeSelection();

  // ------------------------------------------------------------------ COLORS
  function applyMock(palette) {
    const mock = $("#mock");
    for (const [k, v] of Object.entries(palette)) {
      mock.style.setProperty(`--spice-${k}`, "#" + v);
      mock.style.setProperty(`--spice-rgb-${k}`, Core.hexToRgb(v).join(","));
    }
  }

  function renderColors() {
    const names = S.theme ? Object.keys(S.theme.schemes || {}) : [];
    $("#scheme-note").textContent = S.theme ? S.theme.name : "Stock Spotify";
    $("#scheme-list").replaceChildren(...(names.length
      ? names.map((n) => h("button", { class: "chip" + ((S.scheme || names[0]) === n ? " on" : ""), onclick: async () => { S.scheme = n; S.colorOverrides = {}; await save(); renderColors(); renderCurrentTheme(); } }, n))
      : [h("span", { class: "muted small" }, "Editing base color tokens.")]));
    
    // Sync color scheme selector
    const schemeSelect = document.getElementById('color-scheme');
    if (schemeSelect) schemeSelect.value = S.scheme || 'auto';
    
    const palette = Core.resolvePalette(S);
    const base = Core.resolvePalette(Object.assign({}, S, { colorOverrides: {} }));
    $("#palette").replaceChildren(...Core.COLOR_ORDER.map((k) => {
      const row = h("div", { class: "pal" + (S.colorOverrides[k] ? " changed" : "") });
      const picker = h("input", { type: "color", value: "#" + palette[k], "aria-label": k });
      const hex = h("input", { class: "hex", value: "#" + palette[k], maxlength: "7", "aria-label": `${k} hex` });
      const reset = h("button", { class: "icon-btn reset", title: "Reset" }, "↺");
      const setVal = (v) => {
        S.colorOverrides[k] = v;
        picker.value = hex.value = "#" + v;
        row.classList.add("changed");
        applyMock(Core.resolvePalette(S));
        saveSoon();
        updateThemePreview(S.theme?.id || '', S.scheme || 'auto', S.colorOverrides || {});
      };
      picker.addEventListener("input", () => setVal(picker.value.slice(1).toLowerCase()));
      hex.addEventListener("input", () => { const v = Core.normalizeHex(hex.value); if (v) setVal(v); });
      reset.onclick = async () => { delete S.colorOverrides[k]; row.classList.remove("changed"); picker.value = hex.value = "#" + base[k]; applyMock(Core.resolvePalette(S)); await save(); };
      row.append(picker, h("span", { class: "k" }, k), hex, reset);
      return row;
    }));
    applyMock(palette);
  }
  $("#reset-colors").onclick = async () => { S.colorOverrides = {}; await save(); renderColors(); await updateThemePreview(S.theme?.id || '', S.scheme || 'auto', {}); toast("Color tweaks reset"); };

  // ------------------------------------------------------------------ EXTENSIONS (with Explicit Consent & Crash Isolation)
  const extList = { items: [], page: 0, total: 0, loading: false };
  const CURATED_EXTS = [
    { name: "Shuffle+", description: "True Fisher-Yates shuffle on playlists, albums, and queue via Spicetify menu.", main: "Extensions/shuffle+.js", owner: "spicetify", repo: "cli", branch: "main" },
    { name: "Trashbin", description: "Skip songs or artists you mark for skipping during playback.", main: "Extensions/trashbin.js", owner: "spicetify", repo: "cli", branch: "main" },
    { name: "Bookmarks", description: "Save and jump back to playlists, albums, tracks, or exact timestamps.", main: "Extensions/bookmark.js", owner: "spicetify", repo: "cli", branch: "main" },
    { name: "Loopy Loop", description: "Loop custom A-B sections inside any playing track.", main: "Extensions/loopyLoop.js", owner: "spicetify", repo: "cli", branch: "main" },
    { name: "Full App Display", description: "Clean full-screen album art and track display mode.", main: "Extensions/fullAppDisplay.js", owner: "spicetify", repo: "cli", branch: "main" },
    { name: "Popup Lyrics", description: "Synced floating lyrics view overlay.", main: "Extensions/popupLyrics.js", owner: "spicetify", repo: "cli", branch: "main" },
  ];

  function reloadActionToast(msg) {
    toast(msg, false, {
      label: "Reload Player",
      onClick: () => api.runtime.sendMessage({ type: "reloadSpotifyTabs" }),
    });
  }

  function openConsentDrawer(extDraft, onApprove) {
    const scan = Pkg.detectPermissions(extDraft.code || "");
    const permItems = scan.used.length
      ? scan.used.map((p) => h("li", {}, h("strong", {}, (Pkg.PERMISSIONS[p] && Pkg.PERMISSIONS[p].label) || p), h("div", { class: "muted small" }, (Pkg.PERMISSIONS[p] && Pkg.PERMISSIONS[p].detail) || "")))
      : [h("li", {}, "No privileged Spotify APIs detected.")];
    const riskBox = scan.risks.length
      ? h("div", { class: "banner warning" }, h("div", {}, h("strong", {}, "Security Warnings"), h("div", { class: "small" }, scan.risks.join(" "))))
      : null;

    const approveBtn = h("button", { class: "btn primary" }, "Consent & Enable Extension");
    approveBtn.onclick = async () => {
      approveBtn.disabled = true;
      try {
        await onApprove(scan.used);
        closeDrawer();
      } catch (err) {
        approveBtn.disabled = false;
        toast((err && err.message) || "Failed to install extension", true);
      }
    };
    openDrawer(
      h("h2", {}, "Third-Party JavaScript Consent"),
      h("p", { class: "muted small" }, `Review "${extDraft.name}" before running it inside Spotify Web Player. SpotShield blocks raw auth tokens, cookies, and native Android APIs automatically.`),
      h("div", { class: "row-gap wrap", style: { marginBottom: "12px" } }, approveBtn, h("button", { class: "btn ghost", onclick: closeDrawer }, "Cancel")),
      riskBox,
      h("div", { class: "section-head" }, h("h2", {}, "Detected Capabilities")),
      h("ul", { class: "perm-list" }, ...permItems),
      h("pre", {}, String(extDraft.code || "").slice(0, 2500) + (String(extDraft.code || "").length > 2500 ? "\n…" : ""))
    );
  }

  function installedRow(ext) {
    S.safety = S.safety || {};
    const consentedIds = Array.isArray(S.safety.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
    const consented = !!ext.consented || consentedIds.includes(ext.id);
    const crashed = !!ext.lastError;
    
    // Determine risk level from risks array or permissions
    const riskLevel = ext.riskLevel || calculateRiskLevel(ext.risks, ext.permissions);
    const riskClass = "risk-" + riskLevel;
    
    const sw = h("input", { type: "checkbox", class: "switch", checked: !!(ext.enabled && consented) });
    sw.onchange = async () => {
      if (sw.checked && !consented) {
        sw.checked = false;
        openConsentDrawer(ext, async (perms) => {
          ext.consented = true;
          ext.permissions = perms;
          ext.enabled = true;
          S.safety.consentedExtensionIds = Array.isArray(S.safety.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
          if (!S.safety.consentedExtensionIds.includes(ext.id)) S.safety.consentedExtensionIds.push(ext.id);
          await save(); renderExtensions();
          reloadActionToast(`${ext.name} enabled.`);
        });
        return;
      }
      ext.enabled = sw.checked;
      await save(); renderExtensions();
      reloadActionToast(`${ext.name} ${ext.enabled ? "enabled" : "disabled"}.`);
    };

    const statusBadge = crashed
      ? h("span", { class: "state bad" }, "Error")
      : !consented
        ? h("span", { class: "state warn" }, "Needs Consent")
        : ext.enabled
          ? h("span", { class: "state live" }, "Active")
          : h("span", { class: "state" }, "Off");

    const riskBadge = h("span", { class: "risk-badge " + riskClass }, riskLevel);
    const codeLen = String(ext.code || "").length;
    return h("div", { class: "extension-item", "data-ext-id": ext.id, role: "listitem" },
      h("div", { class: "extension-info" },
        h("h4", {}, ext.name || "Extension"),
        h("p", { class: "extension-desc" }, ext.description || "No description"),
        h("span", { class: "extension-version" }, `v${ext.version || "1.0.0"}`),
        riskBadge
      ),
      h("div", { class: "extension-controls" },
        ext.enabled && consented
          ? h("button", { class: "toggle enabled", "aria-pressed": "true", "data-action": "disable" }, "Enabled")
          : h("button", { class: "toggle disabled", "aria-pressed": "false", "data-action": "enable" }, "Disabled"),
        !consented && !ext.enabled
          ? h("button", { class: "consent-btn", "data-action": "consent" }, "Grant Permission")
          : null
      )
    );
  }

  function calculateRiskLevel(risks, permissions) {
    if (!risks || !risks.length) {
      // Check permissions for risk indicators
      const highRiskPerms = ["network", "cookies", "storage", "tabs", "scripting"];
      const hasHighRisk = permissions?.some(p => highRiskPerms.includes(p));
      return hasHighRisk ? "medium" : "low";
    }
    // If there are risks, classify as medium or high
    const highRiskKeywords = ["crypto miner", "encoded blob", "obfuscated", "browser-extension APIs", "runtime internals"];
    const hasHighRisk = risks.some(r => highRiskKeywords.some(k => r.toLowerCase().includes(k.toLowerCase())));
    return hasHighRisk ? "high" : "medium";
  }

  async function installExtensionFromMarket(item) {
    const url = item.rawUrl || Core.rawUrl(item.owner, item.repo, item.branch, item.main);
    const code = await ghFetch(url, "text");
    if (!code || !code.trim()) throw new Error("Downloaded extension file was empty");
    openConsentDrawer({ name: item.name, code }, async (perms) => {
      S.extensions = Array.isArray(S.extensions) ? S.extensions : [];
      S.safety = S.safety || {};
      S.safety.consentedExtensionIds = Array.isArray(S.safety.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
      const existing = S.extensions.find((e) => e.id === item.key);
      const scan = Pkg.detectPermissions(code || "");
      const riskLevel = calculateRiskLevel(scan.risks, scan.used);
      const ext = {
        id: item.key, name: item.name, description: item.description || "", code, enabled: true, consented: true,
        version: "1.0.0", permissions: perms, url: item.url || url,
        source: { owner: item.owner, repo: item.repo, branch: item.branch, path: item.main, url },
        installedAt: Date.now(),
        riskLevel,
        risks: scan.risks,
      };
      if (existing) Object.assign(existing, ext); else S.extensions.push(ext);
      if (!S.safety.consentedExtensionIds.includes(ext.id)) S.safety.consentedExtensionIds.push(ext.id);
      await save(); renderExtensions();
      reloadActionToast(`${item.name} installed.`);
    });
  }

  function extCard(item) {
    const installed = (S.extensions || []).find((e) => e.id === item.key);
    const btn = h("button", { class: "btn " + (installed ? "ghost" : "primary") + " small", disabled: !!installed }, installed ? "Installed" : "Install");
    btn.onclick = () => busy(btn, "Loading", () => installExtensionFromMarket(item).catch((e) => toast(`Could not install ${item.name}: ${e.message}`, true)));
    return h("div", { class: "row" },
      mediaEl(item, () => {}, "row-thumb"),
      h("div", { class: "grow" },
        h("div", { class: "title" }, item.name),
        item.description ? h("div", { class: "desc" }, item.description) : null,
        authorLine(item)),
      h("div", { class: "actions" }, btn));
  }

  function renderExtensions() {
    S.extensions = Array.isArray(S.extensions) ? S.extensions : [];
    const container = $("#installed-exts");
    container.className = "extensions-list";
    container.setAttribute("role", "list");
    container.setAttribute("aria-label", "Installed extensions");
    container.replaceChildren(...(S.extensions.length ? S.extensions.map(installedRow)
      : [empty("No extensions installed", "Install from Marketplace below or add a custom script.")]));
    
    // Attach event listeners for toggle and consent buttons
    container.querySelectorAll('.toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const extItem = e.target.closest('.extension-item');
        const extId = extItem?.dataset.extId;
        const action = e.target.dataset.action;
        if (extId && action) toggleExtension(extId, action);
      });
    });
    
    container.querySelectorAll('.consent-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const extItem = e.target.closest('.extension-item');
        const extId = extItem?.dataset.extId;
        if (extId) requestConsent(extId);
      });
    });
  }

  async function toggleExtension(extId, action) {
    const ext = S.extensions?.find(e => e.id === extId);
    if (!ext) return;
    
    if (action === 'enable') {
      const consentedIds = Array.isArray(S.safety?.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
      if (!consentedIds.includes(extId)) {
        // Show consent drawer
        openConsentDrawer(ext, async (perms) => {
          ext.consented = true;
          ext.permissions = perms;
          ext.enabled = true;
          S.safety.consentedExtensionIds = Array.isArray(S.safety.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
          if (!S.safety.consentedExtensionIds.includes(extId)) S.safety.consentedExtensionIds.push(extId);
          await save(); renderExtensions();
          reloadActionToast(`${ext.name} enabled.`);
        });
        return;
      }
    }
    
    ext.enabled = action === 'enable';
    await save(); renderExtensions();
    reloadActionToast(`${ext.name} ${ext.enabled ? "enabled" : "disabled"}.`);
  }

  async function requestConsent(extId) {
    const ext = S.extensions?.find(e => e.id === extId);
    if (!ext) return;
    
    openConsentDrawer(ext, async (perms) => {
      ext.consented = true;
      ext.permissions = perms;
      ext.enabled = true;
      S.safety.consentedExtensionIds = Array.isArray(S.safety.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
      if (!S.safety.consentedExtensionIds.includes(extId)) S.safety.consentedExtensionIds.push(extId);
      await save(); renderExtensions();
      reloadActionToast(`${ext.name} enabled.`);
    });
  }
    const items = filterItems(extList.items, $("#ext-search").value);
    if (extList.page) $("#market-exts").replaceChildren(...(items.length ? items.map(extCard) : [empty("No matching extensions")]));
    $("#ext-count").textContent = extList.items.length ? `${extList.items.length} loaded` : "";
    $("#more-exts").hidden = !extList.page || extList.page * 30 >= extList.total;
  }

  async function loadCuratedFallbackExts() {
    const extra = await ghFetch(Core.rawUrl("rxri", "spicetify-extensions", "main", "manifest.json")).catch(() => []);
    const rxriItems = [].concat(extra || [])
      .map((e) => normalizeEntry(e, { owner: "rxri", repo: "spicetify-extensions", branch: "main", stars: 0 }, "extension", false))
      .filter((x) => x && !/adblock/i.test(x.name));
    const coreItems = CURATED_EXTS.map((c) => normalizeEntry(c, { owner: c.owner, repo: c.repo, branch: c.branch, stars: 0 }, "extension", true)).filter(Boolean);
    return coreItems.concat(rxriItems);
  }

  async function loadExtensions() {
    if (extList.loading) return;
    extList.loading = true;
    try {
      const page = extList.page + 1;
      const res = await cached(`mkt-ext:${page}`, () => ghFetch(`https://api.github.com/search/repositories?q=${encodeURIComponent("topic:spicetify-extensions")}&sort=stars&order=desc&per_page=30&page=${page}`));
      const bl = await blacklist();
      const repos = (res.items || []).filter((r) => !r.archived && !bl.includes(r.html_url.toLowerCase()));
      const entries = await pool(repos, 6, async (r) => {
        const repo = { owner: r.owner.login, repo: r.name, branch: r.default_branch, stars: r.stargazers_count };
        const m = await ghFetch(Core.rawUrl(repo.owner, repo.repo, repo.branch, "manifest.json"));
        return [].concat(m).map((e) => normalizeEntry(e, repo, "extension", false)).filter(Boolean);
      });
      extList.page = page;
      extList.total = res.total_count || 0;
      const seen = new Set(extList.items.map((x) => x.key));
      extList.items.push(...entries.flat().filter(Boolean).filter((x) => !seen.has(x.key)));
      renderExtensions();
    } catch (e) {
      if (!extList.page) {
        const fallback = await loadCuratedFallbackExts().catch(() => []);
        if (fallback.length) {
          extList.page = 1;
          extList.total = fallback.length;
          extList.items = fallback;
          renderExtensions();
          toast("GitHub search limited — showing curated Spicetify extensions");
        } else {
          $("#market-exts").replaceChildren(h("div", { class: "error-box" }, `Could not load extensions: ${e.message}`));
        }
      } else {
        toast(e.message, true);
      }
    } finally { extList.loading = false; }
  }

  $("#ext-search").addEventListener("input", debounce(renderExtensions, 120));
  $("#more-exts").onclick = (e) => busy(e.currentTarget, "Loading", loadExtensions);
  $("#update-exts").onclick = async () => {
    let n = 0;
    for (const ext of (S.extensions || [])) {
      if (!ext.source) continue;
      try {
        const url = ext.source.url || Core.rawUrl(ext.source.owner, ext.source.repo, ext.source.branch, ext.source.path);
        const code = await ghFetch(url, "text");
        if (code !== ext.code) { ext.code = code; ext.updatedAt = Date.now(); n++; }
      } catch {}
    }
    if (n) await save();
    toast(n ? `Updated ${n} extension(s)` : "All extensions up to date");
    renderExtensions();
  };
  $("#add-ext").onclick = () => {
    const nameIn = h("input", { class: "input", placeholder: "Extension Name", style: { width: "100%" } });
    const urlIn = h("input", { class: "input mono", placeholder: "https://raw.githubusercontent.com/…/ext.js", style: { width: "100%" } });
    const codeIn = h("textarea", { class: "input mono", placeholder: "// Or paste extension JS here" });
    const nextBtn = h("button", { class: "btn primary" }, "Review & Consent");
    nextBtn.onclick = () => busy(nextBtn, "Loading", async () => {
      try {
        let code = codeIn.value.trim(), source = null;
        const u = rawFromGithubUrl(urlIn.value.trim());
        if (!code && u) {
          if (!/^https:\/\//.test(u)) throw new Error("URL must use https://");
          code = await ghFetch(u, "text");
          source = { url: u };
        }
        if (!code) throw new Error("Provide an https:// script URL or paste JavaScript");
        const nm = nameIn.value.trim() || "Custom Extension";
        openConsentDrawer({ name: nm, code }, async (perms) => {
          S.extensions = Array.isArray(S.extensions) ? S.extensions : [];
          S.safety = S.safety || {};
          S.safety.consentedExtensionIds = Array.isArray(S.safety.consentedExtensionIds) ? S.safety.consentedExtensionIds : [];
          const scan = Pkg.detectPermissions(code);
          const riskLevel = calculateRiskLevel(scan.risks, scan.used);
          const id = Core.uid("ext");
          S.extensions.push({ id, name: nm, code, enabled: true, consented: true, version: "1.0.0", permissions: perms, source, installedAt: Date.now(), riskLevel, risks: scan.risks });
          S.safety.consentedExtensionIds.push(id);
          await save(); renderExtensions();
          reloadActionToast(`${nm} added.`);
        });
      } catch (e) { toast(e.message, true); }
    });
    openDrawer(h("h2", {}, "Add Extension"), h("div", { class: "field" }, h("label", {}, "Name"), nameIn), h("div", { class: "field" }, h("label", {}, "HTTPS Script URL"), urlIn), h("div", { class: "field" }, h("label", {}, "Or Code"), codeIn), nextBtn);
  };

  // ------------------------------------------------------------------ SNIPPETS & CUSTOM CSS
  let marketSnippets = [];
  
  async function loadSnippetsEditor() {
    const response = await api.runtime.sendMessage({ type: 'getSnippets', payload: {} });
    document.getElementById('snippets-editor').value = response.snippets || '';
  }
  
  async function loadCustomCSSEditor() {
    const response = await api.runtime.sendMessage({ type: 'getCustomCSS', payload: {} });
    document.getElementById('custom-css-editor').value = response.customCSS || '';
  }
  
  async function saveSnippets() {
    const content = document.getElementById('snippets-editor').value;
    await api.runtime.sendMessage({ type: 'setSnippets', payload: { snippets: content } });
    await api.runtime.sendMessage({ type: 'applySnippets', payload: { snippets: content } });
    toast('Snippets saved and applied');
  }
  
  async function saveCustomCSS() {
    const content = document.getElementById('custom-css-editor').value;
    await api.runtime.sendMessage({ type: 'setCustomCSS', payload: { customCSS: content } });
    await api.runtime.sendMessage({ type: 'applyCustomCSS', payload: { customCSS: content } });
    toast('Custom CSS saved and applied');
  }
  
  async function loadSettings() {
    const response = await api.runtime.sendMessage({ type: 'getSettings', payload: {} });
    const s = response.settings;
    document.getElementById('user-agent-mode').value = s.userAgentMode || 'mobile';
    document.getElementById('safe-mode-toggle').ariaChecked = s.safeMode || false;
    document.getElementById('safe-mode-toggle').textContent = s.safeMode ? 'On' : 'Off';
    document.getElementById('hide-banners-toggle').ariaChecked = s.hideUpgradeBanners || false;
    document.getElementById('hide-banners-toggle').textContent = s.hideUpgradeBanners ? 'On' : 'Off';
  }
  
  function setupSettingsListeners() {
    document.getElementById('user-agent-mode').addEventListener('change', (e) => {
      api.runtime.sendMessage({ type: 'setUserAgentMode', payload: { mode: e.target.value } });
    });
    
    document.getElementById('safe-mode-toggle').addEventListener('click', (e) => {
      const enabled = e.target.ariaChecked === 'false';
      e.target.ariaChecked = enabled;
      e.target.textContent = enabled ? 'On' : 'Off';
      api.runtime.sendMessage({ type: 'setSafeMode', payload: { enabled } });
    });
    
    document.getElementById('hide-banners-toggle').addEventListener('click', (e) => {
      const enabled = e.target.ariaChecked === 'false';
      e.target.ariaChecked = enabled;
      e.target.textContent = enabled ? 'On' : 'Off';
      api.runtime.sendMessage({ type: 'setHideUpgradeBanners', payload: { enabled } });
    });
    
    document.getElementById('export-backup').addEventListener('click', async () => {
      const response = await api.runtime.sendMessage({ type: 'exportBackup', payload: {} });
      downloadJSON(response.backup, 'spotshield-backup.json');
    });
    
    document.getElementById('import-backup').addEventListener('click', () => {
      document.getElementById('backup-file-input').click();
    });
    
    document.getElementById('backup-file-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      try {
        const backup = JSON.parse(text);
        await api.runtime.sendMessage({ type: 'importBackup', payload: { backup } });
        toast('Backup imported successfully');
        await loadSettings();
      } catch (err) {
        toast('Invalid backup file: ' + err.message, 'error');
      }
    });
    
    document.getElementById('reset-defaults').addEventListener('click', async () => {
      if (!confirm('Reset all settings to defaults? This clears theme, colors, snippets, CSS, and playback prefs. Extensions will be kept.')) return;
      await api.runtime.sendMessage({ type: 'resetDefaults', payload: {} });
      toast('Defaults restored');
      await loadSettings();
      // Refresh other panels
      loadSnippetsEditor();
      loadCustomCSSEditor();
    });
  }
  
  function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  
  function setupPanelSwitching() {
    $$('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        if (view === 'snippets') loadSnippetsEditor();
        if (view === 'css') loadCustomCSSEditor();
      });
    });
  }
  
  function renderSnippets() {
    $("#my-snippets").replaceChildren(...(S.snippets.length ? S.snippets.map((sn) => {
      const sw = h("input", { type: "checkbox", class: "switch", checked: sn.enabled });
      sw.onchange = async () => { sn.enabled = sw.checked; await save(); };
      return h("div", { class: "row" },
        h("div", { class: "grow" }, h("div", { class: "title" }, sn.title), h("div", { class: "sub" }, `${sn.code.length} bytes`)),
        h("div", { class: "actions" }, h("button", { class: "btn link small", onclick: async () => { S.snippets = S.snippets.filter((x) => x !== sn); await save(); renderSnippets(); } }, "Remove"), sw));
    }) : [empty("No snippets active", "Add one below or create your own.")]));

    const items = filterItems(marketSnippets.map((s) => Object.assign({ name: s.title }, s)), $("#snippet-search").value);
    if (marketSnippets.length) {
      $("#market-snippets").replaceChildren(...items.map((sn) => {
        const mine = S.snippets.find((x) => x.source === "market:" + sn.title);
        const btn = h("button", { class: "btn " + (mine ? "ghost" : "primary") + " small" }, mine ? "Remove" : "Add");
        btn.onclick = async () => {
          if (mine) S.snippets = S.snippets.filter((x) => x !== mine);
          else S.snippets.push({ id: Core.uid("snip"), title: sn.title, code: sn.code, enabled: true, source: "market:" + sn.title });
          await save(); renderSnippets();
        };
        return h("div", { class: "card" + (mine ? " applied" : "") }, mediaEl(sn, () => {}), h("div", { class: "card-body" }, h("div", { class: "card-title" }, h("span", {}, sn.title)), sn.description ? h("div", { class: "card-desc" }, sn.description) : null, h("div", { class: "card-actions" }, btn)));
      }));
      $("#snippet-count").textContent = `${marketSnippets.length} from Spicetify Marketplace`;
    }
  }
  async function loadSnippets() {
    try {
      const list = await cached("snippets", () => ghFetch(SNIPPETS_URL));
      marketSnippets = list.filter((s) => s && s.title && s.code).map((s) => Object.assign({}, s, {
        preview: s.preview ? Core.rawUrl(MARKET.owner, MARKET.repo, MARKET.branch, s.preview) : null,
      }));
      renderSnippets();
    } catch (e) { $("#market-snippets").replaceChildren(h("div", { class: "error-box" }, `Could not load snippets: ${e.message}`)); }
  }
  $("#snippet-search").addEventListener("input", debounce(renderSnippets, 120));
  $("#add-snippet").onclick = () => {
    const t = h("input", { class: "input", placeholder: "Snippet title", style: { width: "100%" } });
    const c = h("textarea", { class: "input mono", placeholder: "/* CSS */" });
    const b = h("button", { class: "btn primary" }, "Save Snippet");
    b.onclick = async () => { S.snippets.push({ id: Core.uid("snip"), title: t.value.trim() || "Custom Snippet", code: c.value, enabled: true, source: "custom" }); await save(); renderSnippets(); closeDrawer(); };
    openDrawer(h("h2", {}, "New CSS Snippet"), h("div", { class: "field" }, h("label", {}, "Title"), t), h("div", { class: "field" }, h("label", {}, "CSS"), c), b);
  };

  // Snippets editor save button
  $("#save-snippets")?.addEventListener("click", saveSnippets);
  
  // Custom CSS editor save button
  $("#save-custom-css")?.addEventListener("click", saveCustomCSS);
  
  // Custom CSS editor (legacy) - keep for backward compatibility
  const cssBox = $("#custom-css");
  function cssChrome() {
    const lines = (cssBox.value.match(/\n/g) || []).length + 1;
    $("#css-gutter").textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
    $("#css-meta").textContent = `${lines} lines`;
  }
  const cssSave = debounce(async () => { S.customCSS = cssBox.value; await save(); $("#css-status").textContent = "Saved live"; }, 300);
  cssBox.addEventListener("input", () => { $("#css-status").textContent = "Saving…"; cssChrome(); cssSave(); });
  
  // New custom CSS editor
  const newCssBox = $("#custom-css-editor");
  function newCssChrome() {
    const lines = (newCssBox.value.match(/\n/g) || []).length + 1;
    $("#css-gutter").textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
    $("#css-meta").textContent = `${lines} lines`;
  }
  const newCssSave = debounce(async () => { 
    S.customCSS = newCssBox.value; 
    await save(); 
    await api.runtime.sendMessage({ type: 'setCustomCSS', payload: { customCSS: newCssBox.value } });
    await api.runtime.sendMessage({ type: 'applyCustomCSS', payload: { customCSS: newCssBox.value } });
    $("#css-status").textContent = "Saved live"; 
  }, 300);
  newCssBox.addEventListener("input", () => { $("#css-status").textContent = "Saving…"; newCssChrome(); newCssSave(); });

  // ------------------------------------------------------------------ SETTINGS & DIAGNOSTICS
  function renderSettings() {
    $$("[data-opt]").forEach((i) => { i.checked = !!S.options[i.dataset.opt]; });
    $$("[data-pb]").forEach((i) => { i.checked = !!(S.playback && S.playback[i.dataset.pb]); });
    const uaSel = $("#ua-mode");
    if (uaSel) uaSel.value = (S.playback && S.playback.userAgentMode) || "mobile_view";
    $("#safe-mode-switch").checked = !!(S.safety && S.safety.safeMode);
    $("#safe-mode-banner").hidden = !(S.safety && S.safety.safeMode);
    $("#gh-token").value = S.options.githubToken || "";
    $("#master").checked = S.enabled;
    $("#master-label").textContent = S.enabled ? "on" : "off";
    $("#master-sub").textContent = S.safety && S.safety.safeMode ? "Bypassed (Safe Mode)" : S.enabled ? "Themes & extensions active" : "Engine paused";
    if (document.activeElement !== cssBox) { cssBox.value = S.customCSS || ""; cssChrome(); }
  }

  $$("[data-opt]").forEach((i) => i.addEventListener("change", async () => { S.options[i.dataset.opt] = i.checked; await save(); toast("Saved"); }));
  $$("[data-pb]").forEach((i) => i.addEventListener("change", async () => { S.playback[i.dataset.pb] = i.checked; await save(); toast("Playback preference saved"); }));
  $("#ua-mode")?.addEventListener("change", async (e) => {
    S.playback.userAgentMode = e.target.value;
    await save();
    await api.runtime.sendMessage({ type: "applyLayoutMode" }).catch(() => {});
    toast("Layout mode applied cleanly");
  });
  $("#safe-mode-switch").addEventListener("change", async (e) => {
    S.safety.safeMode = e.target.checked;
    await save(); renderSettings();
    toast(S.safety.safeMode ? "Safe Mode enabled. Reload Player to bypass extensions." : "Safe Mode disabled. Reload Player to restore.");
  });
  $("#exit-safe-mode").onclick = async () => { S.safety.safeMode = false; await save(); renderSettings(); };
  $("#gh-token").addEventListener("change", async (e) => { S.options.githubToken = e.target.value.trim(); await save(); toast("GitHub token saved"); });
  $("#master").addEventListener("change", async (e) => { S.enabled = e.target.checked; await save(); renderSettings(); });
  $("#back-to-player").onclick = () => api.runtime.sendMessage({ type: "closeDashboard" });
  $("#reload-tabs").onclick = () => api.runtime.sendMessage({ type: "reloadSpotifyTabs" });
  $("#open-battery-settings").onclick = () => api.runtime.sendMessage({ type: "openBatterySettings" });
  $("#open-login")?.addEventListener("click", () => api.runtime.sendMessage({ type: "openLogin" }));
  $("#open-liked-songs")?.addEventListener("click", () => api.runtime.sendMessage({ type: "openLikedSongs" }));
  $("#clear-cookies")?.addEventListener("click", () => api.runtime.sendMessage({ type: "clearCookies" }));
  $("#clear-cache").onclick = async () => {
    Object.keys(localStorage).filter((k) => k.startsWith("spotshield-cache:")).forEach((k) => localStorage.removeItem(k));
    await api.runtime.sendMessage({ type: "ensureCssMap", force: true });
    toast("Class map & caches refreshed");
  };

  async function refreshPlaybackAudit() {
    const box = $("#playback-audit-box");
    if (!box) return;
    try {
      const a = await api.runtime.sendMessage({ type: "getPlaybackAudit" });
      if (!a || typeof a !== "object") { box.textContent = "Playback telemetry unavailable"; return; }
      const caps = a.capabilities || {};
      const lines = [
        `Session active: ${!!a.hasSession} | Shuffle: ${a.shuffleEnabled ? "ON" : "OFF"}${a.smartShuffleEnabled ? " (Smart)" : ""} | Repeat: ${["OFF", "ALL", "ONE"][a.repeatMode] || "OFF"}`,
        `Order verification: ${a.orderPattern || "INSUFFICIENT_DATA"} (${(a.observedTracks || []).length} observed tracks)`,
        `Capabilities -> Shuffle: ${caps.shuffleControl || "UNKNOWN"} | Sequential: ${caps.sequentialPlayback || "UNKNOWN"} | Repeat: ${caps.repeatControl || "UNKNOWN"}`,
        `Queue -> Read: ${a.queueReadStatus || "UNKNOWN"} | Add: ${a.queueAddStatus || "UNKNOWN"} | Reorder: ${a.queueReorderStatus || "PREMIUM_RESTRICTED"}${a.queueRestrictionReason ? ` (${a.queueRestrictionReason})` : ""}`,
      ];
      if (a.lastControlResult) {
        lines.push(`Last control check: ok=${a.lastControlResult.ok}, status=${a.lastControlResult.status}${a.lastControlResult.reason ? ` (${a.lastControlResult.reason})` : ""}`);
      }
      if (Array.isArray(a.queue) && a.queue.length) {
        lines.push("Next in real Spotify queue: " + a.queue.slice(0, 5).map((q) => q.title).join(" -> "));
      }
      box.textContent = lines.join("\n");
    } catch {
      box.textContent = "Playback telemetry unavailable";
    }
  }

  async function sendPlaybackCmd(cmd) {
    await api.runtime.sendMessage({ type: "playerCommand", cmd }).catch(() => {});
    setTimeout(refreshPlaybackAudit, 650);
  }
  $("#refresh-playback-audit")?.addEventListener("click", () => sendPlaybackCmd("cmd-refresh-playback"));
  $("#audit-shuffle-off")?.addEventListener("click", () => sendPlaybackCmd("cmd-shuffle-off"));
  $("#audit-shuffle-on")?.addEventListener("click", () => sendPlaybackCmd("cmd-shuffle-on"));
  $("#audit-repeat-0")?.addEventListener("click", () => sendPlaybackCmd("cmd-repeat-0"));
  $("#audit-repeat-1")?.addEventListener("click", () => sendPlaybackCmd("cmd-repeat-1"));
  $("#audit-repeat-2")?.addEventListener("click", () => sendPlaybackCmd("cmd-repeat-2"));

  async function refreshDiagnostics() {
    const r = await api.runtime.sendMessage({ type: "getDiagnostics" }).catch(() => ({ text: "Diagnostics unavailable" }));
    $("#diagnostics-box").textContent = r.text || JSON.stringify(r, null, 2);
  }
  $("#refresh-diagnostics").onclick = refreshDiagnostics;
  $("#copy-diagnostics").onclick = async () => {
    const txt = $("#diagnostics-box").textContent;
    try { await navigator.clipboard.writeText(txt); toast("Diagnostics copied"); } catch { toast("Select and copy text from diagnostics box"); }
  };

  $("#export").onclick = async () => {
    const copy = Core.clone(S);
    copy.options.githubToken = "";
    const json = JSON.stringify({ spotshieldBackup: 3, exportedAt: new Date().toISOString(), state: copy }, null, 2);
    const r = await api.runtime.sendMessage({ type: "saveFile", name: `spotshield-backup-${new Date().toISOString().slice(0, 10)}.json`, content: json });
    toast(r && r.ok ? "Backup saved to Downloads" : "Could not save backup", !(r && r.ok));
  };
  $("#import").onclick = () => $("#import-file").click();
  $("#import-file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || !j.state) throw new Error("Invalid SpotShield backup");
      const keepTok = S.options.githubToken;
      S = Core.normalizeState(j.state);
      S.options.githubToken = S.options.githubToken || keepTok;
      // Imported third-party scripts require fresh consent unless already consented locally.
      S.extensions.forEach((ext) => { if (!S.safety.consentedExtensionIds.includes(ext.id)) ext.consented = false; });
      await save(); renderAll(); toast("Backup imported (review any unconsented extensions)");
    } catch (err) { toast(err.message, true); }
    e.target.value = "";
  };
  $("#reset-all").onclick = async () => {
    if (!confirm("Reset all themes, extensions, snippets, and SpotShield settings to defaults?")) return;
    S = Core.normalizeState(null);
    await save(); renderAll(); toast("SpotShield reset to defaults");
  };

  // ------------------------------------------------------------------ Navigation & Boot
  const loaded = {};
  function switchView(name) {
    name = String(name || "themes").split(":")[0];
    if (!$(`.view[data-view="${name}"]`)) name = "themes";
    $$(".nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    $$(".view").forEach((v) => v.classList.toggle("active", v.dataset.view === name));
    if (name === "themes" && !loaded.themes) { loaded.themes = 1; loadOfficialThemes(); loadCommunityThemes(); }
    if (name === "extensions" && !loaded.ext) { loaded.ext = 1; loadExtensions(); }
    if (name === "snippets") { loadSnippetsEditor(); }
    if (name === "css") { loadCustomCSSEditor(); }
    if (name === "settings") { refreshDiagnostics(); refreshPlaybackAudit(); loadSettings(); }
    for (const fn of viewHooks[name] || []) { try { fn(); } catch {} }
  }
  $$(".nav button").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));

  function renderAll() {
    renderSettings(); renderThemes(); renderColors(); renderExtensions(); renderSnippets();
    for (const fn of renderers) { try { fn(); } catch {} }
  }

  globalThis.__spectraDash = {
    get S() { return S; }, api, Core, hooks, IS_APP: true, IS_ANDROID: true,
    h, $, $$, toast, busy, save, saveSoon, debounce, cached, ghFetch,
    openDrawer, closeDrawer, placeholder, mediaEl, empty, filterItems,
    switchView, renderAll, renderThemes, renderColors, renderExtensions, renderSnippets,
    onView(name, fn) { (viewHooks[name] = viewHooks[name] || []).push(fn); },
    onRender(fn) { renderers.push(fn); },
  };

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.state) return;
    const json = JSON.stringify(changes.state.newValue);
    if (json === lastWritten) return;
    S = Core.normalizeState(changes.state.newValue);
    renderAll();
  });

  (async function boot() {
    const { state } = await api.storage.local.get(["state"]);
    S = Core.normalizeState(state);
    renderAll();
    setupSettingsListeners();
    setupPanelSwitching();
    const info = await api.runtime.sendMessage({ type: "appInfo" }).catch(() => null);
    if (info && info.version) $("#brand-ver").textContent = "v" + info.version;
    const requested = (location.hash || "").slice(1);
    switchView(requested && $(`.view[data-view="${requested}"]`) ? requested : "themes");
  })();
})();
