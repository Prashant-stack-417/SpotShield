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
