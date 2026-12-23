import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Pencil,
  MapPin,
  Clock,
  Check,
  X,
  CalendarCheck2,
  Repeat,
  Bell,
  Video,
  Users,
  Eye,
  Briefcase,
  Globe,
  ExternalLink,
  ChevronDown,
} from 'lucide-react';
import { CategoryIcon } from './CategoryIcon';
import { WheelTimePicker } from './WheelTimePicker';
import { OrbDatePicker } from './OrbDatePicker';
import { OrbSelect } from './OrbSelect';
import { ConfirmDialog } from './ConfirmDialog';
import {
  DEFAULT_TODAY,
  formatDateKey,
  getWeekdayLabel,
  isSameDay,
} from '../lib/dateUtils';
import { createEventId } from '../lib/storage';
import { isMultiDayEvent, type EventWithOrigin } from '../lib/eventSpans';
import {
  CATEGORY_LIST,
  DEFAULT_EVENT_COLOR_ID,
  GOOGLE_EVENT_COLORS,
  RECURRENCE_OPTIONS,
  REMINDER_OPTIONS,
  TIMEZONE_OPTIONS,
  getGoogleColorHex,
  type CalendarEvent,
  type EventCategoryKey,
  type EventTransparency,
  type EventVisibility,
  type GoogleCalendarMeta,
  type GoogleColorId,
  type RecurrenceKey,
  type SourceFilterMode,
} from '../types/calendar';

interface DayEventEditorProps {
  year: number;
  month: number; // 0-indexed
  day: number;
  events: EventWithOrigin[];
  sourceFilter: SourceFilterMode;
  categoryFilters: Record<EventCategoryKey, boolean>;
  isGoogleSignedIn: boolean;
  googleCalendars: GoogleCalendarMeta[];
  isLoadingGoogle?: boolean;
  isModal?: boolean;
  createTrigger?: number;
  onClose?: () => void;
  onStepDay: (delta: number) => void;
  onSaveEvent: (
    startDateKey: string,
    event: CalendarEvent,
    isEdit: boolean,
    previousDateKey?: string
  ) => Promise<void> | void;
  onDeleteEvent: (originDateKey: string, event: CalendarEvent) => Promise<void> | void;
}

