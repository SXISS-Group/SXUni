package com.sxgroup.sxuni

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

class LessonAlarmReceiver : BroadcastReceiver() {
    companion object {
        const val DEADLINE_CHANNEL_ID = "sxuni_deadlines"
        const val CHANGE_CHANNEL_ID = "sxuni_changes"
        const val WINDOW_CHANNEL_ID = "sxuni_windows"

        @Synchronized
        fun scheduleChanges(context: Context, changes: org.json.JSONArray?) {
            if (changes == null) return
            val receiver = LessonAlarmReceiver()
            val prefs = context.getSharedPreferences("sxuni_native_v3", Context.MODE_PRIVATE)
            val previous = prefs.getString("seen_schedule_changes", "")?.lineSequence()?.filter(String::isNotEmpty)?.toList().orEmpty()
            val ids = previous.toMutableList()
            for (index in 0 until minOf(changes.length(), 100)) {
                val row = changes.optJSONObject(index) ?: continue
                val id = row.optString("id").replace("\n", " ").take(512)
                if (id.isEmpty() || id in ids) continue
                ids.add(id)
                if (!receiver.inQuietHours(context)) {
                    receiver.showNotification(context, id.hashCode(), row.optString("title").take(200),
                        "Открой расписание SXUni", false, CHANGE_CHANNEL_ID)
                }
            }
            prefs.edit().putString("seen_schedule_changes", ids.takeLast(250).joinToString("\n")).apply()
        }

        const val CHANNEL_ID = "sxuni_lessons_v3"
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            LessonAlarmScheduler.ACTION_WIDGET_TICK -> {
                WidgetUpdater.updateAll(context)
                LessonAlarmScheduler.scheduleNextWidgetTick(context)
            }
            LessonAlarmScheduler.ACTION_LIVE_TICK -> {
                LessonAlarmScheduler.refreshLiveAlertAndScheduleNext(context)
                WidgetUpdater.updateAll(context)
            }
            LessonAlarmScheduler.ACTION_LESSON_ALARM -> {
                if (inQuietHours(context)) return
                val title = intent.getStringExtra("title") ?: "Напоминание SXUni"
                val body = intent.getStringExtra("body") ?: "Проверь расписание пар"
                val notifId = intent.getIntExtra("notif_id", (System.currentTimeMillis() % 100000).toInt())
                val deadline = intent.getBooleanExtra("deadline", false)
                val channel = if (intent.getStringExtra("notice_kind") == "window") WINDOW_CHANNEL_ID else null
                showNotification(context, notifId, title, body, deadline, channel)
                if (!deadline) HapticsHelper.vibrate(context, "success")
                WidgetUpdater.updateAll(context)
            }
        }
    }

    private fun inQuietHours(context: Context): Boolean {
        val settings = SXUniStorage.readPayload(context)?.optJSONObject("settings") ?: return false
        val start = runCatching { java.time.LocalTime.parse(settings.optString("quiet_hours_start")) }.getOrNull()
            ?: return false
        val end = runCatching { java.time.LocalTime.parse(settings.optString("quiet_hours_end")) }.getOrNull()
            ?: return false
        val now = java.time.LocalTime.now()
        if (start == end) return false
        return if (start < end) now >= start && now < end else now >= start || now < end
    }

    private fun showNotification(context: Context, notifId: Int, title: String, body: String, deadline: Boolean, overrideChannel: String? = null) {
        val channel = overrideChannel ?: if (deadline) DEADLINE_CHANNEL_ID else CHANNEL_ID
        ensureChannel(context, channel)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPi = PendingIntent.getActivity(
            context,
            notifId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(contentPi)

        try {
            val manager = NotificationManagerCompat.from(context)
            if (!manager.areNotificationsEnabled()) return
            val nativeManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nativeManager.getNotificationChannel(channel)?.importance == NotificationManager.IMPORTANCE_NONE) return
            manager.notify(notifId, builder.build())
            SXUniStorage.rememberNotification(context, title, deadline)
        } catch (_: SecurityException) {}
    }

    private fun ensureChannel(context: Context, channel: String) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (nm.getNotificationChannel(channel) == null) {
            val ch = NotificationChannel(
                channel,
                when (channel) {
                    DEADLINE_CHANNEL_ID -> "Дедлайны SXUni"
                    WINDOW_CHANNEL_ID -> "Окна в расписании SXUni"
                    CHANGE_CHANNEL_ID -> "Изменения расписания SXUni"
                    else -> "Напоминания о парах SXUni"
                },
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Локальные уведомления до начала и конца занятий"
                enableVibration(true)
            }
            nm.createNotificationChannel(ch)
        }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val act = intent.action ?: return
        if (act == Intent.ACTION_BOOT_COMPLETED ||
            act == Intent.ACTION_TIME_CHANGED ||
            act == Intent.ACTION_TIMEZONE_CHANGED
        ) {
            LessonAlarmScheduler.rescheduleAll(context)
            WidgetUpdater.updateAll(context)
        }
    }
}