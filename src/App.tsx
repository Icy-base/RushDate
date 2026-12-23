import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { OrbCalendarStage } from './components/OrbCalendarStage';
import { DayEventEditor } from './components/DayEventEditor';
import { SyncSettingsPanel } from './components/SyncSettingsPanel';
import { useIsLandscapeWorkspace } from './hooks/useIsLandscapeWorkspace';
import {
  DEFAULT_TODAY,
  formatDateKey,
  getDaysInMonth,
  shiftDay,
  shiftMonth,
} from './lib/dateUtils';
import {
  DEFAULT_ORB_PLASMA,
  PALETTE_PRESETS,
  applyPaletteToDocument,
  generateHarmoniousPalette,
} from './lib/paletteEngine';
import {
  GoogleAuthExpiredError,
  createGoogleEvent,
  deleteGoogleEvent,
  fetchGoogleCalendars,
  fetchGoogleEventsForRange,
  initGoogleAuth,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
  updateGoogleEvent,
} from './lib/googleCalendar';
import {
  DEFAULT_CATEGORY_FILTERS,
  createEventId,
  deleteEventFromMap,
  loadLocalEvents,
  loadSettings,
  mergeEventMaps,
  saveLocalEvents,
  saveSettings,
  upsertEvent,
} from './lib/storage';
import { getEventsCoveringDate } from './lib/eventSpans';
import {
  DEFAULT_EVENT_COLOR_ID,
  type CalendarEvent,
  type CalendarSettings,
  type EventCategoryKey,
  type EventsByDateKey,
  type GoogleCalendarMeta,
  type GoogleColorId,
  type OrbPlasmaPalette,
  type SourceFilterMode,
} from './types/calendar';

type OverlayPhase = 'closed' | 'entering' | 'open' | 'closing';

function getBufferedRangeISO(year: number, month: number): {
  timeMinISO: string;
  timeMaxISO: string;
} {
  const start = new Date(year, month - 1, 1, 0, 0, 0);
  const end = new Date(year, month + 2, 1, 0, 0, 0);
  return {
    timeMinISO: start.toISOString(),
    timeMaxISO: end.toISOString(),
  };
}

function normalizeImportedEvents(raw: EventsByDateKey): EventsByDateKey {
  const next: EventsByDateKey = {};
  Object.entries(raw).forEach(([dateKey, list]) => {
    if (!Array.isArray(list)) return;
    const normalized = list
      .filter((item): item is CalendarEvent => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        ...item,
        id: String(item.id || createEventId()),
        source: 'local' as const,
        calendarId: 'local',
        googleEventId: undefined,
        colorId: (item.colorId || DEFAULT_EVENT_COLOR_ID) as GoogleColorId,
        categoryIcon: (item.categoryIcon || 'personal') as EventCategoryKey,
        title: String(item.title || '未命名行程'),
        time: String(item.time || '09:00'),
        isAllDay: Boolean(item.isAllDay),
        recurrence: item.recurrence || 'none',
        reminders: Array.isArray(item.reminders) ? item.reminders : [10],
        transparency: item.transparency || 'opaque',
        visibility: item.visibility || 'default',
        attendees: Array.isArray(item.attendees) ? item.attendees : [],
        useGoogleMeet: Boolean(item.useGoogleMeet),
      }));
    if (normalized.length > 0) {
      next[dateKey] = normalized;
    }
  });
  return next;
}

