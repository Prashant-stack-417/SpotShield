package com.spotshield.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import com.google.common.truth.Truth.assertThat
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ThemePreviewTest {
    private lateinit var device: UiDevice
    private lateinit var context: Context

    @Before
    fun setUp() {
        device = UiDevice.getInstance(androidx.test.platform.app.InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext<Context>()
    }

    @Test
    fun testOpenDashboardFromPlayerTopbar() {
        // Launch app
        device.executeShellCommand("am start -n com.spotshield.app/.MainActivity")
        device.waitForIdle()

        // Find and click dashboard button in player topbar
        val dashboardBtn = device.wait(Until.findObject(By.desc("Open Dashboard")), 5000)
        assertThat(dashboardBtn).isNotNull()
        dashboardBtn.click()

        // Verify dashboard WebView visible
        val dashboardWebView = device.wait(Until.findObject(By.res("com.spotshield.app:id/dashboard_webview")), 5000)
        assertThat(dashboardWebView).isNotNull()
    }

    @Test
    fun testThemeSelectionUpdatesPreview() {
        testOpenDashboardFromPlayerTopbar()

        // Navigate to Themes panel (should be default)
        val themesTab = device.wait(Until.findObject(By.text("Themes")), 3000)
        themesTab.click()

        // Test each theme preset
        val themeIds = arrayOf("spotshield_classic", "amoled_obsidian", "nord_frost", "melo_mono", "midnight_violet")

        for (themeId in themeIds) {
            val themeBtn = device.wait(Until.findObject(By.attr("data-theme-id", themeId)), 3000)
            themeBtn.click()

            // Wait for preview iframe to update
            Thread.sleep(500)

            // Verify preview iframe is visible
            val previewIframe = device.findObject(By.res("theme-preview"))
            assertThat(previewIframe).isNotNull()
            assertThat(previewIframe.isVisible).isTrue()

            // Verify active theme highlighted
            assertThat(themeBtn.hasAttribute("class", "active")).isTrue()
        }
    }

    @Test
    fun testColorSchemeSelectionUpdatesPreview() {
        testOpenDashboardFromPlayerTopbar()

        val colorSchemeSelect = device.wait(Until.findObject(By.res("color-scheme")), 3000)

        val schemes = arrayOf("auto", "light", "dark")
        for (scheme in schemes) {
            colorSchemeSelect.click()
            val option = device.wait(Until.findObject(By.text(scheme.capitalize())), 2000)
            option.click()

            Thread.sleep(300)

            // Verify preview updated
            val previewIframe = device.findObject(By.res("theme-preview"))
            assertThat(previewIframe.isVisible).isTrue()
        }
    }
}
