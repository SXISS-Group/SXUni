package com.sxgroup.sxuni

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import org.json.JSONObject

class SXUniJsBridge(private val activity: MainActivity) {
    @JavascriptInterface
    @Suppress("DEPRECATION")
    fun installStagedUpdate(): String {
        return try {
            val apk = java.io.File(activity.cacheDir, "sxuni-update/verified.apk")
            val manager = activity.packageManager
            val info = manager.getPackageArchiveInfo(apk.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES)
                ?: return "APK не прошёл проверку Android"
            val installed = manager.getPackageInfo(activity.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
            if (info.packageName != activity.packageName || info.longVersionCode <= installed.longVersionCode) {
                return "Пакет или код версии APK несовместим"
            }
            val expected = installed.signingInfo?.apkContentsSigners?.toSet()
            val verified = if (Build.VERSION.SDK_INT >= 36) {
                PackageManager.getVerifiedSigningInfo(apk.absolutePath, android.content.pm.SigningInfo.VERSION_SIGNING_BLOCK_V2)
            } else info.signingInfo
            if (expected.isNullOrEmpty() || verified?.apkContentsSigners?.toSet() != expected) {
                return "Подпись APK отличается от установленного приложения"
            }
            if (!manager.canRequestPackageInstalls()) {
                val settings = android.content.Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    android.net.Uri.parse("package:" + activity.packageName))
                activity.runOnUiThread { runCatching { activity.startActivity(settings) } }
                return "Разреши установку для SXUni в системных настройках и повтори действие"
            }
            val uri = androidx.core.content.FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", apk)
            val intent = android.content.Intent(android.content.Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            if (intent.resolveActivity(manager) == null) return "Системный установщик APK недоступен"
            activity.runOnUiThread { runCatching { activity.startActivity(intent) } }
            ""
        } catch (_: Exception) { "Не удалось проверить APK или открыть системный установщик" }
    }

    @JavascriptInterface
    fun notificationHistory(): String = SXUniStorage.notificationHistory(activity.applicationContext)

    @JavascriptInterface
    fun syncNativeData(jsonPayload: String): Boolean {
        return try {
            val context = activity.applicationContext
            val previous = SXUniStorage.readPayload(context)
            val payload = JSONObject(jsonPayload)
            ScheduleRefreshJob.configure(context, payload.optInt("schedule_refresh_minutes", 0))
            if (previous?.toString() == payload.toString()) return true
            val scheduleChanged = previous?.optJSONArray("lessons")?.toString() !=
                payload.optJSONArray("lessons")?.toString()
            val oldSettings = previous?.optJSONObject("settings")
            val newSettings = payload.optJSONObject("settings")
            val alarmSettingsChanged = listOf(
                "notify_before_start", "notify_start_mins", "notify_windows",
                "notify_before_end", "notify_end_mins", "live_notification_enabled",
                "live_alerts_island_enabled", "live_timer_mode"
            ).any { oldSettings?.opt(it) != newSettings?.opt(it) }
            SXUniStorage.savePayload(context, jsonPayload)
            LessonAlarmReceiver.scheduleChanges(context, payload.optJSONArray("changes"))
            val deadlinesChanged = previous?.optJSONArray("deadlines")?.toString() != payload.optJSONArray("deadlines")?.toString()
            if (scheduleChanged || alarmSettingsChanged || deadlinesChanged) {
                LessonAlarmScheduler.rescheduleAll(context)
            }
            WidgetUpdater.updateAll(context)
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun triggerHaptic(pattern: String) {
        HapticsHelper.vibrate(activity.applicationContext, pattern)
    }

    @JavascriptInterface
    fun hasNotificationPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    @JavascriptInterface
    fun requestNotificationPermission(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!hasNotificationPermission()) {
                activity.runOnUiThread {
                    ActivityCompat.requestPermissions(
                        activity,
                        arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                        1030
                    )
                }
                return false
            }
        }
        return true
    }

    @JavascriptInterface
    fun hasCalendarPermission(): Boolean {
        return CalendarHelper.hasPermission(activity.applicationContext)
    }

    @JavascriptInterface
    fun requestCalendarPermission(): Boolean {
        if (!hasCalendarPermission()) {
            activity.runOnUiThread {
                ActivityCompat.requestPermissions(
                    activity,
                    arrayOf(Manifest.permission.READ_CALENDAR),
                    1031
                )
            }
            return false
        }
        return true
    }

    @JavascriptInterface
    fun getCalendarEventsJson(): String {
        return CalendarHelper.readEventsAroundMonthJson(activity.applicationContext)
    }

    @JavascriptInterface
    fun canPostPromotedNotifications(): Boolean {
        return LiveAlertManager.canPostPromotedNotifications(activity.applicationContext)
    }

    @JavascriptInterface
    fun openLiveAlertsSettings() {
        activity.runOnUiThread {
            LiveAlertManager.openLiveAlertsSettings(activity)
        }
    }

    @JavascriptInterface
    fun showTestLiveIsland(): Boolean {
        return LiveAlertManager.showTestPreview(activity.applicationContext)
    }

    @JavascriptInterface
    fun dismissLiveIsland() {
        LiveAlertManager.cancel(activity.applicationContext)
    }

    @JavascriptInterface
    fun setSystemBars(bgHex: String, isLight: Boolean) {
        activity.runOnUiThread {
            activity.applySystemBarColors(bgHex, isLight)
        }
    }
}

class MainActivity : TauriActivity() {
    private var multicastLock: WifiManager.MulticastLock? = null
    private var bridgeAttached = false
    private var backCallback: OnBackPressedCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        configureSystemBars()
        enableMaxRefreshRate()
        acquireMulticastLock()
        setupBackGestureHandler()
        attachBridgeAndTuneWebView()
        scheduleDynamicColorsInjection()
    }

