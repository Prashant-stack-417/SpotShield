package com.spotshield.core.security

/**
 * Validates messages crossing from the untrusted open.spotify.com WebView into native Android.
 * Only telemetry, UI chrome hints, and dashboard open requests are permitted;
 * native settings, secrets, and filesystem APIs are never exposed to the player WebView.
 */
object BridgeSecurityPolicy {
    const val MAX_TEXT_LENGTH = 300
    const val MAX_DIAGNOSTIC_LENGTH = 4096

    val ALLOWED_PLAYER_BRIDGE_TYPES = setOf(
        "track",
        "playbackState",
        "adState",
        "chrome",
        "openDashboard",
        "extensionError",
        "diagnostics"
    )

    fun isAllowedPlayerMessageType(type: String?): Boolean =
        !type.isNullOrBlank() && type in ALLOWED_PLAYER_BRIDGE_TYPES

    fun clipText(value: String?, maxLength: Int = MAX_TEXT_LENGTH): String {
        if (value.isNullOrEmpty()) return ""
        return if (value.length <= maxLength) value else value.substring(0, maxLength)
    }

    fun sanitizeImageUrl(url: String?): String {
        if (url.isNullOrBlank()) return ""
        val trimmed = url.trim()
        return when {
            trimmed.startsWith("https://", ignoreCase = true) -> clipText(trimmed, 512)
            trimmed.startsWith("spotify:image:", ignoreCase = true) -> {
                val id = trimmed.substringAfter("spotify:image:").takeWhile { it.isLetterOrDigit() || it == '_' || it == '-' }
                if (id.isNotEmpty()) "https://i.scdn.co/image/$id" else ""
            }
            else -> ""
        }
    }
}
