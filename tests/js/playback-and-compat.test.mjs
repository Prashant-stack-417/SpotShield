import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Playback = require("../../extension/playback/web-player-controller.js");
const Compat = require("../../extension/compatibility/spicetify-api.js");

function makeMinimalDocument({ shuffleChecked = "false", audioMuted = false } = {}) {
  const audioEl = { muted: audioMuted, volume: 0.8 };
  const shuffleClicks = [];
  const shuffleBtn = {
    disabled: false,
    attrs: { "aria-checked": shuffleChecked, "aria-disabled": "false" },
    getAttribute(k) { return this.attrs[k] ?? null; },
    click() {
      shuffleClicks.push(true);
      this.attrs["aria-checked"] = this.attrs["aria-checked"] === "true" ? "false" : "true";
    },
  };
  return {
    audioEl,
    shuffleBtn,
    shuffleClicks,
    doc: {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
      querySelector(sel) {
        if (sel.includes("control-button-shuffle")) return shuffleBtn;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === "audio, video") return [audioEl];
        return [];
      },
      createElement() { return { style: {}, setAttribute() {}, append() {}, remove() {} }; },
      getElementById() { return null; },
      body: { append() {}, click() {}, children: [] },
    },
  };
}

test("Web Player controller verifies real shuffle toggle & reports Spotify Free restrictions honestly", async () => {
  const prevDoc = globalThis.document;
  const mock = makeMinimalDocument({ shuffleChecked: "false" });
  globalThis.document = mock.doc;

  try {
    let state = {
      isPaused: false,
      shuffle: true,
      smartShuffle: false,
      repeat: 0,
      item: { uri: "spotify:track:1", name: "Track 1", type: "track", metadata: {} },
      restrictions: {
        disallowTogglingShuffleReasons: [],
        disallowTogglingRepeatContextReasons: [],
        disallowTogglingRepeatTrackReasons: [],
      },
    };
    const runtimeA = {
      platform: {
        PlayerAPI: {
          _state: state,
          getState: () => state,
          setShuffle: async (on) => { state.shuffle = !!on; },
          setRepeat: async (mode) => { state.repeat = mode; },
          getQueue: async () => ({
            queued: [{ uri: "spotify:track:2", name: "Track 2", artists: [{ name: "Artist" }] }],
          }),
        },
        PlaybackAPI: { _volume: 0.9, setVolume: () => {} },
        UserAPI: { _product_state_service: { _cache: { product: "free" } } },
      },
    };
    const ctrlA = Playback.createWebPlayerController(runtimeA, {
      Player: { data: state },
      onReady: (fn) => fn(),
      uriFromHref: () => "",
    });
    const offRes = await ctrlA.setShuffleVerified(false);
    assert.equal(offRes.ok, true);
    assert.equal(offRes.shuffle, false);
    const snapA = await ctrlA.buildCapabilitySnapshot();
    assert.equal(snapA.accountProduct, "free");
    assert.equal(snapA.queue.length, 1);

    let restrictedState = {
      isPaused: false,
      shuffle: true,
      smartShuffle: false,
      repeat: 0,
      item: { uri: "spotify:track:10", name: "Restricted Track", type: "track", metadata: {} },
      restrictions: { disallowTogglingShuffleReasons: ["mft_disallow"] },
    };
    const ctrlB = Playback.createWebPlayerController(
      {
        platform: {
          PlayerAPI: {
            _state: restrictedState,
            getState: () => restrictedState,
            setShuffle: async () => {},
          },
        },
      },
      { Player: { data: restrictedState }, onReady: (fn) => fn(), uriFromHref: () => "" }
    );
    const blockedRes = await ctrlB.setShuffleVerified(false);
    assert.equal(blockedRes.ok, false);
    assert.ok(blockedRes.reason.includes("mft_disallow"));
  } finally {
    globalThis.document = prevDoc;
  }
});

test("Ad evaluator mutes WebView media during ad and restores volume on music resume", () => {
  const prevDoc = globalThis.document;
  const mock = makeMinimalDocument({ audioMuted: false });
  globalThis.document = mock.doc;
  let playbackVol = 0.85;
  try {
    const rawState = {
      isPaused: false,
      item: {
        uri: "spotify:ad:123",
        name: "Advertisement · 1 of 2",
        type: "ad",
        metadata: { is_advertisement: "true" },
      },
    };
    const ctrl = Playback.createWebPlayerController(
      {
        platform: {
          PlayerAPI: { _state: rawState, getState: () => rawState },
          PlaybackAPI: { get _volume() { return playbackVol; }, setVolume(v) { playbackVol = v; } },
        },
      },
      { Player: { data: rawState }, onReady: (fn) => fn(), uriFromHref: () => "" }
    );

    const rAd = ctrl.evaluateAds(true);
    assert.equal(rAd.inAd, true);
    assert.equal(rAd.adMutedInPage, true);
    assert.equal(mock.audioEl.muted, true);
    assert.equal(playbackVol, 0);

    rawState.item = { uri: "spotify:track:999", name: "Normal Song", type: "track", metadata: {} };
    const rMusic = ctrl.evaluateAds(true);
    assert.equal(rMusic.inAd, false);
    assert.equal(rMusic.adMutedInPage, false);
    assert.equal(mock.audioEl.muted, false);
    assert.equal(playbackVol, 0.85);
  } finally {
    globalThis.document = prevDoc;
  }
});

test("Spicetify compat proxy blocks AuthorizationAPI, Session, and token methods", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLs = globalThis.localStorage;
  const prevXhr = globalThis.XMLHttpRequest;
  const mock = makeMinimalDocument();
  const lsStore = new Map();
  globalThis.document = mock.doc;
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
