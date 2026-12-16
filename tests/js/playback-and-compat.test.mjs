import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Compat = require("../../extension/compatibility/spicetify-api.js");
const Sandbox = require("../../extension/compatibility/extension-sandbox.js");
const Controller = require("../../extension/playback/web-player-controller.js");
const MobileUI = require("../../extension/runtime/mobile-ui.js");

function makeMinimalDocument() {
  return {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, setAttribute() {}, append() {}, remove() {} }; },
    getElementById() { return null; },
    body: { append() {}, click() {}, children: [] },
  };
}

test("Spicetify compat proxy blocks AuthorizationAPI, Session, and token methods", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLs = globalThis.localStorage;
  const prevXhr = globalThis.XMLHttpRequest;
  const mock = makeMinimalDocument();
  const lsStore = new Map();
  globalThis.document = mock;
  globalThis.XMLHttpRequest = class {};
  globalThis.localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
  };
  globalThis.window = {
    location: { pathname: "/", search: "", hash: "" },
    addEventListener() {},
  };

  let dispose = null;
  try {
    const platformObj = {
      PlayerAPI: { play: () => {}, _state: { isPaused: true } },
      PlaylistAPI: { getContents: async () => ({ items: [] }) },
      AuthorizationAPI: { getState: () => ({ token: "SECRET" }) },
      Session: { accessToken: "SECRET" },
    };
    const runtimeState = {
      platform: platformObj,
      react: null,
      reactDOM: null,
      jsx: null,
    };
    const compat = Compat.createCompatEngine(runtimeState, () => () => {});
    dispose = compat.installSpicetify("3.0.0");
    globalThis.window.Spicetify.Platform = platformObj;

    assert.ok(globalThis.window.Spicetify);
    assert.ok(globalThis.window.Spicetify.Player);
    assert.ok(globalThis.window.Spicetify.Menu);
    assert.ok(globalThis.window.Spicetify.PopupModal);
    assert.ok(globalThis.window.Spicetify.LocalStorage);

    const guards = compat.createExtensionGuards({
      id: "ext-test",
      name: "Test Ext",
      permissions: ["playback", "library", "account", "interface", "storage"],
    });
    const scopedSpicetify = guards[5];
    assert.throws(() => scopedSpicetify.Platform.AuthorizationAPI.getState(), /tokens protected|denied/i);
    assert.throws(() => scopedSpicetify.Platform.Session.accessToken, /tokens protected|denied/i);

    const readOnlyGuards = compat.createExtensionGuards({
      id: "ext-readonly",
      name: "Read Only Ext",
      permissions: ["interface"],
    });
    const roSpicetify = readOnlyGuards[5];
    assert.throws(() => roSpicetify.Player.next(), /permission|denied|not granted/i);
    assert.throws(() => roSpicetify.Platform.PlaylistAPI.getContents(), /permission|denied|not granted/i);
  } finally {
    if (dispose) dispose();
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.localStorage = prevLs;
    globalThis.XMLHttpRequest = prevXhr;
  }
});

test("Spicetify.Player falls back to aria-label footer buttons when PlayerAPI is absent", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLs = globalThis.localStorage;
  const prevXhr = globalThis.XMLHttpRequest;
  const clicked = [];
  const nextBtn = { disabled: false, getAttribute: (k) => (k === "aria-label" ? "Next" : null), click: () => clicked.push("next") };
  const prevBtn = { disabled: false, getAttribute: (k) => (k === "aria-label" ? "Previous" : null), click: () => clicked.push("prev") };
  const footer = {
    querySelectorAll: (sel) => (sel === "button[aria-label]" ? [prevBtn, nextBtn] : []),
  };
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    querySelector: () => null,
    querySelectorAll: (sel) => (sel.includes("footer") ? [footer] : []),
    createElement: () => ({ style: {}, setAttribute() {}, append() {}, remove() {} }),
    getElementById: () => null,
    body: { append() {}, click() {}, children: [] },
  };
  globalThis.XMLHttpRequest = class {};
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { pathname: "/", search: "", hash: "" }, addEventListener() {} };
  let dispose = null;
  try {
    const compat = Compat.createCompatEngine({ platform: null, react: null, reactDOM: null, jsx: null }, () => () => {});
    dispose = compat.installSpicetify("3.0.0");
    assert.equal(globalThis.window.Spicetify.Player.next(), true);
    assert.equal(globalThis.window.Spicetify.Player.back(), true);
    assert.deepEqual(clicked, ["next", "prev"]);
  } finally {
    if (dispose) dispose();
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.localStorage = prevLs;
    globalThis.XMLHttpRequest = prevXhr;
  }
});

