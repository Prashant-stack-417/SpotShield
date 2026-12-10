import com.spotshield.modules.ads.AdDetector
import com.spotshield.modules.ads.AdDetector.Kind
import com.spotshield.modules.ads.AdDetector.Signal

fun main() {
    val cases = listOf(
        Signal(explicitAd = true) to Kind.AD,
        Signal(title = "A song", explicitAd = true) to Kind.AD,
        Signal(mediaId = "spotify:ad:123") to Kind.AD,
        Signal(uri = "spotify:advertisement:xyz") to Kind.AD,
        Signal(title = " Advertisement ") to Kind.AD,
        Signal(title = "Advertisement · 1 of 2") to Kind.AD,
        Signal(title = "Advertisement (1 of 3)") to Kind.AD,
        Signal(title = "Spotify Ad - 2/2") to Kind.AD,
        Signal(title = "विज्ञापन") to Kind.AD,
        Signal(title = "Werbung") to Kind.AD,
        Signal(artist = "Advertisement") to Kind.AD,
        Signal(title = "Advertisement", mediaId = "spotify:track:abc") to Kind.CONTENT,
        Signal(title = "Advertisement 1 of 2", mediaId = "spotify:track:abc") to Kind.CONTENT,
        Signal(title = "Advertisement", uri = "spotify:episode:abc") to Kind.CONTENT,
        Signal(title = "My advertisement song") to Kind.CONTENT,
        Signal(title = "Ads in music") to Kind.CONTENT,
        Signal(title = "Advertisement 101") to Kind.CONTENT,
        Signal(title = "Song", artist = "Advertisement") to Kind.CONTENT,
        Signal() to Kind.UNKNOWN,
        Signal(title = "  ") to Kind.UNKNOWN,
        Signal(mediaId = "spotify:track:abc") to Kind.CONTENT
    )
    cases.forEachIndexed { i, (input, expected) ->
        val result = AdDetector.classifyDetailed(input)
        check(result.kind == expected) { "Case ${i + 1} failed: $input -> ${result.kind}" }
        check(result.reason.isNotBlank()) { "Case ${i + 1} missing reason" }
    }
    println("PASS: ${cases.size} classifier cases")
}
