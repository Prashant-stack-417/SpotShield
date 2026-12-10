package com.spotshield.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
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
import com.spotshield.core.authentication.AuthSessionPolicy
import com.spotshield.core.browser.WebViewPolicy
import com.spotshield.core.diagnostics.DiagnosticsSnapshot
import com.spotshield.core.security.BridgeSecurityPolicy
import com.spotshield.modules.ads.AdDetector
import com.spotshield.modules.ads.AdMuteCoordinatorLogic
import com.spotshield.modules.mediasession.PlaybackCapabilities
import com.spotshield.modules.shuffle.ShuffleOrderVerifier
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Owns the long-lived official Spotify Web Player WebView inside a MutableContextWrapper
 * so music playback continues uninterrupted when Activity configuration changes or the UI
 * moves to the background.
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
    private val shuffleVerifier = ShuffleOrderVerifier(maxHistory = 20)
    private val pendingCommands = ConcurrentHashMap<String, CompletableFuture<String>>()
    private val bundleScript: String? = readAssetText(appContext, "spotshield-player.js")

    private val adMuteCoordinator = AdMuteCoordinatorLogic(
        volumeGuard = store.volumeGuard,
        webMuteBridge = object : AdMuteCoordinatorLogic.WebMuteBridge {
            override fun setWebViewMuted(muted: Boolean): Boolean {
                main.post {
                    val arg = if (muted) "true" else "false"
                    web.evaluateJavascript(
                        "window.__spotshield&&window.__spotshield.playback&&window.__spotshield.playback.setMediaMuted($arg)",
                        null
                    )
                }
                return true
            }
        }
    )

    private var ui: Ui? = null
    private val web: WebView = WebView(contextWrapper)
    private var defaultWebViewUa: String = ""
    private var currentUaMode: WebViewPolicy.UserAgentMode = WebViewPolicy.UserAgentMode.MOBILE_VIEW

    @Volatile
    private var latestSnapshot: PlaybackCapabilities.SessionSnapshot = PlaybackCapabilities.SessionSnapshot()

    @Volatile
    private var latestRawState: JSONObject = JSONObject()

    @Volatile
    private var latestRuntimeDiagnostics: JSONObject = JSONObject()

    @Volatile
    private var lastExtensionError: String = ""

    @Volatile
    private var latestAdReason: String = ""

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
        settings.mediaPlaybackRequiresUserGesture = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = false
        settings.textZoom = 100
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.setSupportMultipleWindows(false)
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        defaultWebViewUa = settings.userAgentString
        currentUaMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
        settings.userAgentString = WebViewPolicy.resolveUserAgent(currentUaMode, defaultWebViewUa)

        web.setBackgroundColor(Color.BLACK)
        web.addJavascriptInterface(Bridge(), "SpotShieldAndroid")

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url ?: return true
                val raw = url.toString()
                if (!WebViewPolicy.isHttpsUrl(raw)) return true
                if (WebViewPolicy.isAllowedPlayerNavigation(raw)) return false
                openExternal(url)
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime()
            }

            override fun onPageCommitVisible(view: WebView, url: String?) {
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (WebViewPolicy.isPlayerUrl(url)) injectRuntime()
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                Log.w(TAG, "Spotify WebView renderer exited; recovering player state")
                adMuteCoordinator.restoreAll()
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
        adMuteCoordinator.restoreAll()
        pendingCommands.values.forEach { it.cancel(true) }
        pendingCommands.clear()
        web.destroy()
        synchronized(Companion) {
            if (instance === this) instance = null
        }
    }

    fun flushCookies() {
        try {
            CookieManager.getInstance().flush()
        } catch (ignored: Exception) {
        }
    }

    fun reload() {
        main.post {
            val nextMode = WebViewPolicy.UserAgentMode.fromKey(store.readPlaybackConfig().userAgentMode)
            if (nextMode != currentUaMode) {
                currentUaMode = nextMode
                web.settings.userAgentString = WebViewPolicy.resolveUserAgent(nextMode, defaultWebViewUa)
            }
            web.reload()
        }
    }

    fun goBack(): Boolean {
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

    fun executeCommandSync(commandObj: JSONObject): String {
        val requestId = UUID.randomUUID().toString()
        val future = CompletableFuture<String>()
        pendingCommands[requestId] = future
        val quotedId = JSONObject.quote(requestId)
        val cmdPayload = commandObj.toString()

        main.post {
            if (!WebViewPolicy.isPlayerUrl(web.url)) {
                pendingCommands.remove(requestId)
                future.complete(JSONObject().put("ok", false).put("reason", "Spotify Web Player is not open yet").toString())
                return@post
            }
            val script = """
                (async function() {
                  var res = { ok: false, reason: "Runtime not ready" };
                  try {
                    if (window.__spotshieldCommand) {
                      res = await window.__spotshieldCommand($cmdPayload);
                    }
                  } catch (e) {
                    res = { ok: false, reason: String((e && e.message) || e) };
                  }
                  if (window.SpotShieldAndroid && window.SpotShieldAndroid.resolveCommand) {
                    window.SpotShieldAndroid.resolveCommand($quotedId, JSON.stringify(res || { ok: false }));
                  }
                })();
            """.trimIndent()
            web.evaluateJavascript(script, null)
        }

        return try {
            future.get(4, TimeUnit.SECONDS)
        } catch (e: Exception) {
            pendingCommands.remove(requestId)
            JSONObject().put("ok", false).put("reason", "Timed out waiting for Spotify Web Player").toString()
        }
    }

    fun buildPlaybackSnapshotJson(): String {
        val snap = latestSnapshot
        val raw = latestRawState
        val caps = PlaybackCapabilities.evaluate(snap)
        val adState = adMuteCoordinator.state
        val observed = JSONArray()
        for (entry in shuffleVerifier.snapshot()) {
            observed.put(
                JSONObject()
                    .put("uri", entry.uri)
                    .put("label", entry.label)
                    .put("shuffleEnabled", entry.shuffleEnabled)
                    .put("smartShuffleEnabled", entry.smartShuffleEnabled)
            )
        }
        val queueJson = JSONArray()
        for (q in snap.queueItems) {
            queueJson.put(
                JSONObject()
                    .put("uri", q.uri)
                    .put("title", q.title)
                    .put("artist", q.subtitle)
                    .put("isExplicitlyQueued", q.isExplicitlyQueued)
            )
        }
        return JSONObject()
            .put("hasSession", snap.hasSession)
            .put("playing", snap.isPlaying)
            .put("inAd", snap.detectionKind == AdDetector.Kind.AD)
            .put("title", snap.title)
            .put("artist", snap.artist)
            .put("uri", snap.uri)
            .put("shuffle", snap.shuffleEnabled)
            .put("smartShuffle", snap.smartShuffleEnabled)
            .put("repeat", snap.repeatMode)
            .put("accountProduct", raw.optString("accountProduct", ""))
            .put("adsDetectedCount", adState.adsDetectedCount)
            .put("adWebMuted", adState.webMuted)
            .put("adStreamMuted", adState.streamMuted)
            .put("orderPattern", shuffleVerifier.summarizePattern().name)
            .put("observedTracks", observed)
            .put("queue", queueJson)
            .put(
                "capabilities",
                JSONObject()
                    .put("playPause", caps.playPause.name)
                    .put("skipNext", caps.skipNext.name)
                    .put("skipPrevious", caps.skipPrevious.name)
                    .put("shuffleControl", caps.shuffleControl.name)
                    .put("sequentialPlayback", caps.sequentialPlayback.name)
                    .put("repeatControl", caps.repeatControl.name)
                    .put("queueRead", caps.queueRead.name)
                    .put("queueReorderOrEdit", caps.queueReorderOrEdit.name)
            )
            .toString()
    }

    fun buildDiagnosticsText(): String {
        val diag = latestRuntimeDiagnostics
        val raw = latestRawState
        val auth = AuthSessionPolicy.classifyAccount(
            signedIn = latestSnapshot.hasSession || diag.optJSONObject("authStatus")?.optBoolean("signedIn", false) == true,
            productTier = raw.optString("accountProduct", "")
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
        val adState = adMuteCoordinator.state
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
            adsDetectedCount = adState.adsDetectedCount,
            lastError = lastExtensionError
        )
        val extra = buildString {
            appendLine(model.formatSummary())
            appendLine("Widevine DRM Allowed: ${WebViewPolicy.isDrmOriginAllowed(WebViewPolicy.PLAYER_HOST)}")
            appendLine("Battery Unrestricted: $batteryUnrestricted")
            append("AdShield: ${if (adState.inAdBreak) "IN_AD" else "MUSIC"} (webMuted=${adState.webMuted}, streamMuted=${adState.streamMuted}")
            if (latestAdReason.isNotEmpty()) append(", signal=$latestAdReason")
            append(')')
        }
        return AuthSessionPolicy.redactSensitiveText(extra)
    }

    private fun openExternal(uri: Uri) {
        try {
            appContext.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (ignored: Exception) {
        }
    }

    private fun parseReasonList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optString(i, "").trim()
            if (s.isNotEmpty()) out.add(s)
        }
        return out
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
                    "adState" -> handleAdMessage(msg)
                    "playbackState" -> handlePlaybackStateMessage(msg)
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

        @JavascriptInterface
        fun resolveCommand(requestId: String?, resultJson: String?) {
            if (requestId.isNullOrBlank()) return
            val future = pendingCommands.remove(requestId) ?: return
            future.complete(resultJson ?: "{\"ok\":false}")
        }
    }

    private fun handleTrackMessage(msg: JSONObject) {
        val title = BridgeSecurityPolicy.clipText(msg.optString("title", ""), 200)
        val artist = BridgeSecurityPolicy.clipText(msg.optString("artist", ""), 200)
        val album = BridgeSecurityPolicy.clipText(msg.optString("album", ""), 200)
        val art = BridgeSecurityPolicy.sanitizeImageUrl(msg.optString("art", ""))
        val uri = BridgeSecurityPolicy.clipText(msg.optString("uri", ""), 120)
        val ctxUri = BridgeSecurityPolicy.clipText(msg.optString("contextUri", ""), 120)
        val playing = msg.optBoolean("playing", false)
        val inAd = msg.optBoolean("inAd", false)
        val shuffle = msg.optBoolean("shuffle", false)
        val smartShuffle = msg.optBoolean("smartShuffle", false)
        val duration = msg.optLong("duration", 0L).coerceAtLeast(0L)
        val position = msg.optLong("position", 0L).coerceAtLeast(0L)

        val kind = if (inAd) AdDetector.Kind.AD else {
            AdDetector.classify(AdDetector.Signal(title = title, artist = artist, uri = uri))
        }
        val pbCfg = store.readPlaybackConfig()
        adMuteCoordinator.onEvaluation(
            mutingEnabled = pbCfg.adMutingEnabled,
            streamFallbackEnabled = pbCfg.systemStreamFallback,
            isPlaying = playing,
            kind = kind,
            nowMs = System.currentTimeMillis()
        )
        if (kind == AdDetector.Kind.CONTENT && playing) {
            shuffleVerifier.record(
                uri = uri,
                label = if (artist.isNotEmpty()) "$title — $artist" else title,
                kind = kind,
                shuffleEnabled = shuffle,
                smartShuffleEnabled = smartShuffle,
                contextUri = ctxUri
            )
        }
        PlaybackService.update(
            appContext,
            PlaybackService.Track(
                title = title,
                artist = artist,
                album = album,
                artUrl = art,
                playing = playing,
                inAd = kind == AdDetector.Kind.AD,
                durationMs = duration,
                positionMs = position
            )
        )
    }

    private fun handleAdMessage(msg: JSONObject) {
        val inAd = msg.optBoolean("inAd", false)
        val playing = msg.optBoolean("playing", false)
        latestAdReason = BridgeSecurityPolicy.clipText(msg.optString("reason", ""), 120)
        val pbCfg = store.readPlaybackConfig()
        adMuteCoordinator.onEvaluation(
            mutingEnabled = pbCfg.adMutingEnabled,
            streamFallbackEnabled = pbCfg.systemStreamFallback,
            isPlaying = playing,
            kind = if (inAd) AdDetector.Kind.AD else AdDetector.Kind.CONTENT,
            nowMs = System.currentTimeMillis()
        )
    }

    private fun handlePlaybackStateMessage(msg: JSONObject) {
        latestRawState = msg
        val plOrderArr = msg.optJSONArray("playlistOrder")
        if (plOrderArr != null && plOrderArr.length() > 0) {
            val uris = ArrayList<String>(plOrderArr.length())
            for (i in 0 until plOrderArr.length()) {
                val u = plOrderArr.optString(i, "")
                if (u.isNotBlank()) uris.add(u)
            }
            shuffleVerifier.setReferencePlaylistOrder(uris)
        }

        val restObj = msg.optJSONObject("restrictions")
        val webRest = if (restObj != null) {
            PlaybackCapabilities.WebRestrictions(
                disallowShuffleReasons = parseReasonList(restObj.optJSONArray("disallowShuffleReasons")),
                disallowRepeatContextReasons = parseReasonList(restObj.optJSONArray("disallowRepeatContextReasons")),
                disallowRepeatTrackReasons = parseReasonList(restObj.optJSONArray("disallowRepeatTrackReasons")),
                disallowSkipNextReasons = parseReasonList(restObj.optJSONArray("disallowSkipNextReasons")),
                disallowSkipPrevReasons = parseReasonList(restObj.optJSONArray("disallowSkipPrevReasons")),
                disallowSeekReasons = parseReasonList(restObj.optJSONArray("disallowSeekReasons")),
                disallowInsertQueueReasons = parseReasonList(restObj.optJSONArray("disallowInsertQueueReasons")),
                disallowViewQueueReasons = parseReasonList(restObj.optJSONArray("disallowViewQueueReasons"))
            )
        } else null

        val queueArr = msg.optJSONArray("queue")
        val queueList = ArrayList<PlaybackCapabilities.QueueEntry>()
        if (queueArr != null) {
            for (i in 0 until queueArr.length()) {
                val item = queueArr.optJSONObject(i) ?: continue
                queueList.add(
                    PlaybackCapabilities.QueueEntry(
                        queueId = i.toLong(),
                        uri = item.optString("uri", ""),
                        title = BridgeSecurityPolicy.clipText(item.optString("title", ""), 160),
                        subtitle = BridgeSecurityPolicy.clipText(item.optString("artist", ""), 160),
                        isExplicitlyQueued = item.optBoolean("queued", false)
                    )
                )
            }
        }

        val inAd = msg.optBoolean("inAd", false)
        val kind = if (inAd) AdDetector.Kind.AD else AdDetector.Kind.CONTENT
        latestSnapshot = PlaybackCapabilities.SessionSnapshot(
            hasSession = msg.optBoolean("hasSession", false),
            isPlaying = msg.optBoolean("playing", false),
            isLocalPlayback = true,
            detectionKind = kind,
            title = BridgeSecurityPolicy.clipText(msg.optString("title", ""), 200),
            artist = BridgeSecurityPolicy.clipText(msg.optString("artist", ""), 200),
            uri = BridgeSecurityPolicy.clipText(msg.optString("uri", ""), 120),
            shuffleEnabled = msg.optBoolean("shuffle", false),
            smartShuffleEnabled = msg.optBoolean("smartShuffle", false),
            repeatMode = msg.optInt("repeat", 0),
            queueItems = queueList,
            webRestrictions = webRest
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

        fun peek(): PlayerHost? = instance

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