export const DayEventEditor: React.FC<DayEventEditorProps> = ({
  year,
  month,
  day,
  events,
  sourceFilter,
  categoryFilters,
  isGoogleSignedIn,
  googleCalendars,
  isLoadingGoogle = false,
  isModal = false,
  createTrigger = 0,
  onClose,
  onStepDay,
  onSaveEvent,
  onDeleteEvent,
}) => {
  const dateKey = formatDateKey(year, month, day);
  const weekday = getWeekdayLabel(year, month, day);
  const isToday = isSameDay({ year, month, day }, DEFAULT_TODAY);
  const browserTz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei';

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [editingOriginDateKey, setEditingOriginDateKey] = useState<string>(dateKey);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Unified event form state (matches full Google Calendar schema for BOTH local & Google)
  const [title, setTitle] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [startDate, setStartDate] = useState(dateKey);
  const [endDate, setEndDate] = useState(dateKey);
  const [time, setTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [timeZone, setTimeZone] = useState(browserTz);
  const [colorId, setColorId] = useState<GoogleColorId>(DEFAULT_EVENT_COLOR_ID);
  const [categoryIcon, setCategoryIcon] = useState<EventCategoryKey>('personal');
  const [calendarId, setCalendarId] = useState<string>('local');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceKey>('none');
  const [reminders, setReminders] = useState<number[]>([10]);
  const [transparency, setTransparency] = useState<EventTransparency>('opaque');
  const [visibility, setVisibility] = useState<EventVisibility>('default');
  const [attendees, setAttendees] = useState<string[]>([]);
  const [attendeeInput, setAttendeeInput] = useState('');
  const [useGoogleMeet, setUseGoogleMeet] = useState(false);

  // Confirmation dialogs (mandatory for mutating/deleting real Google Calendar events)
  const [pendingLocalDeleteId, setPendingLocalDeleteId] = useState<string | null>(null);
  const [pendingGoogleDelete, setPendingGoogleDelete] = useState<EventWithOrigin | null>(null);
  const [pendingGoogleUpdate, setPendingGoogleUpdate] = useState<{
    payload: CalendarEvent;
    startDateKey: string;
    previousDateKey: string;
  } | null>(null);

  const lastHandledTriggerRef = useRef(0);

  useEffect(() => {
    // Only reset form when user actually switches date without an active createTrigger
    if (createTrigger > 0 && createTrigger !== lastHandledTriggerRef.current) {
      return;
    }
    setIsFormOpen(false);
    setEditingEvent(null);
    setPendingLocalDeleteId(null);
    setPendingGoogleDelete(null);
    setPendingGoogleUpdate(null);
  }, [dateKey, createTrigger]);

  const writableGoogleCalendars = googleCalendars.filter(
    (c) => !c.accessRole || c.accessRole === 'owner' || c.accessRole === 'writer'
  );

  const tzList = TIMEZONE_OPTIONS.includes(browserTz)
    ? TIMEZONE_OPTIONS
    : [browserTz, ...TIMEZONE_OPTIONS];

  const startCreate = useCallback(() => {
    setEditingEvent(null);
    setEditingOriginDateKey(dateKey);
    setTitle('');
    setIsAllDay(false);
    setStartDate(dateKey);
    setEndDate(dateKey);
    setTime('10:00');
    setEndTime('11:00');
    setTimeZone(browserTz);
    setColorId(DEFAULT_EVENT_COLOR_ID);
    setCategoryIcon('personal');
    setCalendarId('local');
    setPlace('');
    setNote('');
    setRecurrence('none');
    setReminders([10]);
    setTransparency('opaque');
    setVisibility('default');
    setAttendees([]);
    setAttendeeInput('');
    setUseGoogleMeet(false);
    setAdvancedOpen(false);
    setIsFormOpen(true);
    setPendingLocalDeleteId(null);
  }, [dateKey, browserTz]);

  // Trigger standalone Create form from header "新增行程" button
  useEffect(() => {
    if (createTrigger > 0 && createTrigger !== lastHandledTriggerRef.current) {
      lastHandledTriggerRef.current = createTrigger;
      startCreate();
    }
  }, [createTrigger, startCreate]);

  const startEdit = (item: EventWithOrigin) => {
    const { event: ev, originDateKey } = item;
    setEditingEvent(ev);
    setEditingOriginDateKey(originDateKey);
    setTitle(ev.title);
    setIsAllDay(Boolean(ev.isAllDay));
    setStartDate(originDateKey);
    setEndDate(ev.endDate && ev.endDate >= originDateKey ? ev.endDate : originDateKey);
    setTime(ev.time || '10:00');
    setEndTime(ev.endTime || '11:00');
    setTimeZone(ev.timeZone || browserTz);
    setColorId(ev.colorId || DEFAULT_EVENT_COLOR_ID);
    setCategoryIcon(ev.categoryIcon || 'personal');
    setCalendarId(ev.source === 'google' ? ev.calendarId || 'primary' : 'local');
    setPlace(ev.place || '');
    setNote(ev.note || '');
    setRecurrence(ev.recurrence || 'none');
    setReminders(ev.reminders || [10]);
    setTransparency(ev.transparency || 'opaque');
    setVisibility(ev.visibility || 'default');
    setAttendees(ev.attendees || []);
    setAttendeeInput('');
    setUseGoogleMeet(Boolean(ev.useGoogleMeet));
    setAdvancedOpen(false);
    setIsFormOpen(true);
    setPendingLocalDeleteId(null);
  };

  const cancelForm = () => {
    setIsFormOpen(false);
    setEditingEvent(null);
  };

  const toggleReminder = (minutes: number) => {
    setReminders((prev) =>
      prev.includes(minutes)
        ? prev.filter((m) => m !== minutes)
        : [...prev, minutes].sort((a, b) => a - b)
    );
  };

  const handleAddAttendee = () => {
    const email = attendeeInput.trim();
    if (!email || !email.includes('@')) return;
    if (!attendees.includes(email)) {
      setAttendees((prev) => [...prev, email]);
    }
    setAttendeeInput('');
  };

  const executeSave = async (
    startKey: string,
    payload: CalendarEvent,
    isEdit: boolean,
    previousDateKey?: string
  ) => {
    setIsSaving(true);
    try {
      await onSaveEvent(startKey, payload, isEdit, previousDateKey);
      setIsFormOpen(false);
      setEditingEvent(null);
      setPendingGoogleUpdate(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const safeStart = startDate || dateKey;
    const safeEnd = endDate && endDate >= safeStart ? endDate : safeStart;
    const targetIsGoogle = calendarId !== 'local' && isGoogleSignedIn;
    const payload: CalendarEvent = {
      id: editingEvent ? editingEvent.id : createEventId(),
      googleEventId: editingEvent?.googleEventId,
      hangoutLink: editingEvent?.hangoutLink,
      title: trimmedTitle,
      isAllDay,
      time: isAllDay ? '00:00' : time,
      endTime: isAllDay ? undefined : endTime,
      endDate: safeEnd > safeStart ? safeEnd : undefined,
      timeZone,
      colorId,
      categoryIcon,
      source: targetIsGoogle ? 'google' : 'local',
      calendarId: targetIsGoogle ? calendarId : 'local',
      place: place.trim() || undefined,
      note: note.trim() || undefined,
      recurrence,
      reminders,
      transparency,
      visibility,
      attendees,
      useGoogleMeet,
    };

    // Require explicit user confirmation before mutating an existing Google Calendar event
    if (editingEvent?.source === 'google' && payload.source === 'google') {
      setPendingGoogleUpdate({
        payload,
        startDateKey: safeStart,
        previousDateKey: editingOriginDateKey,
      });
      return;
    }

    await executeSave(
      safeStart,
      payload,
      Boolean(editingEvent),
      editingEvent ? editingOriginDateKey : undefined
    );
  };

  const visibleCount = events.filter(({ event: ev }) => {
    if (sourceFilter === 'local' && ev.source !== 'local') return false;
    if (sourceFilter === 'google' && ev.source !== 'google') return false;
    if (!categoryFilters[ev.categoryIcon]) return false;
    return true;
  }).length;

  return (
    <>
      <div
        className={`flex flex-col h-full bg-orb-surface text-orb-on-surface ${
          isModal ? '' : 'rounded-3xl bg-orb-surface-lowest/75 border border-orb-outline-variant/40'
        } overflow-hidden`}
      >
        {/* Header */}
        <div className="px-4 lg:px-5 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0 border-b border-orb-outline-variant/30">
          <div className="flex items-center gap-2 min-w-0">
            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="返回行事曆"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-orb-surface-low text-orb-on-surface hover:bg-orb-surface-high active:scale-95 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h2 className="font-headline text-xl font-bold text-orb-on-surface tabular-nums truncate">
                  {month + 1}月 {day}日
                </h2>
                <span className="text-xs font-semibold text-orb-on-surface-variant whitespace-nowrap">
                  {weekday}
                  {isToday ? ' · 今天' : ''}
                </span>
              </div>
              <p className="text-xs text-orb-outline tabular-nums">
                {year} 年 · {visibleCount} 項顯示行程
                {events.length > visibleCount ? `（另篩除 ${events.length - visibleCount} 項）` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onStepDay(-1)}
              aria-label="前一天"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orb-surface-low text-orb-on-surface hover:bg-orb-surface-high active:scale-95 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onStepDay(1)}
              aria-label="後一天"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orb-surface-low text-orb-on-surface hover:bg-orb-surface-high active:scale-95 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto orb-scroll px-4 lg:px-5 py-4 flex flex-col gap-3 min-h-0">
          {isFormOpen ? (
            <form
              key={`form-${editingEvent?.id || 'new'}`}
              onSubmit={handleSubmit}
              className="flex flex-col gap-3.5 orb-panel-enter"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-base font-bold text-orb-on-surface">
                  {editingEvent ? '編輯行程' : '新增行程'}
                </h3>
                <button
                  type="button"
                  onClick={cancelForm}
                  aria-label="取消"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orb-surface-low text-orb-on-surface-variant hover:bg-orb-surface-high cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Title */}
              <div className="flex flex-col gap-1">
                <label htmlFor="orb-ev-title" className="text-xs font-semibold text-orb-on-surface-variant">
                  行程標題
                </label>
                <input
                  id="orb-ev-title"
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="輸入行程名稱"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-orb-surface-low text-orb-on-surface placeholder:text-orb-outline text-sm border border-transparent focus:border-orb-primary focus:outline-none transition-colors"
                />
              </div>

              {/* Target Calendar Selector */}
              <div className="flex flex-col gap-1">
                <label htmlFor="orb-ev-cal" className="text-xs font-semibold text-orb-on-surface-variant">
                  儲存位置
                </label>
                <OrbSelect
                  id="orb-ev-cal"
                  value={calendarId}
                  onChange={setCalendarId}
                  disabled={editingEvent?.source === 'google'}
                  ariaLabel="儲存位置"
                  options={[
                    { value: 'local', label: '本機行事曆' },
                    ...(isGoogleSignedIn
                      ? writableGoogleCalendars.map((cal) => ({
                          value: cal.id,
                          label: `Google · ${cal.summary}${cal.primary ? '（主要）' : ''}`,
                          dotColor: cal.backgroundColor,
                        }))
                      : []),
                  ]}
                />
                {!isGoogleSignedIn && (
                  <p className="text-[11px] text-orb-outline">
                    前往設定登入 Google 行事曆即可直接同步至此帳號。
                  </p>
                )}
              </div>

              {/* Start & End Date Pickers (custom OrbCal-themed modal, available for ALL events) */}
              <div className="grid grid-cols-2 gap-2">
                <OrbDatePicker
                  id="orb-ev-startdate"
                  label="開始日期"
                  value={startDate}
                  rangeStart={startDate}
                  rangeEnd={endDate}
                  onChange={(nextStart) => {
                    setStartDate(nextStart);
                    if (nextStart && endDate < nextStart) {
                      setEndDate(nextStart);
                    }
                  }}
                />
                <OrbDatePicker
                  id="orb-ev-enddate"
                  label="結束日期"
                  value={endDate}
                  min={startDate}
                  rangeStart={startDate}
                  rangeEnd={endDate}
                  onChange={(nextEnd) => {
                    setEndDate(nextEnd < startDate ? startDate : nextEnd);
                  }}
                />
              </div>

              {/* All-day toggle */}
              <button
                type="button"
                onClick={() => setIsAllDay((prev) => !prev)}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-orb-surface-low hover:bg-orb-surface-mid flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="text-xs font-semibold text-orb-on-surface">全日活動</span>
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                    isAllDay ? 'bg-orb-primary justify-end' : 'bg-orb-surface-highest justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-orb-surface-lowest shadow-sm transition-transform" />
                </span>
              </button>

              {/* Smoothly collapsible 24h Scroll Wheel Time Pickers */}
              {!isAllDay && (
                <div className="grid grid-cols-2 gap-2 orb-panel-enter">
                  <WheelTimePicker
                    label="開始時間"
                    value={time}
                    onChange={(nextStart) => {
                      setTime(nextStart);
                      if (endDate <= startDate && nextStart >= endTime) {
                        const [h, m] = nextStart.split(':').map(Number);
                        const nh = Math.min(23, h + 1);
                        setEndTime(`${String(nh).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
                      }
                    }}
                  />
                  <WheelTimePicker
                    label="結束時間"
                    value={endTime}
                    onChange={setEndTime}
                  />
                </div>
              )}

              {/* Icon-based Category Selector */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-orb-on-surface-variant">活動分類</span>
                <div className="grid grid-cols-6 gap-1.5">
                  {CATEGORY_LIST.map((cat) => {
                    const active = categoryIcon === cat.key;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setCategoryIcon(cat.key)}
                        title={cat.label}
                        aria-label={cat.label}
                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl text-[10px] font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-orb-primary text-orb-on-primary shadow-sm scale-[1.03]'
                            : 'bg-orb-surface-low text-orb-on-surface-variant hover:bg-orb-surface-mid'
                        }`}
                      >
                        <CategoryIcon category={cat.key} className="w-4 h-4" />
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Official Google Calendar 11-Color Swatch Palette */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-orb-on-surface-variant">
                    行程顏色
                  </span>
                  <span className="text-[11px] text-orb-outline">
                    {GOOGLE_EVENT_COLORS.find((c) => c.id === colorId)?.name}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2 p-2.5 rounded-2xl bg-orb-surface-low">
                  {GOOGLE_EVENT_COLORS.map((c) => {
                    const active = colorId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setColorId(c.id)}
                        title={c.name}
                        aria-label={c.name}
                        className={`w-7 h-7 rounded-full flex items-center justify-center mx-auto transition-transform duration-150 cursor-pointer ${
                          active ? 'scale-115 ring-2 ring-offset-2 ring-offset-orb-surface-low ring-orb-on-surface/50' : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      >
                        {active && <Check className="w-3.5 h-3.5 text-white drop-shadow-sm" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Location & Note */}
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-orb-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    placeholder="地點（選填）"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-orb-surface-low text-orb-on-surface placeholder:text-orb-outline text-xs focus:outline-none focus:ring-1.5 focus:ring-orb-primary"
                  />
                </div>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="說明與備註（選填）"
                  className="w-full px-3 py-2 rounded-xl bg-orb-surface-low text-orb-on-surface placeholder:text-orb-outline text-xs focus:outline-none focus:ring-1.5 focus:ring-orb-primary resize-none"
                />
              </div>

              {/* Collapsible Full Google Calendar Options */}
              <div className="rounded-2xl bg-orb-surface-low overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((o) => !o)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-orb-on-surface hover:bg-orb-surface-mid transition-colors cursor-pointer"
                >
                  <span>進階選項（重複、提醒、邀請、隱私、Meet）</span>
                  <ChevronDown
                    className={`w-4 h-4 text-orb-outline transition-transform duration-250 ${
                      advancedOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    advancedOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-orb-outline-variant/25">
                      {/* Time Zone */}
                      <div className="flex flex-col gap-1">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-orb-on-surface-variant">
                          <Globe className="w-3.5 h-3.5" />
                          <span>時區</span>
                        </label>
                        <OrbSelect
                          value={timeZone}
                          onChange={setTimeZone}
                          variant="lowest"
                          size="sm"
                          ariaLabel="時區"
                          options={tzList.map((tz) => ({ value: tz, label: tz }))}
                        />
                      </div>

                      {/* Recurrence */}
                      <div className="flex flex-col gap-1">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-orb-on-surface-variant">
                          <Repeat className="w-3.5 h-3.5" />
                          <span>重複週期</span>
                        </label>
                        <OrbSelect
                          value={recurrence}
                          onChange={(val) => setRecurrence(val as RecurrenceKey)}
                          variant="lowest"
                          size="sm"
                          ariaLabel="重複週期"
                          options={RECURRENCE_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: opt.label,
                          }))}
                        />
                      </div>

                      {/* Reminders */}
                      <div className="flex flex-col gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-orb-on-surface-variant">
                          <Bell className="w-3.5 h-3.5" />
                          <span>通知提醒（可複選）</span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {REMINDER_OPTIONS.map((opt) => {
                            const active = reminders.includes(opt.minutes);
                            return (
                              <button
                                key={opt.minutes}
                                type="button"
                                onClick={() => toggleReminder(opt.minutes)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-orb-primary text-orb-on-primary'
                                    : 'bg-orb-surface-lowest text-orb-on-surface-variant hover:bg-orb-surface-mid'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Availability & Visibility */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orb-on-surface-variant">
                            <Briefcase className="w-3.5 h-3.5" />
                            <span>顯示狀態</span>
                          </span>
                          <OrbSelect
                            value={transparency}
                            onChange={(val) => setTransparency(val as EventTransparency)}
                            variant="lowest"
                            size="sm"
                            ariaLabel="顯示狀態"
                            options={[
                              { value: 'opaque', label: '忙碌' },
                              { value: 'transparent', label: '有空' },
                            ]}
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orb-on-surface-variant">
                            <Eye className="w-3.5 h-3.5" />
                            <span>可見性</span>
                          </span>
                          <OrbSelect
                            value={visibility}
                            onChange={(val) => setVisibility(val as EventVisibility)}
                            variant="lowest"
                            size="sm"
                            ariaLabel="可見性"
                            options={[
                              { value: 'default', label: '預設' },
                              { value: 'public', label: '公開' },
                              { value: 'private', label: '私人' },
                            ]}
                          />
                        </div>
                      </div>

                      {/* Google Meet Toggle */}
                      <button
                        type="button"
                        onClick={() => setUseGoogleMeet((v) => !v)}
                        className="w-full px-3 py-2 rounded-xl bg-orb-surface-lowest flex items-center justify-between cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orb-on-surface">
                          <Video className="w-3.5 h-3.5 text-orb-primary" />
                          <span>新增 Google Meet 視訊會議</span>
                        </span>
                        <span
                          className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                            useGoogleMeet ? 'bg-orb-primary justify-end' : 'bg-orb-surface-highest justify-start'
                          }`}
                        >
                          <span className="w-4 h-4 rounded-full bg-orb-surface-lowest shadow-sm" />
                        </span>
                      </button>

                      {/* Attendees */}
                      <div className="flex flex-col gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-orb-on-surface-variant">
                          <Users className="w-3.5 h-3.5" />
                          <span>邀請對象（Email）</span>
                        </span>
                        <div className="flex gap-1.5">
                          <input
                            type="email"
                            value={attendeeInput}
                            onChange={(e) => setAttendeeInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddAttendee();
                              }
                            }}
                            placeholder="name@example.com"
                            className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-orb-surface-lowest text-orb-on-surface text-xs placeholder:text-orb-outline focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddAttendee}
                            className="px-3 py-1.5 rounded-xl bg-orb-primary text-orb-on-primary text-xs font-semibold shrink-0 cursor-pointer"
                          >
                            加入
                          </button>
                        </div>
                        {attendees.length > 0 && (
                          <div className="flex flex-col gap-1">
                            {attendees.map((email) => (
                              <div
                                key={email}
                                className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-orb-surface-lowest text-xs"
                              >
                                <span className="truncate text-orb-on-surface">{email}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAttendees((prev) => prev.filter((item) => item !== email))
                                  }
                                  aria-label={`移除 ${email}`}
                                  className="text-orb-outline hover:text-orb-error cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Submit / Cancel */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={cancelForm}
                  disabled={isSaving}
                  className="flex-1 py-2.5 px-4 rounded-full bg-orb-surface-mid text-orb-on-surface text-xs font-semibold hover:bg-orb-surface-high transition-colors cursor-pointer disabled:opacity-60"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-full bg-orb-primary text-orb-on-primary text-xs font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSaving ? '儲存中…' : editingEvent ? '儲存變更' : '新增行程'}</span>
                </button>
              </div>
            </form>
          ) : isLoadingGoogle && events.length === 0 ? (
            <div className="flex flex-col gap-2.5 animate-pulse">
              {[0, 1].map((i) => (
                <div key={i} className="h-20 rounded-2xl bg-orb-surface-low" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div
              key={`empty-${dateKey}`}
              className="flex-1 flex flex-col items-center justify-center py-12 text-center gap-3 orb-panel-enter"
            >
              <div className="w-12 h-12 rounded-2xl bg-orb-surface-low flex items-center justify-center text-orb-outline">
                <CalendarCheck2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-orb-on-surface">本日尚無行程</p>
                <p className="text-xs text-orb-outline mt-0.5">點擊下方按鈕快速建立新的日程安排</p>
              </div>
            </div>
          ) : (
            <div key={`list-${dateKey}`} className="flex flex-col gap-2.5 orb-panel-enter">
              {events.map((item) => {
                const { event: ev, originDateKey } = item;
                const hiddenBySource =
                  (sourceFilter === 'local' && ev.source !== 'local') ||
                  (sourceFilter === 'google' && ev.source !== 'google');
                const hiddenByCat = !categoryFilters[ev.categoryIcon];
                const isHidden = hiddenBySource || hiddenByCat;
                const isConfirmingLocal = pendingLocalDeleteId === ev.id;
                const colorHex = getGoogleColorHex(ev.colorId);
                const multiDay = isMultiDayEvent(originDateKey, ev);
                const rangeLabel = multiDay
                  ? `${originDateKey.slice(5).replace('-', '/')}–${ev.endDate!.slice(5).replace('-', '/')}`
                  : null;

                return (
                  <div
                    key={`${originDateKey}-${ev.id}`}
                    className={`rounded-2xl bg-orb-surface-low p-3.5 flex items-start gap-3 transition-all duration-200 ${
                      isHidden ? 'opacity-50' : 'opacity-100'
                    }`}
                  >
                    <span
                      className="w-1.5 self-stretch rounded-full shrink-0 mt-0.5"
                      style={{ backgroundColor: colorHex }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <CategoryIcon
                            category={ev.categoryIcon}
                            className="w-3.5 h-3.5 shrink-0 text-orb-on-surface-variant"
                          />
                          <h3 className="text-sm font-semibold text-orb-on-surface leading-snug truncate">
                            {ev.title}
                          </h3>
                        </span>
                        <span
                          className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                            ev.source === 'google'
                              ? 'text-orb-secondary'
                              : 'text-orb-on-surface-variant'
                          }`}
                        >
                          {ev.source === 'google' ? 'Google' : '本機'}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-orb-on-surface-variant">
                        <span className="inline-flex items-center gap-1 font-mono text-orb-primary tabular-nums">
                          <Clock className="w-3 h-3" />
                          {rangeLabel ? `${rangeLabel} · ` : ''}
                          {ev.isAllDay
                            ? '全日'
                            : ev.endTime
                            ? `${ev.time}–${ev.endTime}`
                            : ev.time}
                        </span>
                        {ev.place && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            {ev.place}
                          </span>
                        )}
                        {ev.recurrence && ev.recurrence !== 'none' && (
                          <span className="inline-flex items-center gap-1">
                            <Repeat className="w-3 h-3" />
                            {RECURRENCE_OPTIONS.find((r) => r.value === ev.recurrence)?.label}
                          </span>
                        )}
                      </div>

                      {ev.note && (
                        <p className="mt-1.5 text-xs text-orb-outline leading-relaxed">
                          {ev.note}
                        </p>
                      )}

                      {ev.hangoutLink && (
                        <a
                          href={ev.hangoutLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-orb-primary hover:underline"
                        >
                          <Video className="w-3 h-3" />
                          <span>加入 Google Meet</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}

                      {isHidden && (
                        <p className="mt-1.5 text-[11px] text-orb-outline">
                          目前已於首頁篩選中隱藏
                        </p>
                      )}

                      <div className="mt-2.5 flex items-center justify-end gap-1.5">
                        {isConfirmingLocal ? (
                          <div className="flex items-center gap-1.5 orb-panel-enter">
                            <span className="text-[11px] text-orb-error font-semibold mr-1">
                              確定刪除？
                            </span>
                            <button
                              type="button"
                              onClick={() => setPendingLocalDeleteId(null)}
                              className="px-2.5 py-1 rounded-full bg-orb-surface-mid text-orb-on-surface text-[11px] font-semibold cursor-pointer"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteEvent(originDateKey, ev);
                                setPendingLocalDeleteId(null);
                              }}
                              className="px-2.5 py-1 rounded-full bg-orb-error-container text-orb-on-error-container text-[11px] font-semibold cursor-pointer"
                            >
                              刪除
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orb-surface-mid text-orb-on-surface text-[11px] font-semibold hover:bg-orb-surface-high transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>編輯</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (ev.source === 'google') {
                                  setPendingGoogleDelete(item);
                                } else {
                                  setPendingLocalDeleteId(ev.id);
                                }
                              }}
                              aria-label={`刪除 ${ev.title}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orb-surface-mid text-orb-on-surface-variant text-[11px] font-semibold hover:bg-orb-error-container hover:text-orb-on-error-container transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>刪除</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Primary Action */}
        {!isFormOpen && (
          <div className="px-4 lg:px-5 py-3.5 shrink-0 border-t border-orb-outline-variant/30 bg-orb-surface-90">
            <button
              type="button"
              onClick={startCreate}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-orb-primary text-orb-on-primary text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>新增行程至 {month + 1}/{day}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mandatory Confirmation Dialog for updating a real Google Calendar event */}
      <ConfirmDialog
        open={Boolean(pendingGoogleUpdate)}
        title="確定更新 Google 行事曆行程？"
        description={`即將把「${pendingGoogleUpdate?.payload.title || ''}」的變更同步寫入你的 Google 帳號行事曆。`}
        confirmLabel="確認更新"
        onConfirm={() => {
          if (pendingGoogleUpdate) {
            void executeSave(
              pendingGoogleUpdate.startDateKey,
              pendingGoogleUpdate.payload,
              true,
              pendingGoogleUpdate.previousDateKey
            );
          }
        }}
        onCancel={() => setPendingGoogleUpdate(null)}
      />

      {/* Mandatory Confirmation Dialog for deleting a real Google Calendar event */}
      <ConfirmDialog
        open={Boolean(pendingGoogleDelete)}
        title="確定刪除 Google 行事曆行程？"
        description={`即將從你的 Google 帳號永久刪除「${pendingGoogleDelete?.event.title || ''}」，此操作無法復原。`}
        confirmLabel="確認刪除"
        destructive
        onConfirm={() => {
          if (pendingGoogleDelete) {
            void onDeleteEvent(pendingGoogleDelete.originDateKey, pendingGoogleDelete.event);
            setPendingGoogleDelete(null);
          }
        }}
        onCancel={() => setPendingGoogleDelete(null)}
      />
    </>
  );
};
