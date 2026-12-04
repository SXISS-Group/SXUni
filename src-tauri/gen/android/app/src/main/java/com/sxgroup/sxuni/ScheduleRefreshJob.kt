package com.sxgroup.sxuni

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.io.File

class ScheduleRefreshJob : JobService() {
    companion object {
        private const val JOB_ID = 17422
        private const val INTERVAL = "minutes"

        fun configure(context: Context, minutes: Int) {
            val scheduler = context.getSystemService(JobScheduler::class.java)
            if (minutes <= 0) {
                scheduler.cancel(JOB_ID)
                return
            }
            val interval = minutes.coerceIn(15, 1440)
            if (scheduler.getPendingJob(JOB_ID)?.extras?.getInt(INTERVAL) == interval) return
            val job = JobInfo.Builder(JOB_ID, ComponentName(context, ScheduleRefreshJob::class.java))
                .setPeriodic(interval * 60_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setRequiresBatteryNotLow(true)
                .setPersisted(true)
                .setExtras(android.os.PersistableBundle().apply { putInt(INTERVAL, interval) })
                .build()
            check(scheduler.schedule(job) == JobScheduler.RESULT_SUCCESS) { "SXUni refresh could not be scheduled" }
        }
    }

    private external fun refresh(path: String): String?
    private var running: JobParameters? = null

    override fun onStartJob(params: JobParameters): Boolean {
        running = params
        Thread({
            val result = try {
                System.loadLibrary("sxuni_lib")
                refresh(File(dataDir, "sxuni_offline.sqlite").absolutePath)?.let(::JSONObject)
            } catch (_: Exception) {
                null
            } catch (_: LinkageError) {
                Log.e("SXUniSchedule", "Native refresh is unavailable")
                null
            }
            mainExecutor.execute {
                if (running !== params) return@execute
                running = null
                try {
                    if (result?.optBoolean("enabled", true) == false) {
                        jobFinished(params, false)
                        configure(this, 0)
                    } else {
                        val payload = SXUniStorage.readPayload(this)
                        if (result != null && payload != null && !result.optBoolean("offline") &&
                            payload.optJSONObject("settings")?.optString("group_name") == result.optString("group")) {
                            payload.put("lessons", result.getJSONArray("lessons"))
                            SXUniStorage.savePayload(this, payload.toString())
                            LessonAlarmReceiver.scheduleChanges(this, result.optJSONArray("changes"))
                            LessonAlarmScheduler.rescheduleAll(this)
                            WidgetUpdater.updateAll(this)
                        }
                        jobFinished(params, result == null || result.optBoolean("offline"))
                    }
                } catch (_: Exception) {
                    jobFinished(params, true)
                }
            }
        }, "sxuni-schedule-refresh").start()
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        if (running === params) running = null
        return true
    }
}
