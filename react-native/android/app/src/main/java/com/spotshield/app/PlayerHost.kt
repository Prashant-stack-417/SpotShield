package com.spotshield.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.Dialog
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebMessage
import android.webkit.WebMessagePort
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
import com.spotshield.modules.mediasession.PlaybackCapabilities
import com.spotshield.modules.mediasession.PlaybackCapabilities.QueueEntry
import com.spotshield.modules.mediasession.PlaybackCapabilities.SessionSnapshot
import com.spotshield.modules.mediasession.PlaybackCapabilities.WebRestrictions
import com.spotshield.modules.queue.QueueInspector
import com.spotshield.modules.shuffle.ShuffleOrderVerifier
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

/**
 * Owns the long-lived official Spotify Web Player WebView inside a MutableContextWrapper
 * and routes third-party extensions exclusively through ExtensionSandboxHost.
 *
 * Uses WebMessageChannel (API 28+) instead of addJavascriptInterface on open.spotify.com
 * so third-party code cannot inspect or invoke a global native bridge object.
 */
class PlayerHost private constructor(activity: Activity) {

    interface HostListener {
        fun onConnection(status: String)
        fun onTrackChanged(trackJson: String)
        fun onPlaybackAuditChanged(auditJson: String)
        fun onOpenDashboardRequested()
        fun onStateChanged(stateJson: String)
        fun onOverlayStateChanged(open: Boolean)
        fun onRendererGone(didCrash: Boolean)
    }

    private val appContext: Context = activity.applicationContext
    private val contextWrapper = MutableContextWrapper(activity)
    private val main = Handler(Looper.getMainLooper())
    private val store = SpotShieldStore.get(appContext)
    private val bundleScript: String? = readAssetText(appContext, "spotshield-player.js")

    @Volatile
    private var listener: HostListener? = null

    private var web: WebView = WebView(contextWrapper)
    private var playerPort: WebMessagePort? = null
    private var defaultWebViewUa: String = ""
    private var currentUaMode: WebViewPolicy.UserAgentMode = WebViewPolicy.UserAgentMode.MOBILE_VIEW
    private var usingAuthUa: Boolean = false
    private var authPopupDialog: Dialog? = null
    private var authPopupWeb: WebView? = null
    private var showedGoogleHelp: Boolean = false
    private val shuffleOrderVerifier = ShuffleOrderVerifier(maxHistory = 20)

    private val sandboxStatuses = HashMap<String, JSONObject>()
    private val uiCatalogPending = HashMap<String, (String) -> Unit>()
    private val sandboxHost: ExtensionSandboxHost = ExtensionSandboxHost(
        appContext,
        object : ExtensionSandboxHost.Callback {
            override fun onSandboxError(extId: String, name: String, error: String) {
                lastExtensionError = "$name: $error"
                if (extId.isNotBlank()) {
                    sandboxStatuses[extId] = JSONObject()
                        .put("id", extId)
                        .put("name", name)
                        .put("status", "crashed")
                        .put("error", error)
                }
            }

            override fun onSandboxStatus(status: JSONObject) {
                val id = status.optString("id", "")
                if (id.isNotBlank()) sandboxStatuses[id] = status
            }

            override fun onForwardRpc(
                reqId: String,
                extId: String,
                op: String,
                args: JSONObject,
                permissions: Set<String>
            ) {
                main.post {
                    val payload = JSONObject()
                        .put("type", "rpc")
                        .put("reqId", reqId)
                        .put("extId", extId)
                        .put("op", op)
                        .put("args", args)
                        .put("permissions", JSONArray(permissions.toList()))
                    postToPlayerPort(payload)
                }
            }
        }
    )

    @Volatile
    private var hasSession: Boolean = false

    @Volatile
    private var latestRuntimeDiagnostics: JSONObject = JSONObject()

    @Volatile
    private var lastExtensionError: String = ""

    @Volatile
    private var hasOpenOverlay: Boolean = false

    private var latestTrack: PlaybackService.Track = PlaybackService.Track()
    private var latestCapabilities = PlaybackCapabilities.evaluate(SessionSnapshot(hasSession = false))
    private var latestQueueState = QueueInspector.QueueState()
    private var latestRestrictions = WebRestrictions()
    private var latestShuffleEnabled = false
    private var latestSmartShuffleEnabled = false
    private var latestRepeatMode = 0
    private var latestLastControlResult: JSONObject? = null

    @Volatile
    private var handshakeInProgress = false

    @Volatile
    private var handshakeConfirmed = false

    @Volatile
    var connection = "loading"
        private set

