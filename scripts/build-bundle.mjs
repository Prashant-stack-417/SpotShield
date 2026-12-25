#!/usr/bin/env node
/**
 * SpotShield Web — Asset & Icon Bundler (zero external dependencies)
 *
 * Generates:
 *   - app/src/main/assets/spotshield-player.js
 *   - app/src/main/assets/ui/android-shim.js
 *   - app/src/main/assets/ui/themes/{core-colors.js,mobile-responsive.css}
 *   - app/src/main/assets/ui/marketplace/{index.html,dashboard.css,dashboard.js,creator.js,package.js}
 *   - app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png & ic_launcher_round.png
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXT_DIR = path.join(ROOT, "extension");
const ASSETS_DIR = path.join(ROOT, "app", "src", "main", "assets");
const RES_DIR = path.join(ROOT, "app", "src", "main", "res");
const RN_DIR = path.join(ROOT, "react-native");
const RN_ASSETS_DIR = path.join(RN_DIR, "android", "app", "src", "main", "assets");
const RN_RES_DIR = path.join(RN_DIR, "android", "app", "src", "main", "res");
const RN_SHARED_DIR = path.join(RN_DIR, "src", "shared");

const PLAYER_CHUNKS = [
  "themes/core-colors.js",
  "compatibility/classmatch.js",
  "compatibility/spicetify-api.js",
  "playback/web-player-controller.js",
  "runtime/mobile-ui.js",
  "runtime/spotshield-runtime.js",
  "runtime/android-player-glue.js",
];

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function roundRectSdf(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

function insideSpotifyWave(nx, ny) {
  // Rotate -8.5 deg so rendered arcs tilt +8.5 deg clockwise (matching Spotify mark).
  const theta = (-8.5 * Math.PI) / 180;
  const ux = nx * Math.cos(theta) - ny * Math.sin(theta);
  const uy = nx * Math.sin(theta) + ny * Math.cos(theta);
  const waves = [
    { yc: 1.38, r: 1.66, halfAng: 0.365, halfW: 0.092 },
    { yc: 1.44, r: 1.44, halfAng: 0.340, halfW: 0.080 },
    { yc: 1.50, r: 1.24, halfAng: 0.315, halfW: 0.068 },
  ];
  const ax = Math.abs(ux);
  for (const w of waves) {
    const ang = Math.atan2(ax, w.yc - uy);
    let dist;
    if (ang <= w.halfAng) {
      dist = Math.abs(Math.hypot(ux, uy - w.yc) - w.r) - w.halfW;
    } else {
      const ex = w.r * Math.sin(w.halfAng);
      const ey = w.yc - w.r * Math.cos(w.halfAng);
      dist = Math.hypot(ax - ex, uy - ey) - w.halfW;
    }
    if (dist <= 0) return true;
  }
  return false;
}

function drawSpotShieldIcon(size, roundCircle) {
  const ss = 3;
  const out = Buffer.alloc(size * size * 4);
  const greenR = roundCircle ? 0.495 : 0.35;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) / size;
          const y = (py + (sy + 0.5) / ss) / size;
          const outer = roundCircle
            ? Math.hypot(x - 0.5, y - 0.5) - 0.49
            : roundRectSdf(x, y, 0.5, 0.5, 0.48, 0.48, 0.22);
          if (outer > 0) continue;

          // Dark #121212 plate with Spotify #1ED760 circle + #121212 curved soundwaves
          let cr = 18;
          let cg = 18;
          let cb = 18;
          const distCenter = Math.hypot(x - 0.5, y - 0.5);
          if (distCenter <= greenR) {
            const nx = (x - 0.5) / greenR;
            const ny = (y - 0.5) / greenR;
            if (!insideSpotifyWave(nx, ny)) {
              cr = 30;
              cg = 215;
              cb = 96;
            }
          }
          r += cr;
          g += cg;
          b += cb;
          a += 255;
        }
      }
      const n = ss * ss;
      const idx = (py * size + px) * 4;
      const cov = a / n / 255;
      out[idx] = cov ? Math.round(r / (a / 255)) : 0;
      out[idx + 1] = cov ? Math.round(g / (a / 255)) : 0;
      out[idx + 2] = cov ? Math.round(b / (a / 255)) : 0;
      out[idx + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, out);
}

function buildPlayerBundle() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const mobileCss = fs.readFileSync(path.join(EXT_DIR, "themes", "mobile-responsive.css"), "utf8");
  const header = [
    "/* Auto-generated by scripts/build-bundle.mjs — do not edit directly. */",
    `globalThis.__spotshieldMobileCss = ${JSON.stringify(mobileCss)};`,
    "",
  ].join("\n");

  const body = PLAYER_CHUNKS.map((rel) => {
    const abs = path.join(EXT_DIR, rel);
    if (!fs.existsSync(abs)) throw new Error(`Missing bundle chunk: ${rel}`);
    return `\n/* ==== ${rel} ==== */\n` + fs.readFileSync(abs, "utf8");
  }).join("\n");

  const outPath = path.join(ASSETS_DIR, "spotshield-player.js");
  fs.writeFileSync(outPath, header + body, "utf8");
  return outPath;
}

