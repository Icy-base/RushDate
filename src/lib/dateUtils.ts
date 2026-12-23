export const WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'] as const;
export const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'] as const;

// Match the design artifact anchor date: 2026-12-23
export const DEFAULT_TODAY = { year: 2026, month: 11, day: 23 }; // month is 0-indexed (11 = December)

export function formatDateKey(year: number, month: number, day: number): string {
  const m = String(month + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return { year: y, month: m - 1, day: d };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export function getFirstWeekday(year: number, month: number): number {
  return new Date(year, month, 1).getDay(); // 0 = Sun ... 6 = Sat
}

export function getMonthRowCount(year: number, month: number): number {
  const firstDay = getFirstWeekday(year, month);
  const days = getDaysInMonth(year, month);
  return Math.ceil((firstDay + days) / 7);
}

export function dayToGrid(day: number, year: number, month: number): { col: number; row: number } {
  const firstDay = getFirstWeekday(year, month);
  const slot = firstDay + (day - 1);
  return { col: slot % 7, row: Math.floor(slot / 7) };
}

export function gridToDay(col: number, row: number, year: number, month: number): number {
  const firstDay = getFirstWeekday(year, month);
  const maxDay = getDaysInMonth(year, month);
  const maxRows = getMonthRowCount(year, month);
  const c = Math.max(0, Math.min(6, Math.round(col)));
  const r = Math.max(0, Math.min(maxRows - 1, Math.round(row)));
  const rawDay = r * 7 + c - firstDay + 1;
  return Math.max(1, Math.min(maxDay, rawDay));
}

export function getISOWeekNumber(year: number, month: number, day: number): number {
  const target = new Date(Date.UTC(year, month, day));
  const dayNum = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diff = target.getTime() - firstThursday.getTime();
  return 1 + Math.round(diff / (7 * 24 * 60 * 60 * 1000));
}

export function shiftMonth(
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function shiftDay(
  year: number,
  month: number,
  day: number,
  delta: number
): { year: number; month: number; day: number } {
  const d = new Date(year, month, day + delta);
  return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
}

export function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function getWeekdayLabel(year: number, month: number, day: number): string {
  return WEEKDAYS[new Date(year, month, day).getDay()];
}

export function isSameDay(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number }
): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}
