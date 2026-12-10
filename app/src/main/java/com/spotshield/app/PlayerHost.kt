package com.spotshield.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.PowerManager
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.spotshield.core.authentication.AuthSessionPolicy
import com.spotshield.core.browser.WebViewPolicy
import com.spotshield.core.diagnostics.DiagnosticsSnapshot
import com.spotshield.core.security.BridgeSecurityPolicy
import org.json.JSONObject
import java.nio.charset.StandardCharsets

/**
 * Owns the long-lived official Spotify Web Player WebView inside a MutableContextWrapper
 * so music playback continues uninterrupted across Activity lifecycle changes.
 */
class PlayerHost private constructor(activity: Activity) {

    interface Ui {
        fun showDashboard(show: Boolean)
        fun setSpotShieldButtonPresent(present: Boolean)
    }

    private val appContext: Context = activity.applicationContext
    private val contextWrapper = MutableContextWrapper(activity)
    private val main = Handler(Looper.getMainLooper())
    private val store = SpotShieldStore.get(appContext)
    private val bundleScript: String? = readAssetText(appContext, "spotshield-player.js")

    private var ui: Ui? = null
    private val web: WebView = WebView(contextWrapper)
    private var defaultWebViewUa: String = ""
    private var currentUaMode: WebViewPolicy.UserAgentMode = WebViewPolicy.UserAgentMode.MOBILE_VIEW
    private var usingAuthUa: Boolean = false
    private var authPopupDialog: Dialog? = null
    private var authPopupWeb: WebView? = null
    private var showedGoogleHelp: Boolean = false

    @Volatile
    private var hasSession: Boolean = false

    @Volatile
    private var latestRuntimeDiagnostics: JSONObject = JSONObject()

    @Volatile
    private var lastExtensionError: String = ""

    init {
        configureWebView()
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(web, true)
        }
        web.loadUrl(WebViewPolicy.PLAYER_URL)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings = web.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        @Suppress("DEPRECATION")
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.setSupportMultipleWindows(true)
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.textZoom = 105
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        defaultWebViewUa = settings.userAgentString
        currentUaMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
        settings.loadWithOverviewMode = (currentUaMode == WebViewPolicy.UserAgentMode.DESKTOP_VIEW)
        settings.textZoom = 100
        settings.userAgentString = WebViewPolicy.resolveUserAgent(currentUaMode, defaultWebViewUa)

