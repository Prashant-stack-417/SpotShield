package com.spotshield.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeCatalogUnitTest {
    @Test
    fun builtInPresetsAreValidAndLookupFallsBackToDefault() {
        assertTrue(ThemeCatalog.presets.size >= 4)
        for (preset in ThemeCatalog.presets) {
            assertNotNull(ThemeCatalog.normalizeHexColor(preset.backgroundHex))
            assertNotNull(ThemeCatalog.normalizeHexColor(preset.surfaceHex))
            assertNotNull(ThemeCatalog.normalizeHexColor(preset.buttonBgHex))
            assertNotNull(ThemeCatalog.normalizeHexColor(preset.accentHex))
            assertNotNull(ThemeCatalog.normalizeHexColor(preset.textPrimaryHex))
            assertNotNull(ThemeCatalog.normalizeHexColor(preset.textMutedHex))
        }
        assertEquals("spotshield_classic", ThemeCatalog.byId("nonexistent").id)
        assertEquals("nord_frost", ThemeCatalog.byId("nord_frost").id)
    }

    @Test
    fun parsesSpicetifyColorIniWithCommentsAndSections() {
        val ini = """
            [Nord]
            ; Comment line
            # Hash comment line
            main = 2E3440
            card = #3B4252
            button = 88C0D0 # inline comment
            text = #ECEFF4 # inline comment with leading hash
            subtext = D8DEE9
        """.trimIndent()
        val parsed = ThemeCatalog.parseColorIni(ini)
        assertNotNull(parsed)
        assertEquals("#2E3440", parsed!!.backgroundHex)
        assertEquals("#3B4252", parsed.surfaceHex)
        assertEquals("#88C0D0", parsed.accentHex)
        assertEquals("#ECEFF4", parsed.textPrimaryHex)
        assertEquals("#D8DEE9", parsed.textMutedHex)
    }

    @Test
    fun rejectsEmptyOrInvalidColorIni() {
        assertNull(ThemeCatalog.parseColorIni(""))
        assertNull(ThemeCatalog.parseColorIni("main = not-a-hex\naccent = 123"))
    }
}
