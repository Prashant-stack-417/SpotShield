package com.spotshield.app

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.service.notification.StatusBarNotification

/**
 * Clean bridge over Android's MediaSessionManager and MediaController APIs.
 * Only inspects and invokes actions explicitly advertised by Spotify's active MediaSession.
 */
object MediaBridge {
    const val SPOTIFY_PACKAGE = "com.spotify.music"

    enum class TransportAction {
        PLAY_PAUSE,
        SKIP_NEXT,
        SKIP_PREVIOUS,
        SHUFFLE_CUSTOM,
        REPEAT_CUSTOM
    }

    data class ActionOutcome(val executed: Boolean, val message: String)

    data class ActiveSessionQuery(
        val playingSpotify: MediaController?,
        val anySpotify: MediaController?,
        val otherMediaPlaying: Boolean
    )

    fun isPlaying(controller: MediaController?): Boolean =
        controller?.playbackState?.state == PlaybackState.STATE_PLAYING

    fun querySessions(context: Context): ActiveSessionQuery {
        val manager = context.getSystemService(MediaSessionManager::class.java)
            ?: return ActiveSessionQuery(null, null, false)
        val listener = ComponentName(context, SpotifyListener::class.java)
        val all = manager.getActiveSessions(listener)
        val playingSpotify = all.firstOrNull { it.packageName == SPOTIFY_PACKAGE && isPlaying(it) }
        val anySpotify = playingSpotify ?: all.firstOrNull { it.packageName == SPOTIFY_PACKAGE }
        val otherPlaying = all.any { it.packageName != SPOTIFY_PACKAGE && isPlaying(it) }
        return ActiveSessionQuery(playingSpotify, anySpotify, otherPlaying)
    }

    @Suppress("DEPRECATION")
    fun fallbackTitleFromNotifications(
        controller: MediaController,
        notifications: Array<out StatusBarNotification>
    ): String {
        return notifications.firstNotNullOfOrNull { n ->
            if (n.packageName != SPOTIFY_PACKAGE) return@firstNotNullOfOrNull null
            val extras = n.notification.extras ?: return@firstNotNullOfOrNull null
            val token = extras.getParcelable<MediaSession.Token>(Notification.EXTRA_MEDIA_SESSION)
            if (token != controller.sessionToken) null
            else extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        }.orEmpty()
    }

    fun extractSignal(
        controller: MediaController,
        notifications: Array<out StatusBarNotification> = emptyArray()
    ): AdDetector.Signal {
        val m = controller.metadata
        val id = m?.getString(MediaMetadata.METADATA_KEY_MEDIA_ID).orEmpty()
        val uri = m?.getString(MediaMetadata.METADATA_KEY_MEDIA_URI).orEmpty()
        val title = m?.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty()
            .ifBlank { if (id.isBlank() && uri.isBlank()) fallbackTitleFromNotifications(controller, notifications) else "" }
        val artist = m?.getString(MediaMetadata.METADATA_KEY_ARTIST).orEmpty()
        val flag = (m?.getLong("ADVERTISEMENT") ?: 0L) == 1L ||
            (m?.getLong("android.media.metadata.ADVERTISEMENT") ?: 0L) == 1L
        return AdDetector.Signal(
            title = title,
            artist = artist,
            mediaId = id,
            uri = uri,
            explicitAd = flag
        )
    }

    fun extractSnapshot(
        controller: MediaController?,
        signal: AdDetector.Signal?,
        classification: AdDetector.Classification?
    ): PlaybackCapabilities.SessionSnapshot {
        if (controller == null) return PlaybackCapabilities.SessionSnapshot(hasSession = false)
        val state = controller.playbackState
        val actionsMask = state?.actions ?: 0L
        val customActions = state?.customActions.orEmpty().map { ca ->
            PlaybackCapabilities.CustomActionInfo(
                action = ca.action.orEmpty(),
                name = ca.name?.toString().orEmpty()
            )
        }
        val queueItems = runCatching {
            controller.queue.orEmpty().take(25).map { item ->
                val desc = item.description
                PlaybackCapabilities.QueueEntry(
                    queueId = item.queueId,
                    title = desc.title?.toString().orEmpty(),
                    subtitle = desc.subtitle?.toString().orEmpty()
                )
            }
        }.getOrDefault(emptyList())

        val isLocal = controller.playbackInfo?.playbackType ==
            MediaController.PlaybackInfo.PLAYBACK_TYPE_LOCAL

        return PlaybackCapabilities.SessionSnapshot(
            hasSession = true,
            isPlaying = isPlaying(controller),
            isLocalPlayback = isLocal,
            detectionKind = classification?.kind ?: AdDetector.Kind.UNKNOWN,
            title = signal?.title.orEmpty(),
            artist = signal?.artist.orEmpty(),
            mediaId = signal?.mediaId.orEmpty(),
            uri = signal?.uri.orEmpty(),
            actionsMask = actionsMask,
            customActions = customActions,
            queueItems = queueItems
        )
    }

