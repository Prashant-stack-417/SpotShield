package com.spotshield.modules.repeat

/**
 * Models Spotify's repeat state (`0` = OFF, `1` = ALL/CONTEXT, `2` = ONE/TRACK)
 * and evaluates real session restrictions without faking unsupported modes.
 */
object RepeatController {
    enum class Mode(val code: Int, val label: String) {
        OFF(0, "Off"),
        ALL(1, "Repeat All"),
        ONE(2, "Repeat One");

        companion object {
            fun fromCode(code: Int): Mode = entries.firstOrNull { it.code == code } ?: OFF
        }
    }

    enum class RepeatCapability {
        SUPPORTED,
        CONTEXT_ONLY,
        BLOCKED_DURING_AD,
        PREMIUM_RESTRICTED,
        UNAVAILABLE
    }

    fun evaluateCapability(
        hasSession: Boolean,
        inAd: Boolean,
        canRepeatContext: Boolean,
        canRepeatTrack: Boolean
    ): RepeatCapability = when {
        !hasSession -> RepeatCapability.UNAVAILABLE
        inAd -> RepeatCapability.BLOCKED_DURING_AD
        canRepeatContext && canRepeatTrack -> RepeatCapability.SUPPORTED
        canRepeatContext -> RepeatCapability.CONTEXT_ONLY
        else -> RepeatCapability.PREMIUM_RESTRICTED
    }

    fun nextMode(current: Mode, capability: RepeatCapability): Mode = when (capability) {
        RepeatCapability.SUPPORTED -> when (current) {
            Mode.OFF -> Mode.ALL
            Mode.ALL -> Mode.ONE
            Mode.ONE -> Mode.OFF
        }
        RepeatCapability.CONTEXT_ONLY -> if (current == Mode.OFF) Mode.ALL else Mode.OFF
        else -> current
    }
}
