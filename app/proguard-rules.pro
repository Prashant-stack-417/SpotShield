# Keep native Dashboard JavascriptInterface entry points
-keepclassmembers class com.spotshield.app.MainActivity$DashboardBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface, *Annotation*
-dontwarn kotlin.Metadata
