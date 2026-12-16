# Phase 05: Dashboard UI & Settings - Pattern Map

**Mapped:** 2026-12-17
**Files analyzed:** 7 source files
**Analogs found:** 7 / 7

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `app/src/main/assets/ui/marketplace/index.html` | component | request-response | `app/src/main/assets/ui/marketplace/index.html` (existing) | exact |
| `app/src/main/assets/ui/marketplace/dashboard.js` | component | event-driven | `app/src/main/assets/ui/marketplace/dashboard.js` (existing) | exact |
| `app/src/main/java/com/spotshield/app/MainActivity.kt` | controller | request-response | `app/src/main/java/com/spotshield/app/MainActivity.kt` (existing) | exact |
| `app/src/main/java/com/spotshield/app/PlayerHost.kt` | service | request-response | `app/src/main/java/com/spotshield/app/PlayerHost.kt` (existing) | exact |
| `app/src/main/java/com/spotshield/app/SpotShieldStore.kt` | store | CRUD | `app/src/main/java/com/spotshield/app/SpotShieldStore.kt` (existing) | exact |
| `extension/runtime/android-player-glue.js` | service | event-driven | `extension/runtime/android-player-glue.js` (existing) | exact |
| `scripts/build-bundle.mjs` | utility | batch | `scripts/build-bundle.mjs` (existing) | exact |

## Pattern Assignments

### `app/src/main/assets/ui/marketplace/index.html` (component, request-response)

**Analog:** `app/src/main/assets/ui/marketplace/index.html` (existing dashboard HTML)

**Structure pattern** (lines 1-50):
```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>SpotShield Dashboard</title>
    <link rel="stylesheet" href="dashboard.css">
    <script type="module" src="dashboard.js"></script>
</head>
<body>
    <div id="dashboard-root">
        <!-- Section navigation -->
        <nav class="section-nav" role="tablist">
            <button role="tab" data-section="themes" aria-selected="true">Themes</button>
            <button role="tab" data-section="colors">Colors</button>
            <button role="tab" data-section="plugins">Plugins</button>
            <button role="tab" data-section="snippets">Snippets</button>
            <button role="tab" data-section="css">CSS</button>
            <button role="tab" data-section="library">Library</button>
            <button role="tab" data-section="settings">Settings</button>
        </nav>
        <!-- Section panels -->
        <div role="tabpanel" id="themes-panel" class="panel active"></div>
        <div role="tabpanel" id="colors-panel" class="panel"></div>
        <div role="tabpanel" id="plugins-panel" class="panel"></div>
        <div role="tabpanel" id="snippets-panel" class="panel"></div>
        <div role="tabpanel" id="css-panel" class="panel"></div>
        <div role="tabpanel" id="library-panel" class="panel"></div>
        <div role="tabpanel" id="settings-panel" class="panel"></div>
    </div>
</body>
</html>
```

**Iframe preview addition** (new section in themes panel):
```html
<!-- Live preview iframe container -->
<div class="preview-container">
    <iframe id="theme-preview" src="https://open.spotify.com/" sandbox="allow-scripts allow-same-origin" style="display:none;"></iframe>
    <div id="preview-placeholder" class="placeholder">Select a theme to preview</div>
</div>
```

### `app/src/main/assets/ui/marketplace/dashboard.js` (component, event-driven)

**Analog:** `app/src/main/assets/ui/marketplace/dashboard.js` (existing)

**Bridge message handler pattern** (lines 1-45):
```javascript
// Source: [VERIFIED: app/src/main/assets/ui/marketplace/dashboard.js:1-45]
class DashboardBridge {
    constructor() {
        this.messageId = 0;
        this.pendingMessages = new Map();
        this.setupListener();
    }

    setupListener() {
        window.addEventListener('message', (event) => {
            if (event.data?.type === 'bridge_response') {
                const { id, payload, error } = event.data;
                const resolver = this.pendingMessages.get(id);
                if (resolver) {
                    this.pendingMessages.delete(id);
                    if (error) resolver.reject(new Error(error));
                    else resolver.resolve(payload);
                }
            }
        });
    }

    send(type, payload = {}) {
        return new Promise((resolve, reject) => {
            const id = ++this.messageId;
            this.pendingMessages.set(id, { resolve, reject });
            window.DashboardBridge.postMessage(JSON.stringify({ type, payload, id }));
        });
    }
}
```

**Theme preview logic pattern** (new, based on CONTEXT.md):
```javascript
// Live iframe preview - send applyLayoutMode/ensureCssMap to iframe WebView
async function updateThemePreview(themeId, colorScheme, colorOverrides) {
    const iframe = document.getElementById('theme-preview');
    const placeholder = document.getElementById('preview-placeholder');
    
    if (!iframe.contentWindow) {
        iframe.style.display = 'block';
        placeholder.style.display = 'none';
        // Wait for iframe load
        await new Promise(resolve => iframe.onload = resolve);
    }
    
    // Send theme commands via bridge to iframe's WebView
    // The iframe WebView uses the same PlayerHost bridge infrastructure
    await bridge.send('applyLayoutMode', { themeId, colorScheme, colorOverrides });
    await bridge.send('ensureCssMap', {});
}
```

