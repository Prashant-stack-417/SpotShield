package com.spotshield.modules.ads

/**
 * Pure-Kotlin state machine for ad muting & volume restoration so all edge cases
 * (manual volume override, zero-volume guard, fixed volume, rollback) can be unit-tested on JVM.
 */
class VolumeGuardLogic(
    private val store: VolumeStore,
    private val controller: StreamController
) {
    interface VolumeStore {
        fun hasSavedVolume(): Boolean
        fun getSavedVolume(): Int
        fun saveVolume(volume: Int): Boolean
        fun clearSavedVolume(): Boolean
    }

    interface StreamController {
        fun isVolumeFixed(): Boolean
        fun currentVolume(): Int
        fun maxVolume(): Int
        fun setVolume(volume: Int)
    }

    val ownsMute: Boolean get() = store.hasSavedVolume()

    fun current(): Int = controller.currentVolume()

    fun mute(): Boolean {
        if (ownsMute || controller.isVolumeFixed()) return false
        val before = controller.currentVolume()
        if (before <= 0) return false
        if (!store.saveVolume(before)) return false
        return try {
            controller.setVolume(0)
            if (controller.currentVolume() == 0) {
                true
            } else {
                store.clearSavedVolume()
                false
            }
        } catch (_: RuntimeException) {
            store.clearSavedVolume()
            false
        }
    }

    fun forget() {
        store.clearSavedVolume()
    }

    fun restore(): Boolean {
        if (!ownsMute) return true
        return try {
            val currentVol = controller.currentVolume()
            if (currentVol == 0 && !controller.isVolumeFixed()) {
                val target = store.getSavedVolume().coerceIn(0, controller.maxVolume())
                controller.setVolume(target)
                if (controller.currentVolume() != target) return false
            } else if (currentVol == 0) {
                return false
            }
            store.clearSavedVolume()
            true
        } catch (_: RuntimeException) {
            false
        }
    }
}
