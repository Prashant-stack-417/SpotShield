package com.spotshield.app

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import com.spotshield.core.authentication.AuthSessionPolicy
import com.spotshield.core.browser.WebViewPolicy
import com.spotshield.core.security.BridgeSecurityPolicy
import org.json.JSONArray
import org.json.JSONObject
import java.io.InputStream
import java.security.MessageDigest

/**
 * Origin-isolated, cookie-less WebView container executing third-party consented
 * Spicetify extensions away from https://open.spotify.com/.
 *
 * Exposes ZERO addJavascriptInterface bridges; communicates exclusively via
 * WebMessagePort validated in Kotlin by BridgeSecurityPolicy.
 */
class ExtensionSandboxHost(
    private val appContext: Context,
    private val callback: Callback
) {
    interface Callback {
        fun onSandboxError(extId: String, name: String, error: String)
        fun onSandboxStatus(status: JSONObject)
        fun onForwardRpc(reqId: String, extId: String, op: String, args: JSONObject, permissions: Set<String>)
    }

    private val main = Handler(Looper.getMainLooper())
    private val web: WebView = WebView(appContext)
    private var hostPort: WebMessagePort? = null
    private var sandboxReady = false
    private var pendingScriptsJson: JSONArray = JSONArray()
    private val permissionMap = HashMap<String, Set<String>>()
    private val loadedScriptsKey = StringBuilder()

    init {
        configureSandboxWebView()
        web.loadUrl(WebViewPolicy.SANDBOX_URL)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureSandboxWebView() {
        val settings = web.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = false
        @Suppress("DEPRECATION")
        settings.databaseEnabled = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = WebSettings.LOAD_NO_CACHE
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url?.toString() ?: return null
                if (!WebViewPolicy.isDashboardAssetUrl(url)) return null
                val cleanPath = WebViewPolicy.sanitizeAssetPath(request.url?.path)
                    ?: return WebResourceResponse("text/plain", "UTF-8", null)
                if (!cleanPath.startsWith("ui/compatibility/") && cleanPath != "ui/ext-sandbox.html") {
                    return WebResourceResponse("text/plain", "UTF-8", null)
                }
                return try {
                    val stream: InputStream = appContext.assets.open(cleanPath)
                    val mime = when {
                        cleanPath.endsWith(".html") -> "text/html"
                        cleanPath.endsWith(".js") -> "application/javascript"
                        else -> "text/plain"
                    }
                    WebResourceResponse(mime, "UTF-8", stream)
                } catch (_: Exception) {
                    WebResourceResponse("text/plain", "UTF-8", null)
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (url == WebViewPolicy.SANDBOX_URL) {
                    installMessageChannel()
                }
            }
        }
    }

    private fun installMessageChannel() {
        try {
            hostPort?.close()
            val ports = web.createWebMessageChannel()
            val local = ports[0]
            val remote = ports[1]
            hostPort = local
            local.setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                override fun onMessage(port: WebMessagePort, message: WebMessage?) {
                    handleMessage(message?.data)
                }
            }, main)
            web.postWebMessage(
                WebMessage("__spotshield_ext_port__", arrayOf(remote)),
                Uri.parse("https://${WebViewPolicy.DASHBOARD_ASSET_HOST}")
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to install extension sandbox MessagePort", e)
        }
    }

    private fun handleMessage(raw: String?) {
        if (raw.isNullOrBlank()) return
        try {
            val msg = JSONObject(raw)
            val type = msg.optString("type", "")
            if (!BridgeSecurityPolicy.isAllowedSandboxMessageType(type)) return
            when (type) {
                "sandboxReady" -> {
                    sandboxReady = true
                    flushScripts()
                }
                "extensionError" -> {
                    val extId = BridgeSecurityPolicy.clipText(msg.optString("id", ""), 80)
                    val name = BridgeSecurityPolicy.clipText(msg.optString("name", "unknown"), 80)
                    val err = AuthSessionPolicy.redactSensitiveText(
                        BridgeSecurityPolicy.clipText(msg.optString("error", ""), 200)
                    )
                    callback.onSandboxError(extId, name, err)
                }
                "extensionStatus" -> {
                    msg.optJSONObject("status")?.let { callback.onSandboxStatus(it) }
                }
                "rpc" -> {
                    val reqId = BridgeSecurityPolicy.clipText(msg.optString("reqId", ""), 64)
                    val extId = BridgeSecurityPolicy.clipText(msg.optString("extId", ""), 80)
                    val op = BridgeSecurityPolicy.clipText(msg.optString("op", ""), 64)
                    val args = msg.optJSONObject("args") ?: JSONObject()
                    val perms = permissionMap[extId] ?: emptySet()
                    val targetUrl = args.optString("url", "")
                    if (!BridgeSecurityPolicy.isPermittedRpc(op, perms, targetUrl)) {
                        postToSandbox(
                            JSONObject()
                                .put("type", "rpcResult")
                                .put("reqId", reqId)
                                .put("error", "Permission denied by SpotShield host policy ($op)")
                        )
                        return
                    }
                    callback.onForwardRpc(reqId, extId, op, args, perms)
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Ignored malformed sandbox message", e)
        }
    }

    fun syncExtensions(stateJson: JSONObject?, safeMode: Boolean, enabled: Boolean) {
        main.post {
            val key = StringBuilder()
            val scripts = JSONArray()
            permissionMap.clear()

            if (!safeMode && enabled && stateJson != null) {
                val consentedArr = stateJson.optJSONObject("safety")?.optJSONArray("consentedExtensionIds") ?: JSONArray()
                val consentedIds = HashSet<String>()
                for (i in 0 until consentedArr.length()) consentedIds.add(consentedArr.optString(i, ""))

                val crashedArr = stateJson.optJSONObject("safety")?.optJSONArray("disabledCrashedExtensions") ?: JSONArray()
                val crashedIds = HashSet<String>()
                for (i in 0 until crashedArr.length()) crashedIds.add(crashedArr.optString(i, ""))

                val extArr = stateJson.optJSONArray("extensions") ?: JSONArray()
                for (i in 0 until extArr.length()) {
                    val ext = extArr.optJSONObject(i) ?: continue
                    val id = ext.optString("id", "")
                    val code = ext.optString("code", "")
                    val isEnabled = ext.optBoolean("enabled", false)
                    val consented = ext.optBoolean("consented", false) || id in consentedIds
                    if (!isEnabled || !consented || id.isBlank() || code.isBlank() || id in crashedIds) continue

                    val perms = HashSet<String>()
                    val pArr = ext.optJSONArray("permissions")
                    if (pArr != null) {
                        for (j in 0 until pArr.length()) {
                            val p = pArr.optString(j, "")
                            if (p.isNotBlank()) perms.add(p)
                        }
                    }
                    // Fail closed when permissions are omitted so backups/legacy entries never gain extra access.
                    val sortedPerms = perms.sorted()
                    permissionMap[id] = perms
                    scripts.put(
                        JSONObject()
                            .put("id", id)
                            .put("name", ext.optString("name", "Extension"))
                            .put("version", ext.optString("version", "1.0.0"))
                            .put("code", code)
                            .put("permissions", JSONArray(sortedPerms))
                    )
                    key.append(id)
                        .append(':')
                        .append(sha256Short(code))
                        .append(':')
                        .append(sortedPerms.joinToString(","))
                        .append('|')
                }
            }

            if (key.toString() == loadedScriptsKey.toString() && loadedScriptsKey.isNotEmpty()) {
                return@post
            }
            if (loadedScriptsKey.isNotEmpty() && key.toString() != loadedScriptsKey.toString()) {
                sandboxReady = false
                pendingScriptsJson = scripts
                loadedScriptsKey.clear().append(key)
                web.loadUrl(WebViewPolicy.SANDBOX_URL)
                return@post
            }
            loadedScriptsKey.clear().append(key)
            pendingScriptsJson = scripts
            flushScripts()
        }
    }

    private fun flushScripts() {
        if (!sandboxReady || pendingScriptsJson.length() == 0) return
        val toSend = pendingScriptsJson
        pendingScriptsJson = JSONArray()
        postToSandbox(JSONObject().put("type", "loadExtensions").put("scripts", toSend))
    }

    fun pushPlayerState(stateObj: JSONObject) {
        main.post {
            if (!sandboxReady) return@post
            postToSandbox(JSONObject().put("type", "playerState").put("state", stateObj))
        }
    }

    fun sendRpcResult(reqId: String, result: Any?, error: String?) {
        main.post {
            val payload = JSONObject().put("type", "rpcResult").put("reqId", reqId)
            if (!error.isNullOrBlank()) payload.put("error", error)
            else payload.put("result", result ?: JSONObject.NULL)
            postToSandbox(payload)
        }
    }

    fun dispatchUiClick(handlerId: String) {
        main.post {
            if (!sandboxReady) return@post
            postToSandbox(JSONObject().put("type", "uiClick").put("handlerId", handlerId))
        }
    }

    private fun sha256Short(text: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        return buildString(16) {
            for (i in 0 until 8) append("%02x".format(digest[i]))
        }
    }

    private fun postToSandbox(obj: JSONObject) {
        try {
            hostPort?.postMessage(WebMessage(obj.toString()))
        } catch (_: Exception) {
        }
    }

    fun destroy() {
        main.post {
            main.removeCallbacksAndMessages(null)
            try { hostPort?.close() } catch (_: Exception) {}
            hostPort = null
            web.destroy()
        }
    }

    companion object {
        private const val TAG = "SpotShieldSandboxHost"
    }
}
