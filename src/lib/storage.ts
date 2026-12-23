import { SEED_EVENTS } from '../data/seedEvents';
import {
  DEFAULT_EVENT_COLOR_ID,
  type CalendarEvent,
  type CalendarSettings,
  type EventCategoryKey,
  type EventsByDateKey,
  type GoogleColorId,
} from '../types/calendar';

const EVENTS_KEY = 'orbcal_events_v3';
const LEGACY_EVENTS_KEY = 'orbcal_events_v2';
const SETTINGS_KEY = 'orbcal_settings_v3';

export const DEFAULT_CATEGORY_FILTERS: Record<EventCategoryKey, boolean> = {
  personal: true,
  work: true,
  social: true,
  travel: true,
  health: true,
  study: true,
};

export const DEFAULT_SETTINGS: CalendarSettings = {
  sourceFilter: 'all',
  categoryFilters: { ...DEFAULT_CATEGORY_FILTERS },
  googleSyncEnabled: true,
  selectedGoogleCalendarIds: ['primary'],
  themeMode: 'light',
  sensitivity: 'medium',
  orbPosition: 'center',
  paletteIndex: -1,
  customPalette: null,
};

function sortEvents(list: CalendarEvent[]): CalendarEvent[] {
  return [...list].sort((a, b) => {
    if (a.isAllDay && !b.isAllDay) return -1;
    if (!a.isAllDay && b.isAllDay) return 1;
    return a.time.localeCompare(b.time);
  });
}

function normalizeLegacyEvent(raw: Record<string, unknown>): CalendarEvent {
  const legacyColor = String(raw.color || '');
  let colorId: GoogleColorId =
    (raw.colorId as GoogleColorId) || DEFAULT_EVENT_COLOR_ID;
  let categoryIcon: EventCategoryKey =
    (raw.categoryIcon as EventCategoryKey) || 'personal';

  if (!raw.colorId) {
    if (legacyColor === 'primary') {
      colorId = '10';
      categoryIcon = 'personal';
    } else if (legacyColor === 'secondary') {
      colorId = '9';
      categoryIcon = 'work';
    } else if (legacyColor === 'tertiary') {
      colorId = '4';
      categoryIcon = 'social';
    }
  }

  return {
    id: String(raw.id || createEventId()),
    time: String(raw.time || '09:00'),
    endTime: raw.endTime ? String(raw.endTime) : undefined,
    endDate: raw.endDate ? String(raw.endDate) : undefined,
    isAllDay: Boolean(raw.isAllDay),
    timeZone: raw.timeZone ? String(raw.timeZone) : Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei',
    title: String(raw.title || '未命名行程'),
    // Never retain fake 'google' source entries from legacy seed data
    source: raw.googleEventId ? 'google' : 'local',
    colorId,
    categoryIcon,
    place: raw.place ? String(raw.place) : undefined,
    note: raw.note ? String(raw.note) : undefined,
    recurrence: (raw.recurrence as CalendarEvent['recurrence']) || 'none',
    reminders: Array.isArray(raw.reminders) ? (raw.reminders as number[]) : [10],
    transparency: (raw.transparency as CalendarEvent['transparency']) || 'opaque',
    visibility: (raw.visibility as CalendarEvent['visibility']) || 'default',
    attendees: Array.isArray(raw.attendees) ? (raw.attendees as string[]) : [],
    useGoogleMeet: Boolean(raw.useGoogleMeet),
    hangoutLink: raw.hangoutLink ? String(raw.hangoutLink) : undefined,
    calendarId: raw.calendarId ? String(raw.calendarId) : 'local',
    googleEventId: raw.googleEventId ? String(raw.googleEventId) : undefined,
  };
}

export function loadLocalEvents(): EventsByDateKey {
  try {
    const raw = localStorage.getItem(EVENTS_KEY) || localStorage.getItem(LEGACY_EVENTS_KEY);
    if (!raw) {
      return structuredClone(SEED_EVENTS);
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const normalized: EventsByDateKey = {};
      Object.entries(parsed as Record<string, unknown[]>).forEach(([dateKey, list]) => {
        if (Array.isArray(list)) {
          const localOnly = list
            .filter((item) => item && typeof item === 'object')
            .map((item) => normalizeLegacyEvent(item as Record<string, unknown>))
            .filter((ev) => ev.source === 'local');
          if (localOnly.length > 0) normalized[dateKey] = sortEvents(localOnly);
        }
      });
      return Object.keys(normalized).length > 0 ? normalized : structuredClone(SEED_EVENTS);
    }
  } catch {
    // Fallback to seed data if storage is unavailable
  }
  return structuredClone(SEED_EVENTS);
}

export function saveLocalEvents(events: EventsByDateKey): void {
  try {
    // Only persist local events to localStorage; real Google events come strictly from live API
    const localOnly: EventsByDateKey = {};
    Object.entries(events).forEach(([dateKey, list]) => {
      const filtered = list.filter((ev) => ev.source === 'local');
      if (filtered.length > 0) localOnly[dateKey] = filtered;
    });
    localStorage.setItem(EVENTS_KEY, JSON.stringify(localOnly));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetEventsToSeed(): EventsByDateKey {
  const fresh = structuredClone(SEED_EVENTS);
  saveLocalEvents(fresh);
  return fresh;
}

export function loadSettings(): CalendarSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        categoryFilters: {
          ...DEFAULT_CATEGORY_FILTERS,
          ...(parsed.categoryFilters || {}),
        },
        selectedGoogleCalendarIds: Array.isArray(parsed.selectedGoogleCalendarIds)
          ? parsed.selectedGoogleCalendarIds
          : ['primary'],
        orbPosition:
          parsed.orbPosition === 'left' ||
          parsed.orbPosition === 'right' ||
          parsed.orbPosition === 'center'
            ? parsed.orbPosition
            : 'center',
      };
    }
  } catch {
    // Fallback to default settings
  }
  return structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(settings: CalendarSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function upsertEvent(
  events: EventsByDateKey,
  dateKey: string,
  event: CalendarEvent
): EventsByDateKey {
  const existing = events[dateKey] || [];
  const idx = existing.findIndex((e) => e.id === event.id);
  const nextList =
    idx >= 0 ? existing.map((e, i) => (i === idx ? event : e)) : [...existing, event];
  return {
    ...events,
    [dateKey]: sortEvents(nextList),
  };
}

export function deleteEventFromMap(
  events: EventsByDateKey,
  dateKey: string,
  eventId: string
): EventsByDateKey {
  const existing = events[dateKey] || [];
  const nextList = existing.filter((e) => e.id !== eventId);
  if (nextList.length === 0) {
    const copy = { ...events };
    delete copy[dateKey];
    return copy;
  }
  return {
    ...events,
    [dateKey]: nextList,
  };
}

export function mergeEventMaps(
  localEvents: EventsByDateKey,
  googleEvents: EventsByDateKey
): EventsByDateKey {
  const merged: EventsByDateKey = {};
  const keys = new Set([...Object.keys(localEvents), ...Object.keys(googleEvents)]);
  keys.forEach((k) => {
    const combined = [...(localEvents[k] || []), ...(googleEvents[k] || [])];
    if (combined.length > 0) merged[k] = sortEvents(combined);
  });
  return merged;
}

export function createEventId(): string {
  return `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
