package com.sxgroup.sxuni

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

object LiveAlertManager {
    const val CHANNEL_ID = "sxuni_live_island_v32"
    const val LIVE_NOTIF_ID = 77701

    private fun ensureChannel(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Live-таймер пар (Динамический остров)",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Живой обратный отсчёт до начала и конца пары в шторке и Live Alerts"
                setSound(null, null)
                enableVibration(false)
                enableLights(false)
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            nm.createNotificationChannel(ch)
        }
    }

    private fun hasPostPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun canPostPromotedNotifications(context: Context): Boolean {
        if (!hasPostPermission(context)) return false
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return false
        return try {
            val method = nm.javaClass.getMethod("canPostPromotedNotifications")
            (method.invoke(nm) as? Boolean) ?: true
        } catch (_: Throwable) {
            // До Android 16 отдельного разрешения на promoted нет — достаточно POST_NOTIFICATIONS
            true
        }
    }

    fun openLiveAlertsSettings(activity: Activity) {
        try {
            val promotedIntent = Intent("android.settings.MANAGE_APP_PROMOTED_NOTIFICATIONS").apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                data = Uri.fromParts("package", activity.packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(promotedIntent)
            return
        } catch (_: Throwable) {}

        try {
            val fallback = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(fallback)
        } catch (_: Throwable) {}
    }

    fun cancel(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        nm.cancel(LIVE_NOTIF_ID)
    }

    /** Возвращает timestamp (ms) следующего момента обновления острова или null, если он выключен */
    fun updateNow(context: Context): Long? {
        val settings = SXUniStorage.getSettings(context)
        val enabled = settings.liveNotificationEnabled || settings.liveAlertsIslandEnabled
        if (!enabled || !hasPostPermission(context)) {
            cancel(context)
            return null
        }

        val nowMs = System.currentTimeMillis()
        val cal = Calendar.getInstance()
        val isoFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val todayIso = isoFmt.format(cal.time)
        val todayLessons = SXUniStorage.dedupeSlots(
            SXUniStorage.getLessons(context).filter { it.date == todayIso }
        )

        if (todayLessons.isEmpty()) {
            cancel(context)
            return null
        }

        var activeLesson: NativeLesson? = null
        var activeStartMs = 0L
        var activeEndMs = 0L
        var nextLesson: NativeLesson? = null
        var nextStartMs = 0L
        var nextAfterActive: NativeLesson? = null

        for (i in todayLessons.indices) {
            val l = todayLessons[i]
            val sMs = SXUniStorage.parseDateTimeMillis(l.date, l.startTime) ?: continue
            val eMs = SXUniStorage.parseDateTimeMillis(l.date, l.endTime) ?: continue
            if (nowMs in sMs until eMs) {
                activeLesson = l
                activeStartMs = sMs
                activeEndMs = eMs
                nextAfterActive = todayLessons.getOrNull(i + 1)
                break
            } else if (sMs > nowMs && nextLesson == null) {
                nextLesson = l
                nextStartMs = sMs
            }
        }

        val firstStartMs = SXUniStorage.parseDateTimeMillis(todayLessons.first().date, todayLessons.first().startTime) ?: 0L
        val lastEndMs = SXUniStorage.parseDateTimeMillis(todayLessons.last().date, todayLessons.last().endTime) ?: 0L
        val tenMinMs = 10L * 60L * 1000L
        val allDayMode = settings.liveTimerMode == "all_day"

        // 1) Сейчас идёт пара
        if (activeLesson != null) {
            val leftMs = activeEndMs - nowMs
            val shouldShow = allDayMode || leftMs <= tenMinMs

            if (!shouldShow) {
                cancel(context)
                // Разбудимся ровно за 10 минут до конца этой пары
                return (activeEndMs - tenMinMs).coerceAtLeast(nowMs + 15_000L)
            }

            val totalMs = (activeEndMs - activeStartMs).coerceAtLeast(60_000L)
            val progressPct = (((nowMs - activeStartMs) * 100L) / totalMs).toInt().coerceIn(0, 100)
            val leftMins = ((leftMs + 59_999L) / 60_000L).toInt().coerceAtLeast(1)
            val chipText = "Конец ${leftMins}м"
            val roomStr = formatRoom(activeLesson)

            val expanded = buildString {
                append("Сейчас идёт: ${activeLesson.subject}\n")
                append("${activeLesson.startTime}–${activeLesson.endTime} • $roomStr")
                if (nextAfterActive != null) {
                    append("\nДалее в ${nextAfterActive.startTime}: ${nextAfterActive.subject} (${formatRoom(nextAfterActive)})")
                } else {
                    append("\nЭто последняя пара на сегодня")
                }
            }

            postLiveNotification(
                context = context,
                promoteIsland = settings.liveAlertsIslandEnabled,
                accentHex = settings.accentHex,
                title = activeLesson.subject,
                shortBody = "До конца • $roomStr",
                expandedBody = expanded,
                chipText = chipText,
                targetCountdownMs = activeEndMs,
                progressPct = progressPct
            )

            // Следующее обновление: через 60 сек или ровно в момент окончания пары
            return minOf(nowMs + 60_000L, activeEndMs + 1_500L)
        }

        // 2) До начала следующей пары
        if (nextLesson != null) {
            val untilMs = nextStartMs - nowMs
            val inStudyDayWindow = nowMs >= (firstStartMs - 30L * 60L * 1000L) && nowMs <= lastEndMs
            val shouldShow = if (allDayMode) inStudyDayWindow else untilMs <= tenMinMs

            if (!shouldShow) {
                cancel(context)
                val wakeAt = if (allDayMode) firstStartMs - 30L * 60L * 1000L else nextStartMs - tenMinMs
                return wakeAt.coerceAtLeast(nowMs + 15_000L)
            }

            val waitMins = ((untilMs + 59_999L) / 60_000L).toInt().coerceAtLeast(1)
            val chipText = if (waitMins >= 60) "${waitMins / 60}ч ${waitMins % 60}м" else "Через ${waitMins}м"
            val roomStr = formatRoom(nextLesson)

            val expanded = buildString {
                append("Следующая пара: ${nextLesson.subject}\n")
                append("Начало в ${nextLesson.startTime} (до ${nextLesson.endTime})\n")
                append("$roomStr")
                if (nextLesson.teacher.isNotBlank()) {
                    append(" • ${nextLesson.teacher}")
                }
            }

            postLiveNotification(
                context = context,
                promoteIsland = settings.liveAlertsIslandEnabled,
                accentHex = settings.accentHex,
                title = "Скоро: ${nextLesson.subject}",
                shortBody = "В ${nextLesson.startTime} • $roomStr",
                expandedBody = expanded,
                chipText = chipText,
                targetCountdownMs = nextStartMs,
                progressPct = null
            )

            return minOf(nowMs + 60_000L, nextStartMs + 1_500L)
        }

        // 3) Пары на сегодня закончились
        cancel(context)
        return null
    }

    /** Тестовый показ острова на 10 минут — чтобы сразу проверить дизайн в шторке и Live Alerts */
    fun showTestPreview(context: Context): Boolean {
        if (!hasPostPermission(context)) return false
        val settings = SXUniStorage.getSettings(context)
        val snap = SXUniStorage.computeSnapshot(context)
        val targetMs = System.currentTimeMillis() + 10L * 60L * 1000L
        val sample = snap.focusLesson

        val title = sample?.subject ?: "Тест Live Alerts SXUni"
        val roomStr = if (sample != null) formatRoom(sample) else "Ауд. 301 • Корпус 1"
        val startStr = sample?.startTime ?: "10:15"

        val expanded = buildString {
            append("Следующая пара: $title\n")
            append("Начало в $startStr • $roomStr\n")
            append("Динамический остров SXUni v4.0 работает!")
        }

        postLiveNotification(
            context = context,
            promoteIsland = true,
            accentHex = settings.accentHex,
            title = title,
            shortBody = "В $startStr • $roomStr",
            expandedBody = expanded,
            chipText = "10 мин",
            targetCountdownMs = targetMs,
            progressPct = 65
        )
        return true
    }

    private fun formatRoom(lesson: NativeLesson): String {
        return buildString {
            append("Ауд. ${lesson.classroom}")
            if (lesson.building.isNotBlank() && lesson.building != "ТГАСУ") {
                append(" • ${lesson.building}")
            }
        }
    }

    private fun postLiveNotification(
        context: Context,
        promoteIsland: Boolean,
        accentHex: String,
        title: String,
        shortBody: String,
        expandedBody: String,
        chipText: String,
        targetCountdownMs: Long,
        progressPct: Int?
    ) {
        ensureChannel(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPi = PendingIntent.getActivity(
            context,
            LIVE_NOTIF_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val accentColor = try {
            Color.parseColor(accentHex)
        } catch (_: Exception) {
            Color.parseColor("#B892FF")
        }

        val builder = Notification.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(shortBody)
            .setSubText("SXUni")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setColor(accentColor)
            .setCategory(Notification.CATEGORY_EVENT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setShowWhen(true)
            .setWhen(targetCountdownMs)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setContentIntent(contentPi)
            .setStyle(Notification.BigTextStyle().bigText(expandedBody))

        if (progressPct != null) {
            builder.setProgress(100, progressPct, false)
        }

        // Интеграция с Android 16 Live Updates / OxygenOS Live Alerts (через безопасную рефлексию)
        if (promoteIsland) {
            try {
                builder.javaClass
                    .getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType)
                    .invoke(builder, true)
            } catch (_: Throwable) {}

            try {
                builder.javaClass
                    .getMethod("setShortCriticalText", CharSequence::class.java)
                    .invoke(builder, chipText.take(12))
            } catch (_: Throwable) {}
        }

        try {
            nm.notify(LIVE_NOTIF_ID, builder.build())
        } catch (_: SecurityException) {}
    }
}