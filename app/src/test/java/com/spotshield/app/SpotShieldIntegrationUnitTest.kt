package com.spotshield.app

import com.spotshield.core.authentication.AuthSessionPolicy
import com.spotshield.core.browser.WebViewPolicy
import com.spotshield.core.diagnostics.DiagnosticsSnapshot
import com.spotshield.core.security.BridgeSecurityPolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SpotShieldIntegrationUnitTest {
    @Test
    fun appHostPolicyAndDiagnosticsEnforceWebViewBoundariesAndRedaction() {
        assertTrue(WebViewPolicy.isPlayerUrl("https://open.spotify.com/"))
        assertTrue(WebViewPolicy.isDrmOriginAllowed("open.spotify.com"))
        assertEquals(WebViewPolicy.UserAgentMode.MOBILE_VIEW, WebViewPolicy.UserAgentMode.fromKey(null))
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("track"))
        assertTrue(BridgeSecurityPolicy.isAllowedPlayerMessageType("openDashboard"))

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
            adsDetectedCount = 0,
            lastError = ""
        ).formatSummary()

        assertTrue(diag.contains("SpotShield Web 3.0.0"))
        assertFalse(AuthSessionPolicy.redactSensitiveText("$diag Bearer secretToken").contains("secretToken"))
    }
}
