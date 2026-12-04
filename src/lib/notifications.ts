import { recordNotice } from "./notificationHistory";
import { Lesson, UserProfile, WeatherForecast } from "../types";
import { Haptics } from "./haptics";
import { isAndroidDevice } from "./api";
import { TSUAB_CANCELLATION } from "./scheduleStatus";
import { localDateKey } from "../../sx-modules/sx-calendar/index";

export function hasAndroidLiveAlertsBridge(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.SXUniNative) &&
    typeof window.SXUniNative?.showTestLiveIsland === "function"
  );
}

export function canPostPromotedLiveAlerts(): boolean {
  if (!hasAndroidLiveAlertsBridge()) return false;
  try {
    return Boolean(window.SXUniNative!.canPostPromotedNotifications());
  } catch {
    return false;
  }
}

export function openLiveAlertsSystemSettings() {
  if (!hasAndroidLiveAlertsBridge()) return;
  try {
    window.SXUniNative!.openLiveAlertsSettings();
  } catch {
    // ignore
  }
}

export function triggerTestLiveIsland(): boolean {
  if (!hasAndroidLiveAlertsBridge()) return false;
  try {
    return Boolean(window.SXUniNative!.showTestLiveIsland());
  } catch {
    return false;
  }
}

export function dismissLiveIslandNow() {
  if (!hasAndroidLiveAlertsBridge()) return;
  try {
    window.SXUniNative!.dismissLiveIsland();
  } catch {
    // ignore
  }
}

export async function requestNotificationAccess(): Promise<boolean> {
  if (typeof window !== "undefined" && window.SXUniNative) {
    return window.SXUniNative.requestNotificationPermission();
  }
  if (typeof Notification !== "undefined") {
    if (Notification.permission === "granted") return true;
    if (Notification.permission !== "denied") {
      const res = await Notification.requestPermission();
      return res === "granted";
    }
  }
  return false;
}

