package com.spotshield.app

import com.spotshield.app.AdDetector.Kind
import com.spotshield.app.AdDetector.Signal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AdDetectorUnitTest {
    @Test
    fun detectsExplicitAdAndUris() {
        assertEquals(Kind.AD, AdDetector.classify(Signal(explicitAd = true)))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "Track", explicitAd = true)))
        assertEquals(Kind.AD, AdDetector.classify(Signal(mediaId = "spotify:ad:999")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(uri = "spotify:advertisement:abc")))
    }

    @Test
    fun detectsMultiAdBreakAndLocalizedLabelsWithoutFalsePositives() {
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "Advertisement · 1 of 2")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "Advertisement (2 of 3)")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "Spotify Ad - 1/2")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "जाહેરાત")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(title = "विज्ञापन")))
        assertEquals(Kind.AD, AdDetector.classify(Signal(artist = "Advertisement")))

        // Ambiguous track titles or known track/episode IDs must remain CONTENT.
        assertEquals(Kind.CONTENT, AdDetector.classify(Signal(title = "My advertisement song")))
        assertEquals(Kind.CONTENT, AdDetector.classify(Signal(title = "Advertisement 101")))
        assertEquals(Kind.CONTENT, AdDetector.classify(Signal(title = "Advertisement 1 of 2", mediaId = "spotify:track:xyz")))
        assertEquals(Kind.CONTENT, AdDetector.classify(Signal(title = "Advertisement", uri = "spotify:episode:123")))
    }

    @Test
    fun keepsUnknownMetadataConservative() {
        val result = AdDetector.classifyDetailed(Signal(title = "   "))
        assertEquals(Kind.UNKNOWN, result.kind)
        assertTrue(result.reason.isNotBlank())
    }
}
