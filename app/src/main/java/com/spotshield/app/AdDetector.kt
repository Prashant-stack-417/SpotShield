package com.spotshield.app

import java.util.Locale

/** Conservative detection; never assumes an unknown/empty title is an ad. */
object AdDetector {
    enum class Kind { AD, CONTENT, UNKNOWN }

    data class Signal(
        val title: String = "",
        val artist: String = "",
        val mediaId: String = "",
        val uri: String = "",
        val explicitAd: Boolean = false
    )

    data class Classification(val kind: Kind, val reason: String)

    private val exactLabels = setOf(
        "advertisement", "advertisements", "spotify advertisement", "spotify ad",
        "advertising", "publicidad", "publicité", "werbung", "pubblicità",
        "reklam", "विज्ञापन", "જાહેરાત"
    )

    // Matches Spotify multi-ad break labels such as "Advertisement · 1 of 2" or "Spotify Ad (1/3)"
    // only when no track/episode ID is present.
    private val multiAdPattern = Regex(
        """^(?:advertisement|spotify advertisement|spotify ad)\s*(?:[·•\-|:(\s]+\s*(?:ad\s*)?\d+\s*(?:of|/)\s*\d+\)?)$"""
    )

    private fun normalized(s: String) = s.trim().lowercase(Locale.ROOT)

    fun classify(s: Signal): Kind = classifyDetailed(s).kind

    fun classifyDetailed(s: Signal): Classification {
        if (s.explicitAd) return Classification(Kind.AD, "Explicit ad metadata flag")
        val ids = listOf(s.mediaId, s.uri).map(::normalized)
        if (ids.any { it.startsWith("spotify:ad:") || it.startsWith("spotify:advertisement:") }) {
            return Classification(Kind.AD, "Spotify ad URI/ID")
        }
        if (ids.any { it.startsWith("spotify:track:") || it.startsWith("spotify:episode:") }) {
            return Classification(Kind.CONTENT, "Track or episode URI/ID")
        }
        val title = normalized(s.title)
        val artist = normalized(s.artist)
        if (title in exactLabels || multiAdPattern.matches(title)) {
            return Classification(Kind.AD, "Exact ad title match")
        }
        if (title.isEmpty() && artist in exactLabels) {
            return Classification(Kind.AD, "Exact ad artist match with empty title")
        }
        return if (title.isNotEmpty()) {
            Classification(Kind.CONTENT, "Non-empty track title")
        } else {
            Classification(Kind.UNKNOWN, "Empty metadata")
        }
    }
}
