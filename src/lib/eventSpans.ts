import { formatDateKey, getDaysInMonth, getFirstWeekday, seededRand } from './dateUtils';
import type { CalendarEvent, EventsByDateKey } from '../types/calendar';

export interface EventWithOrigin {
  event: CalendarEvent;
  originDateKey: string;
}

export interface MultiDayCurveSegment {
  key: string;
  event: CalendarEvent;
  originDateKey: string;
  row: number;
  startCol: number;
  endCol: number;
  continuesLeft: boolean;
  continuesRight: boolean;
  /** Deterministic vertical lane offset inside the dot-field band (0..1) */
  laneY: number;
  /** Deterministic wobble seed for organic hand-drawn SVG curve */
  seed: number;
}

export function hashEventId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 10000);
}

export function isMultiDayEvent(originDateKey: string, ev: CalendarEvent): boolean {
  return Boolean(ev.endDate && ev.endDate > originDateKey);
}

function sortWithOrigin(list: EventWithOrigin[]): EventWithOrigin[] {
  return [...list].sort((a, b) => {
    if (a.event.isAllDay && !b.event.isAllDay) return -1;
    if (!a.event.isAllDay && b.event.isAllDay) return 1;
    return a.event.time.localeCompare(b.event.time);
  });
}

/**
 * Return every event covering `targetDateKey`, including multi-day events whose
 * start date is earlier and `endDate >= targetDateKey`. Each item carries its true
 * storage `originDateKey` so edits/deletes always mutate the single source record.
 */
export function getEventsCoveringDate(
  events: EventsByDateKey,
  targetDateKey: string
): EventWithOrigin[] {
  const result: EventWithOrigin[] = [];
  Object.entries(events).forEach(([originKey, list]) => {
    list.forEach((ev) => {
      if (originKey === targetDateKey) {
        result.push({ event: ev, originDateKey: originKey });
      } else if (ev.endDate && originKey < targetDateKey && ev.endDate >= targetDateKey) {
        result.push({ event: ev, originDateKey: originKey });
      }
    });
  });
  return sortWithOrigin(result);
}

/**
 * Return single-day events strictly belonging to `targetDateKey` (excludes multi-day
 * spans so they render cleanly as hand-drawn curves rather than duplicate loose dots).
 */
export function getSingleDayEvents(
  events: EventsByDateKey,
  targetDateKey: string
): CalendarEvent[] {
  const list = events[targetDateKey] || [];
  return list.filter((ev) => !isMultiDayEvent(targetDateKey, ev));
}

/**
 * Slice all multi-day events overlapping `(year, month)` into per-week-row curve segments.
 * Only spans strictly >= 2 days are emitted.
 */
export function getMonthMultiDaySegments(
  events: EventsByDateKey,
  year: number,
  month: number,
  predicate?: (ev: CalendarEvent) => boolean
): MultiDayCurveSegment[] {
  const daysInMonth = getDaysInMonth(year, month);
  const firstWeekday = getFirstWeekday(year, month);
  const monthStartKey = formatDateKey(year, month, 1);
  const monthEndKey = formatDateKey(year, month, daysInMonth);

  const segments: MultiDayCurveSegment[] = [];

  Object.entries(events).forEach(([originKey, list]) => {
    list.forEach((ev) => {
      if (!isMultiDayEvent(originKey, ev) || !ev.endDate) return;
      if (predicate && !predicate(ev)) return;
      if (ev.endDate < monthStartKey || originKey > monthEndKey) return;

      const clampedStartKey = originKey < monthStartKey ? monthStartKey : originKey;
      const clampedEndKey = ev.endDate > monthEndKey ? monthEndKey : ev.endDate;

      const startDay = Number(clampedStartKey.split('-')[2]);
      const endDay = Number(clampedEndKey.split('-')[2]);

      const startSlot = firstWeekday + (startDay - 1);
      const endSlot = firstWeekday + (endDay - 1);
      const startRow = Math.floor(startSlot / 7);
      const endRow = Math.floor(endSlot / 7);

      const seed = hashEventId(ev.id);
      const laneY = 0.24 + seededRand(seed + 11) * 0.52;

      for (let row = startRow; row <= endRow; row++) {
        const rowFirstSlot = row * 7;
        const rowLastSlot = row * 7 + 6;
        const segStartSlot = Math.max(startSlot, rowFirstSlot);
        const segEndSlot = Math.min(endSlot, rowLastSlot);
        const startCol = segStartSlot - rowFirstSlot;
        const endCol = segEndSlot - rowFirstSlot;

        const continuesLeft =
          (row === startRow && originKey < monthStartKey) || row > startRow;
        const continuesRight =
          (row === endRow && ev.endDate > monthEndKey) || row < endRow;

        segments.push({
          key: `${ev.id}-r${row}`,
          event: ev,
          originDateKey: originKey,
          row,
          startCol,
          endCol,
          continuesLeft,
          continuesRight,
          laneY,
          seed: seed + row * 97,
        });
      }
    });
  });

  return segments;
}

/**
 * Generate a playful, smooth, hand-drawn irregular quadratic/cubic SVG path inside
 * a 0..1000 × 0..1000 virtual coordinate box matching the month grid geometry.
 * Curves are strictly clamped within each cell's dot-field vertical zone (top ~36%..86%)
 * so they never collide with the day number at the top of each cell.
 */
export function buildHandDrawnSegmentPath(
  seg: MultiDayCurveSegment,
  rowCount: number
): string {
  const colW = 1000 / 7;
  const rowH = 1000 / rowCount;

  // Dot-field vertical band inside each cell: roughly 42%..86% of the cell height
  const dotTop = seg.row * rowH + rowH * 0.44;
  const dotBottom = seg.row * rowH + rowH * 0.84;
  const dotSpan = dotBottom - dotTop;

  const baseXStart = seg.continuesLeft
    ? seg.startCol * colW + colW * 0.06
    : seg.startCol * colW + colW * (0.28 + seededRand(seg.seed + 3) * 0.28);
  const baseXEnd = seg.continuesRight
    ? (seg.endCol + 1) * colW - colW * 0.06
    : seg.endCol * colW + colW * (0.44 + seededRand(seg.seed + 7) * 0.28);

  const steps = Math.max(2, (seg.endCol - seg.startCol + 1) * 2);
  const points: { x: number; y: number }[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = baseXStart + (baseXEnd - baseXStart) * t;
    // Gentle organic hand-drawn wave + micro jitter strictly inside the dot band
    const wave =
      Math.sin(t * Math.PI * (1.35 + seededRand(seg.seed + 19) * 1.4) + seg.seed * 0.1) *
      0.16;
    const jitter = (seededRand(seg.seed + i * 31 + 5) - 0.5) * 0.24;
    const normY = Math.max(0.08, Math.min(0.92, seg.laneY + wave + jitter));
    points.push({ x, y: dotTop + normY * dotSpan });
  }

  if (points.length < 2) return '';

  // Smooth Catmull-Rom / midpoint quadratic Bezier chaining for a fluid marker stroke
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const xc = (points[i].x + points[i + 1].x) * 0.5;
    const yc = (points[i].y + points[i + 1].y) * 0.5;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}, ${xc.toFixed(1)} ${yc.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` T ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}