export function syncToAndroidNative(
  profile: UserProfile | null,
  lessons: Lesson[],
  weather: WeatherForecast | null,
  akriyaComment?: string,
  deadlines: string[] = []
) {
  if (typeof window === "undefined" || !window.SXUniNative) return;
  if (!profile) {
    try {
      window.SXUniNative.syncNativeData('{"settings":{},"lessons":[]}');
    } catch {
      // The WebView bridge may be unavailable during teardown.
    }
    return;
  }

  const accentHex =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--accent-color")
      .trim() || "#B892FF";

  const payload = {
    schedule_refresh_minutes: ["tsuab", "spbstu", "custom_css", "kuzstu"].includes(profile.uni_provider)
      ? profile.schedule_refresh_minutes ?? 60 : 0,
    settings: {
      notify_windows: Boolean(profile.notify_windows),
      notify_before_start: Boolean(profile.notify_before_start),
      quiet_hours_start: profile.quiet_hours_start || "",
      quiet_hours_end: profile.quiet_hours_end || "",
      notify_start_mins: profile.notify_start_mins || 10,
      notify_before_end: Boolean(profile.notify_before_end),
      notify_end_mins: profile.notify_end_mins || 5,
      live_notification_enabled: Boolean(profile.live_notification_enabled),
      live_alerts_island_enabled: Boolean(profile.live_alerts_island_enabled),
      live_timer_mode: profile.live_timer_mode || "10min",
      haptics_enabled: profile.haptics_enabled !== false,
      accent_hex: accentHex.startsWith("#") ? accentHex : "#B892FF",
      group_name: profile.group_name,
      uni_name: profile.uni_name,
    },
    changes: lessons.filter((lesson) => lesson.group_name === profile.group_name && lesson.date >= todayIso()
      && lesson.is_changed && lesson.diff_details && Date.now() - lesson.updated_at * 1000 < 7 * 86400_000)
      .slice(0, 100).map((lesson) => ({ id: lesson.id + ":" + lesson.diff_details, title: lesson.subject + " · " + lesson.diff_details })),
    lessons: lessons.filter((lesson) =>
      lesson.diff_details !== TSUAB_CANCELLATION &&
      lesson.group_name === profile.group_name && lesson.date >= todayIso()
    ),
    weather: weather
      ? {
          city: weather.city,
          current_temp: weather.current_temp,
          condition_text: weather.condition_text,
          today_min: weather.today_min,
          today_max: weather.today_max,
          today_precip_prob: weather.today_precip_prob,
        }
      : null,
    deadlines,
    akriya_comment: akriyaComment || "",
  };

  try {
    window.SXUniNative.syncNativeData(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function parseTimeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

export function inQuietHours(now: number, start?: string | null, end?: string | null): boolean {
  if (!start || !end || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return false;
  const from = parseTimeToMins(start);
  const to = parseTimeToMins(end);
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

function todayIso(): string {
  return localDateKey(new Date());
}

export function startDesktopNotificationTicker(
  profile: UserProfile | null,
  lessons: Lesson[],
  deadlines: string[] = [],
  systemReminders = false,
): () => void {
  if (!profile || isAndroidDevice()) return () => {};

  const firedKeys = new Set<string>();

  const check = () => {
    const allowed = !systemReminders && typeof Notification !== "undefined" && Notification.permission === "granted";
    const now = new Date();
    const iso = todayIso();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    if (inQuietHours(nowMins, profile.quiet_hours_start, profile.quiet_hours_end)) return;
    const deadlineKey = "deadline-" + iso;
    if (nowMins >= 9 * 60 && deadlines.includes(iso) && recordNotice({ id: deadlineKey, title: "Сегодня дедлайн", target: "notes" }) && allowed) {
      new Notification("Сегодня дедлайн", { body: "Открой блокнот SXUni, чтобы посмотреть задачи.", tag: deadlineKey });
    }
    const seenSlots = new Set<string>();
    const todayLessons = lessons.filter((l) => {
      if (l.diff_details === TSUAB_CANCELLATION || l.date !== iso || l.group_name !== profile.group_name) return false;
      const slot = `${l.start_time}-${l.end_time}`;
      if (seenSlots.has(slot)) return false;
      seenSlots.add(slot);
      return true;
    });

    const ordered = [...todayLessons].sort((a, b) => a.start_time.localeCompare(b.start_time));
    let endOfBlock = -1;
    for (const lesson of ordered) {
      const start = parseTimeToMins(lesson.start_time);
      if (endOfBlock >= 0 && start - endOfBlock >= 45 && nowMins >= endOfBlock && nowMins < start) {
        const key = "window-" + iso + "-" + endOfBlock + "-" + start;
        if (recordNotice({ id: key, title: "Окно до " + lesson.start_time, target: "schedule", date: iso })
            && allowed && profile.notify_windows) {
          new Notification("Окно до " + lesson.start_time, { tag: key });
        }
      }
      endOfBlock = Math.max(endOfBlock, parseTimeToMins(lesson.end_time));
    }
    for (const l of todayLessons) {
      const startM = parseTimeToMins(l.start_time);
      const endM = parseTimeToMins(l.end_time);

      if (profile.notify_before_start && startM > 0) {
        const diff = startM - nowMins;
        const target = profile.notify_start_mins || 10;
        const key = `start-${iso}-${l.start_time}-${target}`;
        if (diff === target && !firedKeys.has(key) && recordNotice({ id: key, title: "Скоро начало пары", target: "schedule", date: iso }) && allowed) {
          firedKeys.add(key);
          Haptics.success();
          new Notification(`Через ${target} мин: ${l.subject}`, {
            body: `${l.start_time}–${l.end_time} • Ауд. ${l.classroom}`,
          });
        }
      }

      if (profile.notify_before_end && endM > 0) {
        const diff = endM - nowMins;
        const target = profile.notify_end_mins || 5;
        const key = `end-${iso}-${l.end_time}-${target}`;
        if (diff === target && !firedKeys.has(key) && recordNotice({ id: key, title: "Скоро конец пары", target: "schedule", date: iso }) && allowed) {
          firedKeys.add(key);
          Haptics.success();
          new Notification(`До конца пары ${target} мин`, {
            body: `${l.subject} заканчивается в ${l.end_time}`,
          });
        }
      }
    }
  };

  check();
  const id = window.setInterval(check, 25000);
  return () => window.clearInterval(id);
}
