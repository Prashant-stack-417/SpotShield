package com.spotshield.core

import com.spotshield.core.authentication.AuthSessionPolicy
import com.spotshield.core.authentication.AuthSessionPolicy.AuthStatus
import com.spotshield.core.browser.WebViewPolicy
import com.spotshield.core.diagnostics.DiagnosticsSnapshot
import com.spotshield.core.security.BridgeSecurityPolicy
import com.spotshield.core.security.ExtensionRiskScanner
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CoreSecurityAndBrowserTest {

    @Test
    fun webViewPolicyEnforcesHttpsDomainsAndDrmOrigins() {
        assertTrue(WebViewPolicy.isPlayerUrl("https://open.spotify.com/playlist/123"))
        assertFalse(WebViewPolicy.isPlayerUrl("http://open.spotify.com/"))
        assertFalse(WebViewPolicy.isPlayerUrl("https://evil-spotify.com/"))

        assertTrue(WebViewPolicy.isAllowedPlayerNavigation("https://accounts.spotify.com/en/login"))
        assertTrue(WebViewPolicy.isAllowedPlayerNavigation("https://accounts.google.com/o/oauth2/v2/auth"))
        assertTrue(WebViewPolicy.isAllowedPlayerNavigation("https://challenges.cloudflare.com/turnstile/v0/api.js"))
        assertTrue(WebViewPolicy.isAllowedPlayerNavigation("https://appleid.apple.com/auth/authorize"))
        assertTrue(WebViewPolicy.isAuthUrl("https://accounts.spotify.com/en/login"))
        assertTrue(WebViewPolicy.isAuthUrl("https://challenges.cloudflare.com/"))
        assertFalse(WebViewPolicy.isAuthUrl("https://open.spotify.com/"))
        assertFalse(WebViewPolicy.isAllowedPlayerNavigation("spotify:track:123"))
        assertFalse(WebViewPolicy.isAllowedPlayerNavigation("http://open.spotify.com/"))
        assertFalse(WebViewPolicy.isAllowedPlayerNavigation("https://unknown-tracker.example.net/"))

        assertTrue(WebViewPolicy.isDrmOriginAllowed("open.spotify.com"))
        assertTrue(WebViewPolicy.isDrmOriginAllowed("spotify.com"))
        assertFalse(WebViewPolicy.isDrmOriginAllowed("notspotify.com"))
        assertFalse(WebViewPolicy.isDrmOriginAllowed(null))
    }

    @Test
    fun webViewPolicySanitizesDashboardAssetPathsAndDesktopUserAgent() {
        assertTrue(WebViewPolicy.isDashboardAssetUrl("https://appassets.androidplatform.net/ui/marketplace/index.html"))
        assertFalse(WebViewPolicy.isDashboardAssetUrl("http://appassets.androidplatform.net/ui/marketplace/index.html"))
        assertEquals("ui/marketplace/index.html", WebViewPolicy.sanitizeAssetPath("/ui/marketplace/index.html"))
        assertNull(WebViewPolicy.sanitizeAssetPath("/ui/../secret.txt"))
        assertNull(WebViewPolicy.sanitizeAssetPath("/other/path.html"))

        val ua = WebViewPolicy.desktopChromeUserAgent("Mozilla/5.0 (Linux; Android 15) Chrome/131.0.6778.39 Mobile")
        assertTrue(ua.contains("Windows NT 10.0"))
        assertTrue(ua.contains("Chrome/131.0.6778.39"))

        val mobileUa = WebViewPolicy.mobileChromeUserAgent("Mozilla/5.0 (Linux; Android 15) Chrome/131.0.6778.39 Mobile")
        assertTrue(mobileUa.contains("Android"))
        assertTrue(mobileUa.contains("Mobile Safari"))
        assertEquals(WebViewPolicy.UserAgentMode.MOBILE_VIEW, WebViewPolicy.UserAgentMode.fromKey(null))
        assertEquals(ua, WebViewPolicy.resolveUserAgent(WebViewPolicy.UserAgentMode.MOBILE_VIEW, "Chrome/131.0.6778.39"))
        assertEquals(ua, WebViewPolicy.resolveUserAgent(WebViewPolicy.UserAgentMode.DESKTOP_VIEW, "Chrome/131.0.6778.39"))
        assertEquals(mobileUa, WebViewPolicy.resolveUserAgent(WebViewPolicy.UserAgentMode.NATIVE_MOBILE_UA, "Chrome/131.0.6778.39"))
    }

    @Test
    fun authSessionPolicyClassifiesAccountAndRedactsSecrets() {
        assertEquals(AuthStatus.SIGNED_OUT, AuthSessionPolicy.classifyAccount(false, "free"))
        assertEquals(AuthStatus.SIGNED_IN_FREE, AuthSessionPolicy.classifyAccount(true, "free"))
        assertEquals(AuthStatus.SIGNED_IN_FREE, AuthSessionPolicy.classifyAccount(true, "open"))
        assertEquals(AuthStatus.SIGNED_IN_PREMIUM, AuthSessionPolicy.classifyAccount(true, "premium"))
        assertEquals(AuthStatus.SIGNED_IN_TIER_UNKNOWN, AuthSessionPolicy.classifyAccount(true, ""))

        val dirty = """{"githubToken":"ghp_secret123456","sp_dc": "tok"} Authorization: Bearer BQAbcdef.123 sp_dc=cookieVal"""
        val clean = AuthSessionPolicy.redactSensitiveText(dirty)
        assertFalse(clean.contains("ghp_secret123456"))
        assertFalse(clean.contains("BQAbcdef"))
        assertFalse(clean.contains("cookieVal"))
        assertTrue(clean.contains("[REDACTED]"))
    }

    @Test
    fun bridgeSecurityAndExtensionRiskScannerValidateUntrustedInputs() {
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("track"))
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("playbackState"))
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("overlayState"))
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("rpcResult"))
        assertFalse(BridgeSecurityPolicy.isAllowedPlayerMessageType("readLocalFile"))

        assertTrue(BridgeSecurityPolicy.isAllowedSandboxMessageType("rpc"))
        assertTrue(BridgeSecurityPolicy.isAllowedSandboxMessageType("sandboxReady"))
        assertFalse(BridgeSecurityPolicy.isAllowedSandboxMessageType("readCookies"))

        assertTrue(BridgeSecurityPolicy.isPermittedRpc("player.next", setOf("playback")))
        assertFalse(BridgeSecurityPolicy.isPermittedRpc("player.next", setOf("interface")))
        assertFalse(BridgeSecurityPolicy.isPermittedRpc("cosmos.get", setOf("library"), "https://api.spotify.com/v1/me"))
        assertFalse(BridgeSecurityPolicy.isPermittedRpc("cosmos.get", setOf("library"), "sp://oauth/token"))
        assertFalse(BridgeSecurityPolicy.isPermittedRpc("network.fetch", setOf("network"), "http://insecure.example/"))
        assertTrue(BridgeSecurityPolicy.isPermittedRpc("network.fetch", setOf("network"), "https://api.github.com/"))

        assertEquals("https://i.scdn.co/image/ab67616d", BridgeSecurityPolicy.sanitizeImageUrl("spotify:image:ab67616d"))
        assertEquals("", BridgeSecurityPolicy.sanitizeImageUrl("http://insecure.example/a.jpg"))
        assertEquals("", BridgeSecurityPolicy.sanitizeImageUrl("javascript:alert(1)"))

        val safeExt = ExtensionRiskScanner.scan("Spicetify.showNotification('hello');")
        assertFalse(safeExt.hasHighRisk)
        assertTrue(safeExt.requiresExplicitConsent)

        val riskyExt = ExtensionRiskScanner.scan("eval('bad'); console.log(document.cookie); fetch('https://x');")
        assertTrue(riskyExt.hasHighRisk)
        assertTrue(riskyExt.findings.any { it.code == "EVAL_OR_DYNAMIC_CODE" })
        assertTrue(riskyExt.findings.any { it.code == "COOKIE_ACCESS" })

        val diag = DiagnosticsSnapshot(
            appVersion = "3.0.0",
            androidApi = 35,
            deviceModel = "OnePlus 11",
            webViewVersion = "131.0.0.0",
            safeMode = false,
            reactDetected = true,
            platformDetected = true,
            playerApiReady = true,
            accountTier = AuthStatus.SIGNED_IN_FREE.name,
            activeTheme = "SpotShield Emerald",
            enabledExtensionsCount = 1,
            crashedExtensionsCount = 0,
            cssMapEntries = 1400,
            adsDetectedCount = 2,
            lastError = ""
        ).formatSummary()
        assertTrue(diag.contains("SpotShield Web 3.0.0"))
        assertTrue(diag.contains("SIGNED_IN_FREE"))
    }
}
