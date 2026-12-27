package com.spotshield.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.spotshield.core.browser.WebViewPolicy

/**
 * Native bridge connecting React Native UI screens to SpotShieldStore, PlayerHost,
 * PlaybackService, and core security policies. Never exposes WebView cookies or
 * tokens to third-party extensions.
 */
class SpotShieldBridgeModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext), PlayerHost.HostListener {

    private var listenerCount = 0

    override fun getName(): String = MODULE_NAME

    override fun initialize() {
        super.initialize()
        PlayerHost.peek()?.setListener(this)
    }

    override fun invalidate() {
        PlayerHost.peek()?.setListener(null)
        super.invalidate()
    }

    @ReactMethod
    fun addListener(eventName: String) {
        listenerCount++
        if (listenerCount == 1) {
            PlayerHost.peek()?.setListener(this)
        }
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        listenerCount = (listenerCount - count).coerceAtLeast(0)
    }

    private fun hostOrNull(): PlayerHost? {
        val existing = PlayerHost.peek()
        if (existing != null) {
            existing.setListener(this)
            return existing
        }
        val act: Activity = reactContext.currentActivity ?: return null
        return PlayerHost.get(act).also { it.setListener(this) }
    }

    private fun emitEvent(eventName: String, payload: String) {
        if (!reactContext.hasActiveReactInstance()) return
        try {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(eventName, payload)
        } catch (_: Exception) {
        }
    }

    override fun onConnection(status: String) {
        emitEvent("spotshield:connection", status)
    }

    override fun onTrackChanged(trackJson: String) {
        emitEvent("spotshield:track", trackJson)
    }

    override fun onPlaybackAuditChanged(auditJson: String) {
        emitEvent("spotshield:playback", auditJson)
    }

    override fun onOpenDashboardRequested() {
        emitEvent("spotshield:openDashboard", "{}")
    }

    override fun onStateChanged(stateJson: String) {
        emitEvent("spotshield:stateChanged", stateJson)
    }

    override fun onOverlayStateChanged(open: Boolean) {
        emitEvent("spotshield:overlay", if (open) "{\"open\":true}" else "{\"open\":false}")
    }

    override fun onRendererGone(didCrash: Boolean) {
        emitEvent("spotshield:rendererGone", if (didCrash) "{\"didCrash\":true}" else "{\"didCrash\":false}")
    }

    @ReactMethod
    fun getState(promise: Promise) {
        try {
            promise.resolve(SpotShieldStore.get(reactContext).getAll())
        } catch (e: Exception) {
            promise.reject("E_STATE_GET", e.message, e)
        }
    }

    @ReactMethod
    fun setState(patchJson: String, promise: Promise) {
        try {
            val ok = SpotShieldStore.get(reactContext).set(patchJson)
            if (ok) {
                UiThreadUtil.runOnUiThread {
                    try {
                        hostOrNull()?.let { host ->
                            PlaybackService.applyPreference(reactContext)
                            host.pushState()
                            host.notifyStateChanged()
                        }
                    } catch (_: Exception) {
                    }
                }
            }
            promise.resolve(ok)
        } catch (e: Exception) {
            promise.reject("E_STATE_SET", e.message, e)
        }
    }

    @ReactMethod
    fun getAppInfo(promise: Promise) {
        try {
            val pm = reactContext.getSystemService(PowerManager::class.java)
            val batteryUnrestricted = pm?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false
            val map = Arguments.createMap().apply {
                putString("connection", PlayerHost.peek()?.connection ?: "loading")
                putString("version", PlayerHost.getVersionName(reactContext))
                putInt("androidApi", Build.VERSION.SDK_INT)
                putString("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
                putBoolean("batteryUnrestricted", batteryUnrestricted)
                putBoolean("isPlaying", PlaybackService.isPlaying())
                putString("sandboxUrl", WebViewPolicy.SANDBOX_URL)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("E_APP_INFO", e.message, e)
        }
    }

    @ReactMethod
    fun playerCommand(cmd: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                val host = hostOrNull()
                if (host == null) {
                    promise.resolve(false)
                    return@runOnUiThread
                }
                host.dispatchCommand(cmd)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("E_PLAYER_CMD", e.message, e)
            }
        }
    }

    @ReactMethod
    fun catalogRequest(op: String, argsJson: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val host = hostOrNull()
            if (host == null) {
                promise.resolve("{\"error\":\"Player not initialized.\"}")
                return@runOnUiThread
            }
            host.requestCatalog(op, argsJson) { json ->
                promise.resolve(json)
            }
        }
    }

    @ReactMethod
    fun reloadPlayer(forceReload: Boolean, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                hostOrNull()?.reload(forceReload)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("E_RELOAD", e.message, e)
            }
        }
    }

    @ReactMethod
    fun getDiagnostics(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                val host = hostOrNull()
                val text = host?.buildDiagnosticsText()
                    ?: "SpotShield Web ${PlayerHost.getVersionName(reactContext)} (player initializing)"
                promise.resolve(text)
            } catch (e: Exception) {
                promise.reject("E_DIAG", e.message, e)
            }
        }
    }

    @ReactMethod
    fun getPlaybackAudit(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                val host = hostOrNull()
                promise.resolve(host?.buildPlaybackAuditJson()?.toString() ?: "{}")
            } catch (e: Exception) {
                promise.reject("E_AUDIT", e.message, e)
            }
        }
    }

    @ReactMethod
    fun getTrackState(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                val host = hostOrNull()
                promise.resolve(host?.getTrackStateJson() ?: "{}")
            } catch (e: Exception) {
                promise.reject("E_TRACK", e.message, e)
            }
        }
    }

    @ReactMethod
    fun ensureCssMap(force: Boolean, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val host = hostOrNull()
            if (host == null) {
                val fallback = Arguments.createMap().apply {
                    putBoolean("ok", false)
                    putInt("entries", 0)
                }
                promise.resolve(fallback)
                return@runOnUiThread
            }
            host.ensureCssMap(force) { ok, count ->
                val res = Arguments.createMap().apply {
                    putBoolean("ok", ok)
                    putInt("entries", count)
                }
                promise.resolve(res)
            }
        }
    }

    @ReactMethod
    fun saveBackupFile(fileName: String, content: String, promise: Promise) {
        try {
            val ok = PlayerHost.saveBackupToDownloads(reactContext, fileName, content)
            promise.resolve(ok)
        } catch (e: Exception) {
            promise.reject("E_BACKUP", e.message, e)
        }
    }

    @ReactMethod
    fun openBatterySettings(promise: Promise) {
        promise.resolve(PlayerHost.openBatteryOptimizationSettings(reactContext))
    }

    @ReactMethod
    fun openLogin(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            hostOrNull()?.navigateToLogin()
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun clearCookies(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            hostOrNull()?.clearSessionCookiesAndLogin()
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun openExternalUrl(rawUrl: String, promise: Promise) {
        if (!WebViewPolicy.isHttpsUrl(rawUrl)) {
            promise.resolve(false)
            return
        }
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(rawUrl)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (_: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun canGoBack(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            promise.resolve(hostOrNull()?.canGoBack() ?: false)
        }
    }

    @ReactMethod
    fun goBack(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            promise.resolve(hostOrNull()?.goBack() ?: false)
        }
    }

    @ReactMethod
    fun minimizeApp(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val act = reactContext.currentActivity
            if (act != null && PlaybackService.isPlaying()) {
                act.moveTaskToBack(true)
                promise.resolve(true)
            } else {
                promise.resolve(false)
            }
        }
    }

    companion object {
        const val MODULE_NAME = "SpotShieldBridge"
    }
}
