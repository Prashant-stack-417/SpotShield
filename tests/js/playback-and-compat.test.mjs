import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Compat = require("../../extension/compatibility/spicetify-api.js");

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
