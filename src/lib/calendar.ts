import { CalendarEventItem, UserProfile } from "../types";
import { SxApi } from "./api";

export function hasAndroidCalendarBridge(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.SXUniNative) &&
    typeof window.SXUniNative?.getCalendarEventsJson === "function"
  );
}

export function hasAndroidCalendarPermission(): boolean {
  if (!hasAndroidCalendarBridge()) return false;
  try {
    return Boolean(window.SXUniNative!.hasCalendarPermission());
  } catch {
    return false;
  }
}

export function requestCalendarAccess(): Promise<boolean> {
  if (!hasAndroidCalendarBridge()) {
    // На ПК системного диалога Android нет — календарь работает через ICS-ссылку или файл
    return Promise.resolve(true);
  }

  try {
    if (window.SXUniNative!.hasCalendarPermission()) {
      return Promise.resolve(true);
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;

      const finish = (granted: boolean) => {
        if (settled) return;
        settled = true;
        window.removeEventListener("sxuni-calendar-permission", onResult);
        window.clearTimeout(timer);
        resolve(granted);
      };

      const onResult = (ev: Event) => {
        const detail = (ev as CustomEvent)?.detail;
        finish(Boolean(detail?.granted));
      };

      window.addEventListener("sxuni-calendar-permission", onResult);

      const timer = window.setTimeout(() => {
        finish(hasAndroidCalendarPermission());
      }, 20000);

      const alreadyGranted = window.SXUniNative!.requestCalendarPermission();
      if (alreadyGranted) {
        finish(true);
      }
    });
  } catch {
    return Promise.resolve(false);
  }
}

export function readAndroidCalendarEvents(): CalendarEventItem[] {
  if (!hasAndroidCalendarBridge() || !hasAndroidCalendarPermission()) {
    return [];
  }
  try {
    const raw = window.SXUniNative!.getCalendarEventsJson();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CalendarEventItem[]) : [];
  } catch {
    return [];
  }
}

export async function syncCalendarContext(
  profile: UserProfile | null
): Promise<CalendarEventItem[]> {
  if (!profile || !profile.ai_calendar_enabled) {
    await SxApi.syncCalendarCache([]).catch(() => {});
    return [];
  }

  if (hasAndroidCalendarBridge()) {
    if (!hasAndroidCalendarPermission()) {
      return [];
    }
    const events = readAndroidCalendarEvents();
    await SxApi.syncCalendarCache(events).catch(() => {});
    return events;
  }

  if (profile.calendar_ics_url && profile.calendar_ics_url.trim()) {
    try {
      return await SxApi.fetchIcsCalendar(profile.calendar_ics_url.trim());
    } catch {
      return [];
    }
  }

  return [];
}