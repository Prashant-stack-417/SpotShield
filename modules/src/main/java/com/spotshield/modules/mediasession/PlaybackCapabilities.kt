package com.spotshield.modules.mediasession

import com.spotshield.modules.ads.AdDetector

/**
 * Evaluates playback capabilities honestly from Spotify Web Player `PlayerAPI` restrictions
 * without faking restricted controls.
 */
object PlaybackCapabilities {

    enum class ControlStatus {
        SUPPORTED,
        BLOCKED_DURING_AD,
        PREMIUM_RESTRICTED,
        UNSUPPORTED_BY_SESSION,
        NO_ACTIVE_SESSION
    }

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
        val detectionKind: AdDetector.Kind = AdDetector.Kind.UNKNOWN,
        val shuffleEnabled: Boolean = false,
        val smartShuffleEnabled: Boolean = false,
        val repeatMode: Int = 0,
        val queueItems: List<QueueEntry> = emptyList(),
        val webRestrictions: WebRestrictions? = null
    )

    data class CapabilityReport(
        val playPause: ControlStatus,
        val skipNext: ControlStatus,
        val skipPrevious: ControlStatus,
        val shuffleControl: ControlStatus,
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
                shuffleControl = ControlStatus.NO_ACTIVE_SESSION,
                repeatControl = ControlStatus.NO_ACTIVE_SESSION,
                queueRead = ControlStatus.NO_ACTIVE_SESSION,
                queueJump = ControlStatus.NO_ACTIVE_SESSION,
                queueReorderOrEdit = ControlStatus.NO_ACTIVE_SESSION,
                sequentialPlayback = ControlStatus.NO_ACTIVE_SESSION
            )
        }

        val inAd = snapshot.detectionKind == AdDetector.Kind.AD
        val wr = snapshot.webRestrictions
            ?: return CapabilityReport(
                playPause = ControlStatus.SUPPORTED,
                skipNext = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.UNSUPPORTED_BY_SESSION,
                skipPrevious = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.UNSUPPORTED_BY_SESSION,
                shuffleControl = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.UNSUPPORTED_BY_SESSION,
                repeatControl = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.UNSUPPORTED_BY_SESSION,
                queueRead = if (snapshot.queueItems.isNotEmpty()) ControlStatus.SUPPORTED else ControlStatus.UNSUPPORTED_BY_SESSION,
                queueJump = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.PREMIUM_RESTRICTED,
                queueReorderOrEdit = ControlStatus.PREMIUM_RESTRICTED,
                sequentialPlayback = ControlStatus.UNSUPPORTED_BY_SESSION
            )

        val shuffleOk = wr.disallowShuffleReasons.isEmpty()
        val repeatOk = wr.disallowRepeatContextReasons.isEmpty() || wr.disallowRepeatTrackReasons.isEmpty()
        val nextOk = wr.disallowSkipNextReasons.isEmpty()
        val prevOk = wr.disallowSkipPrevReasons.isEmpty()
        val qReadOk = wr.disallowViewQueueReasons.isEmpty() && snapshot.queueItems.isNotEmpty()
        return CapabilityReport(
            playPause = ControlStatus.SUPPORTED,
            skipNext = if (inAd && !nextOk) ControlStatus.BLOCKED_DURING_AD else if (nextOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
            skipPrevious = if (inAd && !prevOk) ControlStatus.BLOCKED_DURING_AD else if (prevOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
            shuffleControl = if (inAd) ControlStatus.BLOCKED_DURING_AD else if (shuffleOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
            repeatControl = if (inAd) ControlStatus.BLOCKED_DURING_AD else if (repeatOk) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
            queueRead = if (qReadOk) ControlStatus.SUPPORTED else if (wr.disallowViewQueueReasons.isNotEmpty()) ControlStatus.PREMIUM_RESTRICTED else ControlStatus.UNSUPPORTED_BY_SESSION,
            queueJump = if (inAd) ControlStatus.BLOCKED_DURING_AD else ControlStatus.PREMIUM_RESTRICTED,
            queueReorderOrEdit = if (wr.disallowInsertQueueReasons.isEmpty()) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED,
            sequentialPlayback = if (shuffleOk && !snapshot.smartShuffleEnabled) ControlStatus.SUPPORTED else ControlStatus.PREMIUM_RESTRICTED
        )
    }
}
