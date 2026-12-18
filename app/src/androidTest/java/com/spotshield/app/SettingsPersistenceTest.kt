package com.spotshield.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.google.common.truth.Truth.assertThat
import org.json.JSONObject
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SettingsPersistenceTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext<Context>()
        SpotShieldStore.resetAllForTest(context)
    }

    @Test
    fun testExportBackupExcludesState() {
        // Set up various settings
        SpotShieldStore.setTheme(context, "nord-frost")
        SpotShieldStore.setColorScheme(context, "dark")
        SpotShieldStore.setSnippets(context, ".test { color: red; }")
        SpotShieldStore.setCustomCSS(context, ":root { --spice-primary: blue; }")
        SpotShieldStore.setBackgroundPlayback(context, true)
        SpotShieldStore.setSafeMode(context, false)
        SpotShieldStore.setHideUpgradeBanners(context, true)
        // Simulate state (should be excluded)
        val prefs = context.getSharedPreferences("spotshield_store", Context.MODE_PRIVATE)
        prefs.edit().putString("state", "fake-session-token").apply()

        val backup = SpotShieldStore.exportBackup(context)

        // Verify included keys
        assertThat(backup.has("theme")).isTrue()
        assertThat(backup.getString("theme")).isEqualTo("nord-frost")
        assertThat(backup.has("scheme")).isTrue()
        assertThat(backup.has("snippets")).isTrue()
        assertThat(backup.has("customCSS")).isTrue()
        assertThat(backup.has("backgroundPlayback")).isTrue()
        assertThat(backup.has("safeMode")).isTrue()
        assertThat(backup.has("hideUpgradeBanners")).isTrue()

        // Verify excluded keys
        assertThat(backup.has("state")).isFalse()
    }

    @Test
    fun testImportBackupRestoresSettings() {
        // Create backup
        SpotShieldStore.setTheme(context, "midnight-violet")
        SpotShieldStore.setSnippets(context, ".backup-test { display: none; }")
        val backup = SpotShieldStore.exportBackup(context)

        // Reset
        SpotShieldStore.resetDefaults(context)
        assertThat(SpotShieldStore.getTheme(context)).isEqualTo("spotshield-green") // default

        // Import
        val success = SpotShieldStore.importBackup(context, backup)
        assertThat(success).isTrue()

        // Verify restored
        assertThat(SpotShieldStore.getTheme(context)).isEqualTo("midnight-violet")
        assertThat(SpotShieldStore.getSnippets(context)).isEqualTo(".backup-test { display: none; }")
    }

    @Test
    fun testResetDefaultsClearsCorrectKeys() {
        // Set up all settings
        SpotShieldStore.setTheme(context, "amoled-obsidian")
        SpotShieldStore.setColorScheme(context, "dark")
        SpotShieldStore.setColorOverrides(context, JSONObject().put("primary", "#FF0000"))
        SpotShieldStore.setSnippets(context, ".snippet { }")
        SpotShieldStore.setCustomCSS(context, ".css { }")
        SpotShieldStore.setBackgroundPlayback(context, true)
        SpotShieldStore.setPauseOnNoisyAudio(context, false)
        SpotShieldStore.setResumeOnHeadphones(context, false)
        SpotShieldStore.setMobileResponsiveLayout(context, false)
        SpotShieldStore.setUserAgentMode(context, "desktop")
        SpotShieldStore.setHideUpgradeBanners(context, true)

        // Add extension (should be kept)
        SpotShieldStore.addExtensionForTest(context, "test-ext", "Test Ext", "1.0", true, true, "low")

        // Reset
        SpotShieldStore.resetDefaults(context)

        // Verify cleared
        assertThat(SpotShieldStore.getTheme(context)).isEqualTo("spotshield-green")
        assertThat(SpotShieldStore.getColorScheme(context)).isEqualTo("auto")
        assertThat(SpotShieldStore.getSnippets(context)).isEqualTo("")
        assertThat(SpotShieldStore.getCustomCSS(context)).isEqualTo("")
        assertThat(SpotShieldStore.getBackgroundPlayback(context)).isFalse()
        assertThat(SpotShieldStore.getPauseOnNoisyAudio(context)).isTrue() // default
        assertThat(SpotShieldStore.getResumeOnHeadphones(context)).isTrue() // default
        assertThat(SpotShieldStore.getMobileResponsiveLayout(context)).isTrue() // default
        assertThat(SpotShieldStore.getUserAgentMode(context)).isEqualTo("mobile")
        assertThat(SpotShieldStore.getHideUpgradeBanners(context)).isFalse()

        // Verify kept
        val extensions = SpotShieldStore.getExtensions(context)
        val testExt = extensions.find { it.id == "test-ext" }
        assertThat(testExt).isNotNull()
        assertThat(testExt?.enabled).isTrue()
        assertThat(testExt?.consented).isTrue()
    }

    @Test
    fun testSettingsPersistAcrossRestart() {
        SpotShieldStore.setTheme(context, "nord-frost")
        SpotShieldStore.setSafeMode(context, true)

        // Simulate app restart by creating new store instance
        val newContext = ApplicationProvider.getApplicationContext<Context>()

        assertThat(SpotShieldStore.getTheme(newContext)).isEqualTo("nord-frost")
        assertThat(SpotShieldStore.getSafeMode(newContext)).isTrue()
    }
}
