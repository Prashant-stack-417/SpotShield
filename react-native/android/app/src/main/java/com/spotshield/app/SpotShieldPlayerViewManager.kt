package com.spotshield.app

import android.app.Activity
import android.graphics.Color
import android.widget.FrameLayout
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext

/**
 * Hosts the singleton PlayerHost WebView inside React Native layout without
 * reloading Spotify when switching tabs, Dashboard screens, or modals.
 */
class SpotShieldPlayerViewManager : SimpleViewManager<FrameLayout>() {

    override fun getName(): String = REACT_CLASS

    override fun createViewInstance(reactContext: ThemedReactContext): FrameLayout {
        val frame = FrameLayout(reactContext).apply {
            setBackgroundColor(Color.BLACK)
        }
        val hostActivity: Activity? = reactContext.currentActivity
        if (hostActivity != null) {
            PlayerHost.get(hostActivity).attachToContainer(hostActivity, frame)
        }
        frame.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            if ((right - left) != (oldRight - oldLeft) || (bottom - top) != (oldBottom - oldTop)) {
                PlayerHost.peek()?.onViewportResized()
            }
        }
        return frame
    }

    override fun onDropViewInstance(view: FrameLayout) {
        PlayerHost.peek()?.detachFromContainer(view)
        super.onDropViewInstance(view)
    }

    companion object {
        const val REACT_CLASS = "SpotShieldPlayerView"
    }
}
