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
  let playbackTimer = null;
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
    if (S.options.githubToken && url.startsWith("https://api.github.com/")) headers.Authorization = `Bearer ${S.options.githubToken}`;
    const res = await fetch(url, { headers, cache: "no-cache" });
    if ((res.status === 403 || res.status === 429) && url.includes("api.github.com")) {
      throw new Error("GitHub API rate limit reached. Add an optional GitHub token in Settings to raise it.");
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return as === "json" ? res.json() : res.text();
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
    const raw = (p) => (p ? Core.rawUrl(repo.owner, repo.repo, repo.branch, p) : null);
    const item = {
      kind,
      key: `${repo.owner}/${repo.repo}:${e.name}`,
      name: String(e.name),
      description: String(e.description || ""),
      authors: Array.isArray(e.authors) ? e.authors.filter((a) => a && a.name) : [{ name: repo.owner, url: `https://github.com/${repo.owner}` }],
      tags: Array.isArray(e.tags) ? e.tags.map(String).slice(0, 6) : [],
      preview: raw(e.preview),
      readme: raw(e.readme),
      owner: repo.owner, repo: repo.repo, branch: repo.branch,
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

  // ------------------------------------------------------------------ PLAYBACK & ADS
  let latestPlayback = null;

  async function runPlayerCmd(cmd) {
    const res = await api.runtime.sendMessage({ type: "playerCommand", command: cmd }).catch(() => ({ ok: false, reason: "Player unavailable" }));
    if (res && res.reason) toast(res.reason, !res.ok);
    await refreshPlayback();
  }

  async function refreshPlayback() {
    const snap = await api.runtime.sendMessage({ type: "getPlaybackSnapshot" }).catch(() => null);
    if (!snap) return;
    latestPlayback = snap;
    renderPlayback(snap);
  }

  function capBadge(status) {
    const cls = status === "SUPPORTED" ? "live" : status === "BLOCKED_DURING_AD" ? "warn" : "bad";
    const label = status === "SUPPORTED" ? "Supported"
      : status === "BLOCKED_DURING_AD" ? "Blocked during ad"
      : status === "PREMIUM_RESTRICTED" ? "Unsupported / Restricted by Spotify"
      : status === "NO_ACTIVE_SESSION" ? "No active playback"
      : "Unavailable";
    return h("span", { class: "state " + cls }, label);
  }

  function renderPlayback(snap) {
    const np = $("#pb-now-playing");
    if (!snap || !snap.hasSession) {
      np.textContent = "No active Spotify Web Player session yet. Sign in and play a playlist in the Player tab.";
    } else {
      const stateTag = snap.inAd ? "AD" : snap.playing ? "Playing" : "Paused";
      const repeatLabel = snap.repeat === 2 ? "Repeat One" : snap.repeat === 1 ? "Repeat All" : "Repeat Off";
      const shuffleLabel = snap.smartShuffle ? "Smart Shuffle ON" : snap.shuffle ? "Shuffle ON" : "Shuffle OFF";
      np.textContent = `[${stateTag}] ${snap.title || "Unknown"}${snap.artist ? " — " + snap.artist : ""} · ${shuffleLabel} · ${repeatLabel}`;
    }
    $("#pb-ad-count").textContent = `${snap.adsDetectedCount || 0} ads muted`;

    const caps = snap.capabilities || {};
    const rows = [
      ["Play / Pause", caps.playPause || "NO_ACTIVE_SESSION"],
      ["Skip Next", caps.skipNext || "NO_ACTIVE_SESSION"],
      ["Skip Previous", caps.skipPrevious || "NO_ACTIVE_SESSION"],
      ["Shuffle ON / OFF", caps.shuffleControl || "NO_ACTIVE_SESSION"],
      ["Sequential Playlist Playback", caps.sequentialPlayback || "NO_ACTIVE_SESSION"],
      ["Repeat OFF / ALL / ONE", caps.repeatControl || "NO_ACTIVE_SESSION"],
      ["Live Queue Read", caps.queueRead || "NO_ACTIVE_SESSION"],
      ["Queue Modify / Reorder", caps.queueReorderOrEdit || "NO_ACTIVE_SESSION"],
    ];
    $("#pb-capabilities").replaceChildren(...rows.map(([label, st]) => h("div", { class: "cap-row" }, h("span", {}, label), capBadge(st))));

    $("#cmd-shuffle-off").disabled = caps.shuffleControl !== "SUPPORTED";
    $("#cmd-shuffle-on").disabled = caps.shuffleControl !== "SUPPORTED";
    $("#cmd-disable-smart").disabled = !snap.smartShuffle || caps.shuffleControl !== "SUPPORTED";
    $("#cmd-repeat-cycle").disabled = caps.repeatControl !== "SUPPORTED";
    $("#cmd-next").disabled = caps.skipNext !== "SUPPORTED";
    $("#cmd-prev").disabled = caps.skipPrevious !== "SUPPORTED";

    $("#pb-order-pattern").textContent = snap.orderPattern || "INSUFFICIENT_DATA";
    const obs = Array.isArray(snap.observedTracks) ? snap.observedTracks : [];
    $("#pb-observed-list").textContent = obs.length
      ? obs.map((t, i) => `${i + 1}. ${t.label} (${t.smartShuffleEnabled ? "SmartShuffle" : t.shuffleEnabled ? "Shuffle=ON" : "Shuffle=OFF"})`).join("\n")
      : "Play tracks in a playlist to verify actual playback order.";

    const q = Array.isArray(snap.queue) ? snap.queue : [];
    $("#pb-queue-count").textContent = `${q.length} items`;
    $("#pb-queue-list").replaceChildren(...(q.length
      ? q.map((it, idx) => h("div", { class: "small muted" }, `${idx + 1}. ${it.title || "Track"}${it.artist ? " — " + it.artist : ""}${it.isExplicitlyQueued ? " [Queued]" : ""}`))
      : [h("div", { class: "muted small" }, "Queue is empty or not exposed by Spotify Web Player in this session.")]));
  }

  $("#refresh-playback").onclick = refreshPlayback;
  $("#cmd-prev").onclick = () => runPlayerCmd({ action: "prev" });
  $("#cmd-toggle").onclick = () => runPlayerCmd({ action: "toggle" });
  $("#cmd-next").onclick = () => runPlayerCmd({ action: "next" });
  $("#cmd-shuffle-off").onclick = () => runPlayerCmd({ action: "setShuffle", value: false });
  $("#cmd-shuffle-on").onclick = () => runPlayerCmd({ action: "setShuffle", value: true });
  $("#cmd-disable-smart").onclick = () => runPlayerCmd({ action: "disableSmartShuffle" });
  $("#cmd-repeat-cycle").onclick = () => {
    const cur = latestPlayback ? latestPlayback.repeat || 0 : 0;
    runPlayerCmd({ action: "setRepeat", value: (cur + 1) % 3 });
  };

  // ------------------------------------------------------------------ THEMES
  const themeList = { official: [], community: [], page: 0, total: 0, loading: false };

  function renderBuiltinPresets() {
    $("#builtin-themes").replaceChildren(...Core.BUILTIN_PRESETS.map((p) => {
      const applied = S.theme && S.theme.id === "builtin:" + p.id;
      const schemeName = Object.keys(p.schemes)[0];
      const pal = Object.assign({}, Core.BASE_COLORS, p.schemes[schemeName]);
      const swatchBar = h("div", { style: { display: "flex", gap: "4px", marginTop: "6px" } },
        ...["main", "card", "button", "text"].map((k) => h("span", { style: { width: "18px", height: "18px", borderRadius: "4px", background: "#" + pal[k], border: "1px solid rgba(255,255,255,.2)" } })));
      const btn = h("button", { class: "btn " + (applied ? "ghost" : "primary") + " small" }, applied ? "Remove" : "Apply");
      btn.onclick = async () => {
        if (applied) { S.theme = null; S.scheme = null; S.colorOverrides = {}; }
        else {
          S.theme = { id: "builtin:" + p.id, name: p.name, builtIn: true, css: "", schemes: p.schemes, scripts: [], installedAt: Date.now() };
          S.scheme = schemeName;
          S.colorOverrides = {};
        }
        await save();
        renderThemes(); renderColors();
        toast(applied ? "Back to stock Spotify" : `${p.name} applied`);
      };
      return h("div", { class: "card" + (applied ? " applied" : "") },
        h("div", { class: "card-body", style: { background: "var(--surface)", padding: "12px", borderRadius: "var(--r-md)", border: "1px solid var(--border)" } },
          h("div", { class: "card-title" }, h("span", {}, p.name), applied ? h("span", { class: "state live" }, "Applied") : null),
          h("div", { class: "card-desc" }, p.description),
          swatchBar,
          h("div", { class: "card-actions" }, btn)));
    }));
  }

  function renderCurrentTheme() {
    const box = $("#current-theme");
    if (!S.theme) {
      box.replaceChildren(h("div", { class: "now" },
        h("div", { class: "now-art" }, placeholder("Stock")),
        h("div", {}, h("div", { class: "muted small" }, "Active Theme"), h("h2", {}, "Stock Spotify"), h("div", { class: "muted small" }, "Pick a built-in preset or Marketplace theme below."))));
      return;
    }
    const t = S.theme;
    const names = Object.keys(t.schemes || {});
    box.replaceChildren(h("div", { class: "now" },
      h("div", { class: "now-art" }, t.preview ? h("img", { src: t.preview, alt: "" }) : placeholder(t.name)),
      h("div", {},
        h("div", { class: "state live" }, S.enabled ? "Applied live" : "Engine off"),
        h("h2", {}, t.name),
        names.length > 1 ? h("div", { class: "scheme-chips" }, ...names.slice(0, 8).map((n) => h("button", {
          class: "chip" + ((S.scheme || names[0]) === n ? " on" : ""),
          onclick: async () => { S.scheme = n; S.colorOverrides = {}; await save(); renderCurrentTheme(); renderColors(); },
        }, n))) : null),
      h("div", { class: "now-actions" },
        h("button", { class: "btn ghost small", onclick: () => switchView("colors") }, "Edit Colors"),
        h("button", { class: "btn link small", onclick: async () => { S.theme = null; S.scheme = null; S.colorOverrides = {}; await save(); renderThemes(); renderColors(); } }, "Remove"))));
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
    toast(`${item.name} applied`);
  }

  function themeCard(item) {
    const applied = S.theme && S.theme.id === item.key;
    const btn = h("button", { class: "btn " + (applied ? "ghost" : "primary") + " small" }, applied ? "Remove" : "Apply");
    btn.onclick = () => applied
      ? (S.theme = null, S.scheme = null, save().then(() => { renderThemes(); renderColors(); }))
      : busy(btn, "Applying", () => installTheme(item).catch((e) => toast(e.message, true)));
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
      toast("Imported color.ini applied");
    };
    openDrawer(h("h2", {}, "Import Spicetify color.ini"), h("div", { class: "field" }, h("label", {}, "Paste color.ini"), ta), applyBtn);
  };
  $("#theme-search").addEventListener("input", debounce(renderThemes, 120));
  $("#more-themes").onclick = (e) => busy(e.currentTarget, "Loading", loadCommunityThemes);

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
      };
      picker.addEventListener("input", () => setVal(picker.value.slice(1).toLowerCase()));
      hex.addEventListener("input", () => { const v = Core.normalizeHex(hex.value); if (v) setVal(v); });
      reset.onclick = async () => { delete S.colorOverrides[k]; row.classList.remove("changed"); picker.value = hex.value = "#" + base[k]; applyMock(Core.resolvePalette(S)); await save(); };
      row.append(picker, h("span", { class: "k" }, k), hex, reset);
      return row;
    }));
    applyMock(palette);
  }
  $("#reset-colors").onclick = async () => { S.colorOverrides = {}; await save(); renderColors(); toast("Color tweaks reset"); };

  // ------------------------------------------------------------------ EXTENSIONS (with Explicit Consent & Crash Isolation)
  const extList = { items: [], page: 0, total: 0, loading: false };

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
      await onApprove(scan.used);
      closeDrawer();
    };
    openDrawer(
      h("h2", {}, "Third-Party JavaScript Consent"),
      h("p", { class: "muted small" }, `Review "${extDraft.name}" before running it inside Spotify Web Player. SpotShield blocks raw auth tokens, cookies, and native Android APIs automatically.`),
      riskBox,
      h("div", { class: "section-head" }, h("h2", {}, "Detected Capabilities")),
      h("ul", { class: "perm-list" }, ...permItems),
      h("pre", {}, String(extDraft.code || "").slice(0, 2500) + ((extDraft.code || "").length > 2500 ? "\n…" : "")),
      h("div", { class: "row-gap wrap" }, approveBtn, h("button", { class: "btn ghost", onclick: closeDrawer }, "Cancel"))
    );
  }

  function installedRow(ext) {
    const diagExts = (latestPlayback && latestPlayback.diagnostics && latestPlayback.diagnostics.extensions) || [];
    const diag = diagExts.find((x) => x.id === ext.id);
    const crashed = diag && diag.status === "crashed";
    const consented = !!ext.consented || (S.safety.consentedExtensionIds || []).includes(ext.id);
    const sw = h("input", { type: "checkbox", class: "switch", checked: ext.enabled && consented });
    sw.onchange = async () => {
      if (sw.checked && !consented) {
        sw.checked = false;
        openConsentDrawer(ext, async (perms) => {
          ext.consented = true;
          ext.permissions = perms;
          ext.enabled = true;
          if (!S.safety.consentedExtensionIds.includes(ext.id)) S.safety.consentedExtensionIds.push(ext.id);
          await save(); renderExtensions();
          toast(`${ext.name} consented & enabled. Reload Player to run.`);
        });
        return;
      }
      ext.enabled = sw.checked;
      await save(); renderExtensions();
      toast(`${ext.name} ${ext.enabled ? "enabled" : "disabled"}. Reload Player to apply.`);
    };

    const statusBadge = crashed
      ? h("span", { class: "state bad" }, "Crashed")
      : !consented
        ? h("span", { class: "state warn" }, "Needs Consent")
        : ext.enabled
          ? h("span", { class: "state live" }, "Active")
          : h("span", { class: "state" }, "Off");

    return h("div", { class: "row" },
      h("div", { class: "grow" },
        h("div", { class: "title" }, ext.name, statusBadge),
        h("div", { class: "sub" }, `v${ext.version || "1.0.0"} · ${(ext.code.length / 1024).toFixed(1)} KB${crashed && diag.error ? " · Error: " + diag.error : ""}`)),
      h("div", { class: "actions" },
        h("button", { class: "btn link small", onclick: async () => {
          S.extensions = S.extensions.filter((x) => x !== ext);
          await save(); renderExtensions();
        } }, "Remove"),
        sw));
  }

  async function installExtensionFromMarket(item) {
    const code = await ghFetch(Core.rawUrl(item.owner, item.repo, item.branch, item.main), "text");
    openConsentDrawer({ name: item.name, code }, async (perms) => {
      const existing = S.extensions.find((e) => e.id === item.key);
      const ext = {
        id: item.key, name: item.name, description: item.description, code, enabled: true, consented: true,
        version: "1.0.0", permissions: perms, url: item.url,
        source: { owner: item.owner, repo: item.repo, branch: item.branch, path: item.main },
        installedAt: Date.now(),
      };
      if (existing) Object.assign(existing, ext); else S.extensions.push(ext);
      if (!S.safety.consentedExtensionIds.includes(ext.id)) S.safety.consentedExtensionIds.push(ext.id);
      await save(); renderExtensions();
      toast(`${item.name} installed. Reload Player to start.`);
    });
  }

  function extCard(item) {
    const installed = S.extensions.find((e) => e.id === item.key);
    const btn = h("button", { class: "btn " + (installed ? "ghost" : "primary") + " small", disabled: !!installed }, installed ? "Installed" : "Install");
    btn.onclick = () => busy(btn, "Loading", () => installExtensionFromMarket(item).catch((e) => toast(e.message, true)));
    return h("div", { class: "row" },
      mediaEl(item, () => {}, "row-thumb"),
      h("div", { class: "grow" },
        h("div", { class: "title" }, item.name),
        item.description ? h("div", { class: "desc" }, item.description) : null,
        authorLine(item)),
      h("div", { class: "actions" }, btn));
  }

  function renderExtensions() {
    $("#installed-exts").replaceChildren(...(S.extensions.length ? S.extensions.map(installedRow)
      : [empty("No extensions installed", "Install from Marketplace below or add a custom script.")]));
    const items = filterItems(extList.items, $("#ext-search").value);
    if (extList.page) $("#market-exts").replaceChildren(...(items.length ? items.map(extCard) : [empty("No matching extensions")]));
    $("#ext-count").textContent = extList.items.length ? `${extList.items.length} loaded` : "";
    $("#more-exts").hidden = !extList.page || extList.page * 30 >= extList.total;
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
      if (!extList.page) $("#market-exts").replaceChildren(h("div", { class: "error-box" }, `Could not load extensions: ${e.message}`));
    } finally { extList.loading = false; }
  }

  $("#ext-search").addEventListener("input", debounce(renderExtensions, 120));
  $("#more-exts").onclick = (e) => busy(e.currentTarget, "Loading", loadExtensions);
  $("#update-exts").onclick = async () => {
    let n = 0;
    for (const ext of S.extensions) {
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
        const u = urlIn.value.trim();
        if (!code && u) {
          if (!/^https:\/\//.test(u)) throw new Error("URL must use https://");
          code = await ghFetch(u, "text");
          source = { url: u };
        }
        if (!code) throw new Error("Provide an https:// script URL or paste JavaScript");
        const nm = nameIn.value.trim() || "Custom Extension";
        openConsentDrawer({ name: nm, code }, async (perms) => {
          const id = Core.uid("ext");
          S.extensions.push({ id, name: nm, code, enabled: true, consented: true, version: "1.0.0", permissions: perms, source, installedAt: Date.now() });
          S.safety.consentedExtensionIds.push(id);
          await save(); renderExtensions();
          toast(`${nm} added. Reload Player to start.`);
        });
      } catch (e) { toast(e.message, true); }
    });
    openDrawer(h("h2", {}, "Add Extension"), h("div", { class: "field" }, h("label", {}, "Name"), nameIn), h("div", { class: "field" }, h("label", {}, "HTTPS Script URL"), urlIn), h("div", { class: "field" }, h("label", {}, "Or Code"), codeIn), nextBtn);
  };

  // ------------------------------------------------------------------ SNIPPETS & CUSTOM CSS
  let marketSnippets = [];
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

  const cssBox = $("#custom-css");
  function cssChrome() {
    const lines = (cssBox.value.match(/\n/g) || []).length + 1;
    $("#css-gutter").textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
    $("#css-meta").textContent = `${lines} lines`;
  }
  const cssSave = debounce(async () => { S.customCSS = cssBox.value; await save(); $("#css-status").textContent = "Saved live"; }, 300);
  cssBox.addEventListener("input", () => { $("#css-status").textContent = "Saving…"; cssChrome(); cssSave(); });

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
    await api.runtime.sendMessage({ type: "reloadSpotifyTabs" }).catch(() => {});
    toast("WebView mode updated — reloading Spotify player");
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
  $("#clear-cache").onclick = async () => {
    Object.keys(localStorage).filter((k) => k.startsWith("spotshield-cache:")).forEach((k) => localStorage.removeItem(k));
    await api.runtime.sendMessage({ type: "ensureCssMap", force: true });
    toast("Class map & caches refreshed");
  };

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
    name = String(name || "playback").split(":")[0];
    if (!$(`.view[data-view="${name}"]`)) name = "playback";
    $$(".nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    $$(".view").forEach((v) => v.classList.toggle("active", v.dataset.view === name));
    clearInterval(playbackTimer);
    if (name === "playback") { refreshPlayback(); playbackTimer = setInterval(refreshPlayback, 1500); }
    if (name === "themes" && !loaded.themes) { loaded.themes = 1; loadOfficialThemes(); loadCommunityThemes(); }
    if (name === "extensions" && !loaded.ext) { loaded.ext = 1; loadExtensions(); }
    if (name === "snippets" && !loaded.snip) { loaded.snip = 1; loadSnippets(); }
    if (name === "settings") refreshDiagnostics();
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
    const info = await api.runtime.sendMessage({ type: "appInfo" }).catch(() => null);
    if (info && info.version) $("#brand-ver").textContent = "v" + info.version;
    switchView((location.hash || "").slice(1) || "playback");
  })();
})();
