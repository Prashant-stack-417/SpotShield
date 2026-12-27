import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Core = require("../../extension/themes/core-colors.js");
const Pkg = require("../../extension/marketplace/package.js");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("Core presets and Spicetify color.ini parser work without invalid tokens", () => {
  assert.ok(Core.BUILTIN_PRESETS.length >= 4);
  for (const p of Core.BUILTIN_PRESETS) {
    assert.ok(p.id && p.name);
    const schemeName = Object.keys(p.schemes)[0];
    const pal = p.schemes[schemeName];
    assert.ok(Core.normalizeHex(pal.main), `Missing main color on preset ${p.id}`);
    assert.ok(Core.normalizeHex(pal.button), `Missing button color on preset ${p.id}`);
  }

  const parsed = Core.parseColorIni(`
    [Nord]
    ; comment line
    main = 2E3440
    card = #3B4252
    button = 88C0D0 # inline comment
    text = #ECEFF4 # trailing note
  `);
  assert.equal(parsed.Nord.main, "2e3440");
  assert.equal(parsed.Nord.card, "3b4252");
  assert.equal(parsed.Nord.button, "88c0d0");
  assert.equal(parsed.Nord.text, "eceff4");
});

test("compilePayload enforces Safe Mode and explicit extension consent", () => {
  const rawState = Core.normalizeState({
    enabled: true,
    safety: { safeMode: false },
    extensions: [
      { id: "ext-consented", name: "Good Ext", code: "Spicetify.showNotification('hi')", enabled: true, consented: true },
      { id: "ext-unconsented", name: "Unconsented Ext", code: "console.log(1)", enabled: true, consented: false },
      { id: "ext-disabled", name: "Disabled Ext", code: "console.log(2)", enabled: false, consented: true },
    ],
    theme: {
      id: "t1",
      name: "Test Theme",
      css: ".main-rootlist-wrapper { color: var(--spice-text); }",
      schemes: { Dark: { main: "101411", button: "1ed760" } },
    },
    scheme: "Dark",
  });

  const payload = Core.compilePayload(rawState, null, { platform: "android" });
  assert.equal(payload.safeMode, false);
  assert.equal(payload.playback.mobileResponsiveLayout, false);
  assert.equal(payload.playback.hideUpgradeBanners, false);
  assert.equal(payload.topbarButton, false);
  assert.equal(payload.playback.userAgentMode, "native_mobile_ua");
  assert.equal(payload.scripts.length, 1);
  assert.equal(payload.scripts[0].id, "ext-consented");
  assert.ok(payload.colorsCSS.includes("--spice-button: #1ed760"));
  assert.equal(payload.scripts.some((s) => s.id === "ext-unconsented"), false);
  assert.equal(payload.scripts.some((s) => s.id === "ext-disabled"), false);

  const safeState = Object.assign({}, rawState, { safety: { safeMode: true } });
  const safePayload = Core.compilePayload(safeState, null, { platform: "android" });
  assert.equal(safePayload.safeMode, true);
  assert.equal(safePayload.scripts.length, 0);
  assert.equal(safePayload.themeCSS, "");
});

test("Extension package validator and risk scanner flag eval, cookies, and unrequested permissions", () => {
  const clean = Pkg.detectPermissions("Spicetify.showNotification('SpotShield ready');");
  assert.equal(clean.risks.length, 0);

  const dangerous = Pkg.detectPermissions(
    "eval('x'); const c = document.cookie; window.SpotShieldAndroid.post('x');"
  );
  assert.ok(dangerous.risks.some((r) => r.includes("eval")));
  assert.ok(dangerous.risks.some((r) => r.includes("cookies")));
  assert.ok(dangerous.risks.some((r) => r.includes("bridge internals")));

  const missingPermPkg = Pkg.validate({
    kind: "extension",
    name: "Test Ext",
    description: "Controls playback cleanly.",
    version: "1.0.0",
    license: "MIT",
    permissions: [],
    code: "Spicetify.Player.next();",
  });
  assert.equal(missingPermPkg.ok, false);
  assert.ok(missingPermPkg.errors.some((e) => e.includes("playback")));

  const validTheme = Pkg.validate({
    kind: "theme",
    name: "Valid Emerald",
    description: "Clean dark Spotify Web theme.",
    version: "1.0.0",
    license: "MIT",
    css: ".Root { color: var(--spice-text); }",
    schemes: { Dark: { main: "101411", button: "1ed760" } },
  });
  assert.equal(validTheme.ok, true);
});

