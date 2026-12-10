package com.spotshield.app

import android.content.Context
import android.content.SharedPreferences
import android.media.AudioManager
import org.json.JSONArray
import org.json.JSONObject

object State {
    private const val KEY_THEME_ID = "theme_id"
    private const val KEY_CUSTOM_THEME = "custom_theme_json"
    private const val KEY_CAPABILITY_SNAPSHOT = "capability_snapshot_json"

    fun prefs(c: Context): SharedPreferences =
        c.getSharedPreferences("spotshield", Context.MODE_PRIVATE)

    fun enabled(c: Context) = prefs(c).getBoolean("enabled", false)

    fun setEnabled(c: Context, value: Boolean) {
        prefs(c).edit().putBoolean("enabled", value).apply()
    }

    fun status(c: Context, value: String) {
        prefs(c).edit().putString("status", value).apply()
    }

    fun themeId(c: Context): String =
        prefs(c).getString(KEY_THEME_ID, ThemeCatalog.presets.first().id)
            ?: ThemeCatalog.presets.first().id

    fun setThemeId(c: Context, id: String) {
        prefs(c).edit().putString(KEY_THEME_ID, id).apply()
    }

    fun saveCustomPalette(c: Context, palette: ThemeCatalog.ThemePalette) {
        val json = JSONObject().apply {
            put("id", palette.id)
            put("name", palette.name)
            put("description", palette.description)
            put("backgroundHex", palette.backgroundHex)
            put("surfaceHex", palette.surfaceHex)
            put("buttonBgHex", palette.buttonBgHex)
            put("accentHex", palette.accentHex)
            put("textPrimaryHex", palette.textPrimaryHex)
            put("textMutedHex", palette.textMutedHex)
        }.toString()
        prefs(c).edit()
            .putString(KEY_CUSTOM_THEME, json)
            .putString(KEY_THEME_ID, palette.id)
            .apply()
    }

    fun activePalette(c: Context): ThemeCatalog.ThemePalette {
        val id = themeId(c)
        if (id == "custom_ini") {
            val raw = prefs(c).getString(KEY_CUSTOM_THEME, null)
            if (!raw.isNullOrBlank()) {
                runCatching {
                    val obj = JSONObject(raw)
                    return ThemeCatalog.ThemePalette(
                        id = obj.optString("id", "custom_ini"),
                        name = obj.optString("name", "Custom Spicetify Palette"),
                        description = obj.optString("description", "Imported from color.ini"),
                        backgroundHex = obj.getString("backgroundHex"),
                        surfaceHex = obj.getString("surfaceHex"),
                        buttonBgHex = obj.getString("buttonBgHex"),
                        accentHex = obj.getString("accentHex"),
                        textPrimaryHex = obj.getString("textPrimaryHex"),
                        textMutedHex = obj.getString("textMutedHex")
                    )
                }
            }
        }
        return ThemeCatalog.byId(id)
    }

    fun saveSessionSummary(
        c: Context,
        snapshot: PlaybackCapabilities.SessionSnapshot,
        report: PlaybackCapabilities.CapabilityReport,
        observed: List<ShuffleOrderVerifier.ObservedTrack>,
        orderPattern: ShuffleOrderVerifier.OrderPattern,
        detectionReason: String
    ) {
        val queueJson = JSONArray().apply {
            snapshot.queueItems.take(8).forEach { item ->
                put(JSONObject().apply {
                    put("id", item.queueId)
                    put("title", item.title)
                    put("subtitle", item.subtitle)
                })
            }
        }
        val historyJson = JSONArray().apply {
            observed.takeLast(5).forEach { put(it.label) }
        }
        val payload = JSONObject().apply {
            put("hasSession", snapshot.hasSession)
            put("isPlaying", snapshot.isPlaying)
            put("isLocal", snapshot.isLocalPlayback)
            put("title", snapshot.title)
            put("artist", snapshot.artist)
            put("detectionKind", snapshot.detectionKind.name)
            put("detectionReason", detectionReason)
            put("playPause", report.playPause.name)
            put("skipNext", report.skipNext.name)
            put("skipPrevious", report.skipPrevious.name)
            put("shuffleControl", report.shuffleControl.name)
            put("repeatControl", report.repeatControl.name)
            put("queueRead", report.queueRead.name)
            put("queueJump", report.queueJump.name)
            put("queueCount", snapshot.queueItems.size)
            put("sequentialPlayback", report.sequentialPlayback.name)
            put("orderPattern", orderPattern.name)
            put("queue", queueJson)
            put("observed", historyJson)
        }.toString()
        prefs(c).edit().putString(KEY_CAPABILITY_SNAPSHOT, payload).apply()
    }

    fun loadSessionSummary(c: Context): JSONObject? {
        val raw = prefs(c).getString(KEY_CAPABILITY_SNAPSHOT, null) ?: return null
        return runCatching { JSONObject(raw) }.getOrNull()
    }
}

/** All calls run on the main looper. The saved value survives service recreation. */
class VolumeGuard(context: Context) {
    private val audio = requireNotNull(context.getSystemService(AudioManager::class.java))
    private val p = State.prefs(context)
    private val stream = AudioManager.STREAM_MUSIC

    private val logic = VolumeGuardLogic(
        store = object : VolumeGuardLogic.VolumeStore {
            override fun hasSavedVolume() = p.contains("saved_volume")
            override fun getSavedVolume() = p.getInt("saved_volume", 0)
            override fun saveVolume(volume: Int) = p.edit().putInt("saved_volume", volume).commit()
            override fun clearSavedVolume() = p.edit().remove("saved_volume").commit()
        },
        controller = object : VolumeGuardLogic.StreamController {
            override fun isVolumeFixed() = audio.isVolumeFixed
            override fun currentVolume() = audio.getStreamVolume(stream)
            override fun maxVolume() = audio.getStreamMaxVolume(stream)
            override fun setVolume(volume: Int) = audio.setStreamVolume(stream, volume, 0)
        }
    )

    val ownsMute get() = logic.ownsMute
    fun current() = logic.current()
    fun mute(): Boolean = logic.mute()
    fun forget() { logic.forget() }
    fun restore(): Boolean = logic.restore()
}
