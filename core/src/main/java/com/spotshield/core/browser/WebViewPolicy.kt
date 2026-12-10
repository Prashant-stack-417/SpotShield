package com.spotshield.core.browser

import java.net.URI
import java.util.Locale

/**
 * Security and routing policy for the embedded Spotify Web Player and local Dashboard WebViews.
 * Preserves strict HTTPS, domain-boundary matching, Widevine DRM origin restrictions, and desktop Chrome UA.
 */
object WebViewPolicy {
    const val PLAYER_HOST = "open.spotify.com"
    const val PLAYER_URL = "https://open.spotify.com/"
    const val DASHBOARD_ASSET_HOST = "appassets.androidplatform.net"
    const val DASHBOARD_URL = "https://$DASHBOARD_ASSET_HOST/ui/marketplace/index.html"
    const val SANDBOX_URL = "https://$DASHBOARD_ASSET_HOST/ui/ext-sandbox.html"

    private val ALLOWED_PLAYER_DOMAINS = setOf(
        "spotify.com",
        "spotifycdn.com",
        "scdn.co",
        "spotify.net",
        "spotify.link",
        "spoti.fi",
        "google.com",
        "gstatic.com",
        "googleusercontent.com",
        "googleapis.com",
        "facebook.com",
        "fbcdn.net",
        "apple.com",
        "cdn-apple.com",
        "icloud.com",
        "recaptcha.net",
        "hcaptcha.com",
        "arkoselabs.com",
        "funcaptcha.com",
        "challenges.cloudflare.com",
        "cloudflare.com"
    )

    private val AUTH_DOMAINS = setOf(
        "accounts.spotify.com",
        "login.spotify.com",
        "challenge.spotify.com",
        "challenges.cloudflare.com",
        "facebook.com",
        "apple.com",
        "google.com"
    )

    private val DRM_ALLOWED_DOMAINS = setOf("spotify.com")
    private val CHROME_VERSION_RE = Regex("""Chrome/([\d.]+)""")

    fun hostMatchesDomain(host: String?, domain: String): Boolean {
        if (host.isNullOrBlank()) return false
        val cleanHost = host.trim().lowercase(Locale.ROOT).trimEnd('.')
        val cleanDomain = domain.trim().lowercase(Locale.ROOT).trimEnd('.')
        return cleanHost == cleanDomain || cleanHost.endsWith(".$cleanDomain")
    }

    fun extractHost(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return runCatching { URI(url).host?.lowercase(Locale.ROOT) }.getOrNull()
    }

    fun isHttpsUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        return runCatching { URI(url).scheme.equals("https", ignoreCase = true) }.getOrDefault(false)
    }

    fun isPlayerUrl(url: String?): Boolean =
        isHttpsUrl(url) && hostMatchesDomain(extractHost(url), PLAYER_HOST) &&
            extractHost(url) == PLAYER_HOST

    fun isAuthUrl(url: String?): Boolean {
        if (!isHttpsUrl(url)) return false
        val host = extractHost(url) ?: return false
        return AUTH_DOMAINS.any { hostMatchesDomain(host, it) }
    }

    fun isAllowedPlayerNavigation(url: String?): Boolean {
        if (!isHttpsUrl(url)) return false
        val host = extractHost(url) ?: return false
        return ALLOWED_PLAYER_DOMAINS.any { hostMatchesDomain(host, it) }
    }

    fun isDrmOriginAllowed(originHost: String?): Boolean =
        DRM_ALLOWED_DOMAINS.any { hostMatchesDomain(originHost, it) }

    fun isDashboardAssetUrl(url: String?): Boolean =
        isHttpsUrl(url) && extractHost(url) == DASHBOARD_ASSET_HOST

    fun sanitizeAssetPath(rawPath: String?): String? {
        if (rawPath.isNullOrBlank()) return null
        val normalized = rawPath.trimStart('/').replace('\\', '/')
        if (normalized.isEmpty() || normalized.contains("..") || !normalized.startsWith("ui/")) return null
        return normalized
    }

    enum class UserAgentMode(val key: String) {
        MOBILE_VIEW("mobile_view"),
        DESKTOP_VIEW("desktop"),
        NATIVE_MOBILE_UA("native_mobile_ua");

        companion object {
            fun fromKey(raw: String?): UserAgentMode =
                entries.firstOrNull { it.key.equals(raw, ignoreCase = true) } ?: MOBILE_VIEW
        }
    }

    /**
     * Spotify only serves the full web player (with library, desktop playback controls,
     * CSS variables, and React Platform APIs) to desktop Chrome user agents.
     */
    fun desktopChromeUserAgent(webViewUa: String?): String {
        val match = CHROME_VERSION_RE.find(webViewUa.orEmpty())
        val version = match?.groupValues?.getOrNull(1) ?: "130.0.0.0"
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/$version Safari/537.36"
    }

    fun mobileChromeUserAgent(webViewUa: String?): String {
        val match = CHROME_VERSION_RE.find(webViewUa.orEmpty())
        val version = match?.groupValues?.getOrNull(1) ?: "130.0.0.0"
        return "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/$version Mobile Safari/537.36"
    }

    fun resolveUserAgent(mode: UserAgentMode, webViewUa: String?): String = when (mode) {
        UserAgentMode.MOBILE_VIEW, UserAgentMode.DESKTOP_VIEW -> desktopChromeUserAgent(webViewUa)
        UserAgentMode.NATIVE_MOBILE_UA -> mobileChromeUserAgent(webViewUa)
    }
}