test("Spicetify.Player falls back to sibling transport buttons and Compat.getLikedTracks normalizes tracks", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLs = globalThis.localStorage;
  const prevXhr = globalThis.XMLHttpRequest;
  const clicks = [];
  const makeBtn = (tagName, name, aria) => ({
    tagName,
    disabled: false,
    getAttribute: (k) => (k === "aria-label" ? aria : null),
    click: () => clicks.push(name),
    querySelector: () => null,
  });
  const shuffleB = makeBtn("BUTTON", "shuffle", "Shuffle");
  const prevB = makeBtn("BUTTON", "prev", "");
  const playB = makeBtn("BUTTON", "play", "Pause");
  const nextB = makeBtn("BUTTON", "next", "");
  const repeatB = makeBtn("BUTTON", "repeat", "Repeat");
  const row = { children: [shuffleB, prevB, playB, nextB, repeatB] };
  [shuffleB, prevB, playB, nextB, repeatB].forEach((b) => { b.parentElement = row; });
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    querySelector: (sel) => (sel.includes("control-button-playpause") ? playB : null),
    querySelectorAll: (sel) => (sel.includes("control-button-playpause") ? [playB] : []),
    createElement: () => ({ style: {}, setAttribute() {}, append() {}, remove() {} }),
    getElementById: () => null,
    body: { append() {}, click() {}, children: [] },
  };
  globalThis.XMLHttpRequest = class {};
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { pathname: "/", search: "", hash: "" }, addEventListener() {} };
  let dispose = null;
  try {
    const compat = Compat.createCompatEngine({
      platform: {
        LibraryAPI: {
          getTracks: async () => ({
            totalLength: 1,
            items: [{
              uri: "spotify:track:abc",
              name: "Liked Song",
              artists: [{ name: "Artist A" }],
              album: { name: "Album B", images: [{ url: "https://i.scdn.co/image/1" }] },
              duration: { milliseconds: 185000 },
            }],
          }),
        },
      },
      react: null,
      reactDOM: null,
      jsx: null,
    }, () => () => {});
    dispose = compat.installSpicetify("3.0.0");
    assert.equal(globalThis.window.Spicetify.Player.next(), true);
    assert.equal(globalThis.window.Spicetify.Player.back(), true);
    assert.deepEqual(clicks, ["next", "prev"]);

    const liked = await compat.getLikedTracks(0, 50);
    assert.equal(liked.total, 1);
    assert.equal(liked.items[0].name, "Liked Song");
    assert.equal(liked.items[0].artists, "Artist A");
    assert.equal(globalThis.window.Spicetify.getLikedTracks, undefined);
  } finally {
    if (dispose) dispose();
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.localStorage = prevLs;
    globalThis.XMLHttpRequest = prevXhr;
  }
});

