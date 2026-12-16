package com.spotshield.modules

import com.spotshield.modules.mediasession.PlaybackCapabilities
import com.spotshield.modules.mediasession.PlaybackCapabilities.ControlStatus
import com.spotshield.modules.mediasession.PlaybackCapabilities.QueueEntry
import com.spotshield.modules.mediasession.PlaybackCapabilities.SessionSnapshot
import com.spotshield.modules.mediasession.PlaybackCapabilities.WebRestrictions
import com.spotshield.modules.queue.QueueInspector
import com.spotshield.modules.repeat.RepeatController
import com.spotshield.modules.repeat.RepeatController.Mode
import com.spotshield.modules.repeat.RepeatController.RepeatCapability
import com.spotshield.modules.shuffle.ShuffleOrderVerifier
import com.spotshield.modules.shuffle.ShuffleOrderVerifier.OrderPattern
import org.junit.Assert.assertEquals
import org.junit.Test

class ModulesPlaybackTest {

    @Test
    fun shuffleVerifierDistinguishesPlaylistOrderFromShuffledAndRepeatOne() {
        val verifier = ShuffleOrderVerifier(maxHistory = 10)
        verifier.setReferencePlaylistOrder(listOf("spotify:track:1", "spotify:track:2", "spotify:track:3", "spotify:track:4"))

        verifier.record("spotify:track:1", "Song 1", shuffleEnabled = false)
        verifier.record("spotify:track:2", "Song 2", shuffleEnabled = false)
        verifier.record("spotify:track:3", "Song 3", shuffleEnabled = false)
        assertEquals(OrderPattern.MATCHES_PLAYLIST_ORDER, verifier.summarizePattern())

        verifier.reset()
        verifier.setReferencePlaylistOrder(listOf("spotify:track:1", "spotify:track:2", "spotify:track:3", "spotify:track:4"))
        verifier.record("spotify:track:3", "Song 3", shuffleEnabled = true)
        verifier.record("spotify:track:1", "Song 1", shuffleEnabled = true)
        verifier.record("spotify:track:4", "Song 4", shuffleEnabled = true)
        assertEquals(OrderPattern.VARIED_ORDER, verifier.summarizePattern())
    }

    @Test
    fun webCapabilitiesRepeatAndQueueReflectRealSpotifyRestrictions() {
        val restrictedSnap = SessionSnapshot(
            hasSession = true,
            isPlaying = true,
            webRestrictions = WebRestrictions(
                disallowShuffleReasons = listOf("mft_disallow"),
                disallowRepeatContextReasons = emptyList(),
                disallowRepeatTrackReasons = listOf("premium_only"),
                disallowSkipNextReasons = emptyList(),
                disallowSkipPrevReasons = listOf("mft_disallow"),
                disallowInsertQueueReasons = listOf("premium_only"),
                disallowViewQueueReasons = emptyList()
            ),
            queueItems = listOf(QueueEntry(1L, "spotify:track:2", "Next Song", "Artist"))
        )
        val report = PlaybackCapabilities.evaluate(restrictedSnap)
        assertEquals(ControlStatus.SUPPORTED, report.playPause)
        assertEquals(ControlStatus.SUPPORTED, report.skipNext)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.skipPrevious)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.shuffleControl)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.sequentialPlayback)
        assertEquals(ControlStatus.SUPPORTED, report.repeatControl)
        assertEquals(ControlStatus.SUPPORTED, report.queueRead)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, report.queueReorderOrEdit)

        val repCap = RepeatController.evaluateCapability(
            hasSession = true,
            canRepeatContext = true,
            canRepeatTrack = false
        )
        assertEquals(RepeatCapability.CONTEXT_ONLY, repCap)
        assertEquals(Mode.ALL, RepeatController.nextMode(Mode.OFF, repCap))
        assertEquals(Mode.OFF, RepeatController.nextMode(Mode.ALL, repCap))

        val qState = QueueInspector.evaluate(
            hasSession = true,
            entries = restrictedSnap.queueItems,
            disallowInsertReasons = listOf("premium_only"),
            disallowViewReasons = emptyList()
        )
        assertEquals(ControlStatus.SUPPORTED, qState.canRead)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, qState.canAdd)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, qState.canReorderOrRemove)
    }
}