test("dashboard.js compiles cleanly and has no removed latestPlayback references", () => {
  const dashSrc = fs.readFileSync(path.join(ROOT, "extension/marketplace/dashboard.js"), "utf8");
  new vm.Script(dashSrc, { filename: "dashboard.js" });
  assert.equal(/\blatestPlayback\b/.test(dashSrc), false);
  assert.ok(dashSrc.includes("loadCuratedFallbackExts"));
});

function connectCatalog(platform = {}) {
  let receive;
  const replies = new Map();
  const navigations = [];
  const player = {
    data: {item: {uri: 'spotify:track:previous'}, isPaused: false},
    getProgress: () => 0,
    isPlaying: () => true,
  };
  const win = {
    location: {origin: 'https://open.spotify.com', assign: url => navigations.push(url)},
    addEventListener: (type, handler) => { if (type === 'message') receive = handler; },
    Spicetify: {Player: player, Platform: platform},
  };
  const port = {
    start() {},
    postMessage(raw) {
      const reply = JSON.parse(raw);
      if (reply.reqId) replies.get(reply.reqId)(reply);
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'extension/runtime/android-player-glue.js'), 'utf8'), {
    window: win, top: win, location: win.location,
    setInterval() {}, setTimeout(fn) { fn(); },
    document: {querySelector: () => null, querySelectorAll: () => []},
  });
  win.__spotshieldExpectChannel('fixture');
  receive({data: 'fixture', ports: [port]});
  const request = (op, args) => new Promise(resolve => {
    const reqId = 'ui:' + replies.size;
    replies.set(reqId, resolve);
    port.onmessage({data: JSON.stringify({type: 'uiCatalog', op, args, reqId})});
  });
  return {request, player, navigations, api: win.Spicetify};
}

test('play only succeeds after the requested track is observed', async () => {
  const platform = {};
  const {request, player} = connectCatalog(platform);
  const args = {uri: 'spotify:track:target'};
  assert.match((await request('play', args)).error, /unavailable/);
  platform.PlayerAPI = {play: async () => {}};
  assert.match((await request('play', args)).error, /did not confirm/);
  platform.PlayerAPI.play = async ({uri}) => { player.data.item = {uri}; };
  assert.equal((await request('play', args)).result.ok, true);
  platform.PlayerAPI.play = async () => { throw new Error('Restricted'); };
  assert.equal((await request('play', args)).error, 'Restricted');
});

test('artist navigation and album paging preserve the requested destination', async () => {
  const navigations = [];
  const {request, api} = connectCatalog({History: {push: path => navigations.push(path)}});
  await request('artist', {uri:'spotify:artist:ABC123'});
  await request('webSearch', {query: 'rock & pop'});
  assert.deepEqual(navigations, ['/artist/ABC123', '/search/rock%20%26%20pop']);
  api.CosmosAsync = {get: async () => { throw Object.assign(new Error('raw request URL'), {status:429}); }};
  const limited = await request('search', {query:'pop'});
  assert.equal(limited.error, 'Spotify is limiting requests. Try again later.');
  const calls = [];
  api.CosmosAsync = {get: async (url, params) => {
    calls.push([url, params.offset]);
    return {items:[null, {uri:'spotify:track:a', name:'A'}], total:52};
  }};
  const {result} = await request('playlistTracks', {uri:'spotify:album:x', offset:50});
  assert.deepEqual(calls, [['albums/x/tracks',50]]);
  assert.equal(result.nextOffset,52);
  assert.equal(result.items.length,1);
});

test('library pages flatten nested folders and do not repeat Liked Songs', async () => {
  const {request} = connectCatalog({RootlistAPI: {getContents: async () => ({items:[
    {type:'folder', items:[{uri:'spotify:playlist:a'}, {uri:'spotify:playlist:b'}]},
  ]})}});
  const first = await request('library', {limit:2});
  const second = await request('library', {offset:first.result.nextOffset,limit:2});
  assert.equal(first.result.items[0].kind, 'liked');
  assert.equal(second.result.items[0].uri, 'spotify:playlist:b');
  assert.equal(second.result.total, 3);
});
