import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { formatDateKey } from './dateUtils';
import {
  DEFAULT_EVENT_COLOR_ID,
  RECURRENCE_OPTIONS,
  type CalendarEvent,
  type EventCategoryKey,
  type EventsByDateKey,
  type GoogleCalendarMeta,
  type GoogleColorId,
  type RecurrenceKey,
} from '../types/calendar';

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
GOOGLE_CALENDAR_SCOPES.forEach((scope) => provider.addScope(scope));

let isSigningIn = false;
// Access token is strictly kept in memory — never written to localStorage or sessionStorage.
let cachedAccessToken: string | null = null;

export class GoogleAuthExpiredError extends Error {
  constructor() {
    super('Google 授權已過期，請重新登入。');
    this.name = 'GoogleAuthExpiredError';
  }
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthCleared?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthCleared?.();
    }
  });
}

export async function signInWithGoogleCalendar(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('無法取得 Google 存取權杖，請再試一次。');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleCalendar(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

// --- Google Calendar API v3 Helpers ---

interface GoogleApiEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  colorId?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  recurrence?: string[];
  reminders?: { useDefault?: boolean; overrides?: { method: string; minutes: number }[] };
  transparency?: 'opaque' | 'transparent';
  visibility?: 'default' | 'public' | 'private';
  attendees?: { email: string }[];
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
}

function inferCategoryFromEvent(ev: GoogleApiEvent): EventCategoryKey {
  const text = `${ev.summary || ''} ${ev.location || ''}`.toLowerCase();
  if (/(meet|zoom|sprint|規劃|會議|評審|討論|sync|review|demo)/.test(text)) return 'work';
  if (/(flight|airport|飯店|旅行|健行|trip|travel|機場)/.test(text)) return 'travel';
  if (/(gym|牙醫|醫生|重訓|羽球|運動|健康|hospital|clinic|workout)/.test(text)) return 'health';
  if (/(課|學習|讀書|研討|study|class|workshop|course)/.test(text)) return 'study';
  if (/(聚餐|生日|早午餐|晚餐|派對|dinner|lunch|party|brunch)/.test(text)) return 'social';
  return 'personal';
}

function parseRRuleToKey(recurrence?: string[]): RecurrenceKey {
  if (!recurrence || recurrence.length === 0) return 'none';
  const rule = recurrence.find((r) => r.startsWith('RRULE:')) || '';
  if (rule.includes('BYDAY=MO,TU,WE,TH,FR')) return 'weekdays';
  if (rule.includes('FREQ=DAILY')) return 'daily';
  if (rule.includes('FREQ=WEEKLY')) return 'weekly';
  if (rule.includes('FREQ=MONTHLY')) return 'monthly';
  if (rule.includes('FREQ=YEARLY')) return 'yearly';
  return 'none';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toLocalDateKey(d: Date): string {
  return formatDateKey(d.getFullYear(), d.getMonth(), d.getDate());
}

function toLocalTimeHHMM(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function addOneDayISO(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const next = new Date(y, m - 1, d + 1);
  return toLocalDateKey(next);
}

function buildGoogleEventPayload(dateKey: string, event: CalendarEvent) {
  const tz = event.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei';
  const payload: Record<string, unknown> = {
    summary: event.title,
    description: event.note || '',
    location: event.place || '',
    colorId: event.colorId || DEFAULT_EVENT_COLOR_ID,
    transparency: event.transparency || 'opaque',
    visibility: event.visibility || 'default',
  };

  if (event.isAllDay) {
    const endInclusive = event.endDate && event.endDate >= dateKey ? event.endDate : dateKey;
    payload.start = { date: dateKey };
    payload.end = { date: addOneDayISO(endInclusive) };
  } else {
    const [y, m, d] = dateKey.split('-').map(Number);
    const [sh, sm] = (event.time || '09:00').split(':').map(Number);
    const startDateObj = new Date(y, m - 1, d, sh || 0, sm || 0, 0);

    const endKey = event.endDate && event.endDate >= dateKey ? event.endDate : dateKey;
    const [ey, em, ed] = endKey.split('-').map(Number);

    let endDateObj: Date;
    if (event.endTime) {
      const [eh, emin] = event.endTime.split(':').map(Number);
      endDateObj = new Date(ey, em - 1, ed, eh || 0, emin || 0, 0);
      if (endDateObj.getTime() <= startDateObj.getTime()) {
        endDateObj = new Date(startDateObj.getTime() + 60 * 60 * 1000);
      }
    } else if (endKey > dateKey) {
      endDateObj = new Date(ey, em - 1, ed, Math.min(23, (sh || 9) + 1), sm || 0, 0);
    } else {
      endDateObj = new Date(startDateObj.getTime() + 60 * 60 * 1000);
    }

    payload.start = { dateTime: startDateObj.toISOString(), timeZone: tz };
    payload.end = { dateTime: endDateObj.toISOString(), timeZone: tz };
  }

  if (event.recurrence && event.recurrence !== 'none') {
    const match = RECURRENCE_OPTIONS.find((r) => r.value === event.recurrence);
    if (match?.rrule) payload.recurrence = [match.rrule];
  } else {
    payload.recurrence = [];
  }

  if (event.reminders && event.reminders.length > 0) {
    payload.reminders = {
      useDefault: false,
      overrides: event.reminders.map((minutes) => ({ method: 'popup', minutes })),
    };
  } else {
    payload.reminders = { useDefault: true };
  }

  if (event.attendees && event.attendees.length > 0) {
    payload.attendees = event.attendees
      .map((email) => email.trim())
      .filter(Boolean)
      .map((email) => ({ email }));
  } else {
    payload.attendees = [];
  }

  if (event.useGoogleMeet && !event.hangoutLink) {
    payload.conferenceData = {
      createRequest: {
        requestId: `orbcal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  return payload;
}

function handleApiResponseStatus(res: Response): void {
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new GoogleAuthExpiredError();
  }
}

export async function fetchGoogleCalendars(token: string): Promise<GoogleCalendarMeta[]> {
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader',
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  handleApiResponseStatus(res);
  if (!res.ok) {
    throw new Error('無法讀取 Google 行事曆清單。');
  }
  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((c: Record<string, unknown>) => ({
    id: String(c.id || 'primary'),
    summary: String(c.summary || 'Google 行事曆'),
    primary: Boolean(c.primary),
    backgroundColor: c.backgroundColor ? String(c.backgroundColor) : undefined,
    accessRole: c.accessRole ? String(c.accessRole) : undefined,
  }));
}

export async function fetchGoogleEventsForRange(
  token: string,
  calendarIds: string[],
  timeMinISO: string,
  timeMaxISO: string
): Promise<EventsByDateKey> {
  const map: EventsByDateKey = {};

  await Promise.all(
    calendarIds.map(async (calId) => {
      const encoded = encodeURIComponent(calId);
      const url =
        `https://www.googleapis.com/calendar/v3/calendars/${encoded}/events` +
        `?timeMin=${encodeURIComponent(timeMinISO)}` +
        `&timeMax=${encodeURIComponent(timeMaxISO)}` +
        `&singleEvents=true&orderBy=startTime&maxResults=250`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      handleApiResponseStatus(res);
      if (!res.ok) return;

      const data = await res.json();
      const items: GoogleApiEvent[] = Array.isArray(data.items) ? data.items : [];

      items.forEach((ev) => {
        if (!ev.start) return;
        const isAllDay = Boolean(ev.start.date && !ev.start.dateTime);
        let dateKey = '';
        let time = '00:00';
        let endTime: string | undefined;
        let endDate: string | undefined;

        if (isAllDay && ev.start.date) {
          dateKey = ev.start.date;
          if (ev.end?.date) {
            const [ey, em, ed] = ev.end.date.split('-').map(Number);
            const inclusiveEnd = new Date(ey, em - 1, ed - 1);
            endDate = toLocalDateKey(inclusiveEnd);
          }
        } else if (ev.start.dateTime) {
          const sDate = new Date(ev.start.dateTime);
          dateKey = toLocalDateKey(sDate);
          time = toLocalTimeHHMM(sDate);
          if (ev.end?.dateTime) {
            const eDate = new Date(ev.end.dateTime);
            endTime = toLocalTimeHHMM(eDate);
            const eKey = toLocalDateKey(eDate);
            if (eKey > dateKey) {
              endDate = eKey;
            }
          }
        }

        if (!dateKey) return;

        const validColorId =
          ev.colorId && /^[1-9]$|^1[01]$/.test(ev.colorId)
            ? (ev.colorId as GoogleColorId)
            : DEFAULT_EVENT_COLOR_ID;

        const reminders =
          ev.reminders?.overrides?.map((o) => o.minutes) ||
          (ev.reminders?.useDefault ? [10] : []);

        const meetEntry = ev.conferenceData?.entryPoints?.find(
          (ep) => ep.entryPointType === 'video'
        );

        const mapped: CalendarEvent = {
          id: `gcal-${calId}-${ev.id}`,
          googleEventId: ev.id,
          calendarId: calId,
          source: 'google',
          title: ev.summary || '（無標題）',
          note: ev.description || undefined,
          place: ev.location || undefined,
          isAllDay,
          time,
          endTime,
          endDate,
          timeZone:
            ev.start.timeZone ||
            Intl.DateTimeFormat().resolvedOptions().timeZone ||
            'Asia/Taipei',
          colorId: validColorId,
          categoryIcon: inferCategoryFromEvent(ev),
          recurrence: parseRRuleToKey(ev.recurrence),
          reminders,
          transparency: ev.transparency || 'opaque',
          visibility: ev.visibility || 'default',
          attendees: ev.attendees?.map((a) => a.email) || [],
          hangoutLink: ev.hangoutLink || meetEntry?.uri || undefined,
          useGoogleMeet: Boolean(ev.hangoutLink || meetEntry?.uri),
        };

        if (!map[dateKey]) map[dateKey] = [];
        map[dateKey].push(mapped);
      });
    })
  );

  return map;
}

export async function createGoogleEvent(
  token: string,
  calendarId: string,
  dateKey: string,
  event: CalendarEvent
): Promise<GoogleApiEvent> {
  const encoded = encodeURIComponent(calendarId);
  const query = event.useGoogleMeet ? '?conferenceDataVersion=1' : '';
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encoded}/events${query}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildGoogleEventPayload(dateKey, event)),
    }
  );
  handleApiResponseStatus(res);
  if (!res.ok) {
    throw new Error('建立 Google 行事曆事件失敗。');
  }
  return res.json();
}

export async function updateGoogleEvent(
  token: string,
  calendarId: string,
  googleEventId: string,
  dateKey: string,
  event: CalendarEvent
): Promise<GoogleApiEvent> {
  const encodedCal = encodeURIComponent(calendarId);
  const encodedEvent = encodeURIComponent(googleEventId);
  const query = event.useGoogleMeet && !event.hangoutLink ? '?conferenceDataVersion=1' : '';
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events/${encodedEvent}${query}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildGoogleEventPayload(dateKey, event)),
    }
  );
  handleApiResponseStatus(res);
  if (!res.ok) {
    throw new Error('更新 Google 行事曆事件失敗。');
  }
  return res.json();
}

export async function deleteGoogleEvent(
  token: string,
  calendarId: string,
  googleEventId: string
): Promise<void> {
  const encodedCal = encodeURIComponent(calendarId);
  const encodedEvent = encodeURIComponent(googleEventId);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events/${encodedEvent}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  handleApiResponseStatus(res);
  if (!res.ok && res.status !== 204 && res.status !== 410) {
    throw new Error('刪除 Google 行事曆事件失敗。');
  }
}
