package com.sxgroup.sxuni

import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

data class NativeLesson(
    val id: String,
    val date: String,
    val dayOfWeek: Int,
    val lessonNumber: Int,
    val startTime: String,
    val endTime: String,
    val subject: String,
    val lessonType: String,
    val classroom: String,
    val building: String,
    val teacher: String
)

data class NativeSettings(
    val notifyBeforeStart: Boolean = false,
    val notifyStartMins: Int = 10,
    val notifyBeforeEnd: Boolean = false,
    val notifyEndMins: Int = 5,
    val liveNotificationEnabled: Boolean = false,
    val liveAlertsIslandEnabled: Boolean = false,
    val liveTimerMode: String = "10min",
    val hapticsEnabled: Boolean = true,
    val accentHex: String = "#B892FF",
    val groupName: String = "",
    val uniName: String = "SXUni"
)

data class NativeWeather(
    val city: String,
    val currentTemp: Double,
    val conditionText: String,
    val todayMin: Double,
    val todayMax: Double,
    val precipProb: Int
)

sealed class DayListItem {
    data class LessonRow(val lesson: NativeLesson, val isActive: Boolean, val isPast: Boolean) : DayListItem()
    data class BreakRow(val label: String, val isWindow: Boolean) : DayListItem()
}

data class ScheduleSnapshot(
    val isActiveNow: Boolean,
    val statusLabel: String,
    val countdownLabel: String,
    val focusLesson: NativeLesson?,
    val nextAfterFocus: NativeLesson?,
    val todayLessons: List<NativeLesson>,
    val dayItems: List<DayListItem>,
    val targetDayLabel: String,
    val summaryComment: String,
    val weather: NativeWeather?,
    val settings: NativeSettings
)

object SXUniStorage {
    private const val PREFS_NAME = "sxuni_native_v3"
    private const val KEY_PAYLOAD = "sync_payload_json"
    private const val KEY_ALARM_IDS = "scheduled_alarm_ids"

