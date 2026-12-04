package com.sxgroup.sxuni

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.widget.RemoteViews

object WidgetUpdater {
    const val ACTION_MANUAL_REFRESH = "com.sxgroup.sxuni.WIDGET_MANUAL_REFRESH"

    fun hasAnyWidgets(context: Context): Boolean {
        val mgr = AppWidgetManager.getInstance(context)
        val c1 = mgr.getAppWidgetIds(ComponentName(context, NextLessonWidgetProvider::class.java)).size
        val c2 = mgr.getAppWidgetIds(ComponentName(context, AkriyaSummaryWidgetProvider::class.java)).size
        val c3 = mgr.getAppWidgetIds(ComponentName(context, DayTimerWidgetProvider::class.java)).size
        return (c1 + c2 + c3) > 0
    }

    fun resolveAccentColor(context: Context, hexFallback: String): Int {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                return context.resources.getColor(android.R.color.system_accent1_200, context.theme)
            }
        } catch (_: Exception) {}
        return try {
            Color.parseColor(hexFallback)
        } catch (_: Exception) {
            Color.parseColor("#B892FF")
        }
    }

    fun openAppPendingIntent(context: Context, reqCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun updateAll(context: Context) {
        val mgr = AppWidgetManager.getInstance(context)
        val snap = SXUniStorage.computeSnapshot(context)

        val ids1 = mgr.getAppWidgetIds(ComponentName(context, NextLessonWidgetProvider::class.java))
        for (id in ids1) NextLessonWidgetProvider.render(context, mgr, id, snap)

        val ids2 = mgr.getAppWidgetIds(ComponentName(context, AkriyaSummaryWidgetProvider::class.java))
        for (id in ids2) AkriyaSummaryWidgetProvider.render(context, mgr, id, snap)

        val ids3 = mgr.getAppWidgetIds(ComponentName(context, DayTimerWidgetProvider::class.java))
        for (id in ids3) DayTimerWidgetProvider.render(context, mgr, id, snap)
    }
}

// 1) Виджет 2x2 «Следующая пара»
class NextLessonWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val snap = SXUniStorage.computeSnapshot(context)
        for (id in appWidgetIds) render(context, appWidgetManager, id, snap)
        LessonAlarmScheduler.scheduleNextWidgetTick(context)
    }

    companion object {
        fun render(context: Context, mgr: AppWidgetManager, widgetId: Int, snap: ScheduleSnapshot) {
            val rv = RemoteViews(context.packageName, R.layout.widget_next_lesson)
            val accent = WidgetUpdater.resolveAccentColor(context, snap.settings.accentHex)

            rv.setTextViewText(R.id.w_next_status, snap.statusLabel)
            rv.setTextColor(R.id.w_next_status, accent)
            rv.setTextViewText(R.id.w_next_timer, snap.countdownLabel)

            val focus = snap.focusLesson
            if (focus != null) {
                rv.setTextViewText(R.id.w_next_subject, focus.subject)
                val loc = buildString {
                    append("${focus.startTime}–${focus.endTime} • Ауд. ${focus.classroom}")
                    if (focus.building.isNotBlank() && focus.building != "ТГАСУ") {
                        append(" (${focus.building})")
                    }
                }
                rv.setTextViewText(R.id.w_next_room, loc)
            } else {
                rv.setTextViewText(R.id.w_next_subject, "Пар нет")
                rv.setTextViewText(R.id.w_next_room, "Отдыхай и набирайся сил")
            }

            rv.setOnClickPendingIntent(R.id.w_next_root, WidgetUpdater.openAppPendingIntent(context, 201))
            mgr.updateAppWidget(widgetId, rv)
        }
    }
}

// 2) Виджет 2x2 «Сводка от Акрии»
class AkriyaSummaryWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val snap = SXUniStorage.computeSnapshot(context)
        for (id in appWidgetIds) render(context, appWidgetManager, id, snap)
        LessonAlarmScheduler.scheduleNextWidgetTick(context)
    }

    companion object {
        fun render(context: Context, mgr: AppWidgetManager, widgetId: Int, snap: ScheduleSnapshot) {
            val rv = RemoteViews(context.packageName, R.layout.widget_akriya_summary)
            val accent = WidgetUpdater.resolveAccentColor(context, snap.settings.accentHex)

            rv.setTextColor(R.id.w_akriya_title, accent)
            rv.setTextViewText(R.id.w_akriya_day, snap.targetDayLabel.uppercase())

            val count = snap.todayLessons.size
            val stats = if (count > 0) {
                val first = snap.todayLessons.first().startTime
                val last = snap.todayLessons.last().endTime
                "$count пар • $first–$last"
            } else {
                "Выходной • 0 пар"
            }
            rv.setTextViewText(R.id.w_akriya_stats, stats)

            val w = snap.weather
            val weatherTxt = if (w != null) {
                val t = if (w.currentTemp >= 0) "+${w.currentTemp.toInt()}" else "${w.currentTemp.toInt()}"
                "${w.city}: ${t}°C, ${w.conditionText}"
            } else {
                "Погода: укажи город в SXUni"
            }
            rv.setTextViewText(R.id.w_akriya_weather, weatherTxt)
            rv.setTextViewText(R.id.w_akriya_comment, snap.summaryComment)

            rv.setOnClickPendingIntent(R.id.w_akriya_root, WidgetUpdater.openAppPendingIntent(context, 202))
            mgr.updateAppWidget(widgetId, rv)
        }
    }
}