test("SpotShield runtime sets device-width viewport and skips tracks on horizontal swipe", () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  const prevSpicetify = globalThis.Spicetify;
  const prevObs = globalThis.MutationObserver;
  const listeners = new Map();
  let viewportContent = "";
  const metaNode = {
    name: "viewport",
    getAttribute: (k) => (k === "content" ? viewportContent : null),
    setAttribute: (k, v) => { if (k === "content") viewportContent = v; },
  };
  const makeNode = (tag) => ({
    nodeName: tag.toUpperCase(),
    nodeType: 1,
    tagName: tag.toUpperCase(),
    dataset: {},
    style: { setProperty() {} },
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    attributes: new Map(),
    setAttribute(k, v) { this.attributes.set(k, v); },
    getAttribute(k) { return this.attributes.get(k) || null; },
    append() {},
    prepend() {},
    remove() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener() {},
    isConnected: true,
    getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, bottom: 0 }),
  });
  const skipped = [];
  const captureFlags = {};
  const winMock = {
    innerWidth: 412,
    innerHeight: 915,
    location: { hostname: "open.spotify.com", pathname: "/", search: "", hash: "" },
    addEventListener(type, fn, opts) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
      captureFlags[type] = !!(opts && opts.capture);
    },
    removeEventListener() {},
    Spicetify: {
      Player: {
        next: () => skipped.push("next"),
        back: () => skipped.push("prev"),
        isPlaying: () => false,
        getShuffle: () => false,
        getRepeat: () => 0,
      },
    },
  };
  globalThis.window = winMock;
  globalThis.location = winMock.location;
  globalThis.Spicetify = winMock.Spicetify;
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.document = {
    readyState: "complete",
    documentElement: makeNode("html"),
    head: makeNode("head"),
    body: makeNode("body"),
    addEventListener() {},
    removeEventListener() {},
    createElement: makeNode,
    getElementById: () => null,
    querySelector: (sel) => (sel === 'meta[name="viewport"]' ? metaNode : null),
    querySelectorAll: () => [],
  };
  try {
    require("../../extension/runtime/spotshield-runtime.js");
    const rt = globalThis.__spotshield;
    assert.ok(rt && typeof rt.apply === "function");
    assert.equal(typeof rt.openLikedSongs, "function");
    rt.apply({
      enabled: true,
      safeMode: false,
      shim: false,
      playback: { mobileResponsiveLayout: true, userAgentMode: "mobile_view" },
      scripts: [],
    });
    assert.equal(viewportContent, "width=device-width, initial-scale=1, viewport-fit=cover");
    assert.equal(captureFlags.touchstart, true);
    assert.equal(captureFlags.touchend, true);

    const fire = (type, payload) => {
      for (const fn of listeners.get(type) || []) fn(payload);
    };
    const fakeTarget = { closest: () => null, matches: () => false, scrollWidth: 100, clientWidth: 100, parentElement: null };
    // Swipe left (x: 320 -> 200) => next
    fire("touchstart", { touches: [{ clientX: 320, clientY: 400 }], target: fakeTarget });
    fire("touchmove", { touches: [{ clientX: 200, clientY: 405 }] });
    fire("touchend", {});
    assert.deepEqual(skipped, ["next"]);

    // Edge swipe (x: 10 -> 150) should be ignored for Android system back gesture
    fire("touchstart", { touches: [{ clientX: 10, clientY: 400 }], target: fakeTarget });
    fire("touchmove", { touches: [{ clientX: 150, clientY: 400 }] });
    fire("touchend", {});
    assert.deepEqual(skipped, ["next"]);

    // Swipe right after debounce window (x: 100 -> 220) => prev
    const prevNow = Date.now;
    let fakeNow = prevNow() + 600;
    Date.now = () => fakeNow;
    try {
      fire("touchstart", { touches: [{ clientX: 100, clientY: 400 }], target: fakeTarget });
      fakeNow += 120;
      fire("touchmove", { touches: [{ clientX: 220, clientY: 402 }] });
      fire("touchend", {});
    } finally {
      Date.now = prevNow;
    }
    assert.deepEqual(skipped, ["next", "prev"]);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.location = prevLoc;
    globalThis.Spicetify = prevSpicetify;
    globalThis.MutationObserver = prevObs;
  }
});

