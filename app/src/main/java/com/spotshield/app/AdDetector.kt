package com.spotshield.app

import java.util.Locale

/** Conservative detection; never assumes an unknown/empty title is an ad. */
object AdDetector {
    enum class Kind { AD, CONTENT, UNKNOWN }
    data class Signal(val title: String = "", val artist: String = "", val mediaId: String = "",
                      val uri: String = "", val explicitAd: Boolean = false)
    private val exactLabels = setOf("advertisement", "advertisements", "spotify advertisement", "spotify ad",
        "advertising", "publicidad", "publicité", "werbung", "pubblicità", "reklam", "विज्ञापन", "જાહેરાત")
    private fun normalized(s: String) = s.trim().lowercase(Locale.ROOT)
    fun classify(s: Signal): Kind {
        if (s.explicitAd) return Kind.AD
        val ids = listOf(s.mediaId, s.uri).map(::normalized)
        if (ids.any { it.startsWith("spotify:ad:") || it.startsWith("spotify:advertisement:") }) return Kind.AD
        if (ids.any { it.startsWith("spotify:track:") || it.startsWith("spotify:episode:") }) return Kind.CONTENT
        val title = normalized(s.title)
        val artist = normalized(s.artist)
        if (title in exactLabels || (title.isEmpty() && artist in exactLabels)) return Kind.AD
        return if (title.isNotEmpty()) Kind.CONTENT else Kind.UNKNOWN
    }
}
