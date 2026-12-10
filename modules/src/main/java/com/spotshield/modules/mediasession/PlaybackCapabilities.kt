package com.spotshield.modules.mediasession

import com.spotshield.modules.ads.AdDetector
import java.util.Locale

/**
 * Evaluates playback capabilities honestly from real Spotify Web Player restrictions
 * and/or Android MediaSession snapshots without faking restricted controls.
 */
object PlaybackCapabilities {
    const val ACTION_PAUSE = 1L shl 1
    const val ACTION_PLAY = 1L shl 2
    const val ACTION_SKIP_TO_PREVIOUS = 1L shl 4
    const val ACTION_SKIP_TO_NEXT = 1L shl 5
    const val ACTION_SEEK_TO = 1L shl 8
    const val ACTION_PLAY_PAUSE = 1L shl 9
    const val ACTION_SKIP_TO_QUEUE_ITEM = 1L shl 12

    enum class ControlStatus {
        SUPPORTED,
        BLOCKED_DURING_AD,
        PREMIUM_RESTRICTED,
        UNSUPPORTED_BY_SESSION,
        NO_ACTIVE_SESSION
    }

    data class CustomActionInfo(val action: String, val name: String)

    data class QueueEntry(
        val queueId: Long = 0L,
        val uri: String = "",
        val title: String,
        val subtitle: String = "",
        val isExplicitlyQueued: Boolean = false
    )

    data class WebRestrictions(
        val disallowShuffleReasons: List<String> = emptyList(),
        val disallowRepeatContextReasons: List<String> = emptyList(),
        val disallowRepeatTrackReasons: List<String> = emptyList(),
        val disallowSkipNextReasons: List<String> = emptyList(),
        val disallowSkipPrevReasons: List<String> = emptyList(),
        val disallowSeekReasons: List<String> = emptyList(),
        val disallowInsertQueueReasons: List<String> = emptyList(),
        val disallowViewQueueReasons: List<String> = emptyList()
    )

    data class SessionSnapshot(
        val hasSession: Boolean = false,
        val isPlaying: Boolean = false,
        val isLocalPlayback: Boolean = true,
        val detectionKind: AdDetector.Kind = AdDetector.Kind.UNKNOWN,
        val title: String = "",
        val artist: String = "",
        val mediaId: String = "",
        val uri: String = "",
        val shuffleEnabled: Boolean = false,
        val smartShuffleEnabled: Boolean = false,
        val repeatMode: Int = 0,
        val actionsMask: Long = 0L,
        val customActions: List<CustomActionInfo> = emptyList(),
        val queueItems: List<QueueEntry> = emptyList(),
        val webRestrictions: WebRestrictions? = null
    )

    data class CapabilityReport(
        val playPause: ControlStatus,
        val skipNext: ControlStatus,
        val skipPrevious: ControlStatus,
        val shuffleAction: CustomActionInfo?,
        val shuffleControl: ControlStatus,
        val repeatAction: CustomActionInfo?,
        val repeatControl: ControlStatus,
        val queueRead: ControlStatus,
        val queueJump: ControlStatus,
        val queueReorderOrEdit: ControlStatus,
        val sequentialPlayback: ControlStatus
    )