export default function App() {
  // Local events are persisted in localStorage; Google events stay strictly in memory
  const [localEvents, setLocalEvents] = useState<EventsByDateKey>(() => loadLocalEvents());
  const [googleEvents, setGoogleEvents] = useState<EventsByDateKey>({});
  const [settings, setSettings] = useState<CalendarSettings>(() => loadSettings());

  // Google Auth & Calendar state (access token is kept in memory only)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [googleCalendars, setGoogleCalendars] = useState<GoogleCalendarMeta[]>([]);
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  const isLandscape = useIsLandscapeWorkspace();

  const [viewYear, setViewYear] = useState(DEFAULT_TODAY.year);
  const [viewMonth, setViewMonth] = useState(DEFAULT_TODAY.month);
  const [focusedDay, setFocusedDay] = useState(DEFAULT_TODAY.day);
  const [paletteSpinCount, setPaletteSpinCount] = useState(0);
  const [orbPalette, setOrbPalette] = useState<OrbPlasmaPalette>(DEFAULT_ORB_PLASMA);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [railPulse, setRailPulse] = useState(false);

  // Delayed-unmount transition state machines for overlays (zero instant pop/vanish)
  const [editorPhase, setEditorPhase] = useState<OverlayPhase>('closed');
  const [editorOrigin, setEditorOrigin] = useState({ x: 50, y: 50 });
  const [settingsPhase, setSettingsPhase] = useState<OverlayPhase>('closed');
  const [createTrigger, setCreateTrigger] = useState(0);
  const editorTimerRef = useRef<number | null>(null);
  const settingsTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const railPulseTimerRef = useRef<number | null>(null);
  const syncSeqRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (editorTimerRef.current !== null) window.clearTimeout(editorTimerRef.current);
      if (settingsTimerRef.current !== null) window.clearTimeout(settingsTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (railPulseTimerRef.current !== null) window.clearTimeout(railPulseTimerRef.current);
    };
  }, []);

  // If viewport transitions into landscape workspace, dismiss mobile editor modal automatically
  useEffect(() => {
    if (isLandscape && editorPhase !== 'closed') {
      if (editorTimerRef.current !== null) window.clearTimeout(editorTimerRef.current);
      setEditorPhase('closed');
    }
  }, [isLandscape, editorPhase]);

  // Persist local events only
  useEffect(() => {
    saveLocalEvents(localEvents);
  }, [localEvents]);

  // Persist settings and sync CSS variables + dark class + orb plasma colors
  useEffect(() => {
    saveSettings(settings);
    const activeFiveColors =
      settings.customPalette ||
      (settings.paletteIndex >= 0 && settings.paletteIndex < PALETTE_PRESETS.length
        ? PALETTE_PRESETS[settings.paletteIndex].colors
        : null);
    const plasma = applyPaletteToDocument(activeFiveColors, settings.themeMode);
    setOrbPalette(plasma);
  }, [settings]);

  const clearGoogleSession = useCallback((errorMsg: string | null = null) => {
    setGoogleUser(null);
    setGoogleAccessToken(null);
    setGoogleCalendars([]);
    setGoogleEvents({});
    if (errorMsg) {
      setGoogleAuthError(errorMsg);
    }
  }, []);

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleAccessToken(token);
        setGoogleAuthError(null);
      },
      () => {
        clearGoogleSession();
      }
    );
    return unsubscribe;
  }, [clearGoogleSession]);

  const fetchCalendarsAndSelect = useCallback(
    async (token: string) => {
      try {
        const list = await fetchGoogleCalendars(token);
        setGoogleCalendars(list);
        setSettings((prev) => {
          const validExisting = prev.selectedGoogleCalendarIds.filter((id) =>
            list.some((c) => c.id === id)
          );
          if (validExisting.length > 0) return prev;
          const primary = list.find((c) => c.primary) || list[0];
          return {
            ...prev,
            selectedGoogleCalendarIds: primary ? [primary.id] : ['primary'],
          };
        });
      } catch (err) {
        if (err instanceof GoogleAuthExpiredError) {
          clearGoogleSession(err.message);
          showToast(err.message);
        } else {
          setGoogleAuthError(err instanceof Error ? err.message : '無法讀取 Google 行事曆清單。');
        }
      }
    },
    [clearGoogleSession, showToast]
  );

  const fetchGoogleEvents = useCallback(
    async (
      token: string,
      calendarIds: string[],
      year: number,
      month: number
    ) => {
      const targetIds = calendarIds.length > 0 ? calendarIds : ['primary'];
      const seq = ++syncSeqRef.current;
      setIsSyncingGoogle(true);
      setGoogleAuthError(null);
      try {
        const { timeMinISO, timeMaxISO } = getBufferedRangeISO(year, month);
        const fetched = await fetchGoogleEventsForRange(token, targetIds, timeMinISO, timeMaxISO);
        if (seq === syncSeqRef.current) {
          setGoogleEvents(fetched);
        }
      } catch (err) {
        if (seq !== syncSeqRef.current) return;
        if (err instanceof GoogleAuthExpiredError) {
          clearGoogleSession(err.message);
          showToast(err.message);
        } else {
          const msg = err instanceof Error ? err.message : '同步 Google 行事曆失敗。';
          setGoogleAuthError(msg);
          showToast(msg);
        }
      } finally {
        if (seq === syncSeqRef.current) {
          setIsSyncingGoogle(false);
        }
      }
    },
    [clearGoogleSession, showToast]
  );

  // Automatically load Google events when signed in, sync is enabled, or range/calendars change
  useEffect(() => {
    if (!googleAccessToken || !settings.googleSyncEnabled) {
      if (!settings.googleSyncEnabled) {
        setGoogleEvents({});
      }
      return;
    }
    void fetchGoogleEvents(
      googleAccessToken,
      settings.selectedGoogleCalendarIds,
      viewYear,
      viewMonth
    );
  }, [
    googleAccessToken,
    settings.googleSyncEnabled,
    settings.selectedGoogleCalendarIds,
    viewYear,
    viewMonth,
    fetchGoogleEvents,
  ]);

  const mergedEvents = useMemo(
    () => mergeEventMaps(localEvents, googleUser && settings.googleSyncEnabled ? googleEvents : {}),
    [localEvents, googleEvents, googleUser, settings.googleSyncEnabled]
  );

  const focusedDateKey = formatDateKey(viewYear, viewMonth, focusedDay);
  const focusedDayEvents = useMemo(
    () => getEventsCoveringDate(mergedEvents, focusedDateKey),
    [mergedEvents, focusedDateKey]
  );

  // Navigation handlers
  const handlePrevMonth = () => {
    const next = shiftMonth(viewYear, viewMonth, -1);
    const maxDay = getDaysInMonth(next.year, next.month);
    setViewYear(next.year);
    setViewMonth(next.month);
    setFocusedDay((d) => Math.min(d, maxDay));
  };

  const handleNextMonth = () => {
    const next = shiftMonth(viewYear, viewMonth, 1);
    const maxDay = getDaysInMonth(next.year, next.month);
    setViewYear(next.year);
    setViewMonth(next.month);
    setFocusedDay((d) => Math.min(d, maxDay));
  };

  const handleChangeYear = (nextYear: number) => {
    const clampedYear = Math.max(1970, Math.min(2100, nextYear));
    if (clampedYear === viewYear) return;
    const maxDay = getDaysInMonth(clampedYear, viewMonth);
    setViewYear(clampedYear);
    setFocusedDay((d) => Math.min(d, maxDay));
  };

  const handleJumpToday = () => {
    setViewYear(DEFAULT_TODAY.year);
    setViewMonth(DEFAULT_TODAY.month);
    setFocusedDay(DEFAULT_TODAY.day);
  };

  const handleStepDay = (delta: number) => {
    const next = shiftDay(viewYear, viewMonth, focusedDay, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
    setFocusedDay(next.day);
  };

  // Settings & filters
  const handleUpdateSettings = (patch: Partial<CalendarSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleChangeSourceFilter = (mode: SourceFilterMode) => {
    setSettings((prev) => ({ ...prev, sourceFilter: mode }));
  };

  const handleToggleCategoryFilter = (key: EventCategoryKey) => {
    setSettings((prev) => ({
      ...prev,
      categoryFilters: {
        ...prev.categoryFilters,
        [key]: !prev.categoryFilters[key],
      },
    }));
  };

  const handleResetFilters = () => {
    setSettings((prev) => ({
      ...prev,
      sourceFilter: 'all',
      categoryFilters: { ...DEFAULT_CATEGORY_FILTERS },
    }));
  };

  // Google Auth & Sync handlers
  const handleGoogleSignIn = async () => {
    setIsSigningInGoogle(true);
    setGoogleAuthError(null);
    try {
      const { user, accessToken } = await signInWithGoogleCalendar();
      setGoogleUser(user);
      setGoogleAccessToken(accessToken);
      setSettings((prev) => ({ ...prev, googleSyncEnabled: true }));
      await fetchCalendarsAndSelect(accessToken);
      showToast('已連結 Google 行事曆');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setGoogleAuthError('已取消 Google 登入視窗。');
      } else if (code === 'auth/popup-blocked') {
        setGoogleAuthError('瀏覽器阻擋了登入彈窗，請允許彈窗後再試一次。');
      } else {
        const msg = err instanceof Error ? err.message : 'Google 登入失敗，請稍後再試。';
        setGoogleAuthError(msg);
      }
    } finally {
      setIsSigningInGoogle(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOutGoogleCalendar();
      clearGoogleSession(null);
      showToast('已登出 Google 行事曆');
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : '登出時發生錯誤。');
    }
  };

  const handleToggleGoogleSyncEnabled = () => {
    setSettings((prev) => ({
      ...prev,
      googleSyncEnabled: !prev.googleSyncEnabled,
    }));
  };

  const handleToggleGoogleCalendarId = (calendarId: string) => {
    setSettings((prev) => {
      const exists = prev.selectedGoogleCalendarIds.includes(calendarId);
      const next = exists
        ? prev.selectedGoogleCalendarIds.filter((id) => id !== calendarId)
        : [...prev.selectedGoogleCalendarIds, calendarId];
      return {
        ...prev,
        selectedGoogleCalendarIds: next.length > 0 ? next : [calendarId],
      };
    });
  };

  const handleRefreshGoogleEvents = () => {
    if (!googleAccessToken) return;
    void fetchGoogleEvents(
      googleAccessToken,
      settings.selectedGoogleCalendarIds,
      viewYear,
      viewMonth
    );
  };

  // Palette handlers
  const handleShufflePalette = () => {
    const nextCount = paletteSpinCount + 1;
    setPaletteSpinCount(nextCount);
    setSettings((prev) => {
      if (nextCount <= PALETTE_PRESETS.length) {
        const idx = (prev.paletteIndex + 1) % PALETTE_PRESETS.length;
        return { ...prev, paletteIndex: idx, customPalette: null };
      }
      return {
        ...prev,
        paletteIndex: 100 + nextCount,
        customPalette: generateHarmoniousPalette(),
      };
    });
  };

  const handleSelectPresetPalette = (index: number) => {
    setPaletteSpinCount((c) => c + 1);
    setSettings((prev) => ({ ...prev, paletteIndex: index, customPalette: null }));
  };

  const handleResetDefaultPalette = () => {
    setSettings((prev) => ({ ...prev, paletteIndex: -1, customPalette: null }));
  };

  // Event CRUD handlers (supports both local storage & live Google Calendar API)
  const focusIfOutsideSavedRange = (startDateKey: string, endDateKey?: string) => {
    const effectiveEnd =
      endDateKey && endDateKey >= startDateKey ? endDateKey : startDateKey;
    if (focusedDateKey >= startDateKey && focusedDateKey <= effectiveEnd) return;
    const [sy, sm, sd] = startDateKey.split('-').map(Number);
    if (Number.isFinite(sy) && Number.isFinite(sm) && Number.isFinite(sd)) {
      setViewYear(sy);
      setViewMonth(sm - 1);
      setFocusedDay(sd);
    }
  };

  const handleSaveEvent = async (
    startDateKey: string,
    event: CalendarEvent,
    isEdit: boolean,
    previousDateKey?: string
  ) => {
    if (event.source === 'google') {
      if (!googleAccessToken) {
        const msg = '請先登入 Google 行事曆再儲存至雲端。';
        setGoogleAuthError(msg);
        showToast(msg);
        return;
      }
      const targetCalId =
        event.calendarId && event.calendarId !== 'local' ? event.calendarId : 'primary';

      try {
        setIsSyncingGoogle(true);
        if (isEdit && event.googleEventId) {
          await updateGoogleEvent(
            googleAccessToken,
            targetCalId,
            event.googleEventId,
            startDateKey,
            event
          );
          showToast('已更新 Google 行事曆行程');
        } else {
          await createGoogleEvent(googleAccessToken, targetCalId, startDateKey, event);
          // If an existing local event was moved to Google Calendar, remove the local copy
          if (isEdit) {
            const originKey = previousDateKey || startDateKey;
            setLocalEvents((prev) => deleteEventFromMap(prev, originKey, event.id));
          }
          showToast('已新增至 Google 行事曆');
        }
        focusIfOutsideSavedRange(startDateKey, event.endDate);
        const [sy, sm] = startDateKey.split('-').map(Number);
        const refreshYear = Number.isFinite(sy) ? sy : viewYear;
        const refreshMonth = Number.isFinite(sm) ? sm - 1 : viewMonth;
        await fetchGoogleEvents(
          googleAccessToken,
          settings.selectedGoogleCalendarIds,
          refreshYear,
          refreshMonth
        );
      } catch (err) {
        setIsSyncingGoogle(false);
        if (err instanceof GoogleAuthExpiredError) {
          clearGoogleSession(err.message);
          showToast(err.message);
        } else {
          const msg = err instanceof Error ? err.message : '儲存 Google 行程失敗。';
          setGoogleAuthError(msg);
          showToast(msg);
        }
      }
      return;
    }

    setLocalEvents((prev) => {
      let next = prev;
      if (isEdit && previousDateKey && previousDateKey !== startDateKey) {
        next = deleteEventFromMap(next, previousDateKey, event.id);
      }
      return upsertEvent(next, startDateKey, {
        ...event,
        source: 'local',
        calendarId: 'local',
      });
    });
    focusIfOutsideSavedRange(startDateKey, event.endDate);
    showToast(isEdit ? '已更新本機行程' : '已新增本機行程');
  };

  const handleDeleteEvent = async (dateKey: string, event: CalendarEvent) => {
    if (event.source === 'google' && event.googleEventId) {
      if (!googleAccessToken) {
        const msg = '請先登入 Google 行事曆再刪除雲端行程。';
        setGoogleAuthError(msg);
        showToast(msg);
        return;
      }
      const targetCalId =
        event.calendarId && event.calendarId !== 'local' ? event.calendarId : 'primary';
      try {
        setIsSyncingGoogle(true);
        await deleteGoogleEvent(googleAccessToken, targetCalId, event.googleEventId);
        showToast('已從 Google 行事曆刪除行程');
        await fetchGoogleEvents(
          googleAccessToken,
          settings.selectedGoogleCalendarIds,
          viewYear,
          viewMonth
        );
      } catch (err) {
        setIsSyncingGoogle(false);
        if (err instanceof GoogleAuthExpiredError) {
          clearGoogleSession(err.message);
          showToast(err.message);
        } else {
          const msg = err instanceof Error ? err.message : '刪除 Google 行程失敗。';
          setGoogleAuthError(msg);
          showToast(msg);
        }
      }
      return;
    }

    setLocalEvents((prev) => deleteEventFromMap(prev, dateKey, event.id));
    showToast('已刪除本機行程');
  };

  const handleImportEvents = (next: EventsByDateKey) => {
    setLocalEvents(normalizeImportedEvents(next));
  };

  // Overlay transitions
  const triggerRailPulse = useCallback(() => {
    setRailPulse(false);
    if (railPulseTimerRef.current !== null) window.clearTimeout(railPulseTimerRef.current);
    requestAnimationFrame(() => {
      setRailPulse(true);
      railPulseTimerRef.current = window.setTimeout(() => setRailPulse(false), 540);
    });
  }, []);

  const handleOpenEditor = (day: number, originRect?: DOMRect | null) => {
    setFocusedDay(day);
    if (isLandscape) {
      triggerRailPulse();
      return;
    }

    if (originRect && window.innerWidth > 0 && window.innerHeight > 0) {
      const x = Math.max(
        8,
        Math.min(92, ((originRect.left + originRect.width / 2) / window.innerWidth) * 100)
      );
      const y = Math.max(
        8,
        Math.min(92, ((originRect.top + originRect.height / 2) / window.innerHeight) * 100)
      );
      setEditorOrigin({ x, y });
    } else {
      setEditorOrigin({ x: 50, y: 50 });
    }

    if (editorTimerRef.current !== null) window.clearTimeout(editorTimerRef.current);
    setEditorPhase('entering');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setEditorPhase('open');
      });
    });
  };

  const handleStartCreateEvent = useCallback(() => {
    setCreateTrigger((c) => c + 1);
    if (isLandscape) {
      triggerRailPulse();
      return;
    }
    setEditorOrigin({ x: 50, y: 16 });
    if (editorTimerRef.current !== null) window.clearTimeout(editorTimerRef.current);
    setEditorPhase('entering');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setEditorPhase('open');
      });
    });
  }, [isLandscape, triggerRailPulse]);

  const handleCloseEditor = useCallback(() => {
    if (editorTimerRef.current !== null) window.clearTimeout(editorTimerRef.current);
    setEditorPhase('closing');
    editorTimerRef.current = window.setTimeout(() => {
      setEditorPhase('closed');
    }, 320);
  }, []);

  const handleCloseSettings = useCallback(() => {
    if (settingsTimerRef.current !== null) window.clearTimeout(settingsTimerRef.current);
    setSettingsPhase('closing');
    settingsTimerRef.current = window.setTimeout(() => {
      setSettingsPhase('closed');
    }, 320);
  }, []);

  const handleOpenSettings = useCallback(() => {
    if (settingsPhase === 'open' || settingsPhase === 'entering') {
      handleCloseSettings();
      return;
    }
    if (settingsTimerRef.current !== null) window.clearTimeout(settingsTimerRef.current);
    setSettingsPhase('entering');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setSettingsPhase('open');
      });
    });
  }, [settingsPhase, handleCloseSettings]);

  // Allow Escape key to dismiss settings drawer or mobile editor modal cleanly
  useEffect(() => {
    if (settingsPhase !== 'open' && editorPhase !== 'open') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settingsPhase === 'open') {
        handleCloseSettings();
      } else if (editorPhase === 'open') {
        handleCloseEditor();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsPhase, editorPhase, handleCloseSettings, handleCloseEditor]);

  const editorIsVisible = editorPhase === 'open';
  const settingsIsVisible = settingsPhase === 'open';
  const isGoogleSignedIn = Boolean(googleUser && googleAccessToken);

  return (
    <div className="relative min-h-dvh h-dvh w-full bg-orb-surface text-orb-on-surface overflow-hidden">
      {/* Main Workspace — subtly shifts left and softens when the landscape settings drawer slides out */}
      <div
        className={`h-full w-full mx-auto will-change-transform ${
          isLandscape
            ? 'max-w-7xl px-4 lg:px-6 py-3.5 lg:py-5 grid grid-cols-[minmax(0,1fr)_316px] xl:grid-cols-[minmax(0,1fr)_360px] gap-4 lg:gap-5'
            : 'grid grid-cols-1'
        }`}
        style={{
          transform:
            isLandscape && settingsIsVisible
              ? 'translate3d(-36px, 0, 0) scale(0.985)'
              : 'translate3d(0, 0, 0) scale(1)',
          transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Primary Interactive Calendar Stage */}
        <OrbCalendarStage
          viewYear={viewYear}
          viewMonth={viewMonth}
          focusedDay={focusedDay}
          events={mergedEvents}
          settings={settings}
          orbPalette={orbPalette}
          paletteSpinCount={paletteSpinCount}
          isLandscape={isLandscape}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
          onChangeYear={handleChangeYear}
          onShufflePalette={handleShufflePalette}
          onChangeSourceFilter={handleChangeSourceFilter}
          onToggleCategoryFilter={handleToggleCategoryFilter}
          onResetFilters={handleResetFilters}
          onJumpToday={handleJumpToday}
          onStartCreateEvent={handleStartCreateEvent}
          onFocusDay={setFocusedDay}
          onOpenEditor={handleOpenEditor}
          onOpenSettings={handleOpenSettings}
        />

        {/* Landscape Permanent Right Rail: Day Agenda Editor (No Tabs — Settings slides out independently) */}
        {isLandscape && (
          <aside
            className={`flex flex-col min-h-0 h-full rounded-3xl ${
              railPulse ? 'orb-rail-pulse' : ''
            }`}
          >
            <DayEventEditor
              year={viewYear}
              month={viewMonth}
              day={focusedDay}
              events={focusedDayEvents}
              sourceFilter={settings.sourceFilter}
              categoryFilters={settings.categoryFilters}
              isGoogleSignedIn={isGoogleSignedIn}
              googleCalendars={googleCalendars}
              isLoadingGoogle={isSyncingGoogle}
              createTrigger={createTrigger}
              onStepDay={handleStepDay}
              onSaveEvent={handleSaveEvent}
              onDeleteEvent={handleDeleteEvent}
            />
          </aside>
        )}
      </div>

      {/* Portrait Mobile Full-Screen Day Event Editor with origin-anchored Zoom-In / Zoom-Out */}
      {!isLandscape && editorPhase !== 'closed' && (
        <div className="fixed inset-0 z-50 flex flex-col">
          <div
            aria-hidden="true"
            onClick={handleCloseEditor}
            className="absolute inset-0 bg-black/25 backdrop-blur-[2px] transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ opacity: editorIsVisible ? 1 : 0 }}
          />
          <div
            className="relative z-10 flex-1 flex flex-col bg-orb-surface overflow-hidden will-change-transform"
            style={{
              transformOrigin: `${editorOrigin.x}% ${editorOrigin.y}%`,
              transform: editorIsVisible
                ? 'scale(1) translate3d(0, 0, 0)'
                : 'scale(0.18) translate3d(0, 0, 0)',
              opacity: editorIsVisible ? 1 : 0,
              borderRadius: editorIsVisible ? '0px' : '28px',
              transition:
                'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <DayEventEditor
              year={viewYear}
              month={viewMonth}
              day={focusedDay}
              events={focusedDayEvents}
              sourceFilter={settings.sourceFilter}
              categoryFilters={settings.categoryFilters}
              isGoogleSignedIn={isGoogleSignedIn}
              googleCalendars={googleCalendars}
              isLoadingGoogle={isSyncingGoogle}
              isModal
              createTrigger={createTrigger}
              onClose={handleCloseEditor}
              onStepDay={handleStepDay}
              onSaveEvent={handleSaveEvent}
              onDeleteEvent={handleDeleteEvent}
            />
          </div>
        </div>
      )}

      {/* Settings Overlay: Side Slide-Out Drawer on Landscape Tablets/Desktops, Slide-Up Sheet on Portrait Mobile */}
      {settingsPhase !== 'closed' && (
        <div
          className={`fixed inset-0 z-50 flex ${
            isLandscape ? 'justify-end' : 'flex-col'
          }`}
        >
          <div
            aria-hidden="true"
            onClick={handleCloseSettings}
            className={`absolute inset-0 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isLandscape ? 'bg-black/18 backdrop-blur-[1px]' : 'bg-black/25 backdrop-blur-[2px]'
            }`}
            style={{ opacity: settingsIsVisible ? 1 : 0 }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="同步與設定"
            className={`relative z-10 flex flex-col bg-orb-surface overflow-hidden will-change-transform ${
              isLandscape
                ? 'h-full w-[min(390px,90vw)] border-l border-orb-outline-variant/40 shadow-2xl'
                : 'flex-1'
            }`}
            style={{
              transform: isLandscape
                ? settingsIsVisible
                  ? 'translate3d(0, 0, 0)'
                  : 'translate3d(100%, 0, 0)'
                : settingsIsVisible
                ? 'translate3d(0, 0, 0) scale(1)'
                : 'translate3d(0, 28px, 0) scale(0.96)',
              opacity: isLandscape ? 1 : settingsIsVisible ? 1 : 0,
              transition:
                'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <SyncSettingsPanel
              settings={settings}
              events={mergedEvents}
              googleUser={googleUser}
              googleCalendars={googleCalendars}
              isSigningInGoogle={isSigningInGoogle}
              isSyncingGoogle={isSyncingGoogle}
              googleAuthError={googleAuthError}
              isModal={!isLandscape}
              isDrawer={isLandscape}
              onClose={handleCloseSettings}
              onUpdateSettings={handleUpdateSettings}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onToggleGoogleSyncEnabled={handleToggleGoogleSyncEnabled}
              onRefreshGoogleEvents={handleRefreshGoogleEvents}
              onToggleGoogleCalendarId={handleToggleGoogleCalendarId}
              onSelectPresetPalette={handleSelectPresetPalette}
              onResetDefaultPalette={handleResetDefaultPalette}
              onShufflePalette={handleShufflePalette}
              onImportEvents={handleImportEvents}
            />
          </div>
        </div>
      )}

      {/* Subtle floating feedback toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-2xl bg-orb-on-surface text-orb-surface text-xs font-medium shadow-lg orb-toast-enter pointer-events-none whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