    private fun publishConnection(status: String) {
        connection = status
        listener?.onConnection(status)
    }
    private var handshakeRetryCount = 0
    private val maxHandshakeRetries = 3
    private val handshakeTimeoutMs = 3000L

    init {
        configureWebView()
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(web, true)
        }
        web.loadUrl(WebViewPolicy.PLAYER_URL)
        startBridgeHealthCheck()
    }

    fun setListener(hostListener: HostListener?) {
        listener = hostListener
    }

    fun notifyDashboardRequested() {
        main.post { listener?.onOpenDashboardRequested() }
    }

    fun notifyStateChanged() {
        val json = store.getAll()
        main.post { listener?.onStateChanged(json) }
    }

    private fun startBridgeHealthCheck() {
        main.postDelayed(object : Runnable {
            override fun run() {
                if (WebViewPolicy.isPlayerUrl(web.url)) {
                    if (playerPort == null || handshakeInProgress || !handshakeConfirmed) {
                        Log.w(
                            TAG,
                            "Bridge health check re-establishing: port=${playerPort != null}, inProgress=$handshakeInProgress, confirmed=$handshakeConfirmed"
                        )
                        attachWebMessageChannel()
                    }
                }
                main.postDelayed(this, 10_000)
            }
        }, 10_000)
    }

    private fun useDesktopViewport(mode: WebViewPolicy.UserAgentMode): Boolean {
        val config = store.readPlaybackConfig()
        return mode == WebViewPolicy.UserAgentMode.DESKTOP_VIEW ||
            (config.userAgentMode == "native_mobile_shell" && !config.mobileResponsiveLayout)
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
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        defaultWebViewUa = settings.userAgentString
        currentUaMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
        settings.loadWithOverviewMode = useDesktopViewport(currentUaMode)
        settings.userAgentString = WebViewPolicy.resolveUserAgent(currentUaMode, defaultWebViewUa)

        web.isFocusable = true
        web.isFocusableInTouchMode = true
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        web.setBackgroundColor(Color.BLACK)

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
                        view.settings.loadWithOverviewMode = false
                        val authUa = defaultWebViewUa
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
                        view.settings.loadWithOverviewMode = useDesktopViewport(currentUaMode)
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
                if (view !== web) return
                invalidateChannel()
                if (WebViewPolicy.isAuthUrl(url)) resetSession()
                else publishConnection("loading")
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime(installChannel = false)
            }

            override fun onPageCommitVisible(view: WebView, url: String?) {
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime(installChannel = true)
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (WebViewPolicy.isPlayerUrl(url)) {
                    usingAuthUa = false
                    flushCookies()
                    injectRuntime(installChannel = true)
                } else if (WebViewPolicy.isAuthUrl(url)) {
                    flushCookies()
                    checkGoogleOAuthBlock(view, url)
                }
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                val crashed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    detail?.didCrash() ?: false
                } else {
                    false
                }
                Log.w(TAG, "Spotify WebView renderer exited (didCrash=$crashed)")
                if (view !== web) return true
                lastExtensionError = "Spotify WebView renderer exited (didCrash=$crashed)."
                val parent = web.parent as? ViewGroup
                parent?.removeView(web)
                web.destroy()
                try { playerPort?.close() } catch (_: Exception) {}
                playerPort = null
                handshakeInProgress = false
                handshakeConfirmed = false
                failPendingCatalogRequests("Spotify WebView renderer exited.")
                listener?.onRendererGone(crashed)
                resetSession()
                web = WebView(contextWrapper)
                configureWebView()
                parent?.addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                publishConnection("loading")
                web.loadUrl(WebViewPolicy.PLAYER_URL)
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

    private fun attachWebMessageChannel() {
        if (!WebViewPolicy.isPlayerUrl(web.url)) return
        if (handshakeInProgress || handshakeConfirmed) return
        try {
            playerPort?.close()
            val ports = web.createWebMessageChannel()
            val local = ports[0]
            val remote = ports[1]
            playerPort = local
            handshakeInProgress = true
            handshakeConfirmed = false
            local.setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                override fun onMessage(port: WebMessagePort, message: WebMessage?) {
                    if (playerPort === port) handleBridgeMessage(message?.data)
                }
            }, main)
            val handshake = java.util.UUID.randomUUID().toString()
            web.evaluateJavascript("window.__spotshieldExpectChannel?.(" + JSONObject.quote(handshake) + ")") {
                if (playerPort === local && WebViewPolicy.isPlayerUrl(web.url)) {
                    web.postWebMessage(WebMessage(handshake, arrayOf(remote)), Uri.parse(WebViewPolicy.PLAYER_URL))
                    main.postDelayed({
                        if (playerPort === local && handshakeInProgress && !handshakeConfirmed) {
                            handshakeRetryCount++
                            if (handshakeRetryCount <= maxHandshakeRetries) {
                                Log.w(TAG, "WebMessageChannel handshake timeout, retry $handshakeRetryCount/$maxHandshakeRetries")
                                handshakeInProgress = false
                                attachWebMessageChannel()
                            } else {
                                Log.e(TAG, "WebMessageChannel handshake failed after $maxHandshakeRetries retries")
                                handshakeInProgress = false
                                handshakeRetryCount = 0
                                playerPort?.close()
                                playerPort = null
                            }
                        }
                    }, handshakeTimeoutMs)
                } else {
                    remote.close()
                    if (playerPort === local) handshakeInProgress = false
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to install player WebMessageChannel", e)
            handshakeInProgress = false
        }
    }

    private fun postToPlayerPort(obj: JSONObject) {
        try {
            playerPort?.postMessage(WebMessage(obj.toString()))
        } catch (_: Exception) {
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
            userAgentString = defaultWebViewUa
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
                            web.settings.userAgentString = defaultWebViewUa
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

    private fun invalidateChannel() {
        playerPort?.close()
        playerPort = null
        handshakeInProgress = false
        handshakeConfirmed = false
        handshakeRetryCount = 0
        failPendingCatalogRequests("Player reloading.")
    }

    private fun resetSession() {
        hasSession = false
        shuffleOrderVerifier.reset()
        latestTrack = PlaybackService.Track()
        latestRestrictions = WebRestrictions()
        latestQueueState = QueueInspector.QueueState()
        latestCapabilities = PlaybackCapabilities.evaluate(SessionSnapshot(hasSession = false))
        latestLastControlResult = null
        latestShuffleEnabled = false
        latestSmartShuffleEnabled = false
        latestRepeatMode = 0
        latestRuntimeDiagnostics = JSONObject()
        PlaybackService.update(appContext, latestTrack)
        publishConnection("login")
    }

    fun navigateToLogin() {
        main.post {
            invalidateChannel()
            resetSession()
            showedGoogleHelp = false
            usingAuthUa = true
            web.settings.loadWithOverviewMode = false
            web.settings.userAgentString = defaultWebViewUa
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

    fun attachToContainer(activity: Activity, container: ViewGroup) {
        main.post {
            contextWrapper.setBaseContext(activity)
            val parent = web.parent as? ViewGroup
            if (parent !== container) {
                parent?.removeView(web)
                container.addView(
                    web,
                    ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                )
            }
            onViewportResized()
        }
    }

    fun detachFromContainer(container: ViewGroup) {
        main.post {
            if (web.parent === container) {
                container.removeView(web)
            }
        }
    }

    fun updateActivity(activity: Activity) {
        contextWrapper.setBaseContext(activity)
    }

    fun detach(activity: Activity) {
        if (contextWrapper.baseContext != activity) return
        dismissAuthPopup()
        (web.parent as? ViewGroup)?.removeView(web)
        flushCookies()
        if (PlaybackService.isPlaying()) {
            contextWrapper.setBaseContext(appContext)
        } else {
            destroyHost()
        }
    }

    private fun destroyHost() {
        main.removeCallbacksAndMessages(null)
        dismissAuthPopup()
        listener = null
        try { playerPort?.close() } catch (_: Exception) {}
        playerPort = null
        failPendingCatalogRequests("Player destroyed.")
        sandboxHost.destroy()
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

    fun reload(forceReload: Boolean = true) {
        main.post {
            val nextMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
            val prevUa = web.settings.userAgentString
            val targetUa = WebViewPolicy.resolveUserAgent(nextMode, defaultWebViewUa)
            val uaChanged = (!usingAuthUa && prevUa != targetUa)
            if (nextMode != currentUaMode || !usingAuthUa) {
                currentUaMode = nextMode
                if (!usingAuthUa) {
                    web.settings.loadWithOverviewMode = useDesktopViewport(nextMode)
                    web.settings.userAgentString = targetUa
                }
            }
            if (forceReload || uaChanged) {
                flushCookies()
                web.reload()
            } else {
                pushState()
                dispatchCommand("cmd-viewport-sync")
            }
        }
    }

    fun onViewportResized() {
        dispatchCommand("cmd-viewport-sync")
    }

    fun canGoBack(): Boolean =
        authPopupDialog?.isShowing == true || hasOpenOverlay || web.canGoBack()

    fun goBack(): Boolean {
        if (authPopupDialog?.isShowing == true) {
            if (authPopupWeb?.canGoBack() == true) {
                authPopupWeb?.goBack()
            } else {
                dismissAuthPopup()
            }
            return true
        }
        if (hasOpenOverlay) {
            hasOpenOverlay = false
            dispatchCommand("cmd-close-overlay")
            return true
        }
        if (!web.canGoBack()) return false
        // Android history can restore a cached desktop page after a mode change.
        if (usingAuthUa && WebViewPolicy.isAuthUrl(web.url)) {
            val history = web.copyBackForwardList()
            val previous = history.getItemAtIndex(history.currentIndex - 1)?.url
            if (previous != null && WebViewPolicy.isPlayerUrl(previous)) {
                usingAuthUa = false
                web.settings.loadWithOverviewMode = useDesktopViewport(currentUaMode)
                web.settings.userAgentString = WebViewPolicy.resolveUserAgent(currentUaMode, defaultWebViewUa)
                web.goBack()
                return true
            }
        }
        web.goBack()
        return true
    }

    fun injectRuntime(installChannel: Boolean = true) {
        val js = bundleScript ?: return
        web.evaluateJavascript(js) {
            if (installChannel) attachWebMessageChannel()
            pushState()
        }
    }

    fun pushState() {
        main.post {
            val stateObj = store.opt("state") as? JSONObject
            val safeMode = stateObj?.optJSONObject("safety")?.optBoolean("safeMode", false) ?: false
            val enabled = stateObj?.optBoolean("enabled", true) ?: true

            sandboxHost.syncExtensions(stateObj, safeMode, enabled)

            if (!WebViewPolicy.isPlayerUrl(web.url)) return@post
            try {
                val safeState = if (stateObj != null) JSONObject(stateObj.toString()) else JSONObject()
                // The shared web bundle defaults to legacy mobile mode on an empty store.
                if (!safeState.has("playback")) {
                    safeState.put("playback", JSONObject().put("userAgentMode", store.readPlaybackConfig().userAgentMode))
                }
                safeState.optJSONObject("options")?.remove("githubToken")
                val extArr = safeState.optJSONArray("extensions")
                if (extArr != null) {
                    val scrubbed = JSONArray()
                    for (i in 0 until extArr.length()) {
                        val item = extArr.optJSONObject(i) ?: continue
                        val copy = JSONObject(item.toString())
                        copy.put("code", "")
                        scrubbed.put(copy)
                    }
                    safeState.put("extensions", scrubbed)
                }
                val cssMapJson = (store.opt("cssMap") as? JSONObject)?.optJSONObject("map")?.toString() ?: "null"
                val remoteJson = (store.opt("remote") as? JSONObject)?.optJSONObject("data")?.toString() ?: "null"
                val script = "window.__spotshieldAndroidApply&&window.__spotshieldAndroidApply($safeState,$cssMapJson,$remoteJson)"
                web.evaluateJavascript(script, null)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to push state into Spotify WebView", e)
            }
        }
    }

    fun ensureCssMap(force: Boolean, onDone: ((Boolean, Int) -> Unit)? = null) {
        val existing = store.opt("cssMap") as? JSONObject
        val age = System.currentTimeMillis() - (existing?.optLong("fetchedAt", 0L) ?: 0L)
        if (!force && existing != null && existing.has("map") && age < CSS_MAP_TTL_MS) {
            val count = existing.optJSONObject("map")?.length() ?: 0
            onDone?.invoke(true, count)
            return
        }

        Thread {
            var conn: HttpURLConnection? = null
            var ok = false
            var count = 0
            try {
                conn = (URL(CSS_MAP_URL).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8_000
                    readTimeout = 8_000
                }
                if (conn.responseCode in 200..299) {
                    val body = conn.inputStream.use { String(it.readBytes(), StandardCharsets.UTF_8) }
                    val mapObj = JSONObject(body)
                    count = mapObj.length()
                    val wrapper = JSONObject()
                        .put("fetchedAt", System.currentTimeMillis())
                        .put("map", mapObj)
                    store.set(JSONObject().put("cssMap", wrapper).toString())
                    ok = true
                    main.post {
                        pushState()
                        notifyStateChanged()
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "ensureCssMap fetch failed", e)
            } finally {
                conn?.disconnect()
            }
            main.post { onDone?.invoke(ok, count) }
        }.start()
    }

    fun requestCatalog(op: String, argsJson: String, onDone: (String) -> Unit) {
        main.post {
            if (!ALLOWED_UI_CATALOG_OPS.contains(op)) {
                onDone(JSONObject().put("error", "Unsupported catalog op").toString())
                return@post
            }
            if (!handshakeConfirmed || playerPort == null || !WebViewPolicy.isPlayerUrl(web.url)) {
                onDone(JSONObject().put("error", if (WebViewPolicy.isAuthUrl(web.url)) "Sign in to Spotify." else "Connecting to Spotify…").toString())
                return@post
            }
            val reqId = "ui:${java.util.UUID.randomUUID()}"
            val argsObj = try { JSONObject(argsJson.ifBlank { "{}" }) } catch (_: Exception) { JSONObject() }
            uiCatalogPending[reqId] = onDone
            postToPlayerPort(
                JSONObject()
                    .put("type", "uiCatalog")
                    .put("reqId", reqId)
                    .put("op", op)
                    .put("args", argsObj)
            )
            main.postDelayed({
                val cb = uiCatalogPending.remove(reqId)
                cb?.invoke(JSONObject().put("error", "Spotify Web Player request timed out.").toString())
            }, 8_000L)
        }
    }

    private fun failPendingCatalogRequests(reason: String) {
        val pending = ArrayList(uiCatalogPending.values)
        uiCatalogPending.clear()
        val payload = JSONObject().put("error", reason).toString()
        pending.forEach { it.invoke(payload) }
    }

    private fun sanitizeCatalogResult(raw: Any?): JSONObject {
        val src = raw as? JSONObject ?: return JSONObject().put("items", JSONArray()).put("total", 0)
        val out = JSONObject()
        if (src.has("ok")) out.put("ok", src.optBoolean("ok", false))
        if (src.has("uri")) out.put("uri", BridgeSecurityPolicy.clipText(src.optString("uri", ""), 140))
        if (src.has("title")) out.put("title", BridgeSecurityPolicy.clipText(src.optString("title", ""), 160))
        if (src.has("subtitle")) out.put("subtitle", BridgeSecurityPolicy.clipText(src.optString("subtitle", ""), 200))
        if (src.has("art")) out.put("art", BridgeSecurityPolicy.sanitizeImageUrl(src.optString("art", "")))
        if (src.has("nextOffset")) out.put("nextOffset", src.optInt("nextOffset", 0))
        if (src.has("total")) out.put("total", src.optInt("total", 0))
        val rawItems = src.optJSONArray("items")
        if (rawItems != null) {
            val clean = JSONArray()
            val max = minOf(rawItems.length(), 80)
            for (i in 0 until max) {
                val it = rawItems.optJSONObject(i) ?: continue
                clean.put(
                    JSONObject()
                        .put("uri", BridgeSecurityPolicy.clipText(it.optString("uri", ""), 140))
                        .put("id", BridgeSecurityPolicy.clipText(it.optString("id", ""), 80))
                        .put("kind", BridgeSecurityPolicy.clipText(it.optString("kind", "track"), 20))
                        .put("title", BridgeSecurityPolicy.clipText(it.optString("title", ""), 160))
                        .put("subtitle", BridgeSecurityPolicy.clipText(it.optString("subtitle", ""), 180))
                        .put("art", BridgeSecurityPolicy.sanitizeImageUrl(it.optString("art", "")))
                        .put("durationMs", it.optLong("durationMs", 0L).coerceAtLeast(0L))
                )
            }
            out.put("items", clean)
        }
        return out
    }

    fun dispatchCommand(cmd: String) {
        main.post {
            if (playerPort != null && WebViewPolicy.isPlayerUrl(web.url)) {
                postToPlayerPort(JSONObject().put("type", "cmd").put("cmd", cmd))
            } else {
                val quoted = JSONObject.quote(cmd)
                web.evaluateJavascript(
                    "window.__spotshieldCommand&&window.__spotshieldCommand($quoted)",
                    null
                )
            }
        }
    }

    private fun handleBridgeMessage(json: String?) {
        if (json.isNullOrBlank()) return
        try {
            val msg = JSONObject(json)
            val type = msg.optString("type", "")
            if (!BridgeSecurityPolicy.isAllowedPlayerMessageType(type)) return

            when (type) {
                "handshakeAck" -> {
                    handshakeConfirmed = true
                    handshakeInProgress = false
                    handshakeRetryCount = 0
                    publishConnection("ready")
                    Log.i(TAG, "WebMessageChannel handshake confirmed")
                }
                "chrome" -> Unit
                "openDashboard" -> listener?.onOpenDashboardRequested()
                "track" -> handleTrackMessage(msg)
                "playbackState" -> handlePlaybackStateMessage(msg)
                "overlayState" -> {
                    val open = msg.optBoolean("open", false)
                    hasOpenOverlay = open
                    listener?.onOverlayStateChanged(open)
                }
                "diagnostics" -> {
                    val diag = msg.optJSONObject("diagnostics") ?: JSONObject()
                    val previouslyReady = latestRuntimeDiagnostics.optBoolean("playerApiReady")
                    val previousToken = latestRuntimeDiagnostics.optJSONObject("authStatus")?.optBoolean("hasToken") == true
                    latestRuntimeDiagnostics = diag
                    if ((!previouslyReady && diag.optBoolean("playerApiReady")) ||
                        (!previousToken && diag.optJSONObject("authStatus")?.optBoolean("hasToken") == true)) {
                        publishConnection("ready")
                    }
                }
                "extensionError" -> {
                    val extName = BridgeSecurityPolicy.clipText(msg.optString("name", "unknown"), 80)
                    val err = AuthSessionPolicy.redactSensitiveText(
                        BridgeSecurityPolicy.clipText(msg.optString("error", ""), 200)
                    )
                    lastExtensionError = "$extName: $err"
                }
                "rpcResult" -> {
                    val uiClick = msg.optString("uiClick", "")
                    if (uiClick.isNotBlank()) {
                        sandboxHost.dispatchUiClick(uiClick)
                    } else {
                        val reqId = msg.optString("reqId", "")
                        val err = msg.optString("error", "").takeIf { it.isNotBlank() }
                        if (reqId.startsWith("ui:")) {
                            val cb = uiCatalogPending.remove(reqId)
                            if (cb != null) {
                                val resp = if (err != null) {
                                    JSONObject().put("error", AuthSessionPolicy.redactSensitiveText(BridgeSecurityPolicy.clipText(err, 220)))
                                } else {
                                    sanitizeCatalogResult(msg.opt("result"))
                                }
                                cb.invoke(resp.toString())
                            }
                        } else {
                            sandboxHost.sendRpcResult(reqId, msg.opt("result"), err)
                        }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Ignored malformed bridge message", e)
        }
    }

    private fun handleTrackMessage(msg: JSONObject) {
        hasSession = true
        val title = BridgeSecurityPolicy.clipText(msg.optString("title", ""), 200)
        val artist = BridgeSecurityPolicy.clipText(msg.optString("artist", ""), 200)
        val album = BridgeSecurityPolicy.clipText(msg.optString("album", ""), 200)
        val artUrl = BridgeSecurityPolicy.sanitizeImageUrl(msg.optString("art", ""))
        val playing = msg.optBoolean("playing", false)
        val durationMs = msg.optLong("duration", 0L).coerceAtLeast(0L)
        val positionMs = msg.optLong("position", 0L).coerceAtLeast(0L)

        latestTrack = PlaybackService.Track(
            title = title,
            artist = artist,
            album = album,
            artUrl = artUrl,
            playing = playing,
            durationMs = durationMs,
            positionMs = positionMs
        )
        PlaybackService.update(appContext, latestTrack)

        sandboxHost.pushPlayerState(
            JSONObject()
                .put("isPaused", !playing)
                .put("duration", durationMs)
                .put("positionAsOfTimestamp", positionMs)
                .put("shuffle", latestShuffleEnabled)
                .put("repeat", latestRepeatMode)
                .put(
                    "item",
                    JSONObject()
                        .put("name", title)
                        .put("artists", JSONArray().put(JSONObject().put("name", artist)))
                        .put(
                            "album",
                            JSONObject()
                                .put("name", album)
                                .put("images", if (artUrl.isNotEmpty()) JSONArray().put(JSONObject().put("url", artUrl)) else JSONArray())
                        )
                )
        )
        listener?.onTrackChanged(getTrackStateJson())
    }

    private fun handlePlaybackStateMessage(msg: JSONObject) {
        hasSession = msg.optBoolean("hasSession", hasSession)
        val isPlaying = msg.optBoolean("isPlaying", latestTrack.playing)
        val uri = BridgeSecurityPolicy.clipText(msg.optString("uri", ""), 120)
        val title = BridgeSecurityPolicy.clipText(msg.optString("title", ""), 200)

        msg.optJSONObject("lastControlResult")?.let { latestLastControlResult = it }

        val restObj = msg.optJSONObject("restrictions") ?: JSONObject()
        latestShuffleEnabled = restObj.optBoolean("shuffleEnabled", false)
        latestSmartShuffleEnabled = restObj.optBoolean("smartShuffleEnabled", false)
        latestRepeatMode = restObj.optInt("repeatMode", 0)
        val contextUri = BridgeSecurityPolicy.clipText(restObj.optString("contextUri", ""), 120)

        fun reasons(key: String): List<String> {
            val a = restObj.optJSONArray(key) ?: return emptyList()
            return (0 until a.length()).mapNotNull { i -> a.optString(i, "").takeIf { it.isNotBlank() } }
        }

        latestRestrictions = WebRestrictions(
            disallowShuffleReasons = reasons("disallowShuffleReasons"),
            disallowRepeatContextReasons = reasons("disallowRepeatContextReasons"),
            disallowRepeatTrackReasons = reasons("disallowRepeatTrackReasons"),
            disallowSkipNextReasons = reasons("disallowSkipNextReasons"),
            disallowSkipPrevReasons = reasons("disallowSkipPrevReasons"),
            disallowSeekReasons = reasons("disallowSeekReasons"),
            disallowInsertQueueReasons = reasons("disallowInsertQueueReasons"),
            disallowViewQueueReasons = reasons("disallowViewQueueReasons")
        )

        val plArr = msg.optJSONArray("playlistOrder")
        if (plArr != null && plArr.length() >= 3) {
            val order = (0 until plArr.length()).mapNotNull { i -> plArr.optString(i, "").takeIf { it.isNotBlank() } }
            shuffleOrderVerifier.setReferencePlaylistOrder(order)
        }
        shuffleOrderVerifier.record(
            uri = uri,
            label = title,
            shuffleEnabled = latestShuffleEnabled,
            smartShuffleEnabled = latestSmartShuffleEnabled,
            contextUri = contextUri
        )

        val qArr = msg.optJSONArray("queue")
        val queueEntries = ArrayList<QueueEntry>()
        if (qArr != null) {
            for (i in 0 until qArr.length()) {
                val item = qArr.optJSONObject(i) ?: continue
                queueEntries.add(
                    QueueEntry(
                        queueId = item.optLong("queueId", (i + 1).toLong()),
                        uri = BridgeSecurityPolicy.clipText(item.optString("uri", ""), 120),
                        title = BridgeSecurityPolicy.clipText(item.optString("title", "Track"), 120),
                        subtitle = BridgeSecurityPolicy.clipText(item.optString("subtitle", ""), 120),
                        isExplicitlyQueued = item.optBoolean("isExplicitlyQueued", false)
                    )
                )
            }
        }

        latestCapabilities = PlaybackCapabilities.evaluate(
            SessionSnapshot(
                hasSession = hasSession,
                isPlaying = isPlaying,
                shuffleEnabled = latestShuffleEnabled,
                smartShuffleEnabled = latestSmartShuffleEnabled,
                repeatMode = latestRepeatMode,
                queueItems = queueEntries,
                webRestrictions = latestRestrictions
            )
        )
        latestQueueState = QueueInspector.evaluate(
            hasSession = hasSession,
            entries = queueEntries,
            disallowInsertReasons = latestRestrictions.disallowInsertQueueReasons,
            disallowViewReasons = latestRestrictions.disallowViewQueueReasons
        )
        listener?.onPlaybackAuditChanged(buildPlaybackAuditJson().toString())
    }

    fun getTrackStateJson(): String {
        val t = latestTrack
        return JSONObject()
            .put("title", t.title)
            .put("artist", t.artist)
            .put("album", t.album)
            .put("artUrl", t.artUrl)
            .put("playing", t.playing)
            .put("durationMs", t.durationMs)
            .put("positionMs", t.positionMs)
            .put("hasSession", hasSession)
            .put("shuffleEnabled", latestShuffleEnabled)
            .put("smartShuffleEnabled", latestSmartShuffleEnabled)
            .put("repeatMode", latestRepeatMode)
            .toString()
    }

    fun buildPlaybackAuditJson(): JSONObject {
        val observedArr = JSONArray()
        for (t in shuffleOrderVerifier.snapshot()) {
            observedArr.put(
                JSONObject()
                    .put("uri", t.uri)
                    .put("label", t.label)
                    .put("shuffleEnabled", t.shuffleEnabled)
                    .put("smartShuffleEnabled", t.smartShuffleEnabled)
            )
        }
        val queueArr = JSONArray()
        for (e in latestQueueState.entries) {
            queueArr.put(
                JSONObject()
                    .put("title", e.title)
                    .put("subtitle", e.subtitle)
                    .put("uri", e.uri)
                    .put("explicit", e.isExplicitlyQueued)
            )
        }
        return JSONObject()
            .put("hasSession", hasSession)
            .put("shuffleEnabled", latestShuffleEnabled)
            .put("smartShuffleEnabled", latestSmartShuffleEnabled)
            .put("repeatMode", latestRepeatMode)
            .put("orderPattern", shuffleOrderVerifier.summarizePattern().name)
            .put("observedTracks", observedArr)
            .put("queue", queueArr)
            .put("queueReadStatus", latestQueueState.canRead.name)
            .put("queueAddStatus", latestQueueState.canAdd.name)
            .put("queueReorderStatus", latestQueueState.canReorderOrRemove.name)
            .put("queueRestrictionReason", latestQueueState.restrictionReason)
            .put(
                "capabilities",
                JSONObject()
                    .put("playPause", latestCapabilities.playPause.name)
                    .put("skipNext", latestCapabilities.skipNext.name)
                    .put("skipPrevious", latestCapabilities.skipPrevious.name)
                    .put("shuffleControl", latestCapabilities.shuffleControl.name)
                    .put("repeatContext", hasSession && latestRestrictions.disallowRepeatContextReasons.isEmpty())
                    .put("repeatTrack", hasSession && latestRestrictions.disallowRepeatTrackReasons.isEmpty())
                    .put("seek", hasSession && latestRestrictions.disallowSeekReasons.isEmpty())
                    .put("repeatControl", latestCapabilities.repeatControl.name)
                    .put("sequentialPlayback", latestCapabilities.sequentialPlayback.name)
            )
            .put("lastControlResult", latestLastControlResult ?: JSONObject.NULL)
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
        for (item in sandboxStatuses.values) {
            when (item.optString("status", "")) {
                "loaded", "isolated" -> loadedCount++
                "crashed", "skipped" -> crashedCount++
            }
        }
        val webViewVer = try { WebView.getCurrentWebViewPackage()?.versionName ?: "" } catch (_: Exception) { "" }
        val model = DiagnosticsSnapshot(
            appVersion = getVersionName(appContext),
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
            lastError = lastExtensionError
        )
        val extra = buildString {
            appendLine(model.formatSummary())
            appendLine("Shell: React Native ${BuildConfig.VERSION_NAME} (native SpotShieldPlayerView)")
            appendLine("Extension Isolation: Out-of-Page WebView (${WebViewPolicy.SANDBOX_URL})")
            appendLine("Player Bridge: WebMessagePort Channel (no window JavascriptInterface)")
            appendLine("Playback Order Audit: ${shuffleOrderVerifier.summarizePattern().name}")
            appendLine("Shuffle Capability: ${latestCapabilities.shuffleControl.name} | Repeat: ${latestCapabilities.repeatControl.name}")
            appendLine("Queue Read/Add: ${latestQueueState.canRead.name}/${latestQueueState.canAdd.name}")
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

    companion object {
        private const val TAG = "SpotShieldPlayerHost"
        private const val CSS_MAP_URL = "https://raw.githubusercontent.com/spicetify/cli/main/css-map.json"
        private const val CSS_MAP_TTL_MS = 24 * 60 * 60 * 1000L
        private val ALLOWED_UI_CATALOG_OPS = setOf("home", "library", "likedTracks", "playlistTracks", "search", "profile", "play", "control", "artist", "recents", "webSearch")

        @SuppressLint("StaticFieldLeak")
        @Volatile
        private var instance: PlayerHost? = null

        fun get(activity: Activity): PlayerHost {
            return instance ?: synchronized(this) {
                instance ?: PlayerHost(activity).also { instance = it }
            }
        }

        fun peek(): PlayerHost? = instance

        fun hasActiveHost(): Boolean = instance != null

        fun control(cmd: String) {
            instance?.dispatchCommand(cmd)
        }

        fun getVersionName(context: Context): String {
            return try {
                val info = context.packageManager.getPackageInfo(context.packageName, 0)
                info.versionName ?: BuildConfig.VERSION_NAME
            } catch (_: Exception) {
                BuildConfig.VERSION_NAME
            }
        }

        fun saveBackupToDownloads(context: Context, rawName: String, content: String): Boolean {
            val safeName = File(rawName.ifBlank { "spotshield-backup.json" }).name
                .replace(Regex("[^A-Za-z0-9._-]"), "_")
            val bytes = content.toByteArray(StandardCharsets.UTF_8)
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, "application/json")
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    }
                    val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return false
                    context.contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(bytes)
                    } ?: return false
                    true
                } else {
                    @Suppress("DEPRECATION")
                    val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    if (!dir.exists()) dir.mkdirs()
                    FileOutputStream(File(dir, safeName)).use { out -> out.write(bytes) }
                    true
                }
            } catch (e: Exception) {
                Log.w(TAG, "Failed to save backup file", e)
                false
            }
        }

        fun openBatteryOptimizationSettings(context: Context): Boolean {
            return try {
                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", context.packageName, null)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                true
            } catch (_: Exception) {
                false
            }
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
