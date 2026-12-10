package com.spotshield.modules.ads

import java.util.Locale

/**
 * Conservative advertisement classifier supporting both Spotify Web Player signals
 * (item.type == "ad", metadata.is_advertisement, spotify:ad: URI) and MediaSession metadata.
 * Never assumes an empty or unknown track title is an advertisement.
 */
object AdDetector {
    enum class Kind { AD, CONTENT, UNKNOWN }

    data class Signal(
        val title: String = "",
        val artist: String = "",
        val mediaId: String = "",
        val uri: String = "",
        val explicitAd: Boolean = false,
        val webItemType: String = "",
        val webProvider: String = ""
    )

    data class Classification(val kind: Kind, val reason: String)

    private val exactLabels = setOf(
        "advertisement", "advertisements", "spotify advertisement", "spotify ad",
        "advertising", "publicidad", "publicité", "werbung", "pubblicità",
        "reklam", "विज्ञापन", "જાહેરાત", "anuncio", "anúncio", "advertentie",
        "reklama", "mainos", "annonse", "annons", "iklan", "quảng cáo",
        "реклама", "広告", "광고", "广告", "廣告", "إعلان", "פרסומת", "โฆษณา"
    )

    // Matches Spotify multi-ad break labels such as "Advertisement · 1 of 2" or "Spotify Ad (1/3)"
    // only when no track/episode ID is present.
    private val multiAdPattern = Regex(
        """^(?:advertisement|spotify advertisement|spotify ad|publicidad|werbung|publicité|pubblicità|reklam|विज्ञापन|જાહેરાત)\s*(?:[·•\-|:(\s]+\s*(?:ad\s*)?\d+\s*(?:of|/)\s*\d+\)?)$"""
    )

    private fun normalized(s: String) = s.trim().lowercase(Locale.ROOT)

    fun classify(s: Signal): Kind = classifyDetailed(s).kind

    fun classifyDetailed(s: Signal): Classification {
        if (s.explicitAd) return Classification(Kind.AD, "Explicit ad metadata flag")
        if (normalized(s.webItemType) == "ad" || normalized(s.webProvider) == "ad") {
            return Classification(Kind.AD, "Web player ad item type/provider")
        }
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
        if (artist in exactLabels && ids.all { it.isEmpty() } && multiAdPattern.matches(artist)) {
            return Classification(Kind.AD, "Multi-ad label in artist field")
        }
        return if (title.isNotEmpty()) {
            Classification(Kind.CONTENT, "Non-empty track title")
        } else {
            Classification(Kind.UNKNOWN, "Empty metadata")
        }
    }
}
