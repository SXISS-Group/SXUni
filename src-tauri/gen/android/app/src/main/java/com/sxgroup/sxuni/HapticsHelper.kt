package com.sxgroup.sxuni

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

object HapticsHelper {
    private fun getVibrator(context: Context): Vibrator? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        } catch (_: Exception) {
            null
        }
    }

    fun vibrate(context: Context, pattern: String, force: Boolean = false) {
        if (!force && !SXUniStorage.isHapticsEnabled(context)) return
        val vib = getVibrator(context) ?: return
        if (!vib.hasVibrator()) return

        try {
            val effect = when (pattern.lowercase()) {
                "light", "tick" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                "medium", "tap" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                "heavy" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
                "success" -> VibrationEffect.createWaveform(
                    longArrayOf(0L, 14L, 38L, 22L),
                    intArrayOf(0, 140, 0, 220),
                    -1
                )
                "warning", "alert" -> VibrationEffect.createWaveform(
                    longArrayOf(0L, 26L, 48L, 38L),
                    intArrayOf(0, 200, 0, 255),
                    -1
                )
                else -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
            }
            vib.vibrate(effect)
        } catch (_: Exception) {
            try {
                vib.vibrate(VibrationEffect.createOneShot(14L, VibrationEffect.DEFAULT_AMPLITUDE))
            } catch (_: Exception) {}
        }
    }
}