test("ExtensionSandbox isolates cookies, native bridges, auth tokens, eval, and unauthorized RPCs", async () => {
  const sent = [];
  const errors = [];
  let sandbox;
  sandbox = Sandbox.createExtensionSandbox({
    post: (m) => {
      sent.push(m);
      if (m.type === "rpc" && m.op === "player.next") {
        setImmediate(() => sandbox.handleHostMessage({ type: "rpcResult", reqId: m.reqId, result: true }));
      }
    },
    onError: (ext, msg) => errors.push({ id: ext.id, msg }),
    initialPlayerState: { item: { uri: "spotify:track:t1", name: "Track 1" }, isPaused: false, shuffle: true, repeat: 1 },
  });

  // Malicious extension attempting cookie/bridge/token/eval theft must be completely isolated
  const ok = sandbox.runExtension({
    id: "ext-probe",
    name: "Security Probe",
    permissions: ["interface"],
    code: `
      document.cookie = "steal=1";
      if (document.cookie !== "") throw new Error("cookie leaked");
      if (typeof SpotShieldAndroid !== "undefined" || typeof window.SpotShieldAndroid !== "undefined" || typeof globalThis.__spotshield !== "undefined") {
        throw new Error("bridge or runtime leaked");
      }
      let evalBlocked = false;
      try { eval("1+1"); } catch (e) { evalBlocked = true; }
      if (!evalBlocked) throw new Error("eval not blocked");
      let authBlocked = false;
      try { const x = Spicetify.Platform.AuthorizationAPI; } catch (e) { authBlocked = true; }
      if (!authBlocked) throw new Error("AuthorizationAPI not blocked");
      let playbackDenied = false;
      try { Spicetify.Player.next(); } catch (e) { playbackDenied = true; }
      if (!playbackDenied) throw new Error("Player.next allowed without playback permission");
      Spicetify.showNotification("probe ran");
    `,
  });
  assert.equal(ok, true);
  assert.equal(errors.length, 0);
  assert.ok(sent.some((m) => m.type === "rpc" && m.op === "ui.notify"));

  const env = sandbox.buildScopedApi({ id: "ext-2", name: "EnvCheck", permissions: ["playback"] });
  assert.equal(env.safeDoc.cookie, "");
  assert.equal(env.safeWin.SpotShieldAndroid, undefined);
  assert.equal(env.safeWin.__spotshield, undefined);
  assert.throws(() => env.safeWin.eval("1"), /disabled/i);
  assert.throws(() => env.spicetify.Platform.AuthorizationAPI, /tokens protected/i);
  assert.throws(() => env.spicetify.Platform.Session, /tokens protected/i);
  await assert.rejects(() => env.spicetify.CosmosAsync.get("https://api.spotify.com/v1/me"), /Protected endpoint/i);

  const nextRes = await env.spicetify.Player.next();
  assert.equal(nextRes, true);
  assert.ok(sent.some((m) => m.type === "rpc" && m.op === "player.next"));
});

test("PlaybackController honestly verifies Spotify Free shuffle, repeat, queue restrictions, and ad muting", async () => {
  const prevDoc = globalThis.document;
  const media = { muted: false };
  globalThis.document = {
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === "audio, video" ? [media] : []),
  };
  try {
    let shuffleCalls = 0;
    let state = {
      isPaused: false,
      item: { uri: "spotify:track:1", name: "Track One", type: "track", metadata: { title: "Track One" } },
      shuffle: true,
      repeat: 1,
      restrictions: {
        disallowTogglingShuffleReasons: ["mft_disallow"],
        disallowTogglingRepeatContextReasons: [],
        disallowTogglingRepeatTrackReasons: ["premium_only"],
        disallowInsertingIntoNextTracksReasons: ["premium_only"],
        disallowViewingQueueReasons: [],
      },
      nextTracks: [{ uri: "spotify:track:2", name: "Up Next", artists: [{ name: "Artist 2" }] }],
    };
    let vol = 0.8;
    const playerApi = {
      getState: () => state,
      setShuffle: (b) => { shuffleCalls++; state.shuffle = b; },
      setRepeat: (m) => { state.repeat = m; },
      getQueue: async () => ({ nextUp: state.nextTracks }),
      addToQueue: async () => { throw new Error("Should not call when restricted"); },
    };
    const ctrl = Controller.createWebPlayerController({
      getPlatform: () => ({ PlayerAPI: playerApi, PlaybackAPI: { _volume: vol, setVolume: (v) => { vol = v; } } }),
      getPlayer: () => ({}),
    });

    // Ad classification checks
    assert.equal(ctrl.classifyAdSignals({ item: { uri: "spotify:ad:99", type: "ad", metadata: { is_advertisement: true } } }).kind, "AD");
    assert.equal(ctrl.classifyAdSignals(state).kind, "CONTENT");

    // Shuffle OFF blocked on Free tier -> must report PREMIUM_RESTRICTED and NOT call setShuffle
    const resShuffle = await ctrl.setShuffleVerified(false, 0);
    assert.equal(resShuffle.ok, false);
    assert.equal(resShuffle.status, "PREMIUM_RESTRICTED");
    assert.equal(shuffleCalls, 0);

    // Repeat ONE blocked on Free tier, Repeat ALL succeeds
    const resRepOne = await ctrl.setRepeatVerified(2, 0);
    assert.equal(resRepOne.ok, false);
    assert.equal(resRepOne.status, "PREMIUM_RESTRICTED");
    const resRepAll = await ctrl.setRepeatVerified(1, 0);
    assert.equal(resRepAll.ok, true);
    assert.equal(resRepAll.status, "SUPPORTED");

    // Queue reads real nextUp without fake local writes when insert is disallowed
    const q = await ctrl.readQueueEntries(playerApi, state);
    assert.equal(q.length, 1);
    assert.equal(q[0].title, "Up Next");
    const qAdd = await ctrl.addToQueueVerified("spotify:track:3");
    assert.equal(qAdd.ok, false);
    assert.equal(qAdd.status, "PREMIUM_RESTRICTED");

    // Ad Mute & Restore mutes media + PlaybackAPI and restores volume cleanly
    assert.equal(ctrl.applyWebMute(true), true);
    assert.equal(media.muted, true);
    assert.equal(vol, 0);
    assert.equal(ctrl.applyWebMute(false), true);
    assert.equal(media.muted, false);
    assert.equal(vol, 0.8);
  } finally {
    globalThis.document = prevDoc;
  }
});

