const DAY = 86_400_000;

/** Day number for a strict ISO date, or null when it is missing or not a real date. */
export function dayNumber(iso: string | null): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== iso) return null;
  return ms / DAY;
}

/** Weekdays after `from`, up to and including `to`. */
export function businessDaysBetween(from: number, to: number): number {
  let count = 0;
  for (let d = from + 1; d <= to; d++) {
    const weekday = new Date(d * DAY).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count++;
  }
  return count;
}

/** Whole-number median: the mean of the middle pair is rounded down. */
export function medianInt(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.floor((s[mid - 1]! + s[mid]!) / 2);
}
