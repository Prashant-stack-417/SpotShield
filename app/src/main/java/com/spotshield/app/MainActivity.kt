package com.spotshield.app

import android.app.Activity
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private val bg = Color.rgb(16, 20, 17)
    private val green = Color.rgb(30, 215, 96)
    private val muted = Color.rgb(174, 188, 178)
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var status: TextView
    private lateinit var count: TextView
    private lateinit var permission: TextView
    private lateinit var toggle: Button
    private val refresh = object : Runnable {
        override fun run() { update(); handler.postDelayed(this, 750) }
    }
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    private fun text(s: String, size: Float, color: Int = Color.WHITE, bold: Boolean = false) = TextView(this).apply {
        text = s; textSize = size; setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }
    private fun bgShape(color: Int, radius: Int = 18) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
    }
    private fun LinearLayout.add(v: android.view.View, top: Int = 8) {
        addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(top)
        })
    }
    private fun button(label: String, primary: Boolean = false, action: () -> Unit) = Button(this).apply {
        text = label; isAllCaps = false; textSize = 15f; minHeight = dp(52)
        background = bgShape(if (primary) green else Color.rgb(35, 45, 39), 14)
        setTextColor(if (primary) bg else Color.WHITE); setOnClickListener { action() }
    }
    private fun access() = requireNotNull(getSystemService(NotificationManager::class.java))
        .isNotificationListenerAccessGranted(ComponentName(this, SpotifyListener::class.java))
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Avoid drawing underneath system bars on Android 15+.
        window.decorView.setOnApplyWindowInsetsListener { v, insets ->
            @Suppress("DEPRECATION")
            v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            insets
        }
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(22), dp(18), dp(22), dp(30)); setBackgroundColor(bg) }
        setContentView(ScrollView(this).apply { isFillViewport = true; addView(root) })
        root.add(text("SpotShield", 32f, bold = true), 4)
        root.add(text("SPOTIFY AUDIO COMPANION  /  V1.0", 12f, green, true))
        val panel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(16), dp(22), dp(16), dp(22)); background = bgShape(Color.rgb(25, 36, 29)) }
        panel.add(text("◈", 64f, green, true).apply { gravity = Gravity.CENTER }, 0)
        status = text("Protection off", 19f, green, true).apply { gravity = Gravity.CENTER }
        panel.add(status)
        count = text("0", 38f, Color.WHITE, true).apply { gravity = Gravity.CENTER }
        panel.add(count, 18)
        panel.add(text("Ad episodes detected", 14f, muted).apply { gravity = Gravity.CENTER }, 0)
        root.add(panel, 22)
        permission = text("Notification access required", 14f, muted)
        root.add(permission, 16)
        root.add(button("Grant notification access") { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) })
        toggle = button("Start protection", true) {
            if (State.enabled(this)) {
                State.setEnabled(this, false)
                VolumeGuard(this).restore()
            } else if (!access()) {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            } else {
                State.setEnabled(this, true)
                State.status(this, "Connecting to media listener…")
                NotificationListenerService.requestRebind(ComponentName(this, SpotifyListener::class.java))
            }
            update()
        }
        root.add(toggle, 12)
        root.add(button("Open Spotify") {
            val intent = packageManager.getLaunchIntentForPackage(SpotifyListener.SPOTIFY)
            if (intent != null) startActivity(intent) else Toast.makeText(this, "Install the official Spotify app first", Toast.LENGTH_SHORT).show()
        })
        root.add(button("Stop & restore volume") {
            State.setEnabled(this, false)
            val ok = VolumeGuard(this).restore()
            Toast.makeText(this, if (ok) "Protection stopped" else "Use your phone's volume buttons", Toast.LENGTH_LONG).show()
            update()
        })
        root.add(text("How it works", 19f, bold = true), 22)
        root.add(text("Detects explicit ad metadata from Spotify and temporarily mutes device media audio. Ads still play silently. Music volume returns when the ad ends. Other media may also be muted if Android does not expose its session.", 15f, muted))
        root.add(text("Privacy: no internet permission, accounts, analytics, VPN or root. Notification access is processed locally; only Spotify media data is inspected. Keep the listener enabled in OxygenOS settings.", 14f, muted), 14)
    }
    private fun update() {
        val granted = access()
        val enabled = State.enabled(this)
        val p = State.prefs(this)
        permission.text = if (granted) "Notification access granted" else "Notification access required"
        toggle.text = if (enabled) "Stop protection" else "Start protection"
        count.text = p.getInt("count", 0).toString()
        status.text = when {
            !granted -> "Grant notification access"
            !enabled -> "Protection off"
            else -> p.getString("status", "Waiting for listener") ?: "Waiting for listener"
        }
    }
    override fun onResume() { super.onResume(); handler.post(refresh) }
    override fun onPause() { handler.removeCallbacks(refresh); super.onPause() }
}