// 3) Адаптивный (растягиваемый 4x2..4x4) виджет «День и таймер»
class DayTimerWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val snap = SXUniStorage.computeSnapshot(context)
        for (id in appWidgetIds) render(context, appWidgetManager, id, snap)
        LessonAlarmScheduler.scheduleNextWidgetTick(context)
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        val snap = SXUniStorage.computeSnapshot(context)
        render(context, appWidgetManager, appWidgetId, snap)
    }

    companion object {
        fun render(context: Context, mgr: AppWidgetManager, widgetId: Int, snap: ScheduleSnapshot) {
            val rv = RemoteViews(context.packageName, R.layout.widget_day_timer)
            val accent = WidgetUpdater.resolveAccentColor(context, snap.settings.accentHex)

            val options = mgr.getAppWidgetOptions(widgetId)
            val minHeightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 190)

            rv.setTextColor(R.id.w_day_status, accent)
            rv.setTextViewText(R.id.w_day_status, "${snap.targetDayLabel.uppercase()} • ${snap.statusLabel}")
            rv.setTextViewText(R.id.w_day_countdown, snap.countdownLabel)

            val focus = snap.focusLesson
            if (focus != null) {
                rv.setTextViewText(R.id.w_day_focus_title, focus.subject)
                rv.setTextViewText(
                    R.id.w_day_focus_meta,
                    "${focus.startTime}–${focus.endTime} • Ауд. ${focus.classroom}"
                )
            } else {
                rv.setTextViewText(R.id.w_day_focus_title, "Свободный день")
                rv.setTextViewText(R.id.w_day_focus_meta, "В расписании нет активных пар")
            }

            // Адаптивно определяем количество строк списка по высоте сетки (4x2 -> 2, 4x3 -> 5, 4x4 -> 9)
            val maxItems = when {
                minHeightDp < 155 -> 2
                minHeightDp < 230 -> 5
                else -> 9
            }

            rv.removeAllViews(R.id.w_day_list_container)
            if (snap.dayItems.isEmpty()) {
                val emptyRow = RemoteViews(context.packageName, R.layout.widget_day_break_row)
                emptyRow.setTextViewText(R.id.w_break_text, "На выбранный день занятий нет")
                rv.addView(R.id.w_day_list_container, emptyRow)
            } else {
                for (item in snap.dayItems.take(maxItems)) {
                    when (item) {
                        is DayListItem.LessonRow -> {
                            val row = RemoteViews(context.packageName, R.layout.widget_day_lesson_row)
                            row.setTextViewText(R.id.w_row_time, item.lesson.startTime)
                            row.setTextViewText(R.id.w_row_subject, item.lesson.subject)
                            row.setTextViewText(R.id.w_row_room, "Ауд. ${item.lesson.classroom}")
                            if (item.isActive) {
                                row.setTextColor(R.id.w_row_time, accent)
                                row.setTextColor(R.id.w_row_subject, Color.WHITE)
                            } else if (item.isPast) {
                                row.setTextColor(R.id.w_row_time, Color.parseColor("#6E678A"))
                                row.setTextColor(R.id.w_row_subject, Color.parseColor("#8A82A6"))
                            } else {
                                row.setTextColor(R.id.w_row_time, accent)
                                row.setTextColor(R.id.w_row_subject, Color.parseColor("#F5F3FF"))
                            }
                            rv.addView(R.id.w_day_list_container, row)
                        }
                        is DayListItem.BreakRow -> {
                            val br = RemoteViews(context.packageName, R.layout.widget_day_break_row)
                            br.setTextViewText(R.id.w_break_text, item.label)
                            br.setTextColor(
                                R.id.w_break_text,
                                if (item.isWindow) Color.parseColor("#FBBF24") else Color.parseColor("#A79EC7")
                            )
                            rv.addView(R.id.w_day_list_container, br)
                        }
                    }
                }
            }

            rv.setOnClickPendingIntent(R.id.w_day_root, WidgetUpdater.openAppPendingIntent(context, 203))
            mgr.updateAppWidget(widgetId, rv)
        }
    }
}