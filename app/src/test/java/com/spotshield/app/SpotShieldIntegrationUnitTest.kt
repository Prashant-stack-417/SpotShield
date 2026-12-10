package com.spotshield.app

import com.spotshield.core.authentication.AuthSessionPolicy
import com.spotshield.core.browser.WebViewPolicy
import com.spotshield.core.diagnostics.DiagnosticsSnapshot
import com.spotshield.core.security.BridgeSecurityPolicy
import com.spotshield.modules.ads.AdDetector
import com.spotshield.modules.ads.AdMuteCoordinatorLogic
import com.spotshield.modules.ads.VolumeGuardLogic
import com.spotshield.modules.mediasession.PlaybackCapabilities
import com.spotshield.modules.shuffle.ShuffleOrderVerifier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SpotShieldIntegrationUnitTest {
    @Test
    fun fullWebPlayerTelemetryFlowCoordinatesSafetyAdMuteCapabilitiesAndDiagnostics() {
        assertTrue(WebViewPolicy.isPlayerUrl("https://open.spotify.com/"))
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("playbackState"))

        val volStore = object : VolumeGuardLogic.VolumeStore {
            var saved: Int? = null
            override fun hasSavedVolume() = saved != null
            override fun getSavedVolume() = saved ?: 0
            override fun saveVolume(volume: Int): Boolean { saved = volume; return true }
            override fun clearSavedVolume(): Boolean { saved = null; return true }
        }
        val stream = object : VolumeGuardLogic.StreamController {
            var level = 12
            override fun isVolumeFixed() = false
            override fun currentVolume() = level
            override fun maxVolume() = 15
            override fun setVolume(volume: Int) { level = volume }
        }
        var webMuted = false
        val coordinator = AdMuteCoordinatorLogic(
            VolumeGuardLogic(volStore, stream),
            object : AdMuteCoordinatorLogic.WebMuteBridge {
                override fun setWebViewMuted(muted: Boolean): Boolean {
                    webMuted = muted
                    return true
                }
            }
        )
        val verifier = ShuffleOrderVerifier()

        // Step 1: Song plays in playlist order
        val songKind = AdDetector.classify(AdDetector.Signal(title = "Song One", uri = "spotify:track:1", webItemType = "track"))
        assertEquals(AdDetector.Kind.CONTENT, songKind)
        verifier.record("spotify:track:1", "Song One", songKind, shuffleEnabled = false)

        // Step 2: Spotify Web inserts Free-tier audio ad
        val adKind = AdDetector.classify(AdDetector.Signal(title = "Advertisement · 1 of 2", uri = "spotify:ad:55", webItemType = "ad"))
        assertEquals(AdDetector.Kind.AD, adKind)
        val adState = coordinator.onEvaluation(
            mutingEnabled = true,
            streamFallbackEnabled = true,
            isPlaying = true,
            kind = adKind,
            nowMs = 10_000L
        )
        assertTrue(webMuted)
        assertEquals(0, stream.level)
        assertEquals(1, adState.adsDetectedCount)

        // Step 3: Capabilities report confirms controls blocked during ad
        val caps = PlaybackCapabilities.evaluate(
            PlaybackCapabilities.SessionSnapshot(
                hasSession = true,
                isPlaying = true,
                detectionKind = adKind,
                webRestrictions = PlaybackCapabilities.WebRestrictions(disallowSkipNextReasons = listOf("ad_playing"))
            )
        )
        assertEquals(PlaybackCapabilities.ControlStatus.BLOCKED_DURING_AD, caps.skipNext)

        // Step 4: Next song resumes -> audio restored cleanly & diagnostics redact sensitive strings
        val song2Kind = AdDetector.classify(AdDetector.Signal(title = "Song Two", uri = "spotify:track:2", webItemType = "track"))
        coordinator.onEvaluation(mutingEnabled = true, streamFallbackEnabled = true, isPlaying = true, kind = song2Kind, nowMs = 35_000L)
        assertFalse(webMuted)
        assertEquals(12, stream.level)

        val diag = DiagnosticsSnapshot(
            appVersion = "3.0.0",
            androidApi = 35,
            deviceModel = "OnePlus 11",
            webViewVersion = "131.0.0.0",
            safeMode = false,
            reactDetected = true,
            platformDetected = true,
            playerApiReady = true,
            accountTier = AuthSessionPolicy.classifyAccount(true, "free").name,
            activeTheme = "SpotShield Emerald",
            enabledExtensionsCount = 0,
            crashedExtensionsCount = 0,
            cssMapEntries = 100,
            adsDetectedCount = coordinator.state.adsDetectedCount,
            lastError = ""
        ).formatSummary()
        assertFalse(AuthSessionPolicy.redactSensitiveText("$diag Bearer secretToken").contains("secretToken"))
    }
}
