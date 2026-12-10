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
