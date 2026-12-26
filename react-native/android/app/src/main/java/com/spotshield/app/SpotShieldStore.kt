package com.spotshield.app

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets

/**
 * Atomic JSON file store persisted at filesDir/spotshield.json matching the
 * SpotShieldCore schema ({ state, cssMap, remote }).
 */
class SpotShieldStore private constructor(private val appContext: Context) {

    data class PlaybackPrefs(
        val backgroundPlayback: Boolean = true,
        val pauseOnNoisyAudio: Boolean = true,
        val resumeOnHeadphones: Boolean = false,
        val userAgentMode: String = "native_mobile_shell",
        val mobileResponsiveLayout: Boolean = false,
        val hideUpgradeBanners: Boolean = false
    )

    private val file: File = File(appContext.filesDir, FILE_NAME)
    private var cache: JSONObject = loadFromDisk()

    @Synchronized
    fun getAll(): String = cache.toString()

    @Synchronized
    fun opt(key: String): Any? = if (cache.has(key) && !cache.isNull(key)) cache.opt(key) else null

    @Synchronized
    fun set(patchJson: String): Boolean {
        return try {
            val patch = JSONObject(patchJson)
            val next = JSONObject(cache.toString())
            val keys = patch.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = patch.opt(k)
                if (v == null || v === JSONObject.NULL) {
                    next.remove(k)
                } else {
                    next.put(k, v)
                }
            }
            writeAtomically(next)
            cache = next
            true
        } catch (e: Exception) {
            Log.w(TAG, "Failed to update spotshield.json", e)
            false
        }
    }

    @Synchronized
    fun resetToDefaults(): Boolean {
        return try {
            val next = JSONObject()
            writeAtomically(next)
            cache = next
            true
        } catch (e: Exception) {
            Log.w(TAG, "Failed to reset spotshield.json", e)
            false
        }
    }

    @Synchronized
    fun readPlaybackConfig(): PlaybackPrefs {
        val state = cache.optJSONObject("state") ?: return PlaybackPrefs()
        val pb = state.optJSONObject("playback") ?: return PlaybackPrefs()
        return PlaybackPrefs(
            backgroundPlayback = pb.optBoolean("backgroundPlayback", true),
            pauseOnNoisyAudio = pb.optBoolean("pauseOnNoisyAudio", true),
            resumeOnHeadphones = pb.optBoolean("resumeOnHeadphones", false),
            userAgentMode = pb.optString("userAgentMode", "native_mobile_shell").ifBlank { "native_mobile_shell" },
            mobileResponsiveLayout = pb.optBoolean("mobileResponsiveLayout", false),
            hideUpgradeBanners = pb.optBoolean("hideUpgradeBanners", false)
        )
    }

    private fun loadFromDisk(): JSONObject {
        if (!file.exists()) return JSONObject()
        return try {
            val text = file.readText(StandardCharsets.UTF_8)
            if (text.isBlank()) JSONObject() else JSONObject(text)
        } catch (e: Exception) {
            Log.w(TAG, "Corrupted spotshield.json; starting clean", e)
            JSONObject()
        }
    }

    private fun writeAtomically(obj: JSONObject) {
        val dir = file.parentFile
        if (dir != null && !dir.exists()) dir.mkdirs()
        val tmp = File(file.parentFile, "$FILE_NAME.tmp")
        tmp.writeText(obj.toString(), StandardCharsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(obj.toString(), StandardCharsets.UTF_8)
            tmp.delete()
        }
    }

    companion object {
        private const val TAG = "SpotShieldStore"
        private const val FILE_NAME = "spotshield.json"

        @Volatile
        private var instance: SpotShieldStore? = null

        fun get(context: Context): SpotShieldStore {
            return instance ?: synchronized(this) {
                instance ?: SpotShieldStore(context.applicationContext).also { instance = it }
            }
        }
    }
}
