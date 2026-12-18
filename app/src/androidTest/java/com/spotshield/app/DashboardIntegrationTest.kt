package com.spotshield.app

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import com.google.common.truth.Truth.assertThat
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DashboardIntegrationTest {
    private lateinit var device: UiDevice
    private lateinit var context: Context

    @Before
    fun setUp() {
        device = UiDevice.getInstance(androidx.test.platform.app.InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext<Context>()
    }

    @Test
    fun testDashboardPlayerRoundTrip() {
        // 1. Launch app and wait for player ready
        device.executeShellCommand("am start -n com.spotshield.app/.MainActivity")
        device.waitForIdle()

        // Wait for player WebView to load
        val playerWebView = device.wait(Until.findObject(By.res("com.spotshield.app:id/player_webview")), 15000)
        assertThat(playerWebView).isNotNull()

        // 2. Open dashboard from player topbar (AC-5.1)
        val dashboardBtn = device.wait(Until.findObject(By.desc("Open Dashboard")), 5000)
        assertThat(dashboardBtn).isNotNull()
        dashboardBtn.click()

        // Verify dashboard opened (AC-5.1)
        val dashboardWebView = device.wait(Until.findObject(By.res("com.spotshield.app:id/dashboard_webview")), 5000)
        assertThat(dashboardWebView).isNotNull()

        // 3. Navigate to Themes panel
        device.wait(Until.findObject(By.text("Themes")), 3000).click()

        // 4. Select a different theme (e.g., Nord Frost)
        val nordTheme = device.wait(Until.findObject(By.attr("data-theme-id", "nord_frost")), 3000)
        nordTheme.click()

        // 5. Verify preview iframe updates (AC-5.3)
        Thread.sleep(500)
        val previewIframe = device.findObject(By.res("theme-preview"))
        assertThat(previewIframe?.isVisible).isTrue()

        // 6. Verify player WebView received theme command
        // Check via bridge health or DOM inspection
        val themeApplied = verifyPlayerThemeApplied("nord_frost")
        assertThat(themeApplied).isTrue()

        // 7. Change color scheme to dark
        val colorSchemeSelect = device.wait(Until.findObject(By.res("color-scheme")), 3000)
        colorSchemeSelect.click()
        device.wait(Until.findObject(By.text("Dark")), 2000).click()

        Thread.sleep(300)

        // 8. Verify player received color scheme change
        val colorSchemeApplied = verifyPlayerColorSchemeApplied("dark")
        assertThat(colorSchemeApplied).isTrue()

        // 9. Close dashboard (AC-5.2)
        val closeBtn = device.wait(Until.findObject(By.desc("Close Dashboard")), 3000)
        closeBtn.click()

        // Verify dashboard closed
        device.wait(Until.gone(By.res("com.spotshield.app:id/dashboard_webview")), 3000)

        // 10. Verify player still has theme applied
        val themePersisted = verifyPlayerThemeApplied("nord_frost")
        assertThat(themePersisted).isTrue()
    }

    private fun verifyPlayerThemeApplied(themeId: String): Boolean {
        // Execute JavaScript in player WebView to check applied theme
        // This requires WebView debugging or bridge query
        // For now, verify via bridge health check
        try {
            val result = device.executeShellCommand(
                "am broadcast -a com.spotshield.app.CHECK_THEME --es themeId $themeId"
            )
            return result.contains("success")
        } catch (e: Exception) {
            return false
        }
    }

    private fun verifyPlayerColorSchemeApplied(scheme: String): Boolean {
        try {
            val result = device.executeShellCommand(
                "am broadcast -a com.spotshield.app.CHECK_COLOR_SCHEME --es scheme $scheme"
            )
            return result.contains("success")
        } catch (e: Exception) {
            return false
        }
    }
}
