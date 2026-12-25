#!/usr/bin/env node
/**
 * SpotShield Web — Static Security & Hygiene Scanner
 * Verifies no insecure TLS bypasses, unsafe WebView file settings, hardcoded tokens,
 * or cleartext manifest flags exist across the codebase.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_ROOTS = [
  "app/src/main",
  "core/src/main",
  "modules/src/main",
  "extension",
  "scripts",
  "react-native/android/app/src/main",
  "react-native/src",
];
const EXTENSIONS = new Set([".kt", ".java", ".js", ".mjs", ".ts", ".tsx", ".css", ".html", ".xml", ".kts", ".gradle"]);

const RULES = [
  {
    id: "NO_TLS_BYPASS_SSL_PROCEED",
    severity: "HIGH",
    regex: /SslErrorHandler[\s\S]{0,120}\.proceed\s*\(/g,
    message: "Never call SslErrorHandler.proceed() to bypass TLS errors",
  },
  {
    id: "NO_TRUST_ALL_CERTS",
    severity: "HIGH",
    regex: /checkServerTrusted\s*\([^)]*\)\s*\{\s*\}/g,
    message: "Empty X509TrustManager checkServerTrusted disables TLS verification",
  },
  {
    id: "NO_CLEARTEXT_MANIFEST",
    severity: "HIGH",
    regex: /usesCleartextTraffic\s*=\s*["']true["']/g,
    message: "android:usesCleartextTraffic must never be true",
  },
  {
    id: "NO_UNSAFE_WEBVIEW_FILE_ACCESS",
    severity: "HIGH",
    regex: /\.(setAllowFileAccess|setAllowUniversalAccessFromFileURLs|setAllowFileAccessFromFileURLs|allowFileAccess|allowUniversalAccessFromFileURLs|allowFileAccessFromFileURLs)\s*[=(]\s*true/g,
    message: "WebView file/universal access must remain false",
  },
  {
    id: "NO_HARDCODED_SECRET",
    severity: "HIGH",
    regex: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    message: "Hardcoded secret or private key pattern detected",
  },
  {
    id: "NO_UNAUTHENTICATED_SPOTIFY_API",
    severity: "MEDIUM",
    regex: /android:allowBackup\s*=\s*["']true["']/g,
    message: "android:allowBackup should remain false so cookies/prefs are excluded from cloud backup",
  },
  {
    id: "NO_UNTRUSTED_JAVASCRIPT_INTERFACE",
    severity: "HIGH",
    regex: /\baddJavascriptInterface\s*\(/g,
    allowedFiles: new Set(["app/src/main/java/com/spotshield/app/MainActivity.kt"]),
    message: "addJavascriptInterface is only allowed on isolated local Dashboard WebView",
  },
  {
    id: "NO_INLINE_SCRIPT_IN_SANDBOX_HTML",
    severity: "HIGH",
    regex: /<script(?![^>]*\bsrc=)[^>]*>/gi,
    allowedFiles: new Set([]),
    message: "Inline <script> tags violate strict CSP isolation",
  },
];

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "build" || entry.name === ".git" || entry.name === "node_modules") continue;
      walkFiles(abs, out);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      out.push(abs);
    }
  }
  return out;
}

export function runSecurityScan() {
  const files = SCAN_ROOTS.flatMap((rel) => walkFiles(path.join(ROOT, rel)));
  const findings = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    if (rel === "scripts/security-scan.mjs") continue;
    const text = fs.readFileSync(file, "utf8");
    for (const rule of RULES) {
      if (rule.allowedFiles && rule.allowedFiles.has(rel)) continue;
      const m = text.match(rule.regex);
      if (m && m.length) {
        findings.push({ file: rel, rule: rule.id, severity: rule.severity, message: rule.message, matches: m.length });
      }
    }
  }
  const gradleBuild = fs.readFileSync(path.join(ROOT, "app", "build.gradle.kts"), "utf8");
  if (!/isDebuggable\s*=\s*false/.test(gradleBuild) || !/isMinifyEnabled\s*=\s*true/.test(gradleBuild)) {
    findings.push({
      file: "app/build.gradle.kts",
      rule: "REQUIRE_RELEASE_HARDENING",
      severity: "HIGH",
      message: "Release buildType must explicitly set isDebuggable = false and isMinifyEnabled = true",
      matches: 1,
    });
  }
  const rnGradlePath = path.join(ROOT, "react-native", "android", "app", "build.gradle");
  if (fs.existsSync(rnGradlePath)) {
    const rnGradle = fs.readFileSync(rnGradlePath, "utf8");
    const hasDebuggableFalse = /debuggable\s+false/.test(rnGradle);
    const hasMinify = /def\s+enableProguardInReleaseBuilds\s*=\s*true/.test(rnGradle) ||
      /minifyEnabled\s+true/.test(rnGradle);
    if (!hasDebuggableFalse || !hasMinify) {
      findings.push({
        file: "react-native/android/app/build.gradle",
        rule: "REQUIRE_RN_RELEASE_HARDENING",
        severity: "HIGH",
        message: "RN release buildType must set debuggable false and enable ProGuard minification",
        matches: 1,
      });
    }
  }
  return { filesScanned: files.length, findings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runSecurityScan();
  console.log(`Scanned ${res.filesScanned} source files.`);
  if (res.findings.length > 0) {
    for (const f of res.findings) {
      console.error(`[${f.severity}] ${f.rule} in ${f.file}: ${f.message}`);
    }
    process.exit(1);
  }
  console.log("Security scan PASSED (0 findings).");
}
