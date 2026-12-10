package com.spotshield.app

import android.content.Context
import android.media.AudioManager

object State {
    fun prefs(c: Context) = c.getSharedPreferences("spotshield", Context.MODE_PRIVATE)
    fun enabled(c: Context) = prefs(c).getBoolean("enabled", false)
    fun setEnabled(c: Context, value: Boolean) { prefs(c).edit().putBoolean("enabled", value).apply() }
    fun status(c: Context, value: String) { prefs(c).edit().putString("status", value).apply() }
}

/** All calls run on the main looper. The saved value survives service recreation. */
class VolumeGuard(private val context: Context) {
    private val audio = requireNotNull(context.getSystemService(AudioManager::class.java))
    private val p = State.prefs(context)
    private val stream = AudioManager.STREAM_MUSIC
    val ownsMute get() = p.contains("saved_volume")
    fun current() = audio.getStreamVolume(stream)
    fun mute(): Boolean {
        if (ownsMute || audio.isVolumeFixed) return false
        val before = current()
        if (before <= 0) return false // do not claim a user's existing mute
        if (!p.edit().putInt("saved_volume", before).commit()) return false
        return try {
            audio.setStreamVolume(stream, 0, 0)
            if (current() == 0) true else { forget(); false }
        } catch (_: RuntimeException) { forget(); false }
    }
    fun forget() { p.edit().remove("saved_volume").commit() }
    fun restore(): Boolean {
        if (!ownsMute) return true
        return try {
            if (current() == 0 && !audio.isVolumeFixed) {
                val before = p.getInt("saved_volume", 0).coerceIn(0, audio.getStreamMaxVolume(stream))
                audio.setStreamVolume(stream, before, 0)
                if (current() != before) return false
            } else if (current() == 0) return false
            forget() // preserve manual volume changes
            true
        } catch (_: RuntimeException) { false }
    }
}
