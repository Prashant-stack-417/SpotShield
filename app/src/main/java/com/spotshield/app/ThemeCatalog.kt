package com.spotshield.app

import java.util.Locale

/** Clean-room theme palette presets and Spicetify color.ini parser for SpotShield's UI. */
object ThemeCatalog {
    data class ThemePalette(
        val id: String,
        val name: String,
        val description: String,
        val backgroundHex: String,
        val surfaceHex: String,
        val buttonBgHex: String,
        val accentHex: String,
        val textPrimaryHex: String,
        val textMutedHex: String
    )

    val presets: List<ThemePalette> = listOf(
        ThemePalette(
            id = "spotshield_classic",
            name = "SpotShield Green",
            description = "Default dark green shield theme",
            backgroundHex = "#101411",
            surfaceHex = "#19241D",
            buttonBgHex = "#232D27",
            accentHex = "#1ED760",
            textPrimaryHex = "#FFFFFF",
            textMutedHex = "#AEBCB2"
        ),
        ThemePalette(
            id = "amoled_obsidian",
            name = "AMOLED Obsidian",
            description = "True black background inspired by Spicetify OLED",
            backgroundHex = "#000000",
            surfaceHex = "#121212",
            buttonBgHex = "#1E1E1E",
            accentHex = "#1ED760",
            textPrimaryHex = "#FFFFFF",
            textMutedHex = "#A7A7A7"
        ),
        ThemePalette(
            id = "nord_frost",
            name = "Nord Frost",
            description = "Cool slate palette inspired by Spicetify Nord",
            backgroundHex = "#1B2028",
            surfaceHex = "#242B35",
            buttonBgHex = "#2E3440",
            accentHex = "#88C0D0",
            textPrimaryHex = "#ECEFF4",
            textMutedHex = "#D8DEE9"
        ),
        ThemePalette(
            id = "melo_mono",
            name = "Melo Monochrome",
            description = "High-contrast monochrome palette inspired by Melo",
            backgroundHex = "#0D0D0D",
            surfaceHex = "#181818",
            buttonBgHex = "#242424",
            accentHex = "#FFFFFF",
            textPrimaryHex = "#FFFFFF",
            textMutedHex = "#9E9E9E"
        ),
        ThemePalette(
            id = "midnight_violet",
            name = "Midnight Violet",
            description = "Deep indigo surface with soft violet accent",
            backgroundHex = "#100E17",
            surfaceHex = "#1B1726",
            buttonBgHex = "#272238",
            accentHex = "#B388FF",
            textPrimaryHex = "#F5F3FF",
            textMutedHex = "#B8B0CC"
        )
    )

    fun byId(id: String?): ThemePalette =
        presets.firstOrNull { it.id == id } ?: presets.first()

    /**
     * Parses a Spicetify-style `color.ini` snippet into a SpotShield ThemePalette.
     * Supports keys like `main`, `card`, `sidebar`, `button`, `accent`, `text`, `subtext`.
     * Returns null if no valid hex colors were provided.
     */
    fun parseColorIni(rawIni: String): ThemePalette? {
        val values = LinkedHashMap<String, String>()
        for (rawLine in rawIni.lineSequence()) {
            val noSemi = rawLine.substringBefore(';').trim()
            if (noSemi.isEmpty() || noSemi.startsWith("#") || noSemi.startsWith("[")) continue
            val sep = noSemi.indexOf('=')
            if (sep <= 0) continue
            val key = noSemi.substring(0, sep).trim().lowercase(Locale.ROOT)
            val rawToken = noSemi.substring(sep + 1).trim()
                .split(Regex("""\s+"""))
                .firstOrNull()
                .orEmpty()
            val cleanedValue = if (rawToken.startsWith("#")) {
                "#" + rawToken.substring(1).substringBefore('#')
            } else {
                rawToken.substringBefore('#')
            }
            val hex = normalizeHexColor(cleanedValue) ?: continue
            values[key] = hex
        }
        if (values.isEmpty()) return null
        val base = presets.first()
        val bg = values["main"] ?: values["background"] ?: values["sidebar"] ?: base.backgroundHex
        val surface = values["card"] ?: values["sidebar"] ?: values["main-elevated"] ?: base.surfaceHex
        val buttonBg = values["button-secondary"] ?: values["highlight"] ?: values["card"] ?: base.buttonBgHex
        val accent = values["button"] ?: values["accent"] ?: values["button-active"] ?: base.accentHex
        val text = values["text"] ?: base.textPrimaryHex
        val muted = values["subtext"] ?: values["selected-row"] ?: base.textMutedHex
        return ThemePalette(
            id = "custom_ini",
            name = "Custom Spicetify Palette",
            description = "Imported from color.ini",
            backgroundHex = bg,
            surfaceHex = surface,
            buttonBgHex = buttonBg,
            accentHex = accent,
            textPrimaryHex = text,
            textMutedHex = muted
        )
    }

    fun normalizeHexColor(raw: String): String? {
        val cleaned = raw.trim().removePrefix("#").uppercase(Locale.ROOT)
        if (cleaned.length != 6 && cleaned.length != 8) return null
        if (!cleaned.all { it in '0'..'9' || it in 'A'..'F' }) return null
        return "#$cleaned"
    }
}