    @Synchronized
    fun rememberNotification(context: Context, title: String, deadline: Boolean) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val old = org.json.JSONArray(prefs.getString("notice_history", "[]"))
        val now = System.currentTimeMillis()
        val entry = JSONObject().put("id", "android-" + java.util.UUID.randomUUID())
            .put("title", title.take(200)).put("at", now).put("read", false)
            .put("target", if (deadline) "notes" else "schedule")
        val list = org.json.JSONArray().put(entry)
        for (i in 0 until minOf(old.length(), 99)) list.put(old.get(i))
        prefs.edit().putString("notice_history", list.toString()).apply()
    }

    fun notificationHistory(context: Context): String =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString("notice_history", "[]") ?: "[]"

    fun savePayload(context: Context, rawJson: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PAYLOAD, rawJson)
            .apply()
    }

    fun readPayload(context: Context): JSONObject? {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_PAYLOAD, null) ?: return null
        return try {
            JSONObject(raw)
        } catch (_: Exception) {
            null
        }
    }

    fun getScheduledAlarmIds(context: Context): List<Int> {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_ALARM_IDS, "") ?: ""
        return raw.split(",").mapNotNull { it.trim().toIntOrNull() }
    }

    fun saveScheduledAlarmIds(context: Context, ids: List<Int>) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ALARM_IDS, ids.joinToString(","))
            .apply()
    }

    fun getSettings(context: Context): NativeSettings {
        val root = readPayload(context) ?: return NativeSettings()
        val s = root.optJSONObject("settings") ?: return NativeSettings()
        return NativeSettings(
            notifyBeforeStart = s.optBoolean("notify_before_start", false),
            notifyStartMins = s.optInt("notify_start_mins", 10),
            notifyBeforeEnd = s.optBoolean("notify_before_end", false),
            notifyEndMins = s.optInt("notify_end_mins", 5),
            liveNotificationEnabled = s.optBoolean("live_notification_enabled", false),
            liveAlertsIslandEnabled = s.optBoolean("live_alerts_island_enabled", false),
            liveTimerMode = s.optString("live_timer_mode", "10min").ifBlank { "10min" },
            hapticsEnabled = s.optBoolean("haptics_enabled", true),
            accentHex = s.optString("accent_hex", "#B892FF").ifBlank { "#B892FF" },
            groupName = s.optString("group_name", ""),
            uniName = s.optString("uni_name", "SXUni")
        )
    }

    fun isHapticsEnabled(context: Context): Boolean = getSettings(context).hapticsEnabled

    fun getLessons(context: Context): List<NativeLesson> {
        val root = readPayload(context) ?: return emptyList()
        val arr = root.optJSONArray("lessons") ?: return emptyList()
        val out = ArrayList<NativeLesson>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            out.add(
                NativeLesson(
                    id = o.optString("id", "$i"),
                    date = o.optString("date", ""),
                    dayOfWeek = o.optInt("day_of_week", 1),
                    lessonNumber = o.optInt("lesson_number", i + 1),
                    startTime = o.optString("start_time", "08:30"),
                    endTime = o.optString("end_time", "10:05"),
                    subject = o.optString("subject", "Занятие"),
                    lessonType = o.optString("lesson_type", "lecture"),
                    classroom = o.optString("classroom", "—"),
                    building = o.optString("building", ""),
                    teacher = o.optString("teacher", "")
                )
            )
        }
        return out
    }

    fun getWeather(context: Context): NativeWeather? {
        val root = readPayload(context) ?: return null
        val w = root.optJSONObject("weather") ?: return null
        val city = w.optString("city", "")
        if (city.isBlank()) return null
        return NativeWeather(
            city = city,
            currentTemp = w.optDouble("current_temp", 0.0),
            conditionText = w.optString("condition_text", ""),
            todayMin = w.optDouble("today_min", 0.0),
            todayMax = w.optDouble("today_max", 0.0),
            precipProb = w.optInt("today_precip_prob", 0)
        )
    }

    fun parseTimeToMinutes(hhmm: String): Int {
        val parts = hhmm.trim().split(":")
        val h = parts.getOrNull(0)?.toIntOrNull() ?: return 0
        val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
        return h * 60 + m
    }

    fun parseDateTimeMillis(isoDate: String, hhmm: String): Long? {
        return try {
            val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
            fmt.parse("${isoDate.trim()} ${hhmm.trim()}")?.time
        } catch (_: Exception) {
            null
        }
    }

    fun formatDurationRu(totalMins: Int): String {
        val safe = totalMins.coerceAtLeast(0)
        val h = safe / 60
        val m = safe % 60
        return when {
            h > 0 && m > 0 -> "${h} ч ${m} мин"
            h > 0 -> "${h} ч"
            else -> "${m} мин"
        }
    }

    fun dedupeSlots(lessons: List<NativeLesson>): List<NativeLesson> {
        val grouped = LinkedHashMap<String, MutableList<NativeLesson>>()
        for (l in lessons.sortedBy { it.startTime }) {
            val key = "${l.startTime}-${l.endTime}"
            grouped.getOrPut(key) { mutableListOf() }.add(l)
        }
        return grouped.values.map { list ->
            if (list.size == 1) list[0]
            else {
                val first = list[0]
                val cleanTitle = first.subject.replace(Regex("\\s*\\(подгр\\.[^)]+\\)"), "").trim()
                first.copy(
                    subject = "$cleanTitle (${list.size} подгр.)",
                    classroom = list.map { it.classroom }.distinct().take(2).joinToString("/")
                )
            }
        }
    }

    fun computeSnapshot(context: Context): ScheduleSnapshot {
        val settings = getSettings(context)
        val weather = getWeather(context)
        val allLessons = getLessons(context)
        val root = readPayload(context)
        val customComment = root?.optString("akriya_comment", "") ?: ""

        val cal = Calendar.getInstance()
        val isoFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val todayIso = isoFmt.format(cal.time)
        val nowMins = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)

        val todayRaw = allLessons.filter { it.date == todayIso }
        val todayDeduped = dedupeSlots(todayRaw)

        var activeIdx = -1
        var nextIdx = -1

        for (i in todayDeduped.indices) {
            val l = todayDeduped[i]
            val s = parseTimeToMinutes(l.startTime)
            val e = parseTimeToMinutes(l.endTime)
            if (nowMins in s until e) {
                activeIdx = i
                break
            } else if (s > nowMins && nextIdx == -1) {
                nextIdx = i
            }
        }

        val activeLesson = if (activeIdx >= 0) todayDeduped[activeIdx] else null
        val nextLesson = if (nextIdx >= 0) todayDeduped[nextIdx] else null
        val nextAfterActive = if (activeIdx >= 0 && activeIdx + 1 < todayDeduped.size) {
            todayDeduped[activeIdx + 1]
        } else null

        val calTom = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, 1) }
        val tomorrowIso = isoFmt.format(calTom.time)
        val tomorrowDeduped = dedupeSlots(allLessons.filter { it.date == tomorrowIso })

        val displayDayLessons = if (todayDeduped.isNotEmpty() && (activeLesson != null || nextLesson != null)) {
            todayDeduped
        } else if (todayDeduped.isEmpty() && tomorrowDeduped.isNotEmpty()) {
            tomorrowDeduped
        } else {
            todayDeduped
        }

        val targetDayLabel = if (todayDeduped.isEmpty() && tomorrowDeduped.isNotEmpty()) "Завтра" else "Сегодня"

        val statusLabel: String
        val countdownLabel: String
        val focusLesson: NativeLesson?
        val nextAfterFocus: NativeLesson?
        val isActiveNow: Boolean

        if (activeLesson != null) {
            val left = parseTimeToMinutes(activeLesson.endTime) - nowMins
            isActiveNow = true
            statusLabel = "ИДЁТ ПАРА"
            countdownLabel = "Осталось ${formatDurationRu(left)}"
            focusLesson = activeLesson
            nextAfterFocus = nextAfterActive
        } else if (nextLesson != null) {
            val until = parseTimeToMinutes(nextLesson.startTime) - nowMins
            isActiveNow = false
            statusLabel = "ДО НАЧАЛА ПАРЫ"
            countdownLabel = "Через ${formatDurationRu(until)}"
            focusLesson = nextLesson
            nextAfterFocus = if (nextIdx + 1 < todayDeduped.size) todayDeduped[nextIdx + 1] else null
        } else if (tomorrowDeduped.isNotEmpty()) {
            isActiveNow = false
            statusLabel = "ЗАВТРА В ${tomorrowDeduped.first().startTime}"
            countdownLabel = "Сегодня пар больше нет"
            focusLesson = tomorrowDeduped.first()
            nextAfterFocus = tomorrowDeduped.getOrNull(1)
        } else {
            isActiveNow = false
            statusLabel = "СВОБОДНО"
            countdownLabel = "Ближайших пар нет"
            focusLesson = null
            nextAfterFocus = null
        }

        val dayItems = mutableListOf<DayListItem>()
        for (i in displayDayLessons.indices) {
            val curr = displayDayLessons[i]
            val s = parseTimeToMinutes(curr.startTime)
            val e = parseTimeToMinutes(curr.endTime)
            val isAct = targetDayLabel == "Сегодня" && nowMins in s until e
            val isPast = targetDayLabel == "Сегодня" && nowMins >= e
            dayItems.add(DayListItem.LessonRow(curr, isAct, isPast))

            if (i + 1 < displayDayLessons.size) {
                val nxt = displayDayLessons[i + 1]
                val gap = parseTimeToMinutes(nxt.startTime) - e
                if (gap >= 5) {
                    val isWin = gap > 25
                    val lbl = if (isWin) "Окно ${formatDurationRu(gap)}" else "Перерыв $gap мин"
                    dayItems.add(DayListItem.BreakRow(lbl, isWin))
                }
            }
        }

        val comment = when {
            customComment.isNotBlank() -> customComment
            displayDayLessons.isEmpty() -> "Пар нет — можно выдохнуть и спокойно восстановиться."
            displayDayLessons.size >= 4 -> "Плотненький день (${displayDayLessons.size} пары) — захвати воду и перекус."
            weather != null && weather.precipProb >= 55 -> "Возможны осадки (${weather.precipProb}%) — не забудь зонт или капюшон."
            weather != null && weather.currentTemp <= 0.0 -> "На улице прохладно (${weather.currentTemp.toInt()}°C), одевайся теплее."
            else -> "Спокойный темп: ${displayDayLessons.size} пар. Всё под контролем!"
        }

        return ScheduleSnapshot(
            isActiveNow = isActiveNow,
            statusLabel = statusLabel,
            countdownLabel = countdownLabel,
            focusLesson = focusLesson,
            nextAfterFocus = nextAfterFocus,
            todayLessons = displayDayLessons,
            dayItems = dayItems,
            targetDayLabel = targetDayLabel,
            summaryComment = comment,
            weather = weather,
            settings = settings
        )
    }
}