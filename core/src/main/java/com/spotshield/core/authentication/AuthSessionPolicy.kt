package com.spotshield.core.authentication

/**
 * Authentication and token-redaction rules.
 * Spotify credentials and session cookies live exclusively inside WebView storage;
 * native code never stores passwords or logs OAuth/session tokens.
 */
object AuthSessionPolicy {
    enum class AuthStatus {
        UNKNOWN,
        SIGNED_OUT,
        SIGNED_IN_FREE,
        SIGNED_IN_PREMIUM,
        SIGNED_IN_TIER_UNKNOWN
    }

    private val BEARER_RE = Regex("""(?i)\bBearer\s+[A-Za-z0-9\-._~+/]+=*""")
    private val TOKEN_KV_RE = Regex(
        """(?i)("(?:githubToken|accessToken|clientToken|authorization|cookie|password|secret|sp_dc|sp_key)"\s*:\s*)"[^"]*""""
    )
    private val COOKIE_PAIR_RE = Regex("""(?i)\b(sp_dc|sp_key|sp_t|wp_sso_token)\s*=\s*[^;\s]+""")

    fun classifyAccount(
        signedIn: Boolean,
        productTier: String?
    ): AuthStatus {
        if (!signedIn) return AuthStatus.SIGNED_OUT
        return when (productTier?.trim()?.lowercase()) {
            "free", "open" -> AuthStatus.SIGNED_IN_FREE
            "premium", "duo", "family", "student" -> AuthStatus.SIGNED_IN_PREMIUM
            else -> AuthStatus.SIGNED_IN_TIER_UNKNOWN
        }
    }

    /** Strips any accidental secrets, bearer tokens, or Spotify session cookies from logs/diagnostics. */
    fun redactSensitiveText(input: String): String {
        var out = BEARER_RE.replace(input, "Bearer [REDACTED]")
        out = TOKEN_KV_RE.replace(out, """$1"[REDACTED]"""")
        out = COOKIE_PAIR_RE.replace(out) { m -> "${m.groupValues[1]}=[REDACTED]" }
        return out
    }
}
