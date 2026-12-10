package com.spotshield.modules.ads

/**
 * Coordinates two-tier ad muting inside SpotShield Web:
 * 1) Primary isolated WebView media element / PlaybackAPI muting (keeps other apps audible).
 * 2) Optional OS STREAM_MUSIC VolumeGuard fallback if WebView EME audio ignores JS mute.
 */
class AdMuteCoordinatorLogic(
    private val volumeGuard: VolumeGuardLogic,
    private val webMuteBridge: WebMuteBridge
) {
    interface WebMuteBridge {
        fun setWebViewMuted(muted: Boolean): Boolean
    }

    data class State(
        val inAdBreak: Boolean = false,
        val webMuted: Boolean = false,
        val streamMuted: Boolean = false,
        val mutedStartedAtMs: Long = 0L,
        val adsDetectedCount: Int = 0
    )

    companion object {
        const val MAX_MUTE_WATCHDOG_MS = 180_000L
    }

    var state = State()
        private set

    fun onEvaluation(
        mutingEnabled: Boolean,
        streamFallbackEnabled: Boolean,
        isPlaying: Boolean,
        kind: AdDetector.Kind,
        nowMs: Long
    ): State {
        if (!mutingEnabled || !isPlaying || kind != AdDetector.Kind.AD) {
            restoreAll()
            return state
        }

        val isNewBreak = !state.inAdBreak
        val nextCount = if (isNewBreak) state.adsDetectedCount + 1 else state.adsDetectedCount
        val startedAt = if (isNewBreak) nowMs else state.mutedStartedAtMs

        if (state.mutedStartedAtMs > 0L && (nowMs - state.mutedStartedAtMs) >= MAX_MUTE_WATCHDOG_MS) {
            restoreAll()
            return state.copy(inAdBreak = true, adsDetectedCount = nextCount)
        }

        val webOk = if (!state.webMuted) webMuteBridge.setWebViewMuted(true) else true
        val streamOk = if (streamFallbackEnabled && !volumeGuard.ownsMute) {
            volumeGuard.mute()
        } else {
            volumeGuard.ownsMute
        }

        state = State(
            inAdBreak = true,
            webMuted = webOk,
            streamMuted = streamOk,
            mutedStartedAtMs = startedAt,
            adsDetectedCount = nextCount
        )
        return state
    }

    fun restoreAll(): Boolean {
        if (state.webMuted) {
            webMuteBridge.setWebViewMuted(false)
        }
        val streamRestored = volumeGuard.restore()
        state = state.copy(
            inAdBreak = false,
            webMuted = false,
            streamMuted = !streamRestored,
            mutedStartedAtMs = 0L
        )
        return streamRestored
    }
}
