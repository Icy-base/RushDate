export type EventSource = 'google' | 'local';
export type SourceFilterMode = 'all' | 'local' | 'google';
export type ThemeMode = 'light' | 'dark';
export type SensitivityMode = 'high' | 'medium' | 'low';
export type OrbPosition = 'left' | 'center' | 'right';

export type GoogleColorId =
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | '11';

export type EventCategoryKey =
  | 'personal'
  | 'work'
  | 'social'
  | 'travel'
  | 'health'
  | 'study';

export type RecurrenceKey =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'yearly';

export type EventTransparency = 'opaque' | 'transparent';
export type EventVisibility = 'default' | 'public' | 'private';

export interface GoogleEventColor {
  id: GoogleColorId;
  name: string;
  hex: string;
}

// Official Google Calendar Event Colors (colorId 1..11)
export const GOOGLE_EVENT_COLORS: GoogleEventColor[] = [
  { id: '1', name: '薰衣草紫', hex: '#7986CB' },
  { id: '2', name: '鼠尾草綠', hex: '#33B679' },
  { id: '3', name: '葡萄紫', hex: '#8E24AA' },
  { id: '4', name: '紅鶴粉', hex: '#E67C73' },
  { id: '5', name: '香蕉黃', hex: '#F6BF26' },
  { id: '6', name: '橘子橙', hex: '#F4511E' },
  { id: '7', name: '孔雀藍', hex: '#039BE5' },
  { id: '8', name: '石墨灰', hex: '#616161' },
  { id: '9', name: '藍莓藍', hex: '#3F51B5' },
  { id: '10', name: '羅勒綠', hex: '#0B8043' },
  { id: '11', name: '番茄紅', hex: '#D50000' },
];

export const DEFAULT_EVENT_COLOR_ID: GoogleColorId = '7';

export function getGoogleColorHex(colorId?: string): string {
  const found = GOOGLE_EVENT_COLORS.find((c) => c.id === colorId);
  return found ? found.hex : '#039BE5';
}

export const CATEGORY_LIST: { key: EventCategoryKey; label: string }[] = [
  { key: 'personal', label: '生活' },
  { key: 'work', label: '工作' },
  { key: 'social', label: '社交' },
  { key: 'travel', label: '旅遊' },
  { key: 'health', label: '健康' },
  { key: 'study', label: '學習' },
];

export const RECURRENCE_OPTIONS: { value: RecurrenceKey; label: string; rrule?: string }[] = [
  { value: 'none', label: '不重複' },
  { value: 'daily', label: '每天', rrule: 'RRULE:FREQ=DAILY' },
  {
    value: 'weekdays',
    label: '每個工作日（週一至週五）',
    rrule: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  },
  { value: 'weekly', label: '每週', rrule: 'RRULE:FREQ=WEEKLY' },
  { value: 'monthly', label: '每月', rrule: 'RRULE:FREQ=MONTHLY' },
  { value: 'yearly', label: '每年', rrule: 'RRULE:FREQ=YEARLY' },
];

export const REMINDER_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 0, label: '活動開始時' },
  { minutes: 5, label: '5 分鐘前' },
  { minutes: 10, label: '10 分鐘前' },
  { minutes: 15, label: '15 分鐘前' },
  { minutes: 30, label: '30 分鐘前' },
  { minutes: 60, label: '1 小時前' },
  { minutes: 1440, label: '1 天前' },
];

export const TIMEZONE_OPTIONS: string[] = [
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Hong_Kong',
  'Asia/Singapore',
  'Asia/Seoul',
  'UTC',
  'America/Los_Angeles',
  'America/New_York',
  'Europe/London',
  'Europe/Berlin',
];

export interface CalendarEvent {
  id: string;
  time: string; // HH:mm
  endTime?: string; // HH:mm
  endDate?: string; // YYYY-MM-DD (inclusive for display)
  isAllDay?: boolean;
  timeZone?: string;
  title: string;
  source: EventSource;
  colorId: GoogleColorId;
  categoryIcon: EventCategoryKey;
  place?: string;
  note?: string;
  recurrence?: RecurrenceKey;
  reminders?: number[];
  transparency?: EventTransparency;
  visibility?: EventVisibility;
  attendees?: string[];
  useGoogleMeet?: boolean;
  hangoutLink?: string;
  calendarId?: string;
  googleEventId?: string;
}

export type EventsByDateKey = Record<string, CalendarEvent[]>;

export interface GoogleCalendarMeta {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface CalendarSettings {
  sourceFilter: SourceFilterMode;
  categoryFilters: Record<EventCategoryKey, boolean>;
  googleSyncEnabled: boolean;
  selectedGoogleCalendarIds: string[];
  themeMode: ThemeMode;
  sensitivity: SensitivityMode;
  orbPosition: OrbPosition;
  paletteIndex: number; // -1 = default OrbCal, 0..N-1 = preset, >=100 = custom generated
  customPalette: [string, string, string, string, string] | null;
}

export interface OrbPlasmaPalette {
  rgb1: [number, number, number];
  rgb2: [number, number, number];
  rgb3: [number, number, number];
  rgbIce: [number, number, number];
  hueStart: number;
  hueSpan: number;
}

export interface PalettePreset {
  id: string;
  name: string;
  zhName: string;
  colors: [string, string, string, string, string]; // [surface, primary, secondary, tertiary, onSurface]
}
