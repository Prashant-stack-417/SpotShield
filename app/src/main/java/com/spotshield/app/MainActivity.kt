package com.spotshield.app

import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private var currentThemeId: String = ""

    private lateinit var rootLayout: LinearLayout
    private lateinit var titleText: TextView
    private lateinit var subtitleText: TextView
    private lateinit var shieldPanel: LinearLayout
    private lateinit var shieldGlyph: TextView
    private lateinit var status: TextView
    private lateinit var count: TextView
    private lateinit var adCountLabel: TextView
    private lateinit var permission: TextView
    private lateinit var grantBtn: Button
    private lateinit var toggle: Button
    private lateinit var openSpotifyBtn: Button
    private lateinit var restoreBtn: Button

    private lateinit var sessionHeader: TextView
    private lateinit var sessionPanel: LinearLayout
    private lateinit var nowPlayingText: TextView
    private lateinit var capabilitiesText: TextView
    private lateinit var observedOrderText: TextView
    private lateinit var prevBtn: Button
    private lateinit var playPauseBtn: Button
    private lateinit var nextBtn: Button
    private lateinit var shuffleBtn: Button
    private lateinit var repeatBtn: Button

    private lateinit var themeHeader: TextView
    private lateinit var themeLabel: TextView
    private lateinit var pickThemeBtn: Button
    private lateinit var importIniBtn: Button

    private lateinit var howTitle: TextView
    private lateinit var howBody: TextView
    private lateinit var privacyBody: TextView

    private val refresh = object : Runnable {
        override fun run() {
            update()
            handler.postDelayed(this, 750)
        }
    }

    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()

    private fun parseColor(hex: String, fallback: Int): Int =
        runCatching { Color.parseColor(hex) }.getOrDefault(fallback)

    private fun text(s: String, size: Float, bold: Boolean = false) = TextView(this).apply {
        text = s
        textSize = size
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun bgShape(color: Int, radius: Int = 18) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }

    private fun LinearLayout.add(v: View, top: Int = 8) {
        addView(
            v,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(top) }
        )
    }

    private fun button(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 14f
        minHeight = dp(48)
        setOnClickListener { action() }
    }

    private fun access() = requireNotNull(getSystemService(NotificationManager::class.java))
        .isNotificationListenerAccessGranted(ComponentName(this, SpotifyListener::class.java))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Avoid drawing underneath system bars on Android 15+.
        window.decorView.setOnApplyWindowInsetsListener { v, insets ->
            @Suppress("DEPRECATION")
            v.setPadding(
                insets.systemWindowInsetLeft,
                insets.systemWindowInsetTop,
                insets.systemWindowInsetRight,
                insets.systemWindowInsetBottom
            )
            insets
        }

        rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(18), dp(22), dp(30))
        }
        setContentView(ScrollView(this).apply { isFillViewport = true; addView(rootLayout) })

        titleText = text("SpotShield", 32f, bold = true)
        rootLayout.add(titleText, 4)
        subtitleText = text("SPOTIFY AUDIO COMPANION  /  V2.0", 12f, bold = true)
        rootLayout.add(subtitleText, 4)

        shieldPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(20), dp(16), dp(20))
        }
        shieldGlyph = text("◈", 60f, bold = true).apply { gravity = Gravity.CENTER }
        shieldPanel.add(shieldGlyph, 0)
        status = text("Protection off", 18f, bold = true).apply { gravity = Gravity.CENTER }
        shieldPanel.add(status, 4)
        count = text("0", 36f, bold = true).apply { gravity = Gravity.CENTER }
        shieldPanel.add(count, 14)
        adCountLabel = text("Ad episodes detected", 14f).apply { gravity = Gravity.CENTER }
        shieldPanel.add(adCountLabel, 0)
        rootLayout.add(shieldPanel, 18)

        permission = text("Notification access required", 14f)
        rootLayout.add(permission, 14)

        grantBtn = button("Grant notification access") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        rootLayout.add(grantBtn, 8)

        toggle = button("Start protection") {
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
        rootLayout.add(toggle, 10)

        openSpotifyBtn = button("Open Spotify") {
            val intent = packageManager.getLaunchIntentForPackage(SpotifyListener.SPOTIFY)
            if (intent != null) startActivity(intent)
            else Toast.makeText(this, "Install the official Spotify app first", Toast.LENGTH_SHORT).show()
        }
        rootLayout.add(openSpotifyBtn, 8)

        restoreBtn = button("Stop & restore volume") {
            State.setEnabled(this, false)
            val ok = VolumeGuard(this).restore()
            Toast.makeText(
                this,
                if (ok) "Protection stopped" else "Use your phone's volume buttons",
                Toast.LENGTH_LONG
            ).show()
            update()
        }
        rootLayout.add(restoreBtn, 8)

        sessionHeader = text("Spotify session & capabilities", 18f, bold = true)
        rootLayout.add(sessionHeader, 20)

        sessionPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(14), dp(14), dp(14))
        }
        nowPlayingText = text("No active Spotify session detected yet.", 14f, bold = true)
        sessionPanel.add(nowPlayingText, 0)

        val transportRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        prevBtn = button("Prev") { dispatchAndToast(MediaBridge.TransportAction.SKIP_PREVIOUS) }
        playPauseBtn = button("Play / Pause") { dispatchAndToast(MediaBridge.TransportAction.PLAY_PAUSE) }
        nextBtn = button("Next") { dispatchAndToast(MediaBridge.TransportAction.SKIP_NEXT) }
        val rowParams = { marginEnd: Int ->
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                this.marginEnd = dp(marginEnd)
            }
        }
        transportRow.addView(prevBtn, rowParams(6))
        transportRow.addView(playPauseBtn, rowParams(6))
        transportRow.addView(nextBtn, rowParams(0))
        sessionPanel.add(transportRow, 10)

        val modeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        shuffleBtn = button("Shuffle (session)") { dispatchAndToast(MediaBridge.TransportAction.SHUFFLE_CUSTOM) }
        repeatBtn = button("Repeat (session)") { dispatchAndToast(MediaBridge.TransportAction.REPEAT_CUSTOM) }
        modeRow.addView(shuffleBtn, rowParams(6))
        modeRow.addView(repeatBtn, rowParams(0))
        sessionPanel.add(modeRow, 8)

        capabilitiesText = text("", 13f)
        sessionPanel.add(capabilitiesText, 10)
        observedOrderText = text("", 12f)
        sessionPanel.add(observedOrderText, 8)
        rootLayout.add(sessionPanel, 8)

        themeHeader = text("Appearance & themes", 18f, bold = true)
        rootLayout.add(themeHeader, 20)
        themeLabel = text("", 14f)
        rootLayout.add(themeLabel, 4)

        val themeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        pickThemeBtn = button("Choose theme") { showThemePicker() }
        importIniBtn = button("Import color.ini") { showColorIniImporter() }
        themeRow.addView(pickThemeBtn, rowParams(6))
        themeRow.addView(importIniBtn, rowParams(0))
        rootLayout.add(themeRow, 8)

        howTitle = text("How it works & limits", 18f, bold = true)
        rootLayout.add(howTitle, 20)
        howBody = text(
            "Detects explicit ad metadata from Spotify and mutes device media audio during ads, restoring volume when music resumes. Standard Android transport actions work only when exposed by Spotify's session. Free-tier shuffle, repeat, and queue locks are enforced by Spotify and cannot be bypassed without Premium.",
            14f
        )
        rootLayout.add(howBody, 6)
        privacyBody = text(
            "Privacy: zero internet permission, no root, no Spotify APK modification, no account tokens stored. All inspection runs locally on-device.",
            13f
        )
        rootLayout.add(privacyBody, 10)

        applyTheme(State.activePalette(this))
    }

    private fun dispatchAndToast(action: MediaBridge.TransportAction) {
        val outcome = MediaBridge.dispatchTransport(this, action)
        Toast.makeText(this, outcome.message, Toast.LENGTH_SHORT).show()
        update()
    }

    private fun showThemePicker() {
        val presets = ThemeCatalog.presets
        val labels = presets.map { "${it.name} — ${it.description}" }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Select SpotShield theme")
            .setItems(labels) { _, which ->
                val chosen = presets[which]
                State.setThemeId(this, chosen.id)
                applyTheme(chosen)
                update()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showColorIniImporter() {
        val input = EditText(this).apply {
            hint = "main = 000000\ncard = 121212\naccent = 1ED760\ntext = FFFFFF\nsubtext = A7A7A7"
            minLines = 5
        }
        AlertDialog.Builder(this)
            .setTitle("Import Spicetify color.ini")
            .setView(input)
            .setPositiveButton("Apply") { _, _ ->
                val parsed = ThemeCatalog.parseColorIni(input.text.toString())
                if (parsed == null) {
                    Toast.makeText(this, "No valid hex colors found in color.ini", Toast.LENGTH_LONG).show()
                } else {
                    State.saveCustomPalette(this, parsed)
                    applyTheme(parsed)
                    update()
                    Toast.makeText(this, "Custom theme applied", Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    @Suppress("DEPRECATION")
    private fun setSystemBarColors(bg: Int) {
        if (Build.VERSION.SDK_INT < 35) {
            window.statusBarColor = bg
            window.navigationBarColor = bg
        }
    }

    private fun applyTheme(palette: ThemeCatalog.ThemePalette) {
        currentThemeId = palette.id
        val bg = parseColor(palette.backgroundHex, Color.rgb(16, 20, 17))
        val surface = parseColor(palette.surfaceHex, Color.rgb(25, 36, 29))
        val btnBg = parseColor(palette.buttonBgHex, Color.rgb(35, 45, 39))
        val accent = parseColor(palette.accentHex, Color.rgb(30, 215, 96))
        val textPrimary = parseColor(palette.textPrimaryHex, Color.WHITE)
        val textMuted = parseColor(palette.textMutedHex, Color.rgb(174, 188, 178))

        rootLayout.setBackgroundColor(bg)
        setSystemBarColors(bg)

        titleText.setTextColor(textPrimary)
        subtitleText.setTextColor(accent)

        shieldPanel.background = bgShape(surface)
        shieldGlyph.setTextColor(accent)
        status.setTextColor(accent)
        count.setTextColor(textPrimary)
        adCountLabel.setTextColor(textMuted)

        permission.setTextColor(textMuted)
        grantBtn.background = bgShape(btnBg, 14)
        grantBtn.setTextColor(textPrimary)

        toggle.background = bgShape(accent, 14)
        toggle.setTextColor(bg)

        listOf(openSpotifyBtn, restoreBtn, prevBtn, playPauseBtn, nextBtn, shuffleBtn, repeatBtn, pickThemeBtn, importIniBtn)
            .forEach { b ->
                b.background = bgShape(btnBg, 14)
                b.setTextColor(textPrimary)
            }

        sessionHeader.setTextColor(textPrimary)
        sessionPanel.background = bgShape(surface)
        nowPlayingText.setTextColor(textPrimary)
        capabilitiesText.setTextColor(textMuted)
        observedOrderText.setTextColor(textMuted)

        themeHeader.setTextColor(textPrimary)
        themeLabel.setTextColor(textMuted)
        themeLabel.text = "Active theme: ${palette.name} (${palette.description})"

        howTitle.setTextColor(textPrimary)
        howBody.setTextColor(textMuted)
        privacyBody.setTextColor(textMuted)
    }

    private fun statusLabel(name: String): String =
        runCatching {
            PlaybackCapabilities.formatStatusLabel(PlaybackCapabilities.ControlStatus.valueOf(name))
        }.getOrDefault("Unavailable")

    private fun update() {
        val palette = State.activePalette(this)
        if (palette.id != currentThemeId) applyTheme(palette)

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

        val summary = State.loadSessionSummary(this)
        if (summary == null || !summary.optBoolean("hasSession", false)) {
            nowPlayingText.text = "No active Spotify session detected yet."
            capabilitiesText.text =
                "• Shuffle / Repeat: ${statusLabel("NO_ACTIVE_SESSION")}\n" +
                "• Queue view & edit: ${statusLabel("NO_ACTIVE_SESSION")}\n" +
                "• Sequential playback: ${statusLabel("NO_ACTIVE_SESSION")}"
            observedOrderText.text = "Observed playback order: waiting for Spotify playback."
            return
        }

        val trackTitle = summary.optString("title").ifBlank { "Unknown title" }
        val artist = summary.optString("artist")
        val kind = summary.optString("detectionKind", "UNKNOWN")
        val reason = summary.optString("detectionReason")
        val playState = if (summary.optBoolean("isPlaying", false)) "Playing" else "Paused"
        nowPlayingText.text = buildString {
            append(playState)
            append(": ")
            append(trackTitle)
            if (artist.isNotBlank()) append(" — $artist")
            append(" [$kind: $reason]")
        }

        val queueCount = summary.optInt("queueCount", 0)
        val queueArray = summary.optJSONArray("queue")
        capabilitiesText.text = buildString {
            append("• Skip Next: ${statusLabel(summary.optString("skipNext"))}\n")
            append("• Shuffle Control: ${statusLabel(summary.optString("shuffleControl"))}\n")
            append("• Repeat Control: ${statusLabel(summary.optString("repeatControl"))}\n")
            append("• Queue Read: ${statusLabel(summary.optString("queueRead"))} ($queueCount items)\n")
            if (queueArray != null && queueArray.length() > 0) {
                val preview = (0 until minOf(queueArray.length(), 4)).joinToString(", ") { i ->
                    queueArray.optJSONObject(i)?.optString("title").orEmpty().ifBlank { "Track" }
                }
                append("  Next in queue: $preview\n")
            }
            append("• Queue Reorder / Sequential Order: Premium restricted")
        }

        val observed = summary.optJSONArray("observed")
        val pattern = summary.optString("orderPattern", "INSUFFICIENT_DATA")
        observedOrderText.text = if (observed == null || observed.length() == 0) {
            "Observed playback order: no non-ad tracks logged yet."
        } else {
            val items = (0 until observed.length()).joinToString("  →  ") { i ->
                "${i + 1}. ${observed.optString(i)}"
            }
            "Observed order ($pattern): $items"
        }
    }

    override fun onResume() {
        super.onResume()
        handler.post(refresh)
    }

    override fun onPause() {
        handler.removeCallbacks(refresh)
        super.onPause()
    }
}
