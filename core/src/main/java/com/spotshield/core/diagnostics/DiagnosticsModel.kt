package com.spotshield.core.diagnostics

import com.spotshield.core.authentication.AuthSessionPolicy

/**
 * Structured compatibility & runtime diagnostics snapshot for troubleshooting on OnePlus 11 / OxygenOS.
 */
data class DiagnosticsSnapshot(
    val appVersion: String,
    val androidApi: Int,
    val deviceModel: String,
    val webViewVersion: String,
    val safeMode: Boolean,
    val reactDetected: Boolean,
    val platformDetected: Boolean,
    val playerApiReady: Boolean,
    val accountTier: String,
    val activeTheme: String,
    val enabledExtensionsCount: Int,
    val crashedExtensionsCount: Int,
    val cssMapEntries: Int,
    val adsDetectedCount: Int,
    val lastError: String
) {
    fun formatSummary(): String = AuthSessionPolicy.redactSensitiveText(
        buildString {
            appendLine("SpotShield Web $appVersion (Android API $androidApi, $deviceModel)")
            appendLine("WebView: ${webViewVersion.ifBlank { "unknown" }}")
            appendLine("Safe Mode: $safeMode | Account Tier: ${accountTier.ifBlank { "unknown" }}")
            appendLine("Runtime Hooks: React=$reactDetected, Platform=$platformDetected, PlayerAPI=$playerApiReady")
            appendLine("Theme: ${activeTheme.ifBlank { "Stock Spotify" }} | CSS Map entries: $cssMapEntries")
            appendLine("Extensions: $enabledExtensionsCount enabled, $crashedExtensionsCount crashed")
            appendLine("Ads detected/muted: $adsDetectedCount")
            if (lastError.isNotBlank()) appendLine("Last error: $lastError")
        }.trim()
    )
}
