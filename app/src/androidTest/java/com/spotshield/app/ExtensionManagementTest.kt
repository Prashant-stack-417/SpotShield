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
class ExtensionManagementTest {
    private lateinit var device: UiDevice
    private lateinit var context: Context

    @Before
    fun setUp() {
        device = UiDevice.getInstance(androidx.test.platform.app.InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext<Context>()
        // Ensure clean state
        SpotShieldStore.resetExtensionsForTest(context)
    }

    @Test
    fun testEnableExtensionWithConsent() {
        // Open dashboard
        device.executeShellCommand("am start -n com.spotshield.app/.MainActivity")
        device.waitForIdle()
        openDashboard()

        // Navigate to Plugins panel
        device.wait(Until.findObject(By.text("Plugins")), 3000).click()

        // Find first disabled extension
        val disabledExt = device.wait(Until.findObject(By.attr("data-action", "enable")), 5000)
        val extId = disabledExt.parent?.getAttribute("data-ext-id") as String

        // Click enable - should show consent dialog
        disabledExt.click()

        // Handle consent dialog
        val consentDialog = device.wait(Until.findObject(By.text("Grant Permission")), 3000)
        consentDialog.click()

        // Verify extension now enabled
        val enabledToggle = device.wait(Until.findObject(By.attr("data-ext-id", extId).and(By.attr("data-action", "disable"))), 3000)
        assertThat(enabledToggle).isNotNull()

        // Verify persisted
        val extensions = SpotShieldStore.getExtensions(context)
        val ext = extensions.find { it.id == extId }
        assertThat(ext?.enabled).isTrue()
        assertThat(ext?.consented).isTrue()
    }

    @Test
    fun testDisableExtension() {
        // Enable first
        testEnableExtensionWithConsent()

        // Navigate to Plugins panel
        device.wait(Until.findObject(By.text("Plugins")), 3000).click()

        // Find enabled extension
        val extId = device.findObject(By.attr("data-action", "disable"))?.parent?.getAttribute("data-ext-id") as String
        val enabledToggle = device.wait(Until.findObject(By.attr("data-ext-id", extId).and(By.attr("data-action", "disable"))), 3000)

        // Click disable
        enabledToggle.click()

        // Verify disabled
        val disabledToggle = device.wait(Until.findObject(By.attr("data-ext-id", extId).and(By.attr("data-action", "enable"))), 3000)
        assertThat(disabledToggle).isNotNull()

        // Verify persisted
        val extensions = SpotShieldStore.getExtensions(context)
        val ext = extensions.find { it.id == extId }
        assertThat(ext?.enabled).isFalse()
    }

    private fun openDashboard() {
        val dashboardBtn = device.wait(Until.findObject(By.desc("Open Dashboard")), 5000)
        dashboardBtn.click()
        device.wait(Until.findObject(By.res("com.spotshield.app:id/dashboard_webview")), 5000)
    }
}
