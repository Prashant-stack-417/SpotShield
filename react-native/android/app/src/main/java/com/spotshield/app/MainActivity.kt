package com.spotshield.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun getMainComponentName(): String = "SpotShield"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    DefaultReactActivityDelegate(this, mainComponentName)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val host = PlayerHost.get(this)
    host.updateActivity(this)
    host.ensureCssMap(force = false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      requestNotificationsOnce()
    }
    if (ACTION_OPEN_DASHBOARD == intent?.action) {
      host.notifyDashboardRequested()
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    if (ACTION_OPEN_DASHBOARD == intent.action) {
      PlayerHost.peek()?.notifyDashboardRequested()
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    PlayerHost.peek()?.onViewportResized()
  }

  override fun onStop() {
    PlayerHost.peek()?.flushCookies()
    super.onStop()
  }

  override fun onDestroy() {
    PlayerHost.peek()?.detach(this)
    super.onDestroy()
  }

  private fun requestNotificationsOnce() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
    val prefs = getSharedPreferences("spotshield_ui", MODE_PRIVATE)
    if (prefs.getBoolean("asked_notifications", false)) return
    prefs.edit().putBoolean("asked_notifications", true).apply()
    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF_PERMISSION)
  }

  companion object {
    const val ACTION_OPEN_DASHBOARD = "com.spotshield.app.OPEN_DASHBOARD"
    private const val REQ_NOTIF_PERMISSION = 41
  }
}
