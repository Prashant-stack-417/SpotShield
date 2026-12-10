package com.spotshield.modules

import com.spotshield.modules.ads.AdDetector
import com.spotshield.modules.ads.AdDetector.Kind
import com.spotshield.modules.ads.AdDetector.Signal
import com.spotshield.modules.ads.AdMuteCoordinatorLogic
import com.spotshield.modules.ads.VolumeGuardLogic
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ModulesPlaybackAndAdTest {

    private class FakeVolumeStore : VolumeGuardLogic.VolumeStore {
        var saved: Int? = null
        override fun hasSavedVolume() = saved != null
        override fun getSavedVolume() = saved ?: 0
        override fun saveVolume(volume: Int): Boolean {
            saved = volume
            return true
        }
        override fun clearSavedVolume(): Boolean {
            saved = null
            return true
        }
    }

    private class FakeStream(var vol: Int, val max: Int = 15, var fixed: Boolean = false) :
        VolumeGuardLogic.StreamController {
        override fun isVolumeFixed() = fixed
        override fun currentVolume() = vol
        override fun maxVolume() = max
        override fun setVolume(volume: Int) {
            vol = volume
        }
    }

    @Test
    fun adDetectorDetectsWebAndLocalizedSignalsWithoutFalsePositives() {
        assertEquals(Kind.AD, AdDetector.classify(Signal(explicitAd = true)))
        assertEquals(Kind.AD, AdDetector.classify(Signal(webItemType = "ad")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(webProvider = "ad")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(uri = "spotify:ad:123")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "Advertisement · 1 of 2")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "विज्ञापन")))
        assertEquals(Kind.CONTENT, AdDetector.classify(Signal(title = "Advertisement", uri = "spotify:track:abc")))
        assertEquals(Kind.CONTENT, AdDetector.classify(Signal(title = "My advertisement song")))
        assertEquals(Kind.UNKNOWN, AdDetector.classify(Signal(title = "   ")))
    }

    @Test
    fun adMuteCoordinatorMutesWebAndFallbackWithWatchdogRestore() {
        val store = FakeVolumeStore()
        val stream = FakeStream(vol = 10)
        val guard = VolumeGuardLogic(store, stream)
        var webMutedState = false
        val coord = AdMuteCoordinatorLogic(guard, object : AdMuteCoordinatorLogic.WebMuteBridge {
            override fun setWebViewMuted(muted: Boolean): Boolean {
                webMutedState = muted
                return true
            }
        })

        // Ad starts -> mutes both WebView & STREAM_MUSIC fallback when enabled
        val s1 = coord.onEvaluation(mutingEnabled = true, streamFallbackEnabled = true, isPlaying = true, kind = Kind.AD, nowMs = 1_000L)
        assertTrue(s1.inAdBreak)
        assertTrue(webMutedState)
        assertEquals(0, stream.vol)
        assertEquals(1, s1.adsDetectedCount)

        // Watchdog triggers after 180s
        coord.onEvaluation(mutingEnabled = true, streamFallbackEnabled = true, isPlaying = true, kind = Kind.AD, nowMs = 185_000L)
        assertFalse(webMutedState)
        assertEquals(10, stream.vol)

        // Music resumes
        val s3 = coord.onEvaluation(mutingEnabled = true, streamFallbackEnabled = true, isPlaying = true, kind = Kind.CONTENT, nowMs = 190_000L)
        assertFalse(s3.inAdBreak)
        assertFalse(webMutedState)
        assertEquals(10, stream.vol)
    }

    @Test
    fun shuffleVerifierDistinguishesPlaylistOrderFromShuffledAndRepeatOne() {
        val verifier = ShuffleOrderVerifier(maxHistory = 10)
        verifier.setReferencePlaylistOrder(listOf("spotify:track:1", "spotify:track:2", "spotify:track:3", "spotify:track:4"))

        verifier.record("spotify:track:1", "Song 1", Kind.CONTENT, shuffleEnabled = false)
        verifier.record("spotify:ad:9", "Advertisement", Kind.AD)
        verifier.record("spotify:track:2", "Song 2", Kind.CONTENT, shuffleEnabled = false)
        verifier.record("spotify:track:3", "Song 3", Kind.CONTENT, shuffleEnabled = false)
        assertEquals(OrderPattern.MATCHES_PLAYLIST_ORDER, verifier.summarizePattern())

        verifier.reset()
        verifier.setReferencePlaylistOrder(listOf("spotify:track:1", "spotify:track:2", "spotify:track:3", "spotify:track:4"))
        verifier.record("spotify:track:3", "Song 3", Kind.CONTENT, shuffleEnabled = true)
        verifier.record("spotify:track:1", "Song 1", Kind.CONTENT, shuffleEnabled = true)
        verifier.record("spotify:track:4", "Song 4", Kind.CONTENT, shuffleEnabled = true)
        assertEquals(OrderPattern.VARIED_ORDER, verifier.summarizePattern())
    }

    @Test
    fun webCapabilitiesRepeatAndQueueReflectRealSpotifyRestrictions() {
        val restrictedSnap = SessionSnapshot(
            hasSession = true,
            isPlaying = true,
            detectionKind = Kind.CONTENT,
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
            inAd = false,
            canRepeatContext = true,
            canRepeatTrack = false
        )
        assertEquals(RepeatCapability.CONTEXT_ONLY, repCap)
        assertEquals(Mode.ALL, RepeatController.nextMode(Mode.OFF, repCap))
        assertEquals(Mode.OFF, RepeatController.nextMode(Mode.ALL, repCap))

        val qState = QueueInspector.evaluate(
            hasSession = true,
            inAd = false,
            entries = restrictedSnap.queueItems,
            disallowInsertReasons = listOf("premium_only"),
            disallowViewReasons = emptyList()
        )
        assertEquals(ControlStatus.SUPPORTED, qState.canRead)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, qState.canAdd)
        assertEquals(ControlStatus.PREMIUM_RESTRICTED, qState.canReorderOrRemove)
    }
}
