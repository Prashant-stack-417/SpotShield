package com.spotshield.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VolumeGuardLogicUnitTest {
    private class FakeStore : VolumeGuardLogic.VolumeStore {
        var saved: Int? = null
        var failSave = false
        override fun hasSavedVolume() = saved != null
        override fun getSavedVolume() = saved ?: 0
        override fun saveVolume(volume: Int): Boolean {
            if (failSave) return false
            saved = volume
            return true
        }
        override fun clearSavedVolume(): Boolean {
            saved = null
            return true
        }
    }

    private class FakeStream(initialVolume: Int, val max: Int = 15) : VolumeGuardLogic.StreamController {
        var vol = initialVolume
        var fixed = false
        var ignoreChanges = false
        override fun isVolumeFixed() = fixed
        override fun currentVolume() = vol
        override fun maxVolume() = max
        override fun setVolume(volume: Int) {
            if (!ignoreChanges) vol = volume
        }
    }

    @Test
    fun mutesDuringAdAndRestoresSavedVolumeOnTrackResume() {
        val store = FakeStore()
        val stream = FakeStream(initialVolume = 9)
        val guard = VolumeGuardLogic(store, stream)

        assertTrue(guard.mute())
        assertTrue(guard.ownsMute)
        assertEquals(0, stream.vol)
        assertEquals(9, store.saved)

        // Second mute while already muted is a no-op.
        assertFalse(guard.mute())

        assertTrue(guard.restore())
        assertFalse(guard.ownsMute)
        assertEquals(9, stream.vol)
    }

    @Test
    fun preservesManualUserVolumeChangeDuringAd() {
        val store = FakeStore()
        val stream = FakeStream(initialVolume = 10)
        val guard = VolumeGuardLogic(store, stream)

        assertTrue(guard.mute())
        assertEquals(0, stream.vol)

        // User raises volume manually to 4 while ad plays.
        stream.vol = 4
        assertTrue(guard.restore())
        assertEquals(4, stream.vol)
        assertFalse(guard.ownsMute)
    }

    @Test
    fun doesNotClaimExistingZeroVolumeOrFixedVolume() {
        val zeroGuard = VolumeGuardLogic(FakeStore(), FakeStream(initialVolume = 0))
        assertFalse(zeroGuard.mute())
        assertFalse(zeroGuard.ownsMute)

        val fixedStream = FakeStream(initialVolume = 8).apply { fixed = true }
        val fixedGuard = VolumeGuardLogic(FakeStore(), fixedStream)
        assertFalse(fixedGuard.mute())
        assertEquals(8, fixedStream.vol)
    }

    @Test
    fun rollsBackSavedVolumeIfMuteDoesNotTakeEffect() {
        val store = FakeStore()
        val stream = FakeStream(initialVolume = 7).apply { ignoreChanges = true }
        val guard = VolumeGuardLogic(store, stream)

        assertFalse(guard.mute())
        assertFalse(guard.ownsMute)
        assertEquals(7, stream.vol)
    }

    @Test
    fun integrationPipelineTracksPlaybackAdMuteAndRestore() {
        val store = FakeStore()
        val stream = FakeStream(initialVolume = 11)
        val guard = VolumeGuardLogic(store, stream)
        val verifier = ShuffleOrderVerifier()

        // 1. Track 1 playing
        val s1 = AdDetector.Signal(title = "Track One", artist = "Artist A", mediaId = "spotify:track:1")
        val c1 = AdDetector.classifyDetailed(s1)
        assertEquals(AdDetector.Kind.CONTENT, c1.kind)
        verifier.record(s1.mediaId, s1.title, c1.kind)

        // 2. Ad break starts -> mutes and blocks skip
        val ad = AdDetector.Signal(title = "Advertisement · 1 of 2", explicitAd = true)
        val cAd = AdDetector.classifyDetailed(ad)
        assertEquals(AdDetector.Kind.AD, cAd.kind)
        val adReport = PlaybackCapabilities.evaluate(
            PlaybackCapabilities.SessionSnapshot(
                hasSession = true,
                isPlaying = true,
                detectionKind = cAd.kind,
                actionsMask = PlaybackCapabilities.ACTION_PLAY_PAUSE or PlaybackCapabilities.ACTION_SKIP_TO_NEXT
            )
        )
        assertEquals(PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD, adReport.skipNext)
        assertTrue(guard.mute())
        assertEquals(0, stream.vol)

        // 3. Track 2 resumes -> restores volume and verifies sequence
        val s2 = AdDetector.Signal(title = "Track Two", artist = "Artist B", mediaId = "spotify:track:2")
        val c2 = AdDetector.classifyDetailed(s2)
        assertEquals(AdDetector.Kind.CONTENT, c2.kind)
        verifier.record(s2.mediaId, s2.title, c2.kind)
        assertTrue(guard.restore())
        assertEquals(11, stream.vol)
        assertEquals(2, verifier.snapshot().size)
    }
}