    fun evaluate(snapshot: SessionSnapshot): CapabilityReport {
        if (!snapshot.hasSession) {
            return CapabilityReport(
                playPause = ControlStatus.NO_ACTIVE_SESSION,
                skipNext = ControlStatus.NO_ACTIVE_SESSION,
                skipPrevious = ControlStatus.NO_ACTIVE_SESSION,
                shuffleAction = null,
                shuffleControl = ControlStatus.NO_ACTIVE_SESSION,
                repeatAction = null,
                repeatControl = ControlStatus.NO_ACTIVE_SESSION,
                queueRead = ControlStatus.NO_ACTIVE_SESSION,
                queueJump = ControlStatus.NO_ACTIVE_SESSION,
                queueReorderOrEdit = ControlStatus.NO_ACTIVE_SESSION,
                sequentialPlayback = ControlStatus.NO_ACTIVE_SESSION
            )
        }

        val inAd = snapshot.detectionKind == AdDetector.Kind.AD
        val wr = snapshot.webRestrictions
        if (wr != null) {
            val shuffleOk = wr.disallowShuffleReasons.isEmpty()
            val repeatOk = wr.disallowRepeatContextReasons.isEmpty() || wr.disallowRepeatTrackReasons.isEmpty()
            val nextOk = wr.disallowSkipNextReasons.isEmpty()
            val prevOk = wr.disallowSkipPrevReasons.isEmpty()
            val qReadOk = wr.disallowViewQueueReasons.isEmpty() && snapshot.queueItems.isNotEmpty()
            return CapabilityReport(
                playPause = ControlStatus.SUPPORTED,
                skipNext = if (inAd && !nextOk) ControlStatus.BLOCKED_DURING_AD else if (nextOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
                skipPrevious = if (inAd && !prevOk) ControlStatus.BLOCKED_DURING_AD else if (prevOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
                shuffleAction = null,
                shuffleControl = if (inAd) ControlStatus.BLOCKED_DURING_AD else if (shuffleOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
                repeatAction = null,
                repeatControl = if (inAd) ControlStatus.BLOCKED_DURING_AD else if (repeatOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
                queueRead = if (qReadOk) ControlStatus.SUPPORTED else if (wr.disallowViewQueueReasons.isNotEmpty()) ControlStatus.PREMIUM_RESTRICTED else ControlStatus.UNSUPPORTED_BY_SESSION,
                queueJump = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.PREMIUM_RESTRICTED,
                queueReorderOrEdit = if (wr.disallowInsertQueueReasons.isEmpty()) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
                sequentialPlayback = if (shuffleOk && !snapshot.smartShuffleEnabled) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED
            )
        }

        val hasPlayPause = (snapshot.actionsMask and (ACTION_PLAY or ACTION_PAUSE or ACTION_PLAY_PAUSE)) != 0L
        val hasNext = (snapshot.actionsMask and ACTION_SKIP_TO_NEXT) != 0L
        val hasPrev = (snapshot.actionsMask and ACTION_SKIP_TO_PREVIOUS) != 0L
        val hasQueueJump = (snapshot.actionsMask and ACTION_SKIP_TO_QUEUE_ITEM) != 0L

        val shuffleAction = findCustomAction(snapshot.customActions, listOf("shuffle"))
        val repeatAction = findCustomAction(snapshot.customActions, listOf("repeat"))

        val skipNext = when {
            inAd -> ControlStatus.BLOCKED_DURING_AD
            hasNext -> ControlStatus.SUPPORTED
            else -> ControlStatus.UNSUPPORTED_BY_SESSION
        }
        val skipPrev = when {
            inAd -> ControlStatus.BLOCKED_DURING_AD
            hasPrev -> ControlStatus.SUPPORTED
            else -> ControlStatus.UNSUPPORTED_BY_SESSION
        }

        val shuffleStatus = when {
            inAd -> ControlStatus.BLOCKED_DURING_AD
            shuffleAction != null -> ControlStatus.SUPPORTED
            else -> ControlStatus.PREMIUM_RESTRICTED
        }
        val repeatStatus = when {
            inAd -> ControlStatus.BLOCKED_DURING_AD
            repeatAction != null -> ControlStatus.SUPPORTED
            else -> ControlStatus.PREMIUM_RESTRICTED
        }

        val queueRead = if (snapshot.queueItems.isNotEmpty()) {
            ControlStatus.SUPPORTED
        } else {
            ControlStatus.PREMIUM_RESTRICTED
        }
        val queueJump = when {
            inAd -> ControlStatus.BLOCKED_DURING_AD
            snapshot.queueItems.isNotEmpty() && hasQueueJump -> ControlStatus.SUPPORTED
            else -> ControlStatus.PREMIUM_RESTRICTED
        }

        return CapabilityReport(
            playPause = if (hasPlayPause) ControlStatus.SUPPORTED else ControlStatus.UNSUPPORTED_BY_SESSION,
            skipNext = skipNext,
            skipPrevious = skipPrev,
            shuffleAction = shuffleAction,
            shuffleControl = shuffleStatus,
            repeatAction = repeatAction,
            repeatControl = repeatStatus,
            queueRead = queueRead,
            queueJump = queueJump,
            queueReorderOrEdit = ControlStatus.PREMIUM_RESTRICTED,
            sequentialPlayback = ControlStatus.PREMIUM_RESTRICTED
        )
    }

    private fun findCustomAction(
        actions: List<CustomActionInfo>,
        keywords: List<String>
    ): CustomActionInfo? = actions.firstOrNull { ca ->
        val haystack = "${ca.action} ${ca.name}".lowercase(Locale.ROOT)
        keywords.any { haystack.contains(it) }
    }

    fun formatStatusLabel(status: ControlStatus): String = when (status) {
        ControlStatus.SUPPORTED -> "Supported"
        ControlStatus.BLOCKED_DURING_AD -> "Blocked during ad"
        ControlStatus.PREMIUM_RESTRICTED -> "Unsupported / Restricted by Spotify"
        ControlStatus.UNSUPPORTED_BY_SESSION -> "Unsupported by session"
        ControlStatus.NO_ACTIVE_SESSION -> "No active Spotify playback"
    }
}
