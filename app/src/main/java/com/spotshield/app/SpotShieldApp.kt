package com.spotshield.app

import android.app.Application
import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import com.spotshield.modules.ads.VolumeGuardLogic

class SpotShieldApp : Application() {
    override fun onCreate() {
        super.onCreate()
        recoverInterruptedAdMute(this)
    }

    companion object {
        fun createVolumeGuard(context: Context): VolumeGuardLogic {
            val store = SpotShieldStore.get(context)
            val am = context.getSystemService(AudioManager::class.java)
            return VolumeGuardLogic(
                object : VolumeGuardLogic.VolumeStore {
                    override fun hasSavedVolume() = store.hasSavedMuteVolume()
                    override fun getSavedVolume() = store.getSavedMuteVolume()
                    override fun saveVolume(volume: Int) = store.saveMuteVolume(volume)
                    override fun clearSavedVolume() = store.clearSavedMuteVolume()
                },
                object : VolumeGuardLogic.StreamController {
                    override fun isVolumeFixed() = am?.isVolumeFixed ?: true
                    override fun currentVolume() = am?.getStreamVolume(AudioManager.STREAM_MUSIC) ?: 0
                    override fun maxVolume() = am?.getStreamMaxVolume(AudioManager.STREAM_MUSIC) ?: 15
                    override fun setVolume(volume: Int) {
                        am?.setStreamVolume(AudioManager.STREAM_MUSIC, volume, 0)
                    }
                }
            )
        }

        fun recoverInterruptedAdMute(context: Context) {
            try {
                createVolumeGuard(context).restore()
            } catch (_: Exception) {
            }
        }

        fun getVersionName(context: Context): String {
            return try {
                val pm = context.packageManager
                val info: PackageInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0L))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageInfo(context.packageName, 0)
                }
                info.versionName ?: "3.0.0"
            } catch (_: Exception) {
                "3.0.0"
            }
        }
    }
}