    fun dispatchTransport(context: Context, action: TransportAction): ActionOutcome {
        return try {
            val query = querySessions(context)
            val controller = query.anySpotify
                ?: return ActionOutcome(false, "Open Spotify and start playback first")
            val signal = extractSignal(controller)
            val classification = AdDetector.classifyDetailed(signal)
            val snapshot = extractSnapshot(controller, signal, classification)
            val report = PlaybackCapabilities.evaluate(snapshot)
            val controls = controller.transportControls

            when (action) {
                TransportAction.PLAY_PAUSE -> {
                    if (report.playPause != PlaybackCapabilities.ControlStatus.SUPPORTED) {
                        ActionOutcome(false, "Play/Pause not supported by Spotify session")
                    } else if (isPlaying(controller)) {
                        controls.pause()
                        ActionOutcome(true, "Sent pause command")
                    } else {
                        controls.play()
                        ActionOutcome(true, "Sent play command")
                    }
                }
                TransportAction.SKIP_NEXT -> when (report.skipNext) {
                    PlaybackCapabilities.ControlStatus.SUPPORTED -> {
                        controls.skipToNext()
                        ActionOutcome(true, "Sent skip next command")
                    }
                    PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD ->
                        ActionOutcome(false, "Skipping ads is restricted on Spotify Free; ad remains muted")
                    else -> ActionOutcome(false, "Next track action is unavailable in current session")
                }
                TransportAction.SKIP_PREVIOUS -> when (report.skipPrevious) {
                    PlaybackCapabilities.ControlStatus.SUPPORTED -> {
                        controls.skipToPrevious()
                        ActionOutcome(true, "Sent previous track command")
                    }
                    PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD ->
                        ActionOutcome(false, "Previous track is blocked during an ad")
                    else -> ActionOutcome(false, "Previous track action is unavailable in current session")
                }
                TransportAction.SHUFFLE_CUSTOM -> {
                    val custom = report.shuffleAction
                    if (report.shuffleControl == PlaybackCapabilities.ControlStatus.SUPPORTED && custom != null) {
                        controls.sendCustomAction(custom.action, null)
                        ActionOutcome(true, "Sent session shuffle action (${custom.name}); check observed order below")
                    } else if (report.shuffleControl == PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD) {
                        ActionOutcome(false, "Shuffle action blocked during an ad")
                    } else {
                        ActionOutcome(false, "Shuffle control is restricted or not exposed on Spotify Free")
                    }
                }
                TransportAction.REPEAT_CUSTOM -> {
                    val custom = report.repeatAction
                    if (report.repeatControl == PlaybackCapabilities.ControlStatus.SUPPORTED && custom != null) {
                        controls.sendCustomAction(custom.action, null)
                        ActionOutcome(true, "Sent session repeat action (${custom.name})")
                    } else if (report.repeatControl == PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD) {
                        ActionOutcome(false, "Repeat action blocked during an ad")
                    } else {
                        ActionOutcome(false, "Repeat control is restricted or not exposed on Spotify Free")
                    }
                }
            }
        } catch (_: RuntimeException) {
            ActionOutcome(false, "Notification access required to inspect Spotify's session")
        }
    }

    fun jumpToQueueItem(context: Context, queueId: Long): ActionOutcome {
        return try {
            val controller = querySessions(context).anySpotify
                ?: return ActionOutcome(false, "No active Spotify session")
            val signal = extractSignal(controller)
            val classification = AdDetector.classifyDetailed(signal)
            val snapshot = extractSnapshot(controller, signal, classification)
            val report = PlaybackCapabilities.evaluate(snapshot)
            when (report.queueJump) {
                PlaybackCapabilities.ControlStatus.SUPPORTED -> {
                    controller.transportControls.skipToQueueItem(queueId)
                    ActionOutcome(true, "Requested queue item #$queueId")
                }
                PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD ->
                    ActionOutcome(false, "Queue jump blocked during an ad")
                else -> ActionOutcome(false, "Queue item jump is Premium restricted or unsupported")
            }
        } catch (_: RuntimeException) {
            ActionOutcome(false, "Notification access required to inspect Spotify's queue")
        }
    }
}
