package com.spotshield.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Insets
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import com.spotshield.core.browser.WebViewPolicy
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

/**
 * Main container hosting the Spotify Web Player (via PlayerHost) and the isolated
 * SpotShield Dashboard (served locally under appassets.androidplatform.net).
 */
class MainActivity : Activity(), PlayerHost.Ui {

    private val main = Handler(Looper.getMainLooper())
    private lateinit var store: SpotShieldStore
    private lateinit var player: PlayerHost
    private lateinit var dash: WebView
    private lateinit var iframeWebView: WebView
    private lateinit var fab: ImageButton
    private var dashLoaded = false
    private var pageHasSpotShieldButton = false
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var backCallback: OnBackInvokedCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = SpotShieldStore.get(this)
        val isDebugBuild = BuildConfig.DEBUG && (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        WebView.setWebContentsDebuggingEnabled(isDebugBuild)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            setOnApplyWindowInsetsListener { v, insets ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    val i: Insets = insets.getInsets(
                        WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()
                    )
                    v.setPadding(i.left, i.top, i.right, i.bottom)
                } else {
                    @Suppress("DEPRECATION")
                    v.setPadding(
                        insets.systemWindowInsetLeft,
                        insets.systemWindowInsetTop,
                        insets.systemWindowInsetRight,
                        insets.systemWindowInsetBottom
                    )
                }
                insets
            }
        }
        setContentView(root)

        player = PlayerHost.get(this)
        player.attach(this, root, this)

        dash = WebView(this)
        setupDashboard(dash)
        dash.visibility = View.GONE
        root.addView(dash, FrameLayout.LayoutParams(-1, -1))

        iframeWebView = WebView(this)
        iframeWebView.id = View.generateViewId()
        setupIframeWebView(iframeWebView)
        iframeWebView.visibility = View.GONE
        root.addView(iframeWebView, FrameLayout.LayoutParams(-1, -1))

        fab = createFab().also { btn ->
            val lp = FrameLayout.LayoutParams(dp(40), dp(40), Gravity.TOP or Gravity.END).apply {
                setMargins(0, dp(12), dp(14), 0)
            }
            root.addView(btn, lp)
            btn.bringToFront()
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val cb = OnBackInvokedCallback { handleBackNavigation() }
            backCallback = cb
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb)
            requestNotificationsOnce()
        }

        ensureCssMap(force = false)
        if (ACTION_OPEN_DASHBOARD == intent?.action) {
            showDashboard(true)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (ACTION_OPEN_DASHBOARD == intent.action) {
            showDashboard(true)
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        updateFabVisibility()
        player.onViewportResized()
    }

    override fun onStop() {
        super.onStop()
        player.flushCookies()
    }

    override fun onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backCallback?.let { onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it) }
        }
        dash.destroy()
        player.detach(this)
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        handleBackNavigation()
    }

    private fun handleBackNavigation() {
        if (dash.visibility == View.VISIBLE) {
            showDashboard(false)
            return
        }
        if (player.goBack()) return
        if (PlaybackService.isPlaying()) {
            moveTaskToBack(true)
        } else {
            finish()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupDashboard(web: WebView) {
        val settings = web.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        web.setBackgroundColor(Color.parseColor("#0D1510"))
        web.addJavascriptInterface(DashboardBridge(), "SpotShieldNative")

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url?.toString() ?: return null
                if (!WebViewPolicy.isDashboardAssetUrl(url)) return null
                val cleanPath = WebViewPolicy.sanitizeAssetPath(request.url?.path)
                    ?: return WebResourceResponse("text/plain", "UTF-8", null)
                return try {
                    val stream: InputStream = assets.open(cleanPath)
                    WebResourceResponse(mimeTypeFor(cleanPath), "UTF-8", stream)
                } catch (_: Exception) {
                    WebResourceResponse("text/plain", "UTF-8", null)
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url ?: return true
                val raw = u.toString()
                if (WebViewPolicy.isDashboardAssetUrl(raw)) return false
                if (WebViewPolicy.isHttpsUrl(raw)) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, u))
                    } catch (_: Exception) {
                    }
                }
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/json"
                }
                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_FILE_IMPORT)
                    true
                } catch (_: Exception) {
                    fileChooserCallback = null
                    false
                }
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE_IMPORT) {
            val cb = fileChooserCallback
            fileChooserCallback = null
            if (cb != null) {
                val uri = if (resultCode == RESULT_OK) data?.data else null
                cb.onReceiveValue(if (uri != null) arrayOf(uri) else null)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupIframeWebView(web: WebView) {
        val settings = web.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        web.setBackgroundColor(Color.parseColor("#0D1510"))
        web.addJavascriptInterface(DashboardBridge(), "DashboardBridge")

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                view?.evaluateJavascript(bridgeInjectionScript, null)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url ?: return true
                val raw = u.toString()
                if (WebViewPolicy.isHttpsUrl(raw)) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, u))
                    } catch (_: Exception) {
                    }
                }
                return true
            }
        }

        web.loadUrl("https://open.spotify.com/")
    }

    private val bridgeInjectionScript = """
        (function() {
            if (window.__spotshieldInjected) return;
            window.__spotshieldInjected = true;

            window.__spotshieldAndroidApply = function(state, cssMap, remote) {
                console.log('[SpotShield] applyLayoutMode received', state);
                if (window.SpotShieldCore && window.SpotShieldCore.compilePayload) {
                    var payload = window.SpotShieldCore.compilePayload(state, cssMap);
                    if (payload && payload.cssVariables) {
                        var styleEl = document.getElementById('spotshield-theme');
                        if (!styleEl) {
                            styleEl = document.createElement('style');
                            styleEl.id = 'spotshield-theme';
                            document.head.appendChild(styleEl);
                        }
                        var css = '';
                        for (var key in payload.cssVariables) {
                            css += key + ': ' + payload.cssVariables[key] + ';';
                        }
                        styleEl.textContent = ':root {' + css + '}';
                    }
                }
            };

            window.__spotshieldRequestCssMap = function() {
                console.log('[SpotShield] ensureCssMap requested');
                if (window.DashboardBridge && window.DashboardBridge.postMessage) {
                    window.DashboardBridge.postMessage(JSON.stringify({ type: 'cssMapResponse', cssMap: window.__spotshieldCssMap || {} }));
                }
            };

            if (window.DashboardBridge) return;
            window.DashboardBridge = {
                postMessage: function(message) {
                    if (window.DashboardBridge && window.DashboardBridge.onMessage) {
                        window.DashboardBridge.onMessage(message);
                    } else {
                        window.__spotshieldQueue = window.__spotshieldQueue || [];
                        window.__spotshieldQueue.push(message);
                    }
                }
            };
            if (window.__spotshieldQueue) {
                window.__spotshieldQueue.forEach(function(msg) { window.DashboardBridge.onMessage(msg); });
                window.__spotshieldQueue = [];
            }
        })();
    """.trimIndent()

    override fun showDashboard(show: Boolean) {
        if (show && !dashLoaded) {
            dashLoaded = true
            dash.loadUrl(WebViewPolicy.DASHBOARD_URL)
        }
        dash.visibility = if (show) View.VISIBLE else View.GONE
        updateFabVisibility()
    }

    override fun setSpotShieldButtonPresent(present: Boolean) {
        pageHasSpotShieldButton = present
        updateFabVisibility()
    }

    private fun updateFabVisibility() {
        val visible = dash.visibility != View.VISIBLE && !pageHasSpotShieldButton
        fab.visibility = if (visible) View.VISIBLE else View.GONE
    }

    private fun createFab(): ImageButton {
        val bg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#CC14261B"))
            setStroke(dp(1), Color.parseColor("#991ED760"))
        }
        return ImageButton(this).apply {
            setImageResource(R.drawable.ic_stat_spotshield)
            background = bg
            contentDescription = getString(R.string.cd_open_dashboard)
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnClickListener { showDashboard(true) }
        }
    }

    private fun ensureCssMap(force: Boolean) {
        val existing = store.opt("cssMap") as? JSONObject
        val age = System.currentTimeMillis() - (existing?.optLong("fetchedAt", 0L) ?: 0L)
        if (!force && existing != null && existing.has("map") && age < CSS_MAP_TTL_MS) return

        Thread {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(CSS_MAP_URL).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8_000
                    readTimeout = 8_000
                }
                if (conn.responseCode !in 200..299) return@Thread
                val body = conn.inputStream.use { String(it.readBytes(), StandardCharsets.UTF_8) }
                val mapObj = JSONObject(body)
                val wrapper = JSONObject().put("fetchedAt", System.currentTimeMillis()).put("map", mapObj)
                store.set(JSONObject().put("cssMap", wrapper).toString())
                main.post { player.pushState() }
            } catch (_: Exception) {
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    private fun requestNotificationsOnce() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
        val prefs = getSharedPreferences("spotshield_ui", MODE_PRIVATE)
        if (prefs.getBoolean("asked_notifications", false)) return
        prefs.edit().putBoolean("asked_notifications", true).apply()
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF_PERMISSION)
    }

    private fun saveBackupToDownloads(rawName: String, content: String): Boolean {
        val safeName = File(rawName.ifBlank { "spotshield-backup.json" }).name
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
        val bytes = content.toByteArray(StandardCharsets.UTF_8)
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
                contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                true
            } else {
                @Suppress("DEPRECATION")
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                dir.mkdirs()
                FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun openBatteryOptimizationSettings() {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", packageName, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            startActivity(intent)
        } catch (_: Exception) {
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun mimeTypeFor(path: String): String = when {
        path.endsWith(".html") -> "text/html"
        path.endsWith(".css") -> "text/css"
        path.endsWith(".js") || path.endsWith(".mjs") -> "application/javascript"
        path.endsWith(".json") -> "application/json"
        path.endsWith(".svg") -> "image/svg+xml"
        path.endsWith(".png") -> "image/png"
        path.endsWith(".woff2") -> "font/woff2"
        else -> "application/octet-stream"
    }

    inner class DashboardBridge {
        @JavascriptInterface
        fun storageGet(keysJson: String?): String = store.get(keysJson).toString()

        @JavascriptInterface
        fun storageSet(valuesJson: String?) {
            val changes = store.set(valuesJson)
            if (changes.length() == 0) return
            val changesString = changes.toString()
            main.post {
                player.pushState()
                dash.evaluateJavascript(
                    "window.__spotshieldStorageChanged&&window.__spotshieldStorageChanged($changesString)",
                    null
                )
            }
        }

        @JavascriptInterface
        fun sendMessage(msgJson: String?): String {
            return try {
                val msg = JSONObject(msgJson ?: "{}")
                when (msg.optString("type", "")) {
                    "reloadSpotifyTabs" -> {
                        main.post { player.reload(forceReload = true) }
                        JSONObject().put("ok", true).toString()
                    }
                    "applyLayoutMode" -> {
                        val payload = msg.optJSONObject("payload")
                        main.post { player.dispatchCommand("applyLayoutMode", payload) }
                        if (payload != null) {
                            main.post {
                                val js = "window.__spotshieldAndroidApply && window.__spotshieldAndroidApply(" +
                                    JSONObject().put("themeId", payload.optString("themeId", "")).put("colorScheme", payload.optString("colorScheme", "auto")).put("colorOverrides", payload.optJSONObject("colorOverrides") ?: JSONObject()).toString() +
                                    ");"
                                iframeWebView.evaluateJavascript(js, null)
                            }
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    "ensureCssMap" -> {
                        main.post { player.dispatchCommand("ensureCssMap", msg.optJSONObject("payload")) }
                        main.post {
                            iframeWebView.evaluateJavascript("window.__spotshieldRequestCssMap && window.__spotshieldRequestCssMap();", null)
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    "setTheme" -> {
                        val payload = msg.optJSONObject("payload")
                        val themeId = payload?.optString("themeId", "") ?: ""
                        val colorScheme = payload?.optString("colorScheme", "auto")
                        val colorOverrides = payload?.optJSONObject("colorOverrides") ?: JSONObject()
                        store.setTheme(themeId)
                        store.setColorScheme(colorScheme)
                        store.setColorOverrides(colorOverrides)
                        main.post { player.dispatchCommand("applyLayoutMode", payload) }
                        main.post {
                            val js = "window.__spotshieldAndroidApply && window.__spotshieldAndroidApply(" +
                                JSONObject().put("themeId", themeId).put("colorScheme", colorScheme).put("colorOverrides", colorOverrides).toString() +
                                ");"
                            iframeWebView.evaluateJavascript(js, null)
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    "setColorScheme" -> {
                        val payload = msg.optJSONObject("payload")
                        val colorScheme = payload?.optString("scheme", "auto") ?: "auto"
                        val themeId = store.getTheme() ?: ""
                        val colorOverrides = store.getColorOverrides() ?: JSONObject()
                        store.setColorScheme(colorScheme)
                        main.post { player.dispatchCommand("applyLayoutMode", JSONObject().put("themeId", themeId).put("colorScheme", colorScheme).put("colorOverrides", colorOverrides)) }
                        main.post {
                            val js = "window.__spotshieldAndroidApply && window.__spotshieldAndroidApply(" +
                                JSONObject().put("themeId", themeId).put("colorScheme", colorScheme).put("colorOverrides", colorOverrides).toString() +
                                ");"
                            iframeWebView.evaluateJavascript(js, null)
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    "getExtensions" -> {
                        val extensions = store.getExtensions(context)
                        val jsonArray = JSONArray()
                        extensions.forEach { ext ->
                            jsonArray.put(JSONObject().apply {
                                put("id", ext.id)
                                put("name", ext.name)
                                put("description", ext.description)
                                put("version", ext.version)
                                put("enabled", ext.enabled)
                                put("consented", ext.consented)
                                put("riskLevel", ext.riskLevel)
                            })
                        }
                        sendResponse(id, JSONObject().put("extensions", jsonArray))
                    }

                    "enableExtension" -> {
                        val extId = msg.getString("extId")
                        store.setExtensionEnabled(context, extId, true)
                        extensionSandboxHost?.reloadExtensions()
                        sendResponse(id, JSONObject().put("success", true))
                    }

                    "disableExtension" -> {
                        val extId = msg.getString("extId")
                        store.setExtensionEnabled(context, extId, false)
                        extensionSandboxHost?.reloadExtensions()
                        sendResponse(id, JSONObject().put("success", true))
                    }

                    "requestExtensionConsent" -> {
                        val extId = msg.getString("extId")
                        showExtensionConsentDialog(extId) { granted ->
                            if (granted) {
                                store.setExtensionConsented(context, extId, true)
                            }
                            sendResponse(id, JSONObject().put("granted", granted))
                        }
                    }
                    "getSnippets" -> {
                        val snippets = store.getSnippets(context)
                        sendResponse(id, JSONObject().put("snippets", snippets))
                    }
                    "setSnippets" -> {
                        val snippets = msg.getString("snippets")
                        store.setSnippets(context, snippets)
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "applySnippets" -> {
                        val snippets = msg.getString("snippets")
                        player.dispatchCommand("applySnippets", JSONObject().put("snippets", snippets))
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "getCustomCSS" -> {
                        val customCSS = store.getCustomCSS(context)
                        sendResponse(id, JSONObject().put("customCSS", customCSS))
                    }
                    "setCustomCSS" -> {
                        val customCSS = msg.getString("customCSS")
                        store.setCustomCSS(context, customCSS)
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "applyCustomCSS" -> {
                        val customCSS = msg.getString("customCSS")
                        player.dispatchCommand("applyCustomCSS", JSONObject().put("customCSS", customCSS))
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "getSettings" -> {
                        val settings = JSONObject().apply {
                            put("userAgentMode", store.getUserAgentMode(context))
                            put("safeMode", store.getSafeMode(context))
                            put("hideUpgradeBanners", store.getHideUpgradeBanners(context))
                            put("backgroundPlayback", store.getBackgroundPlayback(context))
                            put("pauseOnNoisyAudio", store.getPauseOnNoisyAudio(context))
                            put("resumeOnHeadphones", store.getResumeOnHeadphones(context))
                            put("resumeOnHeadphones", store.getResumeOnHeadphones(context))
                            put("mobileResponsiveLayout", store.getMobileResponsiveLayout(context))
                        }
                        sendResponse(id, JSONObject().put("settings", settings))
                    }
                    "setUserAgentMode" -> {
                        val mode = msg.getString("mode")
                        store.setUserAgentMode(context, mode)
                        activity.updateWebViewUserAgent(mode)
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "setSafeMode" -> {
                        val enabled = msg.getBoolean("enabled")
                        store.setSafeMode(context, enabled)
                        extensionSandboxHost?.setSafeMode(enabled)
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "setHideUpgradeBanners" -> {
                        val enabled = msg.getBoolean("enabled")
                        store.setHideUpgradeBanners(context, enabled)
                        player.dispatchCommand("setHideUpgradeBanners", JSONObject().put("enabled", enabled))
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "exportBackup" -> {
                        val backup = store.exportBackup(context)
                        sendResponse(id, JSONObject().put("backup", backup))
                    }
                    "importBackup" -> {
                        val backup = msg.getJSONObject("backup")
                        val success = store.importBackup(context, backup)
                        if (success) {
                            activity.reloadSettings()
                        }
                        sendResponse(id, JSONObject().put("success", success))
                    }
                    "resetDefaults" -> {
                        store.resetDefaults(context)
                        activity.reloadSettings()
                        sendResponse(id, JSONObject().put("success", true))
                    }
                    "appInfo" -> {
                        JSONObject()
                            .put("version", SpotShieldApp.getVersionName(this@MainActivity))
                            .put("platform", "android")
                            .toString()
                    }
                    "openDashboard" -> {
                        main.post { showDashboard(true) }
                        JSONObject().put("ok", true).toString()
                    }
                    "closeDashboard" -> {
                        main.post { showDashboard(false) }
                        JSONObject().put("ok", true).toString()
                    }
                    "saveFile" -> {
                        val ok = saveBackupToDownloads(
                            msg.optString("name", "spotshield-backup.json"),
                            msg.optString("content", "{}")
                        )
                        JSONObject().put("ok", ok).toString()
                    }
                    "getDiagnostics" -> {
                        JSONObject().put("text", player.buildDiagnosticsText()).toString()
                    }
                    "getPlaybackAudit" -> {
                        player.buildPlaybackAuditJson().toString()
                    }
                    "playerCommand" -> {
                        val cmd = msg.optString("cmd", "")
                        if (cmd.isNotBlank()) player.dispatchCommand(cmd)
                        JSONObject().put("ok", cmd.isNotBlank()).toString()
                    }
                    "openBatterySettings" -> {
                        main.post { openBatteryOptimizationSettings() }
                        JSONObject().put("ok", true).toString()
                    }
                    "openLogin" -> {
                        main.post {
                            showDashboard(false)
                            player.navigateToLogin()
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    "openLikedSongs" -> {
                        main.post {
                            showDashboard(false)
                            player.dispatchCommand("openLikedSongs")
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    "clearCookies" -> {
                        main.post {
                            showDashboard(false)
                            player.clearSessionCookiesAndLogin()
                        }
                        JSONObject().put("ok", true).toString()
                    }
                    else -> "{}"
                }
            } catch (_: Exception) {
                "{}"
            }
        }
    }

    companion object {
        private const val ACTION_OPEN_DASHBOARD = "com.spotshield.app.OPEN_DASHBOARD"
        private const val CSS_MAP_URL = "https://raw.githubusercontent.com/spicetify/cli/main/css-map.json"
        private const val CSS_MAP_TTL_MS = 24L * 60 * 60 * 1000
        private const val REQ_FILE_IMPORT = 1001
        private const val REQ_NOTIF_PERMISSION = 1002
    }
}
