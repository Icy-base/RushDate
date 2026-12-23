import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  DEFAULT_TODAY,
  WEEKDAY_SHORT,
  formatDateKey,
  getDaysInMonth,
  getFirstWeekday,
  getWeekdayLabel,
  parseDateKey,
  shiftMonth,
} from '../lib/dateUtils';

interface OrbDatePickerProps {
  id?: string;
  label: string;
  value: string; // YYYY-MM-DD
  min?: string; // YYYY-MM-DD
  rangeStart?: string; // YYYY-MM-DD (for soft multi-day range highlight)
  rangeEnd?: string; // YYYY-MM-DD
  onChange: (nextDateKey: string) => void;
}

const MONTH_LABELS = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
] as const;

interface CalendarCell {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  inCurrentMonth: boolean;
}

function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const firstWeekday = getFirstWeekday(year, month);
  const daysInCurrent = getDaysInMonth(year, month);
  const prev = shiftMonth(year, month, -1);
  const daysInPrev = getDaysInMonth(prev.year, prev.month);
  const next = shiftMonth(year, month, 1);

  const cells: CalendarCell[] = [];

  for (let i = firstWeekday - 1; i >= 0; i -= 1) {
    const day = daysInPrev - i;
    cells.push({
      dateKey: formatDateKey(prev.year, prev.month, day),
      year: prev.year,
      month: prev.month,
      day,
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInCurrent; day += 1) {
    cells.push({
      dateKey: formatDateKey(year, month, day),
      year,
      month,
      day,
      inCurrentMonth: true,
    });
  }

  const totalSlots = cells.length <= 35 ? 35 : 42;
  const trailingCount = totalSlots - cells.length;
  for (let day = 1; day <= trailingCount; day += 1) {
    cells.push({
      dateKey: formatDateKey(next.year, next.month, day),
      year: next.year,
      month: next.month,
      day,
      inCurrentMonth: false,
    });
  }

  return cells;
}

function formatDisplayDate(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!Number.isFinite(parsed.year) || !Number.isFinite(parsed.month) || !Number.isFinite(parsed.day)) {
    return dateKey;
  }
  const m = String(parsed.month + 1).padStart(2, '0');
  const d = String(parsed.day).padStart(2, '0');
  return `${parsed.year}/${m}/${d}`;
}

