/** Formats the civil date in the caller's local time zone. */
export function localDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Counts calendar boundaries, including days shorter or longer than 24 hours. */
export function civilDayDifference(later: Date, earlier: Date): number {
  const index = (date: Date) => {
    const utc = new Date(0);
    utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
    return utc.getTime() / 86_400_000;
  };
  return index(later) - index(earlier);
}
