package com.sxgroup.sxuni

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

object LessonAlarmScheduler {
    const val ACTION_LESSON_ALARM = "com.sxgroup.sxuni.ACTION_LESSON_ALARM"
    const val ACTION_WIDGET_TICK = "com.sxgroup.sxuni.ACTION_WIDGET_TICK"
    const val ACTION_LIVE_TICK = "com.sxgroup.sxuni.ACTION_LIVE_TICK"
    private const val WIDGET_TICK_REQ_CODE = 99001
    private const val LIVE_TICK_REQ_CODE = 99002

    private fun scheduleExactCompat(am: AlarmManager, triggerAt: Long, pi: PendingIntent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                }
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        } catch (_: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        } catch (_: Exception) {}
    }

    fun rescheduleAll(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

        val oldIds = SXUniStorage.getScheduledAlarmIds(context)
        for (reqId in oldIds) {
            val cancelIntent = Intent(context, LessonAlarmReceiver::class.java).apply {
                action = ACTION_LESSON_ALARM
            }
            val pi = PendingIntent.getBroadcast(
                context,
                reqId,
                cancelIntent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (pi != null) {
                am.cancel(pi)
                pi.cancel()
            }
        }

        val settings = SXUniStorage.getSettings(context)
        val lessons = SXUniStorage.getLessons(context)
        val newIds = mutableListOf<Int>()

        if ((settings.notifyBeforeStart || settings.notifyBeforeEnd) && lessons.isNotEmpty()) {
            val nowMs = System.currentTimeMillis()
            val horizonMs = nowMs + 7L * 24L * 60L * 60L * 1000L
            val dtFmt = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)

            val uniqueSlots = lessons
                .groupBy { "${it.date}_${it.startTime}_${it.endTime}" }
                .values
                .map { it.first() }

            var seq = 1000
            for (lesson in uniqueSlots) {
                val startMs = try {
                    dtFmt.parse("${lesson.date} ${lesson.startTime}")?.time
                } catch (_: Exception) { null }
                val endMs = try {
                    dtFmt.parse("${lesson.date} ${lesson.endTime}")?.time
                } catch (_: Exception) { null }

                val roomInfo = buildString {
                    append("Ауд. ${lesson.classroom}")
                    if (lesson.building.isNotBlank() && lesson.building != "ТГАСУ") {
                        append(" • ${lesson.building}")
                    }
                }

                if (settings.notifyBeforeStart && startMs != null) {
                    val trigger = startMs - settings.notifyStartMins * 60_000L
                    if (trigger > nowMs + 5_000L && trigger <= horizonMs) {
                        val reqId = seq++
                        val intent = Intent(context, LessonAlarmReceiver::class.java).apply {
                            action = ACTION_LESSON_ALARM
                            putExtra("notif_id", reqId)
                            putExtra("title", "Через ${settings.notifyStartMins} мин: ${lesson.subject}")
                            putExtra("body", "${lesson.startTime}–${lesson.endTime} • $roomInfo")
                        }
                        val pi = PendingIntent.getBroadcast(
                            context,
                            reqId,
                            intent,
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                        )
                        scheduleExactCompat(am, trigger, pi)
                        newIds.add(reqId)
                    }
                }

                if (settings.notifyBeforeEnd && endMs != null) {
                    val trigger = endMs - settings.notifyEndMins * 60_000L
                    if (trigger > nowMs + 5_000L && trigger <= horizonMs) {
                        val reqId = seq++
                        val intent = Intent(context, LessonAlarmReceiver::class.java).apply {
                            action = ACTION_LESSON_ALARM
                            putExtra("notif_id", reqId)
                            putExtra("title", "До конца пары ${settings.notifyEndMins} мин")
                            putExtra("body", "${lesson.subject} заканчивается в ${lesson.endTime}")
                        }
                        val pi = PendingIntent.getBroadcast(
                            context,
                            reqId,
                            intent,
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                        )
                        scheduleExactCompat(am, trigger, pi)
                        newIds.add(reqId)
                    }
                }
            }
        }

        scheduleWindows(context, am, newIds)
        val dates = SXUniStorage.readPayload(context)?.optJSONArray("deadlines")
        if (dates != null) {
            val now = System.currentTimeMillis()
            val formatter = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply { isLenient = false }
            for (index in 0 until minOf(dates.length(), 366)) {
                val date = dates.optString(index)
                val trigger = runCatching { formatter.parse("$date 09:00")?.time }.getOrNull() ?: continue
                if (trigger <= now || trigger > now + 30L * 24L * 60L * 60L * 1000L) continue
                val reqId = 20000 + index
                val intent = Intent(context, LessonAlarmReceiver::class.java).apply {
                    action = ACTION_LESSON_ALARM
                    putExtra("deadline", true)
                    putExtra("notif_id", reqId)
                    putExtra("title", "Сегодня дедлайн")
                    putExtra("body", "Открой блокнот SXUni, чтобы посмотреть задачи.")
                }
                val pending = PendingIntent.getBroadcast(context, reqId, intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                scheduleExactCompat(am, trigger, pending)
                newIds.add(reqId)
            }
        }

        SXUniStorage.saveScheduledAlarmIds(context, newIds)
        scheduleNextWidgetTick(context)
        refreshLiveAlertAndScheduleNext(context)
    }

    private fun scheduleWindows(context: Context, manager: AlarmManager, ids: MutableList<Int>) {
        val settings = SXUniStorage.readPayload(context)?.optJSONObject("settings") ?: return
        if (!settings.optBoolean("notify_windows")) return
        val now = System.currentTimeMillis()
        val formatter = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply { isLenient = false }
        var id = 30000
        for ((date, lessons) in SXUniStorage.getLessons(context).groupBy { it.date }.toSortedMap()) {
            var end: Long? = null
            for (lesson in lessons.sortedBy { it.startTime }) {
                val start = runCatching { formatter.parse(date + " " + lesson.startTime)?.time }.getOrNull() ?: continue
                val finish = runCatching { formatter.parse(date + " " + lesson.endTime)?.time }.getOrNull() ?: continue
                val previous = end
                if (previous != null && previous > now && previous <= now + 7L * 86400000L
                    && start - previous >= 45L * 60000L && id < 30300) {
                    val request = id++
                    val intent = Intent(context, LessonAlarmReceiver::class.java).apply {
                        action = ACTION_LESSON_ALARM
                        putExtra("notice_kind", "window")
                        putExtra("notif_id", request)
                        putExtra("title", "Окно до " + lesson.startTime)
                        putExtra("body", "Следующая пара · " + lesson.subject)
                    }
                    val pending = PendingIntent.getBroadcast(context, request, intent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                    scheduleExactCompat(manager, previous, pending)
                    ids.add(request)
                }
                end = maxOf(previous ?: finish, finish)
            }
        }
    }

    fun refreshLiveAlertAndScheduleNext(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, LessonAlarmReceiver::class.java).apply {
            action = ACTION_LIVE_TICK
        }
        val pi = PendingIntent.getBroadcast(
            context,
            LIVE_TICK_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val nextTickAt = LiveAlertManager.updateNow(context)
        if (nextTickAt == null) {
            am.cancel(pi)
            return
        }
        scheduleExactCompat(am, nextTickAt, pi)
    }

    fun scheduleNextWidgetTick(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, LessonAlarmReceiver::class.java).apply {
            action = ACTION_WIDGET_TICK
        }
        val pi = PendingIntent.getBroadcast(
            context,
            WIDGET_TICK_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        if (!WidgetUpdater.hasAnyWidgets(context)) {
            am.cancel(pi)
            return
        }

        val snap = SXUniStorage.computeSnapshot(context)
        val nowCal = Calendar.getInstance()
        val delayMs = if (snap.isActiveNow || (snap.focusLesson != null && snap.targetDayLabel == "Сегодня")) {
            val sec = nowCal.get(Calendar.SECOND)
            ((60 - sec).coerceAtLeast(15)) * 1000L
        } else {
            30L * 60L * 1000L
        }

        scheduleExactCompat(am, System.currentTimeMillis() + delayMs, pi)
    }
}