package com.spotshield.app

import java.util.Locale

/** Pure-Kotlin capability & playback-order evaluator for external MediaSession snapshots. */
object PlaybackCapabilities {
    // Standard android.media.session.PlaybackState bitmask constants (API 21+).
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

    data class QueueEntry(val queueId: Long, val title: String, val subtitle: String = "")

    data class SessionSnapshot(
        val hasSession: Boolean = false,
        val isPlaying: Boolean = false,
        val isLocalPlayback: Boolean = true,
        val detectionKind: AdDetector.Kind = AdDetector.Kind.UNKNOWN,
        val title: String = "",
        val artist: String = "",
        val mediaId: String = "",
        val uri: String = "",
        val actionsMask: Long = 0L,
        val customActions: List<CustomActionInfo> = emptyList(),
        val queueItems: List<QueueEntry> = emptyList()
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

        // Android MediaSession provides no API to mutate or reorder another app's queue,
        // and Spotify Free gates sequential playlist/queue control to Premium.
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
        ControlStatus.SUPPORTED -> "Supported by session"
        ControlStatus.BLOCKED_DURING_AD -> "Blocked during ad"
        ControlStatus.PREMIUM_RESTRICTED -> "Premium restricted / not exposed"
        ControlStatus.UNSUPPORTED_BY_SESSION -> "Unsupported by session"
        ControlStatus.NO_ACTIVE_SESSION -> "No active Spotify session"
    }
}

/**
 * Tracks observed consecutive tracks (excluding ads) so playback order can be audited
 * directly from actual MediaSession events instead of trusting UI toggles.
 */
class ShuffleOrderVerifier(private val maxHistory: Int = 12) {
    data class ObservedTrack(val key: String, val label: String)

    enum class OrderPattern { INSUFFICIENT_DATA, SEQUENTIAL_OR_UNVERIFIED, REPEATING_TRACK, VARIED_ORDER }

    private val history = ArrayList<ObservedTrack>()

    @Synchronized
    fun record(key: String, label: String, kind: AdDetector.Kind) {
        if (kind != AdDetector.Kind.CONTENT) return
        val cleanKey = key.trim().ifEmpty { label.trim() }
        if (cleanKey.isEmpty()) return
        if (history.lastOrNull()?.key == cleanKey) return
        history.add(ObservedTrack(cleanKey, label.trim().ifEmpty { cleanKey }))
        while (history.size > maxHistory) history.removeAt(0)
    }

    @Synchronized
    fun reset() {
        history.clear()
    }

    @Synchronized
    fun snapshot(): List<ObservedTrack> = history.toList()

    @Synchronized
    fun summarizePattern(): OrderPattern {
        if (history.size < 3) return OrderPattern.INSUFFICIENT_DATA
        val distinct = history.map { it.key }.distinct().size
        return when {
            distinct == 1 -> OrderPattern.REPEATING_TRACK
            distinct >= 3 -> OrderPattern.VARIED_ORDER
            else -> OrderPattern.SEQUENTIAL_OR_UNVERIFIED
        }
    }
}
