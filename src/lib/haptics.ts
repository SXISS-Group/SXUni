let hapticsEnabled = true;

const canWebVibrate = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

function fireNativeOrWeb(
  nativePattern: "light" | "tick" | "medium" | "success" | "warning",
  webPattern: number | number[]
) {
  if (!hapticsEnabled) return;
  try {
    if (typeof window !== "undefined" && window.SXUniNative) {
      window.SXUniNative.triggerHaptic(nativePattern);
      return;
    }
    if (canWebVibrate()) {
      navigator.vibrate(webPattern);
    }
  } catch {
    // ignore
  }
}

export const Haptics = {
  setEnabled(enabled: boolean) {
    hapticsEnabled = enabled;
  },

  isEnabled(): boolean {
    return hapticsEnabled;
  },

  /** Лёгкий щелчок: свайп/тап дня, вкладки настроек, пресеты чата, раскрытие стопок */
  light() {
    fireNativeOrWeb("light", 8);
  },

  tick() {
    fireNativeOrWeb("tick", 6);
  },

  /** Совместимость со старыми вызовами */
  tap() {
    fireNativeOrWeb("light", 8);
  },

  /** Средний импульс: обновление расписания, отправка сообщения, сохранение настроек */
  medium() {
    fireNativeOrWeb("medium", 16);
  },

  /** Акцентированный успех: уведомление, завершение операции */
  success() {
    fireNativeOrWeb("success", [12, 30, 20]);
  },

  /** Предупреждение: подтверждение полного сброса данных */
  warning() {
    fireNativeOrWeb("warning", [24, 42, 32]);
  },
};