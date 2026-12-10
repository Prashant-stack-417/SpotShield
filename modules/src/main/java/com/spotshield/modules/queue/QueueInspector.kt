package com.spotshield.modules.queue

import com.spotshield.modules.mediasession.PlaybackCapabilities.ControlStatus
import com.spotshield.modules.mediasession.PlaybackCapabilities.QueueEntry

/**
 * Read-only audit model for Spotify Web Player's live playback queue.
 * Never substitutes an independent local queue as Spotify's real queue.
 */
object QueueInspector {
    data class QueueState(
        val entries: List<QueueEntry> = emptyList(),
        val canRead: ControlStatus = ControlStatus.NO_ACTIVE_SESSION,
        val canAdd: ControlStatus = ControlStatus.NO_ACTIVE_SESSION,
        val canReorderOrRemove: ControlStatus = ControlStatus.NO_ACTIVE_SESSION,
        val restrictionReason: String = ""
    )

    fun evaluate(
        hasSession: Boolean,
        inAd: Boolean,
        entries: List<QueueEntry>,
        disallowInsertReasons: List<String>,
        disallowViewReasons: List<String>
    ): QueueState {
        if (!hasSession) return QueueState()
        val readable = if (disallowViewReasons.isEmpty() && entries.isNotEmpty()) {
            ControlStatus.SUPPORTED
        } else if (disallowViewReasons.isNotEmpty()) {
            ControlStatus.PREMIUM_RESTRICTED
        } else {
            ControlStatus.UNSUPPORTED_BY_SESSION
        }
        val addable = when {
            inAd -> ControlStatus.BLOCKED_DURING_AD
            disallowInsertReasons.isEmpty() -> ControlStatus.SUPPORTED
            else -> ControlStatus.PREMIUM_RESTRICTED
        }
        val reason = (disallowViewReasons + disallowInsertReasons).distinct().joinToString(", ")
        return QueueState(
            entries = entries,
            canRead = readable,
            canAdd = addable,
            canReorderOrRemove = ControlStatus.PREMIUM_RESTRICTED,
            restrictionReason = reason
        )
    }
}
