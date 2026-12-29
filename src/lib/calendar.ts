const DAY = 86_400_000;

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && dateOnly(new Date(time)) === value;
}

export function dateOnly(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number) {
  return dateOnly(new Date(Date.parse(date) + days * DAY));
}

export function daysBetween(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / DAY;
}
