package com.spotshield.modules.shuffle

import com.spotshield.modules.ads.AdDetector

/**
 * Audits actual playback order against observed non-ad tracks and optional playlist reference order.
 * Never infers playback order from UI button state alone.
 */
class ShuffleOrderVerifier(private val maxHistory: Int = 20) {
    data class ObservedTrack(
        val uri: String,
        val label: String,
        val shuffleEnabled: Boolean = false,
        val smartShuffleEnabled: Boolean = false,
        val contextUri: String = ""
    )

    enum class OrderPattern {
        INSUFFICIENT_DATA,
        MATCHES_PLAYLIST_ORDER,
        VARIED_ORDER,
        REPEATING_TRACK,
        SEQUENTIAL_OR_UNVERIFIED
    }

    private val history = ArrayList<ObservedTrack>()
    private var referencePlaylistOrder: List<String> = emptyList()

    @Synchronized
    fun setReferencePlaylistOrder(trackUris: List<String>) {
        referencePlaylistOrder = trackUris.filter { it.isNotBlank() }
    }

    @Synchronized
    fun record(
        uri: String,
        label: String,
        kind: AdDetector.Kind,
        shuffleEnabled: Boolean = false,
        smartShuffleEnabled: Boolean = false,
        contextUri: String = ""
    ) {
        if (kind != AdDetector.Kind.CONTENT) return
        val cleanKey = uri.trim().ifEmpty { label.trim() }
        if (cleanKey.isEmpty()) return
        if (history.lastOrNull()?.uri == cleanKey) return
        history.add(
            ObservedTrack(
                uri = cleanKey,
                label = label.trim().ifEmpty { cleanKey },
                shuffleEnabled = shuffleEnabled,
                smartShuffleEnabled = smartShuffleEnabled,
                contextUri = contextUri
            )
        )
        while (history.size > maxHistory) history.removeAt(0)
    }

    @Synchronized
    fun reset() {
        history.clear()
        referencePlaylistOrder = emptyList()
    }

    @Synchronized
    fun snapshot(): List<ObservedTrack> = history.toList()

    @Synchronized
    fun summarizePattern(): OrderPattern {
        if (history.size < 3) return OrderPattern.INSUFFICIENT_DATA
        val distinct = history.map { it.uri }.distinct().size
        if (distinct == 1) return OrderPattern.REPEATING_TRACK

        if (referencePlaylistOrder.size >= 3) {
            val indices = history.map { referencePlaylistOrder.indexOf(it.uri) }
            if (indices.all { it >= 0 }) {
                val strictlyAscendingByOne = indices.zipWithNext().all { (a, b) -> b == a + 1 }
                if (strictlyAscendingByOne) return OrderPattern.MATCHES_PLAYLIST_ORDER
                val hasOutOfOrderJump = indices.zipWithNext().any { (a, b) -> b != a + 1 }
                if (hasOutOfOrderJump) return OrderPattern.VARIED_ORDER
            }
        }

        return if (distinct >= 3) OrderPattern.VARIED_ORDER else OrderPattern.SEQUENTIAL_OR_UNVERIFIED
    }
}