test("SpotShieldMobileUI manages Library tab, track menu, Queue sheet, capability-gated Now Playing, and Back stack", async () => {
  const prevDoc = globalThis.document;

  function makeClassList(el) {
    const set = new Set();
    return {
      toggle(c, force) {
        if (force === undefined) { if (set.has(c)) { set.delete(c); return false; } set.add(c); return true; }
        if (force) { set.add(c); return true; }
        set.delete(c);
        return false;
      },
      contains: (c) => set.has(c),
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      toArray: () => [...set],
    };
  }

  function el(tag, attrs = {}) {
    const node = {
      tagName: tag.toUpperCase(),
      id: attrs.id || "",
      className: attrs.className || "",
      dataset: {},
      style: { setProperty(k, v) { this[k] = v; } },
      children: [],
      parentNode: null,
      attributes: new Map(Object.entries(attrs)),
      listeners: new Map(),
      textContent: "",
      disabled: false,
      value: "0",
      max: "100",
      get isConnected() {
        let p = this;
        while (p.parentNode) p = p.parentNode;
        return p === doc.documentElement;
      },
      getAttribute(k) { return k === "id" ? this.id : k === "class" ? this.className : (this.attributes.get(k) ?? null); },
      setAttribute(k, v) {
        this.attributes.set(k, String(v));
        if (k === "id") this.id = String(v);
        if (k === "class") this.className = String(v);
      },
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      },
      click() {
        if (typeof this.onclick === "function") this.onclick({ target: this, stopPropagation() {} });
        for (const fn of this.listeners.get("click") || []) fn({ target: this, stopPropagation() {} });
      },
      append(...kids) {
        for (const k of kids) {
          if (typeof k === "string") continue;
          k.parentNode = this;
          this.children.push(k);
        }
      },
      prepend(...kids) {
        for (const k of kids.reverse()) { k.parentNode = this; this.children.unshift(k); }
      },
      remove() {
        if (!this.parentNode) return;
        this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
        this.parentNode = null;
      },
      set innerHTML(html) {
        this._innerHTML = html;
        this.children = [];
        if (html.includes("ss-np-top")) {
          const makeBtn = (np, primary) => {
            const b = el("button", { "data-np": np, className: primary ? "ss-ctrl-btn primary" : "ss-ctrl-btn" });
            b.dataset.np = np;
            return b;
          };
          this.append(
            makeBtn("close"), makeBtn("queue"), makeBtn("heart"),
            makeBtn("shuffle"), makeBtn("prev"), makeBtn("play", true), makeBtn("next"), makeBtn("repeat"),
            Object.assign(el("img"), { className: "ss-art-img" }),
            Object.assign(el("h2"), { className: "ss-np-title" }),
            Object.assign(el("p"), { className: "ss-np-artist" }),
            Object.assign(el("span"), { className: "ss-np-caps" }),
            Object.assign(el("span"), { className: "ss-np-cur" }),
            Object.assign(el("span"), { className: "ss-np-dur" }),
            Object.assign(el("input"), { className: "ss-np-seek" })
          );
        } else if (html.includes("ss-queue-box")) {
          const strong = el("strong");
          const small = el("small");
          const nowmeta = Object.assign(el("div"), { className: "ss-q-nowmeta" });
          nowmeta.append(strong, small);
          this.append(
            Object.assign(el("button"), { className: "ss-q-close" }),
            Object.assign(el("button"), { className: "ss-q-expand" }),
            Object.assign(el("img"), { className: "ss-q-art" }),
            nowmeta,
            Object.assign(el("button"), { className: "ss-q-play" }),
            Object.assign(el("div"), { id: "ss-q-cap", className: "ss-q-cap" }),
            Object.assign(el("div"), { id: "ss-q-list", className: "ss-q-list" })
          );
        } else if (html.includes("ss-q-row-text")) {
          this.append(el("strong"), el("span"));
        } else if (html.includes("ss-sheet-card")) {
          const tStrong = el("strong");
          const tSpan = el("span");
          const titleDiv = Object.assign(el("div"), { className: "ss-menu-title" });
          titleDiv.append(tStrong, tSpan);
          this.append(
            titleDiv,
            Object.assign(el("button"), { className: "ss-menu-close" }),
            Object.assign(el("div"), { className: "ss-menu-actions" })
          );
        }
      },
      get innerHTML() { return this._innerHTML || ""; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(",").map((s) => s.trim());
        const matchSingle = (n, s) => {
          if (s.startsWith("#")) return n.id === s.slice(1);
          if (s.startsWith(".")) return n.className.split(/\s+/).includes(s.slice(1));
          const mAttr = s.match(/^([a-z0-9]*)\[([^*=\]]+)(\*?)(?:="([^"]*)")?\]$/i);
          if (mAttr) {
            if (mAttr[1] && n.tagName !== mAttr[1].toUpperCase()) return false;
            const v = n.getAttribute(mAttr[2]);
            if (mAttr[4] === undefined) return v !== null;
            return mAttr[3] === "*" ? String(v || "").includes(mAttr[4]) : v === mAttr[4];
          }
          return n.tagName === s.toUpperCase();
        };
        const matches = (n, s) => {
          const segs = s.match(/(?:[^\s"]+|"[^"]*")+/g) || [s];
          if (segs.length <= 1) return matchSingle(n, segs[0]);
          if (!matchSingle(n, segs[segs.length - 1])) return false;
          let cur = n.parentNode;
          for (let i = segs.length - 2; i >= 0; i--) {
            while (cur && !matchSingle(cur, segs[i])) cur = cur.parentNode;
            if (!cur) return false;
            cur = cur.parentNode;
          }
          return true;
        };
        const walk = (n) => {
          for (const c of n.children) {
            if (parts.some((p) => matches(c, p))) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
      closest() { return null; },
    };
    node.classList = makeClassList(node);
    return node;
  }

  const rootEl = el("html");
  const headEl = el("head");
  const bodyEl = el("body");
  rootEl.append(headEl, bodyEl);
  const leftSide = el("div", { id: "Desktop_LeftSidebar_Id" });
  const expandBtn = el("button", { "aria-label": "Open Your Library" });
  let expandedClicks = 0;
  expandBtn.addEventListener("click", () => { expandedClicks++; });
  leftSide.append(expandBtn);
  const trackRow = el("div", { "data-testid": "tracklist-row" });
  const col2 = el("div", { "aria-colindex": "2" });
  const titleLink = el("a", { "data-testid": "internal-track-link", href: "/track/abc123" });
  titleLink.textContent = "Very Long Test Track Title For Mobile";
  const artistLink = el("a", { href: "/artist/xyz" });
  artistLink.textContent = "Test Artist";
  col2.append(titleLink, artistLink);
  const col5 = el("div", { "aria-colindex": "5" });
  trackRow.append(col2, col5);
  bodyEl.append(leftSide, trackRow);

  const doc = {
    documentElement: rootEl,
    head: headEl,
    body: bodyEl,
    activeElement: null,
    createElement: (t) => el(t),
    querySelector: (s) => rootEl.querySelector(s),
    querySelectorAll: (s) => rootEl.querySelectorAll(s),
    getElementById: (id) => rootEl.querySelector("#" + id),
  };
  globalThis.document = doc;

  const overlayStates = [];
  const state = {
    isPaused: false,
    shuffle: false,
    repeat: 1,
    positionAsOfTimestamp: 45000,
    duration: 210000,
    item: {
      uri: "spotify:track:abc123",
      name: "Current Playing Track",
      metadata: { title: "Current Playing Track", artist_name: "Artist A" },
    },
    restrictions: {
      canSeek: false,
      canSkipPrevious: false,
      canToggleShuffle: false,
      canToggleRepeatContext: true,
      canToggleRepeatTrack: false,
      disallowTogglingShuffleReasons: ["mft_disallow"],
      disallowTogglingRepeatContextReasons: [],
      disallowTogglingRepeatTrackReasons: ["mft_disallow"],
      disallowSeekingReasons: ["mft_disallow"],
      disallowSkippingPreviousReasons: ["mft_disallow"],
      disallowSetQueueReasons: ["mft_disallow"],
      disallowAddToQueueReasons: [],
      disallowViewingQueueReasons: [],
    },
  };

  let ui = null;
  try {
    ui = MobileUI.createMobileUI({
      getPlayer: () => ({ data: state, getProgress: () => state.positionAsOfTimestamp, togglePlay() { state.isPaused = !state.isPaused; } }),
      getPlatform: () => ({
        PlayerAPI: {
          getState: () => state,
          getQueue: async () => ({ nextUp: [{ uri: "spotify:track:next1", name: "Next Song", artists: [{ name: "Artist B" }], provider: "queue" }] }),
        },
      }),
      onOverlayChange: (open) => overlayStates.push(open),
      isPlayerHost: () => true,
    });

    ui.sync(true);
    assert.equal(rootEl.classList.contains("spotshield-mobile"), true);
    assert.equal(doc.querySelectorAll("#spotshield-bottom-nav button").length, 4);
    assert.equal(col5.querySelectorAll(".ss-row-menu-btn").length, 1);

    ui.setLibraryOpen(true);
    assert.equal(rootEl.classList.contains("spotshield-tab-library"), true);
    assert.equal(ui.hasOpenOverlay(), true);
    assert.equal(expandedClicks, 1);

    ui.openNowPlaying();
    const np = doc.getElementById("spotshield-now-playing");
    assert.ok(np, "Now Playing sheet mounted");
    assert.equal(np.querySelector('[data-np="shuffle"]').disabled, true);
    assert.equal(np.querySelector('[data-np="prev"]').disabled, true);
    assert.equal(np.querySelector(".ss-np-seek").disabled, true);
    assert.equal(np.querySelector('[data-np="repeat"]').disabled, false);

    await ui.openQueueSheet();
    const qSheet = doc.getElementById("spotshield-queue-sheet");
    assert.ok(qSheet, "Queue sheet mounted");
    assert.equal(qSheet.querySelector(".ss-q-nowmeta strong").textContent, "Current Playing Track");
    assert.ok(qSheet.querySelector(".ss-q-cap").textContent.includes("Live queue read: Available"));
    assert.equal(qSheet.querySelectorAll(".ss-q-row").length, 1);

    ui.openTrackMenu(trackRow);
    const menu = doc.getElementById("spotshield-track-menu");
    assert.ok(menu, "Track menu sheet mounted");
    assert.equal(menu.querySelector(".ss-menu-title strong").textContent, "Very Long Test Track Title For Mobile");

    // Back stack dismisses top-most overlay step by step
    assert.equal(ui.closeTopOverlay(), true); // closes track menu
    assert.equal(doc.getElementById("spotshield-track-menu"), null);
    assert.equal(ui.closeTopOverlay(), true); // closes queue sheet
    assert.equal(doc.getElementById("spotshield-queue-sheet"), null);
    assert.equal(ui.closeTopOverlay(), true); // closes now playing
    assert.equal(doc.getElementById("spotshield-now-playing"), null);
    assert.equal(ui.closeTopOverlay(), false);
    assert.ok(overlayStates.includes(true) && overlayStates[overlayStates.length - 1] === false);
  } finally {
    if (ui) { try { ui.closeTrackMenu(); ui.closeQueueSheet(); ui.closeNowPlaying(); } catch {} }
    globalThis.document = prevDoc;
  }
});

test("android-player-glue prefers Spicetify.Player over legacy DOM scraping when PlayerAPI is active", () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  const prevSetInterval = globalThis.setInterval;
  const prevSetTimeout = globalThis.setTimeout;
  const prevSpicetify = globalThis.Spicetify;
  const timers = [];
  const timeouts = [];
  const domClicks = [];
  const spicetifyCalls = [];

  const playBtn = {
    disabled: false,
    getAttribute: (k) => (k === "aria-label" ? "Play" : null),
    click: () => domClicks.push("dom-play"),
    querySelector: () => null,
  };
  const nextBtn = {
    disabled: false,
    getAttribute: () => null,
    click: () => domClicks.push("dom-next"),
  };
  const widgetBar = {
    innerText: "DOM Song\nDOM Artist",
    querySelector: (s) => (s === '[data-test-id="play-pause-button"]' ? playBtn : null),
  };
  const selectors = {
    '[data-testid="now-playing-widget"]': widgetBar,
    '[data-testid="control-button-playpause"]': playBtn,
    '[data-testid="control-button-skip-forward"]': nextBtn,
  };

  const win = {
    location: { origin: "https://open.spotify.com" },
    top: null,
    addEventListener() {},
    __spotshield: {
      state: { platform: { PlayerAPI: { getState: () => ({}) } } },
    },
    Spicetify: {
      Player: {
        data: { isPaused: false, duration: 180000, item: { name: "Spicetify Track", metadata: { title: "Spicetify Track", artist_name: "Artist S" } } },
        getProgress: () => 12000,
        next: () => spicetifyCalls.push("spicetify-next"),
        togglePlay: () => spicetifyCalls.push("spicetify-toggle"),
        play: () => spicetifyCalls.push("spicetify-play"),
        pause: () => spicetifyCalls.push("spicetify-pause"),
        back: () => spicetifyCalls.push("spicetify-back"),
        seek: () => {},
        addEventListener() {},
      },
    },
  };
  win.top = win;
  globalThis.window = win;
  globalThis.location = win.location;
  globalThis.Spicetify = win.Spicetify;
  globalThis.document = {
    querySelector: (sel) => selectors[sel] || null,
    querySelectorAll: () => [],
  };
  globalThis.setInterval = (fn, ms) => {
    const id = prevSetInterval(fn, ms);
    timers.push(id);
    return id;
  };
  globalThis.setTimeout = (fn, ms) => {
    const id = prevSetTimeout(fn, ms);
    timeouts.push(id);
    return id;
  };

  const gluePath = require.resolve("../../extension/runtime/android-player-glue.js");
  delete require.cache[gluePath];
  try {
    require(gluePath);
    win.__spotshieldCommand("next");
    win.__spotshieldCommand("toggle");
    assert.deepEqual(spicetifyCalls, ["spicetify-next", "spicetify-toggle"]);
    assert.deepEqual(domClicks, []);

    // When PlayerAPI is unavailable (e.g. Native Mobile UA compat), DOM button fallback still activates
    win.__spotshield.state.platform = null;
    win.Spicetify.Player.data = null;
    selectors['[data-testid="now-playing-widget"]'] = null;
    selectors['[data-testid="floating-now-playing-bar"]'] = widgetBar;
    selectors['[data-testid="npv-play-button"]'] = playBtn;
    win.__spotshieldCommand("play");
    assert.deepEqual(domClicks, ["dom-play"]);
  } finally {
    timers.forEach((id) => clearInterval(id));
    timeouts.forEach((id) => clearTimeout(id));
    delete require.cache[gluePath];
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.location = prevLoc;
    globalThis.setInterval = prevSetInterval;
    globalThis.setTimeout = prevSetTimeout;
    globalThis.Spicetify = prevSpicetify;
  }
});
