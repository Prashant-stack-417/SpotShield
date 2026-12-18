package com.spotshield.app

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets

/**
 * Thread-safe, atomic JSON storage for SpotShield Web settings, themes, and extensions.
 */
class SpotShieldStore private constructor(context: Context) {
    private val appContext = context.applicationContext
    private val file = File(appContext.filesDir, "spotshield.json")
    private val tmpFile = File(appContext.filesDir, "spotshield.json.tmp")
    private val lock = Any()
    private var root: JSONObject = load()

    private fun load(): JSONObject {
        if (!file.exists()) return JSONObject()
        return try {
            JSONObject(file.readText(StandardCharsets.UTF_8))
        } catch (e: Exception) {
            Log.w(TAG, "Failed to read store; starting clean", e)
            JSONObject()
        }
    }

    private fun persist() {
        try {
            tmpFile.writeText(root.toString(), StandardCharsets.UTF_8)
            if (file.exists() && !file.delete()) {
                Log.w(TAG, "Could not remove old store file before rename")
            }
            if (!tmpFile.renameTo(file)) {
                file.writeText(root.toString(), StandardCharsets.UTF_8)
                tmpFile.delete()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to persist store", e)
        }
    }

    fun get(keysJson: String?): JSONObject {
        synchronized(lock) {
            val out = JSONObject()
            if (keysJson.isNullOrBlank() || keysJson == "null") {
                val keys = root.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    out.put(k, root.opt(k))
                }
                return out
            }
            try {
                when {
                    keysJson.startsWith("[") -> {
                        val arr = JSONArray(keysJson)
                        for (i in 0 until arr.length()) {
                            val k = arr.getString(i)
                            if (root.has(k)) out.put(k, root.opt(k))
                        }
                    }
                    keysJson.startsWith("{") -> {
                        val defaults = JSONObject(keysJson)
                        val keys = defaults.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            out.put(k, if (root.has(k)) root.opt(k) else defaults.opt(k))
                        }
                    }
                    else -> {
                        val k = JSONObject("{\"k\":$keysJson}").getString("k")
                        if (root.has(k)) out.put(k, root.opt(k))
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Malformed get(keysJson)", e)
            }
            return out
        }
    }

    fun set(valuesJson: String?): JSONObject {
        synchronized(lock) {
            val changes = JSONObject()
            if (valuesJson.isNullOrBlank()) return changes
            try {
                val incoming = JSONObject(valuesJson)
                val keys = incoming.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val prev = root.opt(k)
                    val next = incoming.opt(k)
                    if (next == null || next === JSONObject.NULL) {
                        root.remove(k)
                    } else {
                        root.put(k, next)
                    }
                    changes.put(
                        k,
                        JSONObject().apply {
                            put("oldValue", prev ?: JSONObject.NULL)
                            put("newValue", next ?: JSONObject.NULL)
                        }
                    )
                }
                persist()
            } catch (e: Exception) {
                Log.w(TAG, "Failed to update store", e)
            }
            return changes
        }
    }

    fun opt(key: String): Any? {
        synchronized(lock) {
            return root.opt(key)
        }
    }