export const OrbDatePicker: React.FC<OrbDatePickerProps> = ({
  id,
  label,
  value,
  min,
  rangeStart,
  rangeEnd,
  onChange,
}) => {
  const todayKey = formatDateKey(DEFAULT_TODAY.year, DEFAULT_TODAY.month, DEFAULT_TODAY.day);
  const parsedValue = useMemo(() => {
    const p = parseDateKey(value || todayKey);
    if (!Number.isFinite(p.year) || !Number.isFinite(p.month) || !Number.isFinite(p.day)) {
      return DEFAULT_TODAY;
    }
    return p;
  }, [value, todayKey]);

  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pickerMode, setPickerMode] = useState<'days' | 'months'>('days');
  const [viewYear, setViewYear] = useState(parsedValue.year);
  const [viewMonth, setViewMonth] = useState(parsedValue.month);

  // Sync transition mount/unmount with smooth ease-out curve
  useEffect(() => {
    if (open) {
      setViewYear(parsedValue.year);
      setViewMonth(parsedValue.month);
      setPickerMode('days');
      setRendered(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => setRendered(false), 220);
    return () => window.clearTimeout(timer);
  }, [open, parsedValue.year, parsedValue.month]);

  // Intercept Escape before parent editor/drawer handles it
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth]);

  const displayWeekday = useMemo(() => {
    if (!Number.isFinite(parsedValue.year)) return '';
    return getWeekdayLabel(parsedValue.year, parsedValue.month, parsedValue.day).replace('週', '');
  }, [parsedValue]);

  const isTodayDisabled = Boolean(min && todayKey < min);

  const handleSelectDate = (dateKey: string) => {
    if (min && dateKey < min) return;
    onChange(dateKey);
    setOpen(false);
  };

  const handleShiftMonth = (delta: number) => {
    const next = shiftMonth(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const handleJumpToday = () => {
    if (isTodayDisabled) return;
    setViewYear(DEFAULT_TODAY.year);
    setViewMonth(DEFAULT_TODAY.month);
    onChange(todayKey);
    setOpen(false);
  };

  const effectiveRangeStart = rangeStart && rangeEnd && rangeEnd >= rangeStart ? rangeStart : value;
  const effectiveRangeEnd = rangeStart && rangeEnd && rangeEnd >= rangeStart ? rangeEnd : value;
  const hasMultiDayRange = effectiveRangeStart !== effectiveRangeEnd;

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className="text-xs font-semibold text-orb-on-surface-variant"
      >
        {label}
      </label>

      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`w-full px-3 py-2 rounded-xl bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface flex items-center justify-between gap-1.5 transition-all cursor-pointer focus:outline-none focus:ring-1.5 focus:ring-orb-primary ${
          open ? 'ring-1.5 ring-orb-primary bg-orb-surface-mid' : ''
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <Calendar className="w-3.5 h-3.5 text-orb-primary shrink-0" />
          <span className="font-mono text-xs font-semibold tabular-nums truncate">
            {formatDisplayDate(value)}
          </span>
        </span>
        <span className="text-[10px] font-semibold text-orb-outline shrink-0">
          {displayWeekday}
        </span>
      </button>

      {rendered &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            {/* Soft themed backdrop */}
            <div
              aria-hidden="true"
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/32 backdrop-blur-[2px] transition-opacity duration-200"
              style={{ opacity: visible ? 1 : 0 }}
            />

            {/* OrbCal-styled Date Picker Dialog */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`選擇${label}`}
              className="relative z-10 w-full max-w-[320px] rounded-3xl bg-orb-surface-lowest text-orb-on-surface p-4 shadow-2xl border border-orb-outline-variant/40 flex flex-col gap-3"
              style={{
                opacity: visible ? 1 : 0,
                transform: visible
                  ? 'scale(1) translate3d(0, 0, 0)'
                  : 'scale(0.93) translate3d(0, 10px, 0)',
                transition:
                  'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out',
              }}
            >
              {/* Dialog top bar */}
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold text-orb-primary tracking-wide">
                  {label}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="關閉日期選擇視窗"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-orb-outline hover:text-orb-on-surface hover:bg-orb-surface-mid transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Month/Year navigation header */}
              <div className="flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={() => setPickerMode((m) => (m === 'days' ? 'months' : 'days'))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface font-headline text-sm font-bold tabular-nums transition-colors cursor-pointer"
                >
                  <span>
                    {viewYear} 年 {viewMonth + 1} 月
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-orb-outline transition-transform duration-200 ${
                      pickerMode === 'months' ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      pickerMode === 'months'
                        ? setViewYear((y) => Math.max(1970, y - 1))
                        : handleShiftMonth(-1)
                    }
                    aria-label={pickerMode === 'months' ? '上一年' : '上個月'}
                    className="w-8 h-8 rounded-full bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      pickerMode === 'months'
                        ? setViewYear((y) => Math.min(2100, y + 1))
                        : handleShiftMonth(1)
                    }
                    aria-label={pickerMode === 'months' ? '下一年' : '下個月'}
                    className="w-8 h-8 rounded-full bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {pickerMode === 'months' ? (
                <div className="grid grid-cols-3 gap-2 py-2">
                  {MONTH_LABELS.map((mLabel, idx) => {
                    const isCurrentView = idx === viewMonth;
                    const isThisTodayMonth =
                      viewYear === DEFAULT_TODAY.year && idx === DEFAULT_TODAY.month;
                    return (
                      <button
                        key={mLabel}
                        type="button"
                        onClick={() => {
                          setViewMonth(idx);
                          setPickerMode('days');
                        }}
                        className={`h-11 rounded-2xl text-xs font-semibold tabular-nums transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          isCurrentView
                            ? 'bg-orb-primary text-orb-on-primary shadow-sm'
                            : 'bg-orb-surface-low text-orb-on-surface hover:bg-orb-surface-mid'
                        }`}
                      >
                        <span>{mLabel}</span>
                        {isThisTodayMonth && !isCurrentView && (
                          <span className="w-1.5 h-1.5 rounded-full bg-orb-primary" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {/* Weekday header */}
                  <div className="grid grid-cols-7 gap-0.5 text-center">
                    {WEEKDAY_SHORT.map((wd) => (
                      <span
                        key={wd}
                        className="text-[11px] font-semibold text-orb-outline py-1 select-none"
                      >
                        {wd}
                      </span>
                    ))}
                  </div>

                  {/* Day grid */}
                  <div className="grid grid-cols-7 gap-y-1">
                    {cells.map((cell) => {
                      const isDisabled = Boolean(min && cell.dateKey < min);
                      const isSelected = cell.dateKey === value;
                      const isToday = cell.dateKey === todayKey;
                      const isRangeStart =
                        hasMultiDayRange && cell.dateKey === effectiveRangeStart;
                      const isRangeEnd =
                        hasMultiDayRange && cell.dateKey === effectiveRangeEnd;
                      const isInRange =
                        hasMultiDayRange &&
                        cell.dateKey > effectiveRangeStart &&
                        cell.dateKey < effectiveRangeEnd;

                      let bandClasses = '';
                      if (isInRange) {
                        bandClasses = 'bg-orb-primary/14 rounded-none';
                      } else if (isRangeStart) {
                        bandClasses = 'bg-gradient-to-r from-transparent via-orb-primary/14 to-orb-primary/14 rounded-l-full';
                      } else if (isRangeEnd) {
                        bandClasses = 'bg-gradient-to-l from-transparent via-orb-primary/14 to-orb-primary/14 rounded-r-full';
                      }

                      return (
                        <div
                          key={cell.dateKey}
                          className={`flex items-center justify-center py-0.5 ${bandClasses}`}
                        >
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleSelectDate(cell.dateKey)}
                            aria-label={`${cell.year} 年 ${cell.month + 1} 月 ${cell.day} 日`}
                            aria-pressed={isSelected}
                            className={`relative w-9 h-9 rounded-full flex items-center justify-center font-mono text-xs tabular-nums transition-all duration-150 ${
                              isDisabled
                                ? 'text-orb-outline/30 cursor-not-allowed'
                                : isSelected
                                ? 'bg-orb-primary text-orb-on-primary font-bold shadow-sm scale-105 cursor-pointer'
                                : isRangeStart || isRangeEnd
                                ? 'bg-orb-primary/28 text-orb-on-surface font-bold hover:bg-orb-primary/40 cursor-pointer'
                                : cell.inCurrentMonth
                                ? 'text-orb-on-surface font-medium hover:bg-orb-surface-mid cursor-pointer'
                                : 'text-orb-outline/50 font-normal hover:bg-orb-surface-low hover:text-orb-on-surface-variant cursor-pointer'
                            } ${
                              isToday && !isSelected && !isDisabled
                                ? 'ring-1 ring-orb-primary/60'
                                : ''
                            }`}
                          >
                            <span>{cell.day}</span>
                            {isToday && (
                              <span
                                aria-hidden="true"
                                className={`w-1 h-1 rounded-full absolute bottom-1 ${
                                  isSelected ? 'bg-orb-on-primary' : 'bg-orb-primary'
                                }`}
                              />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Footer actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-orb-outline-variant/25">
                <button
                  type="button"
                  disabled={isTodayDisabled}
                  onClick={handleJumpToday}
                  className="px-3.5 py-1.5 rounded-full bg-orb-surface-low hover:bg-orb-surface-mid text-orb-primary text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  回到今天
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-3.5 py-1.5 rounded-full bg-orb-surface-mid hover:bg-orb-surface-high text-orb-on-surface text-xs font-semibold transition-colors cursor-pointer"
                >
                  取消
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
