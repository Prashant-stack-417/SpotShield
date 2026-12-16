package com.spotshield.app

import android.app.Application
import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build

class SpotShieldApp : Application() {

    companion object {
        fun getVersionName(context: Context): String {
            return try {
                val pm = context.packageManager
                val info: PackageInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0L))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageInfo(context.packageName, 0)
                }
                info.versionName ?: "1.0.0"
            } catch (_: Exception) {
                "1.0.0"
            }
        }
    }
}