    // Theme and color scheme methods
    fun setTheme(themeId: String) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            state.put("theme", themeId)
            root.put("state", state)
            persist()
        }
    }

    fun getTheme(): String? {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return null
            return state.optString("theme", null)
        }
    }

    fun setColorScheme(scheme: String) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            state.put("scheme", scheme)
            root.put("state", state)
            persist()
        }
    }

    fun getColorScheme(): String? {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return null
            return state.optString("scheme", null)
        }
    }

    fun setColorOverrides(overrides: JSONObject) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            state.put("colorOverrides", overrides)
            root.put("state", state)
            persist()
        }
    }

    fun getColorOverrides(): JSONObject? {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return null
            return state.optJSONObject("colorOverrides")
        }
    }

    data class Extension(
        val id: String,
        val name: String,
        val description: String?,
        val version: String,
        val enabled: Boolean,
        val consented: Boolean,
        val riskLevel: String
    )

    fun getExtensions(context: Context): List<Extension> {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return emptyList()
            val extensionsJson = state.optJSONArray("extensions")
            if (extensionsJson == null) return emptyList()
            val list = mutableListOf<Extension>()
            for (i in 0 until extensionsJson.length()) {
                val extJson = extensionsJson.optJSONObject(i)
                if (extJson != null) {
                    list.add(Extension(
                        id = extJson.optString("id", ""),
                        name = extJson.optString("name", ""),
                        description = extJson.optString("description", null),
                        version = extJson.optString("version", "1.0.0"),
                        enabled = extJson.optBoolean("enabled", false),
                        consented = extJson.optBoolean("consented", false),
                        riskLevel = extJson.optString("riskLevel", "low")
                    ))
                }
            }
            return list
        }
    }

    fun setExtensionEnabled(context: Context, extId: String, enabled: Boolean) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            val extensionsJson = state.optJSONArray("extensions") ?: JSONArray()
            val newArray = JSONArray()
            for (i in 0 until extensionsJson.length()) {
                val extJson = extensionsJson.optJSONObject(i)
                if (extJson != null && extJson.optString("id") == extId) {
                    extJson.put("enabled", enabled)
                }
                newArray.put(extJson)
            }
            state.put("extensions", newArray)
            root.put("state", state)
            persist()
        }
    }

    fun setExtensionConsented(context: Context, extId: String, consented: Boolean) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            val extensionsJson = state.optJSONArray("extensions") ?: JSONArray()
            val newArray = JSONArray()
            for (i in 0 until extensionsJson.length()) {
                val extJson = extensionsJson.optJSONObject(i)
                if (extJson != null && extJson.optString("id") == extId) {
                    extJson.put("consented", consented)
                }
                newArray.put(extJson)
            }
            state.put("extensions", newArray)
            root.put("state", state)
            persist()
        }
    }

    fun getSnippets(context: Context): String {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return ""
            return state.optString("snippets", "")
        }
    }

    fun setSnippets(context: Context, snippets: String) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            state.put("snippets", snippets)
            root.put("state", state)
            persist()
        }
    }

    fun getCustomCSS(context: Context): String {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return ""
            return state.optString("customCSS", "")
        }
    }

    fun setCustomCSS(context: Context, customCSS: String) {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: JSONObject()
            state.put("customCSS", customCSS)
            root.put("state", state)
            persist()
        }
    }

    fun readPlaybackConfig(): PlaybackPrefs {
        synchronized(lock) {
            val state = root.optJSONObject("state") ?: return PlaybackPrefs()
            val pb = state.optJSONObject("playback") ?: return PlaybackPrefs()
            return PlaybackPrefs(
                hideUpgradeBanners = pb.optBoolean("hideUpgradeBanners", true),
                backgroundPlayback = pb.optBoolean("backgroundPlayback", true),
                pauseOnNoisyAudio = pb.optBoolean("pauseOnNoisyAudio", true),
                resumeOnHeadphones = pb.optBoolean("resumeOnHeadphones", false),
                mobileResponsiveLayout = pb.optBoolean("mobileResponsiveLayout", true),
                userAgentMode = pb.optString("userAgentMode", "mobile_view")
            )
        }
    }

    data class PlaybackPrefs(
        val hideUpgradeBanners: Boolean = true,
        val backgroundPlayback: Boolean = true,
        val pauseOnNoisyAudio: Boolean = true,
        val resumeOnHeadphones: Boolean = false,
        val mobileResponsiveLayout: Boolean = true,
        val userAgentMode: String = "mobile_view"
    )

    companion object {
        private const val TAG = "SpotShieldStore"

        @Volatile
        private var instance: SpotShieldStore? = null

        fun get(context: Context): SpotShieldStore {
            return instance ?: synchronized(this) {
                instance ?: SpotShieldStore(context).also { instance = it }
            }
        }
    }
}