    override fun onResume() {
        super.onResume()
        backCallback?.isEnabled = true
        enableMaxRefreshRate()
        attachBridgeAndTuneWebView()
        scheduleDynamicColorsInjection()
        WidgetUpdater.updateAll(applicationContext)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            enableMaxRefreshRate()
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (requestCode == 1031) {
            val js = "window.dispatchEvent(new CustomEvent('sxuni-calendar-permission',{detail:{granted:$granted}}));"
            window.decorView.post { findWebView(window.decorView)?.evaluateJavascript(js, null) }
        } else if (requestCode == 1030) {
            val js = "window.dispatchEvent(new CustomEvent('sxuni-notification-permission',{detail:{granted:$granted}}));"
            window.decorView.post { findWebView(window.decorView)?.evaluateJavascript(js, null) }
        }
    }

    override fun onDestroy() {
        try {
            if (multicastLock?.isHeld == true) multicastLock?.release()
        } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun setupBackGestureHandler() {
        val cb = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = findWebView(window.decorView)
                if (wv == null) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    return
                }
                wv.evaluateJavascript(
                    "(function(){try{return !!(window.__SXUNI_HANDLE_BACK__&&window.__SXUNI_HANDLE_BACK__());}catch(e){return false;}})()"
                ) { res ->
                    val handled = res?.trim() == "true"
                    if (!handled) {
                        runOnUiThread {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            }
        }
        backCallback = cb
        onBackPressedDispatcher.addCallback(this, cb)
    }

    private fun configureSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, true)
        applySystemBarColors("#09080F", false)
    }

    fun applySystemBarColors(bgHex: String, isLight: Boolean) {
        try {
            val parsed = Color.parseColor(bgHex)
            @Suppress("DEPRECATION")
            window.statusBarColor = parsed
            @Suppress("DEPRECATION")
            window.navigationBarColor = parsed
            WindowCompat.getInsetsController(window, window.decorView).apply {
                isAppearanceLightStatusBars = isLight
                isAppearanceLightNavigationBars = isLight
            }
        } catch (_: Exception) {}
    }

    private fun attachBridgeAndTuneWebView() {
        val wv = findWebView(window.decorView) ?: return
        wv.settings.allowFileAccess = false
        wv.settings.allowContentAccess = false
        wv.settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        wv.setLayerType(View.LAYER_TYPE_NONE, null)
        wv.isVerticalScrollBarEnabled = false
        wv.isHorizontalScrollBarEnabled = false
        wv.overScrollMode = View.OVER_SCROLL_NEVER

        if (!bridgeAttached) {
            wv.addJavascriptInterface(SXUniJsBridge(this), "SXUniNative")
            bridgeAttached = true
        }
    }

    private fun enableMaxRefreshRate() {
        try {
            val currentDisplay = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                display
            } else {
                @Suppress("DEPRECATION")
                windowManager.defaultDisplay
            } ?: return

            val active = currentDisplay.mode
            val bestMode = currentDisplay.supportedModes
                .filter { it.physicalWidth == active.physicalWidth && it.physicalHeight == active.physicalHeight }
                .maxByOrNull { it.refreshRate }

            if (bestMode != null) {
                val params = window.attributes
                var changed = false
                if (params.preferredDisplayModeId != bestMode.modeId) {
                    params.preferredDisplayModeId = bestMode.modeId
                    changed = true
                }
                if (params.preferredRefreshRate != bestMode.refreshRate) {
                    params.preferredRefreshRate = bestMode.refreshRate
                    changed = true
                }
                if (changed) {
                    window.attributes = params
                }
            }
        } catch (_: Exception) {}
    }

    private fun acquireMulticastLock() {
        try {
            val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            multicastLock = wifi?.createMulticastLock("sxuni_lan_sync")?.apply {
                setReferenceCounted(true)
                acquire()
            }
        } catch (_: Exception) {}
    }

    private fun scheduleDynamicColorsInjection() {
        val accentHex = readMaterialYouAccent()
        val isDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val js = "window.__SXUNI_DEVICE_THEME__={accent:'$accentHex',isDark:$isDark,source:'Android Material You'};window.dispatchEvent(new CustomEvent('sxuni-device-theme',{detail:window.__SXUNI_DEVICE_THEME__}));"

        for (delay in longArrayOf(220L, 850L, 1800L)) {
            window.decorView.postDelayed({
                attachBridgeAndTuneWebView()
                findWebView(window.decorView)?.evaluateJavascript(js, null)
            }, delay)
        }
    }

    private fun readMaterialYouAccent(): String {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val colorInt = resources.getColor(android.R.color.system_accent1_200, theme)
                return String.format("#%06X", 0xFFFFFF and colorInt)
            }
        } catch (_: Exception) {}
        return "#B892FF"
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findWebView(view.getChildAt(i))
                if (found != null) return found
            }
        }
        return null
    }
}
