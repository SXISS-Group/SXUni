export interface Notice {
  id: string;
  title: string;
  at: number;
  read: boolean;
  date?: string;
  target: "notes" | "schedule";
}

const historyKey = "sxuni-notice-history";
const seenKey = "sxuni-notice-seen";

function readList<T>(key: string): T[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

export function readNotices(): Notice[] {
  return readList<Notice>(historyKey);
}

export function writeNotices(items: Notice[]) {
  localStorage.setItem(historyKey, JSON.stringify(items.slice(0, 100)));
  window.dispatchEvent(new Event("sxuni-notices"));
}

export function recordNotice(notice: Omit<Notice, "at" | "read">, at = Date.now()): boolean {
  const seen = readList<string>(seenKey);
  if (seen.includes(notice.id)) return false;
  localStorage.setItem(seenKey, JSON.stringify([notice.id, ...seen].slice(0, 400)));
  writeNotices([{ ...notice, at, read: false }, ...readNotices()]);
  return true;
}

export function importAndroidNotices() {
  const snapshot = window.SXUniNative?.notificationHistory?.();
  if (!snapshot) return;
  try {
    const items: Notice[] = JSON.parse(snapshot);
    for (const { id, title, target, at } of items.slice(0, 100).reverse()) {
      if (typeof id === "string" && typeof title === "string" && Number.isFinite(at)
        && (target === "notes" || target === "schedule")) recordNotice({ id, title, target }, at);
    }
  } catch {
    // The bridge may be unavailable while Android recreates the activity.
  }
}
