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
        "overlayState",
        "chrome",
        "openDashboard",
        "extensionError",
        "diagnostics",
        "rpcResult",
        "handshakeAck"
    )

    val ALLOWED_SANDBOX_MESSAGE_TYPES = setOf(
        "sandboxReady",
        "extensionError",
        "extensionStatus",
        "rpc"
    )

    private val RPC_PERMISSION_MAP = mapOf(
        "player.play" to "playback",
        "player.pause" to "playback",
        "player.togglePlay" to "playback",
        "player.next" to "playback",
        "player.back" to "playback",
        "player.seek" to "playback",
        "player.setShuffle" to "playback",
        "player.setRepeat" to "playback",
        "player.toggleHeart" to "playback",
        "player.playUri" to "playback",
        "ui.notify" to "interface",
        "ui.topbar" to "interface",
        "ui.menu" to "interface",
        "ui.modal" to "interface",
        "library.getTracks" to "library",
        "library.getContents" to "library",
        "cosmos.get" to "library",
        "cosmos.mutate" to "library",
        "network.fetch" to "network"
    )

    private val BLOCKED_AUTH_PATTERNS = listOf(
        "authorizationapi",
        "accesstoken",
        "clienttoken",
        "sp://oauth",
        "/v1/me",
        "sp_dc",
        "sp_key",
        "spotshieldandroid",
        "spotshieldnative"
    )

    fun isAllowedPlayerMessageType(type: String?): Boolean =
        !type.isNullOrBlank() && type in ALLOWED_PLAYER_BRIDGE_TYPES

    fun isAllowedSandboxMessageType(type: String?): Boolean =
        !type.isNullOrBlank() && type in ALLOWED_SANDBOX_MESSAGE_TYPES

    fun requiredPermissionForRpc(op: String?): String? =
        if (op.isNullOrBlank()) null else RPC_PERMISSION_MAP[op]

    fun isPermittedRpc(
        op: String?,
        grantedPermissions: Set<String>,
        targetUrl: String? = null
    ): Boolean {
        val perm = requiredPermissionForRpc(op) ?: return false
        if (perm !in grantedPermissions) return false
        if (!targetUrl.isNullOrBlank()) {
            val lower = targetUrl.lowercase()
            if (BLOCKED_AUTH_PATTERNS.any { it in lower }) return false
            if (perm == "network") {
                if (!lower.startsWith("https://")) return false
            }
        }
        return true
    }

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
