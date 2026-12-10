package com.spotshield.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import com.spotshield.core.security.BridgeSecurityPolicy
import java.net.HttpURLConnection
import java.net.URL

/**
 * Keeps SpotShield Web alive in the background ("mediaPlayback" foreground service) and
 * integrates Android MediaSession lock-screen/Bluetooth AVRCP controls, public AudioManager
 * focus handling, noisy-audio disconnect pauses, and headphone reconnect resumption.
 */
class PlaybackService : Service(), AudioManager.OnAudioFocusChangeListener {

    data class Track(
        val title: String = "",
        val artist: String = "",
        val album: String = "",
        val artUrl: String = "",
        val playing: Boolean = false,
        val inAd: Boolean = false,
        val durationMs: Long = 0L,
        val positionMs: Long = 0L
    )

    private val main = Handler(Looper.getMainLooper())
    private lateinit var audioManager: AudioManager
    private var mediaSession: MediaSession? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var pausedForTransientFocusLoss = false
    private var hasAudioFocus = false
    private var isForeground = false
    private var cachedArtUrl: String = ""
    private var cachedArtBitmap: Bitmap? = null

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY == intent?.action) {
                val cfg = SpotShieldStore.get(this@PlaybackService).readPlaybackConfig()
                if (cfg.pauseOnNoisyAudio && isPlaying()) {
                    Log.i(TAG, "Audio becoming noisy; pausing playback")
                    PlayerHost.control("pause")
                }
            }
        }
    }

    private val audioDeviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
            val devices = addedDevices ?: return
            val hasExternalOut = devices.any { dev ->
                dev.isSink && isExternalOutputDevice(dev.type)
            }
            if (!hasExternalOut) return
            val cfg = SpotShieldStore.get(this@PlaybackService).readPlaybackConfig()
            if (cfg.resumeOnHeadphones && currentTrack?.playing == false && PlayerHost.hasActiveHost()) {
                Log.i(TAG, "Headphones/Bluetooth output connected; resuming playback")
                PlayerHost.control("play")
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        audioManager = getSystemService(AudioManager::class.java)

        val nm = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.channel_playback),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            setShowBadge(false)
            setSound(null, null)
        }
        nm.createNotificationChannel(channel)

        mediaSession = MediaSession(this, "SpotShieldWeb").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() {
                    pausedForTransientFocusLoss = false
                    PlayerHost.control("play")
                }

                override fun onPause() {
                    pausedForTransientFocusLoss = false
                    PlayerHost.control("pause")
                }

                override fun onStop() {
                    pausedForTransientFocusLoss = false
                    PlayerHost.control("pause")
                }

                override fun onSkipToNext() {
                    PlayerHost.control("next")
                }

                override fun onSkipToPrevious() {
                    PlayerHost.control("prev")
                }

                override fun onSeekTo(pos: Long) {
                    PlayerHost.control("seek:$pos")
                }
            })
            isActive = true
        }

        val noisyFilter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(noisyReceiver, noisyFilter, RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(noisyReceiver, noisyFilter)
        }
        audioManager.registerAudioDeviceCallback(audioDeviceCallback, main)

        render()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_TOGGLE -> PlayerHost.control("toggle")
            ACTION_NEXT -> PlayerHost.control("next")
            ACTION_PREV -> PlayerHost.control("prev")
        }
        render()
        return START_NOT_STICKY
    }

    override fun onAudioFocusChange(focusChange: Int) {
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS -> {
                hasAudioFocus = false
                pausedForTransientFocusLoss = false
                if (isPlaying()) PlayerHost.control("pause")
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                if (isPlaying()) {
                    pausedForTransientFocusLoss = true
                    PlayerHost.control("pause")
                }
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                hasAudioFocus = true
                if (pausedForTransientFocusLoss) {
                    pausedForTransientFocusLoss = false
                    PlayerHost.control("play")
                }
            }
        }
    }

    private fun ensureAudioFocus(playing: Boolean) {
        if (playing && !hasAudioFocus) {
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setWillPauseWhenDucked(false)
                .setAcceptsDelayedFocusGain(true)
                .setOnAudioFocusChangeListener(this, main)
                .build()
            audioFocusRequest = req
            hasAudioFocus = audioManager.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        } else if (!playing && hasAudioFocus) {
            audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            hasAudioFocus = false
        }
    }

    private fun render() {
        val session = mediaSession ?: return
        val t = currentTrack ?: Track()
        ensureAudioFocus(t.playing)
        if (t.artUrl.isNotEmpty() && t.artUrl != cachedArtUrl) {
            fetchAlbumArt(t.artUrl)
        }

        val actions = PlaybackState.ACTION_PLAY or
            PlaybackState.ACTION_PAUSE or
            PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SKIP_TO_NEXT or
            PlaybackState.ACTION_SKIP_TO_PREVIOUS or
            PlaybackState.ACTION_SEEK_TO or
            PlaybackState.ACTION_STOP

        session.setPlaybackState(
            PlaybackState.Builder()
                .setActions(actions)
                .setState(
                    if (t.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                    t.positionMs,
                    1.0f
                )
                .build()
        )

        val meta = MediaMetadata.Builder()
            .putString(
                MediaMetadata.METADATA_KEY_TITLE,
                when {
                    t.inAd -> "Advertisement (Muted by SpotShield)"
                    t.title.isNotEmpty() -> t.title
                    else -> getString(R.string.app_name)
                }
            )
            .putString(MediaMetadata.METADATA_KEY_ARTIST, t.artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, t.album)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, t.durationMs)
        cachedArtBitmap?.let { meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) }
        session.setMetadata(meta.build())

        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val prevAction = Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_media_previous),
            getString(R.string.action_prev),
            serviceActionIntent(ACTION_PREV, 1)
        ).build()
        val toggleAction = Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(
                this,
                if (t.playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
            ),
            getString(R.string.action_toggle),
            serviceActionIntent(ACTION_TOGGLE, 2)
        ).build()
        val nextAction = Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_media_next),
            getString(R.string.action_next),
            serviceActionIntent(ACTION_NEXT, 3)
        ).build()

        val titleText = when {
            t.inAd -> "Advertisement · Muted"
            t.title.isNotEmpty() -> t.title
            else -> getString(R.string.app_name)
        }

        val notif = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_spotshield)
            .setContentTitle(titleText)
            .setContentText(t.artist)
            .setContentIntent(openAppIntent)
            .setOngoing(t.playing)
            .setOnlyAlertOnce(true)
            .addAction(prevAction)
            .addAction(toggleAction)
            .addAction(nextAction)
            .setStyle(
                Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build()

        if (t.playing) {
            if (!isForeground) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                } else {
                    startForeground(NOTIFICATION_ID, notif)
                }
                isForeground = true
            } else {
                getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notif)
            }
        } else if (isForeground) {
            stopForeground(STOP_FOREGROUND_DETACH)
            isForeground = false
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notif)
        }
    }

    private fun serviceActionIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, PlaybackService::class.java).setAction(action)
        return PendingIntent.getService(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
    }

    private fun fetchAlbumArt(rawUrl: String) {
        val safeUrl = BridgeSecurityPolicy.sanitizeImageUrl(rawUrl)
        cachedArtUrl = rawUrl
        if (safeUrl.isEmpty()) {
            cachedArtBitmap = null
            return
        }
        Thread {
            var bmp: Bitmap? = null
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(safeUrl).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 5_000
                    readTimeout = 5_000
                    instanceFollowRedirects = true
                }
                conn.inputStream.use { input ->
                    val decoded = BitmapFactory.decodeStream(input)
                    if (decoded != null) {
                        bmp = if (decoded.width > 512 || decoded.height > 512) {
                            Bitmap.createScaledBitmap(decoded, 512, (512f * decoded.height / decoded.width).toInt().coerceAtLeast(1), true)
                        } else {
                            decoded
                        }
                    }
                }
            } catch (ignored: Exception) {
                bmp = null
            } finally {
                conn?.disconnect()
            }
            main.post {
                if (cachedArtUrl == rawUrl) {
                    cachedArtBitmap = bmp
                    render()
                }
            }
        }.start()
    }

    override fun onDestroy() {
        instance = null
        try {
            unregisterReceiver(noisyReceiver)
        } catch (_: IllegalArgumentException) {
        }
        audioManager.unregisterAudioDeviceCallback(audioDeviceCallback)
        audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        mediaSession?.release()
        mediaSession = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val TAG = "SpotShieldPlaybackSvc"
        private const val CHANNEL_ID = "playback"
        private const val NOTIFICATION_ID = 101
        private const val ACTION_TOGGLE = "com.spotshield.app.ACTION_TOGGLE"
        private const val ACTION_NEXT = "com.spotshield.app.ACTION_NEXT"
        private const val ACTION_PREV = "com.spotshield.app.ACTION_PREV"

        @Volatile
        private var instance: PlaybackService? = null

        @Volatile
        private var currentTrack: Track? = null

        fun isPlaying(): Boolean = currentTrack?.playing == true

        fun update(context: Context, track: Track) {
            currentTrack = track
            val svc = instance
            if (svc != null) {
                svc.main.post { svc.render() }
                return
            }
            val cfg = SpotShieldStore.get(context).readPlaybackConfig()
            if (track.playing && cfg.backgroundPlayback) {
                try {
                    context.startForegroundService(Intent(context, PlaybackService::class.java))
                } catch (e: Exception) {
                    Log.w(TAG, "Unable to start foreground service immediately", e)
                }
            }
        }

        private fun isExternalOutputDevice(type: Int): Boolean {
            return type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    (type == AudioDeviceInfo.TYPE_BLE_HEADSET || type == AudioDeviceInfo.TYPE_BLE_SPEAKER))
        }
    }
}