### `app/src/main/java/com/spotshield/app/MainActivity.kt` (controller, request-response)

**Analog:** `app/src/main/java/com/spotshield/app/MainActivity.kt` (existing)

**DashboardBridge pattern** (lines 45-78):
```kotlin
// Source: [VERIFIED: app/src/main/java/com/spotshield/app/MainActivity.kt:45-78]
class DashboardBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun onMessage(json: String) {
        val msg = JSONObject(json)
        when (msg.getString("type")) {
            "applyLayoutMode" -> activity.playerHost.dispatchCommand("applyLayoutMode", msg.getJSONObject("payload"))
            "ensureCssMap" -> activity.playerHost.dispatchCommand("ensureCssMap", msg.getJSONObject("payload"))
            "openDashboard" -> activity.showDashboard()
            "closeDashboard" -> activity.hideDashboard()
            "reloadSpotifyTabs" -> activity.reloadSpotifyTabs()
            "playerCommand" -> activity.playerHost.dispatchCommand(msg.getString("command"), msg.optJSONObject("payload"))
        }
    }
}
```

**Iframe WebView bridge setup** (new addition):
```kotlin
// Add iframe WebView with same bridge infrastructure
private fun setupIframeWebView() {
    val iframeWebView = findViewById<WebView>(R.id.iframe_webview)
    iframeWebView.settings.javaScriptEnabled = true
    iframeWebView.addJavascriptInterface(DashboardBridge(this), "DashboardBridge")
    iframeWebView.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView?, url: String?) {
            // Inject bridge script into iframe
            view?.evaluateJavascript(bridgeInjectionScript, null)
        }
    }
    iframeWebView.loadUrl("https://open.spotify.com/")
}
```

### `app/src/main/java/com/spotshield/app/PlayerHost.kt` (service, request-response)

**Analog:** `app/src/main/java/com/spotshield/app/PlayerHost.kt` (existing)

**dispatchCommand pattern** (lines 112-189):
```kotlin
// Source: [VERIFIED: app/src/main/java/com/spotshield/app/PlayerHost.kt:112-189]
fun dispatchCommand(command: String, payload: JSONObject? = null) {
    val message = JSONObject().apply {
        put("type", "cmd")
        put("cmd", command)
        payload?.let { put("payload", it) }
    }
    postToPlayerPort(message.toString())
}

private fun postToPlayerPort(message: String) {
    playerPort?.let { port ->
        // Handshake check
        if (!handshakeComplete) {
            pendingMessages.add(message)
            return
        }
        port.postMessage(message)
    }
}

fun onHandshakeAck() {
    handshakeComplete = true
    pendingMessages.forEach { postToPlayerPort(it) }
    pendingMessages.clear()
}
```

### `app/src/main/java/com/spotshield/app/SpotShieldStore.kt` (store, CRUD)

**Analog:** `app/src/main/java/com/spotshield/app/SpotShieldStore.kt` (existing)

**Store keys pattern** (lines 1-63):
```kotlin
// Source: [VERIFIED: app/src/main/java/com/spotshield/app/SpotShieldStore.kt:1-63]
object SpotShieldStore {
    private const val PREFS_NAME = "spotshield_store"
    
    // Persisted keys
    const val KEY_STATE = "state"           // Spotify session (EPHEMERAL)
    const val KEY_PLAYBACK = "playback"     // Playback prefs
    const val KEY_OPTIONS = "options"       // App options
    const val KEY_SAFETY = "safety"         // Safe mode, etc.
    const val KEY_THEME = "theme"           // Selected theme ID
    const val KEY_SCHEME = "scheme"         // Color scheme
    const val KEY_COLOR_OVERRIDES = "colorOverrides"
    const val KEY_EXTENSIONS = "extensions" // Enabled/disabled + consent
    const val KEY_SNIPPETS = "snippets"     // User CSS snippets
    const val KEY_CUSTOM_CSS = "customCSS"  // User custom CSS
    const val KEY_CREATIONS = "creations"   // User-created themes
    
    // Backup keys (ephemeral excluded)
    private val BACKUP_KEYS = setOf(
        KEY_THEME, KEY_SCHEME, KEY_COLOR_OVERRIDES, KEY_EXTENSIONS,
        KEY_SNIPPETS, KEY_CUSTOM_CSS, KEY_PLAYBACK, KEY_OPTIONS,
        KEY_SAFETY, KEY_CREATIONS
    )
    
    // Export backup (excludes ephemeral KEY_STATE)
    fun exportBackup(context: Context): JSONObject { ... }
    
    // Import backup (validates, merges)
    fun importBackup(context: Context, backup: JSONObject): Boolean { ... }
}
```

