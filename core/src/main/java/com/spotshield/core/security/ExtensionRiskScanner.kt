package com.spotshield.core.security

/**
 * Static safety review for user-installed or Marketplace JavaScript extensions.
 * Flags high-risk patterns and enforces explicit user consent before execution.
 */
object ExtensionRiskScanner {
    data class Finding(val code: String, val severity: Severity, val message: String)

    enum class Severity { INFO, WARNING, HIGH }

    data class ScanReport(
        val findings: List<Finding>,
        val requiresExplicitConsent: Boolean,
        val hasHighRisk: Boolean
    )

    private val RULES: List<Triple<String, Severity, Regex>> = listOf(
        Triple(
            "EVAL_OR_DYNAMIC_CODE",
            Severity.HIGH,
            Regex("""\beval\s*\(|\bnew\s+Function\s*\(|setTimeout\s*\(\s*["'`]""")
        ),
        Triple(
            "REMOTE_SCRIPT_LOAD",
            Severity.HIGH,
            Regex("""createElement\s*\(\s*["'`]script["'`]|\bimport\s*\(\s*["'`]?https?:|importScripts""")
        ),
        Triple(
            "COOKIE_ACCESS",
            Severity.HIGH,
            Regex("""document\s*\.\s*cookie""")
        ),
        Triple(
            "SANDBOX_BYPASS_GLOBAL",
            Severity.HIGH,
            Regex("""\b(?:window|globalThis|self|top|parent)\s*(?:\.\s*|\[\s*["'`])(?:fetch|XMLHttpRequest|WebSocket|Spicetify|localStorage)\b""")
        ),
        Triple(
            "TOKEN_OR_AUTH_ACCESS",
            Severity.WARNING,
            Regex("""\b(?:AuthorizationAPI|accessToken|sp:\/\/oauth|githubToken|SpotShieldNative)\b""")
        ),
        Triple(
            "MINIFIED_LONG_LINE",
            Severity.INFO,
            Regex("""[^\n]{20000,}""")
        )
    )

    fun scan(sourceCode: String): ScanReport {
        val findings = ArrayList<Finding>()
        for ((code, severity, regex) in RULES) {
            if (regex.containsMatchIn(sourceCode)) {
                val msg = when (code) {
                    "EVAL_OR_DYNAMIC_CODE" -> "Uses eval() or dynamic Function() construction."
                    "REMOTE_SCRIPT_LOAD" -> "Attempts to load additional remote scripts dynamically."
                    "COOKIE_ACCESS" -> "References document.cookie."
                    "SANDBOX_BYPASS_GLOBAL" -> "Reaches directly for global browser objects instead of scoped APIs."
                    "TOKEN_OR_AUTH_ACCESS" -> "References Spotify auth/token APIs (blocked by permission guards)."
                    else -> "Contains very long minified lines (>20 KB/line)."
                }
                findings.add(Finding(code, severity, msg))
            }
        }
        return ScanReport(
            findings = findings,
            requiresExplicitConsent = true,
            hasHighRisk = findings.any { it.severity == Severity.HIGH }
        )
    }
}
