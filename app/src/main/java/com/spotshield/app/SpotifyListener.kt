package com.spotshield.app

import android.app.Notification
import android.content.ComponentName
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class SpotifyListener : NotificationListenerService() {
    companion object { const val SPOTIFY = "com.spotify.music"; private const val MAX_MUTE_MS = 180_000L }
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var guard: VolumeGuard
    private lateinit var manager: MediaSessionManager
    private lateinit var audio: AudioManager
    private var connected = false
    private var inAd = false
    private var mutedAt = 0L
    private var attempted = false
    private var routeReady = false
    private var watched: MediaController? = null
    private val callback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) { evaluate() }
        override fun onPlaybackStateChanged(state: PlaybackState?) { evaluate() }
        override fun onSessionDestroyed() { evaluate() }
    }
    private val sessions = MediaSessionManager.OnActiveSessionsChangedListener { evaluate() }
    private val poll = object : Runnable {
        override fun run() {
            if (!connected) return
            evaluate()
            handler.postDelayed(this, if (State.enabled(this@SpotifyListener)) 1000L else 2000L)
        }
    }
    private val devices = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) { routeChanged() }
        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) { routeChanged() }
    }
    private fun routeChanged() {
        if (routeReady && guard.ownsMute) {
            guard.restore(); attempted = true
            State.status(this, "Audio devices changed — muting suspended for this ad")
        }
    }
    override fun onCreate() {
        super.onCreate()
        guard = VolumeGuard(this)
        manager = requireNotNull(getSystemService(MediaSessionManager::class.java))
        audio = requireNotNull(getSystemService(AudioManager::class.java))
    }
    override fun onListenerConnected() {
        super.onListenerConnected()
        if (connected) return
        connected = true
        State.prefs(this).edit().putBoolean("connected", true).apply()
        guard.restore()
        try { manager.addOnActiveSessionsChangedListener(sessions, ComponentName(this, SpotifyListener::class.java), handler) }
        catch (_: RuntimeException) { /* polling is the fallback */ }
        routeReady = false
        audio.registerAudioDeviceCallback(devices, handler)
        handler.postDelayed({ routeReady = true }, 1500)
        handler.post(poll)
    }
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn?.packageName == SPOTIFY) handler.post { evaluate() }
    }
    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn?.packageName == SPOTIFY) handler.post { evaluate() }
    }
    private fun playing(c: MediaController) = c.playbackState?.state == PlaybackState.STATE_PLAYING
    private fun watch(c: MediaController?) {
        if (watched?.sessionToken == c?.sessionToken) return
        watched?.unregisterCallback(callback)
        watched = c
        c?.registerCallback(callback, handler)
    }
    @Suppress("DEPRECATION")
    private fun fallbackTitle(c: MediaController): String {
        // Only use a notification belonging to the active Spotify media session.
        return activeNotifications.orEmpty().firstNotNullOfOrNull { n ->
            if (n.packageName != SPOTIFY) return@firstNotNullOfOrNull null
            val e = n.notification.extras ?: return@firstNotNullOfOrNull null
            val token = e.getParcelable<MediaSession.Token>(Notification.EXTRA_MEDIA_SESSION)
            if (token != c.sessionToken) null else e.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        }.orEmpty()
    }
    private fun evaluate() {
        if (!connected) return
        try {
            if (!State.enabled(this)) { watch(null); endAd("Protection off"); return }
            val all = manager.getActiveSessions(ComponentName(this, SpotifyListener::class.java))
            val c = all.firstOrNull { it.packageName == SPOTIFY && playing(it) }
            watch(c)
            if (c == null) { endAd("Waiting for Spotify playback"); return }
            if (all.any { it.packageName != SPOTIFY && playing(it) }) {
                endAd("Other media is playing — muting paused"); return
            }
            if (c.playbackInfo?.playbackType != MediaController.PlaybackInfo.PLAYBACK_TYPE_LOCAL) {
                endAd("Remote playback — muting unavailable"); return
            }
            val m = c.metadata
            val id = m?.getString(MediaMetadata.METADATA_KEY_MEDIA_ID).orEmpty()
            val uri = m?.getString(MediaMetadata.METADATA_KEY_MEDIA_URI).orEmpty()
            val title = m?.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty()
                .ifBlank { if (id.isBlank() && uri.isBlank()) fallbackTitle(c) else "" }
            val flag = (m?.getLong("ADVERTISEMENT") ?: 0L) == 1L ||
                (m?.getLong("android.media.metadata.ADVERTISEMENT") ?: 0L) == 1L
            val kind = AdDetector.classify(AdDetector.Signal(title,
                m?.getString(MediaMetadata.METADATA_KEY_ARTIST).orEmpty(), id, uri, flag))
            if (kind != AdDetector.Kind.AD) {
                endAd(if (kind == AdDetector.Kind.CONTENT) "Listening • music playing" else "Listening • unknown metadata")
                return
            }
            if (!inAd) {
                inAd = true; attempted = false
                val p = State.prefs(this)
                p.edit().putInt("count", p.getInt("count", 0) + 1).apply()
            }
            if (guard.ownsMute && guard.current() != 0) { guard.forget(); attempted = true }
            if (guard.ownsMute && SystemClock.elapsedRealtime() - mutedAt >= MAX_MUTE_MS) {
                guard.restore(); attempted = true
            }
            if (!attempted) {
                attempted = true
                if (guard.mute()) mutedAt = SystemClock.elapsedRealtime()
            }
            State.status(this, if (guard.ownsMute) "Advertisement detected • media muted"
                else "Advertisement detected • volume unchanged")
        } catch (_: RuntimeException) {
            endAd("Monitoring unavailable — check notification access")
        }
    }
    private fun endAd(message: String) {
        val restored = guard.restore()
        inAd = false; attempted = false
        State.status(this, if (restored) message else "Volume restore failed — use Restore volume")
    }
    private fun disconnect() {
        connected = false; routeReady = false
        handler.removeCallbacksAndMessages(null)
        runCatching { manager.removeOnActiveSessionsChangedListener(sessions) }
        runCatching { audio.unregisterAudioDeviceCallback(devices) }
        runCatching { watch(null) }
        endAd("Notification listener disconnected")
        State.prefs(this).edit().putBoolean("connected", false).apply()
    }
    override fun onListenerDisconnected() { disconnect(); super.onListenerDisconnected() }
    override fun onDestroy() { disconnect(); super.onDestroy() }
}
