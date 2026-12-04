package com.sxgroup.sxuni

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

object CalendarHelper {
    fun hasPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_CALENDAR
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun readEventsAroundMonthJson(context: Context): String {
        if (!hasPermission(context)) return "[]"

        return try {
            val startCal = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -31) }
            val endCal = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, 31) }

            val uriBuilder = CalendarContract.Instances.CONTENT_URI.buildUpon()
            ContentUris.appendId(uriBuilder, startCal.timeInMillis)
            ContentUris.appendId(uriBuilder, endCal.timeInMillis)

            val projection = arrayOf(
                CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY,
                CalendarContract.Instances.EVENT_LOCATION,
                CalendarContract.Instances.CALENDAR_DISPLAY_NAME
            )

            val localFmt = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
            val utcDateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }

            val result = JSONArray()
            val seen = HashSet<String>()

            context.contentResolver.query(
                uriBuilder.build(),
                projection,
                null,
                null,
                "${CalendarContract.Instances.BEGIN} ASC"
            )?.use { cursor ->
                val idxTitle = cursor.getColumnIndex(CalendarContract.Instances.TITLE)
                val idxBegin = cursor.getColumnIndex(CalendarContract.Instances.BEGIN)
                val idxEnd = cursor.getColumnIndex(CalendarContract.Instances.END)
                val idxAllDay = cursor.getColumnIndex(CalendarContract.Instances.ALL_DAY)
                val idxLoc = cursor.getColumnIndex(CalendarContract.Instances.EVENT_LOCATION)
                val idxCal = cursor.getColumnIndex(CalendarContract.Instances.CALENDAR_DISPLAY_NAME)

                while (cursor.moveToNext() && result.length() < 120) {
                    val title = if (idxTitle >= 0) cursor.getString(idxTitle)?.trim() ?: "" else ""
                    if (title.isEmpty()) continue

                    val beginMs = if (idxBegin >= 0) cursor.getLong(idxBegin) else 0L
                    val endMs = if (idxEnd >= 0) cursor.getLong(idxEnd) else beginMs
                    val allDay = if (idxAllDay >= 0) cursor.getInt(idxAllDay) == 1 else false
                    val location = if (idxLoc >= 0) cursor.getString(idxLoc)?.trim() ?: "" else ""
                    val calName = if (idxCal >= 0) cursor.getString(idxCal)?.trim() ?: "" else ""

                    val startStr = if (allDay) utcDateFmt.format(Date(beginMs)) else localFmt.format(Date(beginMs))
                    val endStr = if (allDay) utcDateFmt.format(Date(endMs)) else localFmt.format(Date(endMs))

                    val dedupeKey = "$title|$startStr"
                    if (!seen.add(dedupeKey)) continue

                    val obj = JSONObject()
                    obj.put("title", title)
                    obj.put("start", startStr)
                    obj.put("end", endStr)
                    obj.put("all_day", allDay)
                    obj.put("location", location)
                    obj.put("calendar_name", calName)
                    result.put(obj)
                }
            }

            result.toString()
        } catch (_: Exception) {
            "[]"
        }
    }
}