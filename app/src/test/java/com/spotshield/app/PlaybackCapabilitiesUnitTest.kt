package com.spotshield.app

import com.spotshield.app.PlaybackCapabilities.ControlStatus
import com.spotshield.app.PlaybackCapabilities.CustomActionInfo
import com.spotshield.app.PlaybackCapabilities.QueueEntry
import com.spotshield.app.PlaybackCapabilities.SessionSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class PlaybackCapabilitiesUnitTest {
    @Test
    fun noActiveSessionReportsNoActiveSessionForAllControls() {
        val report = PlaybackCapabilities.evaluate(SessionSnapshot(hasSession = false))
        assertEquals(ControlStatus.NO_ACTIVE_SESSION, report.playPause)
        assertEquals(ControlStatus.NO_ACTIVE_SESSION, report.skipNext)
        assertEquals(ControlStatus.NO_ACTIVE_SESSION, report.shuffleControl)
        assertEquals(ControlStatus.NO_ACTIVE_SESSION, report.repeatControl)
        assertEquals(ControlStatus.NO_ACTIVE_SESSION, report.queueRead)
        assertEquals(ControlStatus.NO_ACTIVE_SESSION, report.sequentialPlayback)
    }

    @Test
    fun spotifyFreeSessionMarksUnexposedShuffleRepeatAndQueueAsPremiumRestricted() {
        val snapshot = SessionSnapshot(
            hasSession = true,
            isPlaying = true,
            detectionKind = AdDetector.Kind.CONTENT,
            title = "Track A",
            actionsMask = PlaybackCapabilities.ACTION_PLAY_PAUSE or PlaybackCapabilities.ACTION_SKIP_TO_NEXT,
            customActions = emptyList(),
            queueItems = emptyList()
        )
        val report = PlaybackCapabilities.evaluate(snapshot)
        assertEquals(ControlStatus.SUPPORTED, report.playPause)
        assertEquals(ControlStatus.SUPPORTED, report.skipNext)
        assertEquals(ControlStatus.UNSUPPORTED_BY_SESSION, report.skipPrevious)
        assertNull(report.shuffleAction)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.shuffleControl)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.repeatControl)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.queueRead)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.queueReorderOrEdit)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.sequentialPlayback)
    }

    @Test
    fun adPlaybackBlocksSkipShuffleRepeatAndQueueJump() {
        val snapshot = SessionSnapshot(
            hasSession = true,
            isPlaying = true,
            detectionKind = AdDetector.Kind.AD,
            title = "Advertisement",
            actionsMask = PlaybackCapabilities.ACTION_PLAY_PAUSE or
                PlaybackCapabilities.ACTION_SKIP_TO_NEXT or
                PlaybackCapabilities.ACTION_SKIP_TO_QUEUE_ITEM,
            customActions = listOf(
                CustomActionInfo("com.spotify.SHUFFLE", "Shuffle"),
                CustomActionInfo("com.spotify.REPEAT", "Repeat")
            ),
            queueItems = listOf(QueueEntry(1L, "Next Song", "Artist"))
        )
        val report = PlaybackCapabilities.evaluate(snapshot)
        assertEquals(ControlStatus.SUPPORTED, report.playPause)
        assertEquals(ControlStatus.BLOCKED_DURING_AD, report.skipNext)
        assertEquals(ControlStatus.BLOCKED_DURING_AD, report.skipPrevious)
        assertEquals(ControlStatus.BLOCKED_DURING_AD, report.shuffleControl)
        assertEquals(ControlStatus.BLOCKED_DURING_AD, report.repeatControl)
        assertEquals(ControlStatus.SUPPORTED, report.queueRead)
        assertEquals(ControlStatus.BLOCKED_DURING_AD, report.queueJump)
    }

    @Test
    fun exposesCustomShuffleRepeatAndQueueJumpWhenSessionPublishesThem() {
        val snapshot = SessionSnapshot(
            hasSession = true,
            isPlaying = true,
            detectionKind = AdDetector.Kind.CONTENT,
            actionsMask = PlaybackCapabilities.ACTION_PLAY or PlaybackCapabilities.ACTION_SKIP_TO_QUEUE_ITEM,
            customActions = listOf(
                CustomActionInfo("TOGGLE_SHUFFLE", "Shuffle"),
                CustomActionInfo("TOGGLE_REPEAT", "Repeat")
            ),
            queueItems = listOf(QueueEntry(10L, "Song 1"), QueueEntry(11L, "Song 2"))
        )
        val report = PlaybackCapabilities.evaluate(snapshot)
        assertNotNull(report.shuffleAction)
        assertEquals(ControlStatus.SUPPORTED, report.shuffleControl)
        assertEquals(ControlStatus.SUPPORTED, report.repeatControl)
        assertEquals(ControlStatus.SUPPORTED, report.queueRead)
        assertEquals(ControlStatus.SUPPORTED, report.queueJump)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.queueReorderOrEdit)
    }

    @Test
    fun shuffleOrderVerifierIgnoresAdsAndDetectsDistinctVsRepeatingTracks() {
        val verifier = ShuffleOrderVerifier(maxHistory = 5)
        verifier.record("spotify:track:1", "Song 1", AdDetector.Kind.CONTENT)
        verifier.record("spotify:ad:1", "Advertisement", AdDetector.Kind.AD)
        verifier.record("spotify:track:1", "Song 1", AdDetector.Kind.CONTENT) // duplicate ignored
        assertEquals(1, verifier.snapshot().size)
        assertEquals(ShuffleOrderVerifier.OrderPattern.INSUFFICIENT_DATA, verifier.summarizePattern())

        verifier.record("spotify:track:2", "Song 2", AdDetector.Kind.CONTENT)
        verifier.record("spotify:track:3", "Song 3", AdDetector.Kind.CONTENT)
        assertEquals(3, verifier.snapshot().size)
        assertEquals(ShuffleOrderVerifier.OrderPattern.VARIED_ORDER, verifier.summarizePattern())
    }
}