        web.isFocusable = true
        web.isFocusableInTouchMode = true
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        web.setBackgroundColor(Color.BLACK)
        web.addJavascriptInterface(Bridge(), "SpotShieldAndroid")

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url ?: return true
                val raw = url.toString()
                if (!WebViewPolicy.isHttpsUrl(raw)) return true
                if (!WebViewPolicy.isAllowedPlayerNavigation(raw)) {
                    openExternal(url)
                    return true
                }
                if (request.isForMainFrame) {
                    val isAuth = WebViewPolicy.isAuthUrl(raw)
                    if (isAuth && !usingAuthUa) {
                        usingAuthUa = true
                        showedGoogleHelp = false
                        val authUa = WebViewPolicy.mobileChromeUserAgent(defaultWebViewUa)
                        if (view.settings.userAgentString != authUa) {
                            view.settings.userAgentString = authUa
                            view.loadUrl(raw)
                            return true
                        }
                    }
                    if (WebViewPolicy.isPlayerUrl(raw) && usingAuthUa) {
                        usingAuthUa = false
                        flushCookies()
                        currentUaMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
                        val targetUa = WebViewPolicy.resolveUserAgent(currentUaMode, defaultWebViewUa)
                        view.settings.loadWithOverviewMode = (currentUaMode == WebViewPolicy.UserAgentMode.DESKTOP_VIEW)
                        if (view.settings.userAgentString != targetUa) {
                            view.settings.userAgentString = targetUa
                            view.loadUrl(raw)
                            return true
                        }
                    }
                }
                return false
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime()
            }

            override fun onPageCommitVisible(view: WebView, url: String?) {
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (WebViewPolicy.isPlayerUrl(url)) {
                    usingAuthUa = false
                    flushCookies()
                    injectRuntime()
                } else if (WebViewPolicy.isAuthUrl(url)) {
                    flushCookies()
                    checkGoogleOAuthBlock(view, url)
                }
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                Log.w(TAG, "Spotify WebView renderer exited")
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val host = request.origin?.host
                val allowDrm = WebViewPolicy.isDrmOriginAllowed(host) &&
                    request.resources.contains(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID)
                if (allowDrm) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID))
                } else {
                    request.deny()
                }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val hostActivity = contextWrapper.baseContext as? Activity ?: return false
                dismissAuthPopup()

                val popup = createPopupWebView(hostActivity)
                val container = LinearLayout(hostActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    setBackgroundColor(Color.parseColor("#121212"))
                }
                val header = LinearLayout(hostActivity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(24, 16, 16, 16)
                    setBackgroundColor(Color.parseColor("#181818"))
                }
                val title = TextView(hostActivity).apply {
                    text = "Sign in to Spotify"
                    setTextColor(Color.WHITE)
                    textSize = 15f
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                }
                val closeBtn = Button(hostActivity).apply {
                    text = "Close"
                    setOnClickListener { dismissAuthPopup() }
                }
                header.addView(title)
                header.addView(closeBtn)
                container.addView(header)
                container.addView(popup, LinearLayout.LayoutParams(-1, -1))

                val dlg = Dialog(hostActivity, android.R.style.Theme_Black_NoTitleBar_Fullscreen).apply {
                    setContentView(container)
                    setOnDismissListener { cleanupPopupReferences() }
                }
                authPopupDialog = dlg
                authPopupWeb = popup
                dlg.show()

                transport.webView = popup
                resultMsg.sendToTarget()
                return true
            }

            override fun onCloseWindow(window: WebView?) {
                dismissAuthPopup()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createPopupWebView(hostActivity: Activity): WebView {
        val popup = WebView(hostActivity)
        popup.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            useWideViewPort = true
            loadWithOverviewMode = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = WebViewPolicy.mobileChromeUserAgent(defaultWebViewUa)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(popup, true)
        popup.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url ?: return true
                val raw = url.toString()
                if (!WebViewPolicy.isHttpsUrl(raw)) return true
                if (!WebViewPolicy.isAllowedPlayerNavigation(raw)) {
                    openExternal(url)
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView, url: String?) {
                flushCookies()
                checkGoogleOAuthBlock(view, url)
            }
        }
        popup.webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(window: WebView?) {
                dismissAuthPopup()
            }
        }
        return popup
    }

    private fun checkGoogleOAuthBlock(view: WebView, url: String?) {
        val host = WebViewPolicy.extractHost(url) ?: return
        if (!WebViewPolicy.hostMatchesDomain(host, "google.com") || showedGoogleHelp) return
        view.evaluateJavascript(
            "(function(){var t=(document.body&&document.body.innerText)||'';return /disallowed_useragent|doesn.{1,3}t comply with Google|403/i.test(t);})()"
        ) { res ->
            if (res == "true" && !showedGoogleHelp) {
                showedGoogleHelp = true
                val act = contextWrapper.baseContext as? Activity ?: return@evaluateJavascript
                act.runOnUiThread {
                    if (act.isFinishing || act.isDestroyed) return@runOnUiThread
                    AlertDialog.Builder(act)
                        .setTitle("Google Sign-In Restricted in WebView")
                        .setMessage(
                            "Google blocks 'Continue with Google' inside embedded Android browsers (403 disallowed_useragent).\n\n" +
                                "Instead, sign in with your Spotify Email & Password or a 6-digit Email Code. " +
                                "If your account uses Google only, tap 'Set Spotify Password' to create a password for your email."
                        )
                        .setPositiveButton("Back to Spotify Login") { _, _ ->
                            dismissAuthPopup()
                            navigateToLogin()
                        }
                        .setNeutralButton("Set Spotify Password") { _, _ ->
                            dismissAuthPopup()
                            usingAuthUa = true
                            web.settings.userAgentString = WebViewPolicy.mobileChromeUserAgent(defaultWebViewUa)
                            web.loadUrl("https://accounts.spotify.com/en/password-reset")
                        }
                        .setNegativeButton("Dismiss", null)
                        .show()
                }
            }
        }
    }

    private fun dismissAuthPopup() {
        authPopupDialog?.let { dlg ->
            if (dlg.isShowing) dlg.dismiss()
        }
        cleanupPopupReferences()
    }

    private fun cleanupPopupReferences() {
        authPopupDialog = null
        authPopupWeb?.destroy()
        authPopupWeb = null
    }

    fun navigateToLogin() {
        main.post {
            showedGoogleHelp = false
            usingAuthUa = true
            web.settings.userAgentString = WebViewPolicy.mobileChromeUserAgent(defaultWebViewUa)
            web.loadUrl("https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F")
        }
    }

    fun clearSessionCookiesAndLogin() {
        main.post {
            val cm = CookieManager.getInstance()
            cm.removeAllCookies {
                cm.flush()
                web.clearCache(true)
                navigateToLogin()
            }
        }
    }

    fun attach(activity: Activity, parent: ViewGroup, uiCallback: Ui) {
        ui = uiCallback
        contextWrapper.setBaseContext(activity)
        (web.parent as? ViewGroup)?.removeView(web)
        parent.addView(web, 0, ViewGroup.LayoutParams(-1, -1))
    }

    fun detach(activity: Activity) {
        if (contextWrapper.baseContext != activity) return
        dismissAuthPopup()
        ui = null
        (web.parent as? ViewGroup)?.removeView(web)
        flushCookies()
        if (PlaybackService.isPlaying()) {
            contextWrapper.setBaseContext(appContext)
        } else {
            destroyHost()
        }
    }

    private fun destroyHost() {
        dismissAuthPopup()
        web.destroy()
        synchronized(Companion) {
            if (instance === this) instance = null
        }
    }

    fun flushCookies() {
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
        }
    }

    fun reload() {
        main.post {
            val nextMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
            if (nextMode != currentUaMode || !usingAuthUa) {
                currentUaMode = nextMode
                if (!usingAuthUa) {
                    web.settings.loadWithOverviewMode = (nextMode == WebViewPolicy.UserAgentMode.DESKTOP_VIEW)
                    web.settings.userAgentString = WebViewPolicy.resolveUserAgent(nextMode, defaultWebViewUa)
                }
            }
            web.reload()
        }
    }

    fun goBack(): Boolean {
        if (authPopupDialog?.isShowing == true) {
            if (authPopupWeb?.canGoBack() == true) {
                authPopupWeb?.goBack()
            } else {
                dismissAuthPopup()
            }
            return true
        }
        if (!web.canGoBack()) return false
        web.goBack()
        return true
    }

    fun injectRuntime() {
        val js = bundleScript ?: return
        web.evaluateJavascript(js, null)
        pushState()
    }

    fun pushState() {
        if (!WebViewPolicy.isPlayerUrl(web.url)) return
        try {
            val stateObj = store.opt("state") as? JSONObject
            val safeState = if (stateObj != null) JSONObject(stateObj.toString()) else JSONObject()
            safeState.optJSONObject("options")?.remove("githubToken")
            val cssMapJson = (store.opt("cssMap") as? JSONObject)?.optJSONObject("map")?.toString() ?: "null"
            val remoteJson = (store.opt("remote") as? JSONObject)?.optJSONObject("data")?.toString() ?: "null"
            val script = "window.__spotshieldAndroidApply&&window.__spotshieldAndroidApply($safeState,$cssMapJson,$remoteJson)"
            web.evaluateJavascript(script, null)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to push state into Spotify WebView", e)
        }
    }

    fun dispatchCommand(cmd: String) {
        main.post {
            val quoted = JSONObject.quote(cmd)
            web.evaluateJavascript(
                "window.__spotshieldCommand&&window.__spotshieldCommand($quoted)",
                null
            )
        }
    }

    fun buildDiagnosticsText(): String {
        val diag = latestRuntimeDiagnostics
        val auth = AuthSessionPolicy.classifyAccount(
            signedIn = hasSession || diag.optJSONObject("authStatus")?.optBoolean("hasToken", false) == true,
            productTier = ""
        )
        val pm = appContext.getSystemService(PowerManager::class.java)
        val batteryUnrestricted = pm?.isIgnoringBatteryOptimizations(appContext.packageName) ?: false

        var loadedCount = 0
        var crashedCount = 0
        val extArr = diag.optJSONArray("extensions")
        if (extArr != null) {
            for (i in 0 until extArr.length()) {
                val item = extArr.optJSONObject(i) ?: continue
                when (item.optString("status", "")) {
                    "loaded" -> loadedCount++
                    "crashed", "skipped" -> crashedCount++
                }
            }
        }
        val webViewVer = try { WebView.getCurrentWebViewPackage()?.versionName ?: "" } catch (_: Exception) { "" }
        val model = DiagnosticsSnapshot(
            appVersion = SpotShieldApp.getVersionName(appContext),
            androidApi = Build.VERSION.SDK_INT,
            deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
            webViewVersion = webViewVer,
            safeMode = diag.optBoolean("safeMode", false),
            reactDetected = diag.optBoolean("reactDetected", false),
            platformDetected = diag.optBoolean("platformDetected", false),
            playerApiReady = diag.optBoolean("playerApiReady", false),
            accountTier = auth.name,
            activeTheme = diag.optString("activeTheme", ""),
            enabledExtensionsCount = loadedCount,
            crashedExtensionsCount = crashedCount,
            cssMapEntries = diag.optInt("cssMapEntries", 0),
            adsDetectedCount = 0,
            lastError = lastExtensionError
        )
        val extra = buildString {
            appendLine(model.formatSummary())
            appendLine("Widevine DRM Allowed: ${WebViewPolicy.isDrmOriginAllowed(WebViewPolicy.PLAYER_HOST)}")
            append("Battery Unrestricted: $batteryUnrestricted")
        }
        return AuthSessionPolicy.redactSensitiveText(extra)
    }

    private fun openExternal(uri: Uri) {
        try {
            appContext.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
        }
    }

    inner class Bridge {
        @JavascriptInterface
        fun post(json: String?) {
            if (json.isNullOrBlank()) return
            try {
                val msg = JSONObject(json)
                val type = msg.optString("type", "")
                if (!BridgeSecurityPolicy.isAllowedPlayerMessageType(type)) return

                when (type) {
                    "chrome" -> {
                        val visible = msg.optBoolean("spectraButton", false)
                        main.post { ui?.setSpotShieldButtonPresent(visible) }
                    }
                    "openDashboard" -> {
                        main.post { ui?.showDashboard(true) }
                    }
                    "track" -> handleTrackMessage(msg)
                    "diagnostics" -> {
                        latestRuntimeDiagnostics = msg.optJSONObject("diagnostics") ?: JSONObject()
                    }
                    "extensionError" -> {
                        val extName = BridgeSecurityPolicy.clipText(msg.optString("name", "unknown"), 80)
                        val err = AuthSessionPolicy.redactSensitiveText(
                            BridgeSecurityPolicy.clipText(msg.optString("error", ""), 200)
                        )
                        lastExtensionError = "$extName: $err"
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Ignored malformed bridge message", e)
            }
        }
    }

    private fun handleTrackMessage(msg: JSONObject) {
        hasSession = true
        PlaybackService.update(
            appContext,
            PlaybackService.Track(
                title = BridgeSecurityPolicy.clipText(msg.optString("title", ""), 200),
                artist = BridgeSecurityPolicy.clipText(msg.optString("artist", ""), 200),
                album = BridgeSecurityPolicy.clipText(msg.optString("album", ""), 200),
                artUrl = BridgeSecurityPolicy.sanitizeImageUrl(msg.optString("art", "")),
                playing = msg.optBoolean("playing", false),
                durationMs = msg.optLong("duration", 0L).coerceAtLeast(0L),
                positionMs = msg.optLong("position", 0L).coerceAtLeast(0L)
            )
        )
    }

    companion object {
        private const val TAG = "SpotShieldPlayerHost"

        // Intentionally outlives Activity windows via MutableContextWrapper reset to applicationContext in detach().
        @SuppressLint("StaticFieldLeak")
        @Volatile
        private var instance: PlayerHost? = null

        fun get(activity: Activity): PlayerHost {
            return instance ?: synchronized(this) {
                instance ?: PlayerHost(activity).also { instance = it }
            }
        }

        fun hasActiveHost(): Boolean = instance != null

        fun control(cmd: String) {
            instance?.dispatchCommand(cmd)
        }

        private fun readAssetText(context: Context, assetPath: String): String? {
            return try {
                context.assets.open(assetPath).use { input ->
                    String(input.readBytes(), StandardCharsets.UTF_8)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to read asset: $assetPath", e)
                null
            }
        }
    }
}