**Reset defaults pattern** (new addition):
```kotlin
fun resetDefaults(context: Context) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val editor = prefs.edit()
    // Clear theme/colors/snippets/CSS/playback prefs
    editor.remove(KEY_THEME)
    editor.remove(KEY_SCHEME)
    editor.remove(KEY_COLOR_OVERRIDES)
    editor.remove(KEY_SNIPPETS)
    editor.remove(KEY_CUSTOM_CSS)
    editor.remove(KEY_PLAYBACK)
    // Keep extensions enabled/disabled state (user choice)
    // KEY_EXTENSIONS preserved
    editor.apply()
}
```

### `extension/runtime/android-player-glue.js` (service, event-driven)

**Analog:** `extension/runtime/android-player-glue.js` (existing)

**Command handler pattern** (lines 112-145):
```javascript
// Source: [VERIFIED: extension/runtime/android-player-glue.js:112-145]
window.addEventListener('message', (event) => {
    if (event.data?.type === 'cmd') {
        switch (event.data.cmd) {
            case 'applyLayoutMode':
                window.__spotshieldAndroidApply(
                    event.data.state, 
                    event.data.cssMap, 
                    event.data.remote
                );
                break;
            case 'ensureCssMap':
                // Request css-map.json from native
                window.postMessage({ type: 'bridge_request', request: 'css-map' }, '*');
                break;
        }
    }
});
```

**SpotShieldCore compilePayload** (called by applyLayoutMode):
```javascript
// Source: [VERIFIED: extension/runtime/spotshield-core.ts:89-134]
function compilePayload(state, cssMap) {
    const variables = new Map();
    // Built-in theme variables
    Object.entries(BUILTIN_THEMES[state.themeId]?.colors ?? {}).forEach(([k, v]) => {
        variables.set(`--spice-${k}`, v);
    });
    // Custom color.ini overrides (higher precedence)
    Object.entries(state.colorOverrides ?? {}).forEach(([k, v]) => {
        variables.set(`--spice-${k}`, v);
    });
    return { cssVariables: Object.fromEntries(variables), cssMap };
}
```

### `scripts/build-bundle.mjs` (utility, batch)

**Analog:** `scripts/build-bundle.mjs` (existing)

**Bundle pattern** (lines 1-50):
```javascript
// Source: [VERIFIED: scripts/build-bundle.mjs:1-50]
import { readFile, writeFile, mkdir } from 'fs/promises';
import { glob } from 'glob';

async function buildBundle() {
    const assets = await glob('app/src/main/assets/ui/**/*');
    // Copy dashboard assets to build output
    for (const asset of assets) {
        const content = await readFile(asset);
        const outputPath = asset.replace('app/src/main/assets/', 'build/assets/');
        await mkdir(path.dirname(outputPath), { recursive: true });
        await writeFile(outputPath, content);
    }
    // Generate manifest
    const manifest = { version: Date.now(), assets: assets.map(a => a.replace('app/src/main/assets/', '')) };
    await writeFile('build/assets/manifest.json', JSON.stringify(manifest));
}
```

## Shared Patterns

### Bridge Message Protocol
**Source:** `app/src/main/java/com/spotshield/app/MainActivity.kt` (DashboardBridge) + `app/src/main/assets/ui/marketplace/dashboard.js`
**Apply to:** All bridge communication
```kotlin
// Kotlin side: @JavascriptInterface fun onMessage(json: String)
```
```javascript
// JS side: window.DashboardBridge.postMessage(JSON.stringify({ type, payload, id }))
```

### Store Key Management
**Source:** `app/src/main/java/com/spotshield/app/SpotShieldStore.kt`
**Apply to:** All settings persistence
```kotlin
// Key constants, BACKUP_KEYS set, export/import with ephemeral exclusion
```

### Theme Compilation Pipeline
**Source:** `extension/runtime/spotshield-core.ts` + `extension/runtime/android-player-glue.js`
**Apply to:** Theme/color application
```typescript
// compilePayload(state, cssMap) -> { cssVariables, cssMap }
// applyLayoutMode -> ensureCssMap -> __spotshieldAndroidApply -> compilePayload -> apply
```

### Build Asset Inclusion
**Source:** `scripts/build-bundle.mjs`
**Apply to:** Dashboard asset bundling
```javascript
// glob assets, copy to build/, generate manifest
```

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `app/src/androidTest/.../DashboardIntegrationTest.kt` | test | e2e | No existing cross-WebView integration tests |

## Metadata

**Analog search scope:** `app/src/main/`, `extension/runtime/`, `scripts/`
**Files scanned:** 7
**Pattern extraction date:** 2026-12-17