function copyDashboardAssets() {
  const uiDir = path.join(ASSETS_DIR, "ui");
  fs.rmSync(uiDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(uiDir, "themes"), { recursive: true });
  fs.mkdirSync(path.join(uiDir, "marketplace"), { recursive: true });
  fs.mkdirSync(path.join(uiDir, "compatibility"), { recursive: true });

  const copies = [
    ["marketplace/android-shim.js", "android-shim.js"],
    ["themes/core-colors.js", "themes/core-colors.js"],
    ["themes/mobile-responsive.css", "themes/mobile-responsive.css"],
    ["marketplace/index.html", "marketplace/index.html"],
    ["marketplace/dashboard.css", "marketplace/dashboard.css"],
    ["marketplace/dashboard.js", "marketplace/dashboard.js"],
    ["marketplace/creator.js", "marketplace/creator.js"],
    ["marketplace/package.js", "marketplace/package.js"],
    ["marketplace/ext-sandbox.html", "ext-sandbox.html"],
    ["compatibility/extension-sandbox.js", "compatibility/extension-sandbox.js"],
    ["compatibility/ext-sandbox-boot.js", "compatibility/ext-sandbox-boot.js"],
  ];
  for (const [srcRel, dstRel] of copies) {
    const src = path.join(EXT_DIR, srcRel);
    const dst = path.join(uiDir, dstRel);
    if (!fs.existsSync(src)) throw new Error(`Missing dashboard asset: ${srcRel}`);
    fs.copyFileSync(src, dst);
  }
  return uiDir;
}

function buildMipmapIcons() {
  const densities = [
    ["mipmap-mdpi", 48],
    ["mipmap-hdpi", 72],
    ["mipmap-xhdpi", 96],
    ["mipmap-xxhdpi", 144],
    ["mipmap-xxxhdpi", 192],
  ];
  for (const [folder, size] of densities) {
    const dir = path.join(RES_DIR, folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "ic_launcher.png"), drawSpotShieldIcon(size, false));
    fs.writeFileSync(path.join(dir, "ic_launcher_round.png"), drawSpotShieldIcon(size, true));
  }
}

function syncReactNativeTargets(playerPath) {
  if (!fs.existsSync(RN_DIR)) return false;

  // 1. Android player bundle & origin-isolated sandbox UI
  fs.mkdirSync(RN_ASSETS_DIR, { recursive: true });
  fs.copyFileSync(playerPath, path.join(RN_ASSETS_DIR, "spotshield-player.js"));

  const rnUiDir = path.join(RN_ASSETS_DIR, "ui");
  fs.rmSync(rnUiDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(rnUiDir, "compatibility"), { recursive: true });
  const sandboxCopies = [
    ["marketplace/ext-sandbox.html", "ext-sandbox.html"],
    ["compatibility/extension-sandbox.js", "compatibility/extension-sandbox.js"],
    ["compatibility/ext-sandbox-boot.js", "compatibility/ext-sandbox-boot.js"],
  ];
  for (const [srcRel, dstRel] of sandboxCopies) {
    const src = path.join(EXT_DIR, srcRel);
    const dst = path.join(rnUiDir, dstRel);
    if (!fs.existsSync(src)) throw new Error(`Missing RN sandbox asset: ${srcRel}`);
    fs.copyFileSync(src, dst);
  }

  // 2. Android launcher mipmap PNGs
  const densities = [
    ["mipmap-mdpi", 48],
    ["mipmap-hdpi", 72],
    ["mipmap-xhdpi", 96],
    ["mipmap-xxhdpi", 144],
    ["mipmap-xxxhdpi", 192],
  ];
  for (const [folder] of densities) {
    const srcDir = path.join(RES_DIR, folder);
    const dstDir = path.join(RN_RES_DIR, folder);
    fs.mkdirSync(dstDir, { recursive: true });
    fs.copyFileSync(path.join(srcDir, "ic_launcher.png"), path.join(dstDir, "ic_launcher.png"));
    fs.copyFileSync(path.join(srcDir, "ic_launcher_round.png"), path.join(dstDir, "ic_launcher_round.png"));
  }

  // 3. Shared pure-JS core modules consumed by Metro & Jest
  fs.mkdirSync(RN_SHARED_DIR, { recursive: true });
  fs.copyFileSync(path.join(EXT_DIR, "themes", "core-colors.js"), path.join(RN_SHARED_DIR, "core-colors.js"));
  fs.copyFileSync(path.join(EXT_DIR, "marketplace", "package.js"), path.join(RN_SHARED_DIR, "package.js"));
  return true;
}

export function buildAll() {
  const playerPath = buildPlayerBundle();
  const uiDir = copyDashboardAssets();
  buildMipmapIcons();
  const rnSynced = syncReactNativeTargets(playerPath);
  return { playerPath, uiDir, rnSynced, sizes: fs.statSync(playerPath).size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = buildAll();
  console.log(`SpotShield bundle OK -> ${path.relative(ROOT, res.playerPath)} (${res.sizes} bytes)`);
  console.log(`SpotShield UI OK     -> ${path.relative(ROOT, res.uiDir)}`);
  console.log("SpotShield icons OK  -> app/src/main/res/mipmap-*/ic_launcher*.png");
  if (res.rnSynced) {
    console.log("SpotShield RN OK     -> react-native/android/app/src/main/{assets,res} & react-native/src/shared");
  }
}
