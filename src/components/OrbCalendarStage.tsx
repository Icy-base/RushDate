import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Palette,
  SlidersHorizontal,
  Filter,
  Check,
  CalendarCheck2,
  Plus,
} from 'lucide-react';
import { InlineYearScrubber } from './InlineYearScrubber';
import { CategoryIcon } from './CategoryIcon';
import {
  DEFAULT_TODAY,
  WEEKDAY_SHORT,
  WEEKDAYS,
  dayToGrid,
  formatDateKey,
  getDaysInMonth,
  getFirstWeekday,
  getISOWeekNumber,
  getMonthRowCount,
  gridToDay,
  isSameDay,
  seededRand,
} from '../lib/dateUtils';
import { drawDotMatrix, drawVolumetricOrb } from '../lib/orbCanvas';
import { WebGLFluidOrbRenderer } from '../lib/webglOrb';
import {
  buildHandDrawnSegmentPath,
  getEventsCoveringDate,
  getMonthMultiDaySegments,
  getSingleDayEvents,
  isMultiDayEvent,
} from '../lib/eventSpans';
import {
  CATEGORY_LIST,
  getGoogleColorHex,
  type CalendarEvent,
  type CalendarSettings,
  type EventCategoryKey,
  type EventsByDateKey,
  type OrbPlasmaPalette,
  type SourceFilterMode,
} from '../types/calendar';

// Fraction of the safe-area touchpad rectangle used to span the full 7x(5/6) calendar grid.
// Even on 'low' (1.0), every column & row is fully reachable inside the visible screen bounds.
const SENSITIVITY_BOX_SCALE = {
  high: 0.72,
  medium: 0.86,
  low: 0.98,
} as const;

interface MonthTransitionSnap {
  year: number;
  month: number;
  direction: 1 | -1;
  token: number;
}

interface OrbCalendarStageProps {
  viewYear: number;
  viewMonth: number; // 0-indexed
  focusedDay: number;
  events: EventsByDateKey;
  settings: CalendarSettings;
  orbPalette: OrbPlasmaPalette;
  paletteSpinCount: number;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onChangeYear: (nextYear: number) => void;
  onShufflePalette: () => void;
  onChangeSourceFilter: (mode: SourceFilterMode) => void;
  onToggleCategoryFilter: (key: EventCategoryKey) => void;
  onResetFilters: () => void;
  onJumpToday: () => void;
  onStartCreateEvent: () => void;
  onFocusDay: (day: number) => void;
  onOpenEditor: (day: number, originRect?: DOMRect | null) => void;
  onOpenSettings: () => void;
  isLandscape?: boolean;
}

export const OrbCalendarStage: React.FC<OrbCalendarStageProps> = ({
  viewYear,
  viewMonth,
  focusedDay,
  events,
  settings,
  orbPalette,
  paletteSpinCount,
  onPrevMonth,
  onNextMonth,
  onChangeYear,
  onShufflePalette,
  onChangeSourceFilter,
  onToggleCategoryFilter,
  onResetFilters,
  onJumpToday,
  onStartCreateEvent,
  onFocusDay,
  onOpenEditor,
  onOpenSettings,
  isLandscape = false,
}) => {
  const [lensExpanded, setLensExpanded] = useState(false);
  const [flashingWindow, setFlashingWindow] = useState(false);
  const [touchpadActive, setTouchpadActive] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [orbBackend, setOrbBackend] = useState<'webgl' | '2d'>('webgl');
  const [monthTransition, setMonthTransition] = useState<MonthTransitionSnap | null>(null);
  const filterWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!filterOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [filterOpen]);

  const disabledCategoryCount = CATEGORY_LIST.filter(
    (c) => !settings.categoryFilters[c.key]
  ).length;
  const hasActiveFilter = settings.sourceFilter !== 'all' || disabledCategoryCount > 0;

  const prevViewRef = useRef({ year: viewYear, month: viewMonth });
  const transitionTimerRef = useRef<number | null>(null);
  const transitionTokenRef = useRef(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<(HTMLDivElement | null)[]>([]);
  const touchpadSheetRef = useRef<HTMLElement | null>(null);
  const dotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglRendererRef = useRef<WebGLFluidOrbRenderer | null>(null);
  const orbBackendRef = useRef<'webgl' | '2d'>('webgl');
  orbBackendRef.current = orbBackend;
  const orbButtonRef = useRef<HTMLButtonElement | null>(null);
  const liveGridWrapRef = useRef<HTMLDivElement | null>(null);
  const activeWatermarkRef = useRef<HTMLDivElement | null>(null);
  const suppressClickAfterSwipeRef = useRef(false);
  const swipeRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    locked: 'none' | 'horizontal' | 'vertical';
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastX: 0,
    locked: 'none',
  });

  // Refs synced for the 60fps requestAnimationFrame loop (prevents React re-renders per frame)
  const paletteRef = useRef(orbPalette);
  const isDarkRef = useRef(settings.themeMode === 'dark');
  const viewYearRef = useRef(viewYear);
  const viewMonthRef = useRef(viewMonth);
  const focusedDayRef = useRef(focusedDay);
  const sensitivityRef = useRef(settings.sensitivity);
  const onFocusDayRef = useRef(onFocusDay);
  const onOpenEditorRef = useRef(onOpenEditor);

  paletteRef.current = orbPalette;
  isDarkRef.current = settings.themeMode === 'dark';
  viewYearRef.current = viewYear;
  viewMonthRef.current = viewMonth;
  focusedDayRef.current = focusedDay;
  sensitivityRef.current = settings.sensitivity;
  onFocusDayRef.current = onFocusDay;
  onOpenEditorRef.current = onOpenEditor;

  // Initialize WebGL fluid aurora orb renderer; cleanly switch to 2D canvas fallback if unavailable
  useEffect(() => {
    if (orbBackend !== 'webgl') {
      webglRendererRef.current?.dispose();
      webglRendererRef.current = null;
      return;
    }
    const canvas = orbCanvasRef.current;
    if (!canvas) return;

    const renderer = new WebGLFluidOrbRenderer(canvas, paletteRef.current, () => {
      setOrbBackend('2d');
    });
    if (!renderer.isReady()) {
      renderer.dispose();
      webglRendererRef.current = null;
      setOrbBackend('2d');
      return;
    }

    webglRendererRef.current = renderer;
    return () => {
      renderer.dispose();
      if (webglRendererRef.current === renderer) {
        webglRendererRef.current = null;
      }
    };
  }, [orbBackend]);

  const firstWeekday = getFirstWeekday(viewYear, viewMonth);
  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const rowCount = getMonthRowCount(viewYear, viewMonth);
  const totalSlots = rowCount * 7;
  const isoWeek = getISOWeekNumber(viewYear, viewMonth, Math.min(focusedDay, daysInMonth));

  const gridStateRef = useRef({
    rowCount,
    firstWeekday,
    daysInMonth,
  });
  gridStateRef.current = { rowCount, firstWeekday, daysInMonth };

  const animRef = useRef({
    targetLensCol: dayToGrid(focusedDay, viewYear, viewMonth).col,
    targetLensRow: dayToGrid(focusedDay, viewYear, viewMonth).row,
    currentLensCol: dayToGrid(focusedDay, viewYear, viewMonth).col,
    currentLensRow: dayToGrid(focusedDay, viewYear, viewMonth).row,
    lensStrength: 0,
    lensTargetStrength: 0,
    isHoldingOrb: false,
    hasMovedSincePress: false,
    inTwoSecWindow: false,
    windowTimeout: null as number | null,
    startPointerX: 0,
    startPointerY: 0,
    pointerPadX: 0.5,
    pointerPadY: 0.72,
    morphProgress: 0,
    morphTarget: 0,
    isTouchpadVisible: false,
    energyTime: 0,
    lastLensActive: false,
  });

  // Trigger dual-layer horizontal slide transition whenever month or year changes
  useEffect(() => {
    const prev = prevViewRef.current;
    if (prev.year === viewYear && prev.month === viewMonth) return;

    const prevTotal = prev.year * 12 + prev.month;
    const nextTotal = viewYear * 12 + viewMonth;
    const direction: 1 | -1 = nextTotal > prevTotal ? 1 : -1;

    transitionTokenRef.current += 1;
    const token = transitionTokenRef.current;
    setMonthTransition({
      year: prev.year,
      month: prev.month,
      direction,
      token,
    });
    prevViewRef.current = { year: viewYear, month: viewMonth };

    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      setMonthTransition((cur) => (cur && cur.token === token ? null : cur));
    }, 430);
  }, [viewYear, viewMonth]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  // Sync lens target coordinates whenever focusedDay or month changes externally
  useEffect(() => {
    const g = dayToGrid(focusedDay, viewYear, viewMonth);
    animRef.current.targetLensCol = g.col;
    animRef.current.targetLensRow = g.row;
    if (animRef.current.lensStrength < 0.05) {
      animRef.current.currentLensCol = g.col;
      animRef.current.currentLensRow = g.row;
    }
  }, [focusedDay, viewYear, viewMonth]);

  // Reset inline transforms when month grid row count changes
  useEffect(() => {
    cellRefs.current = cellRefs.current.slice(0, totalSlots);
    const stage = stageRef.current;
    if (stage && animRef.current.lensStrength < 0.02) {
      stage.style.gridTemplateColumns = 'repeat(7, minmax(0, 1fr))';
      stage.style.gridTemplateRows = `repeat(${rowCount}, minmax(${isLandscape ? 54 : 68}px, 1fr))`;
    }
  }, [totalSlots, rowCount, isLandscape]);

  // Event filter predicate shared across single-day dots, multi-day curves, and focused lens cards
  const isEventVisible = useMemo(() => {
    return (ev: CalendarEvent): boolean => {
      if (settings.sourceFilter === 'local' && ev.source !== 'local') return false;
      if (settings.sourceFilter === 'google' && ev.source !== 'google') return false;
      if (!settings.categoryFilters[ev.categoryIcon]) return false;
      return true;
    };
  }, [settings.sourceFilter, settings.categoryFilters]);

  const getVisibleSingleDayEvents = useMemo(() => {
    return (y: number, m: number, d: number): CalendarEvent[] => {
      const key = formatDateKey(y, m, d);
      return getSingleDayEvents(events, key).filter(isEventVisible);
    };
  }, [events, isEventVisible]);

  const getVisibleCoveringEvents = useMemo(() => {
    return (y: number, m: number, d: number) => {
      const key = formatDateKey(y, m, d);
      return getEventsCoveringDate(events, key).filter((item) => isEventVisible(item.event));
    };
  }, [events, isEventVisible]);

  const activeMonthSegments = useMemo(
    () => getMonthMultiDaySegments(events, viewYear, viewMonth, isEventVisible),
    [events, viewYear, viewMonth, isEventVisible]
  );

  const isViewingToday =
    viewYear === DEFAULT_TODAY.year &&
    viewMonth === DEFAULT_TODAY.month &&
    focusedDay === DEFAULT_TODAY.day;

  // Helper to get a day cell's current bounding rectangle for Zoom-In editor transitions
  const getCellRectForDay = (day: number): DOMRect | null => {
    const first = getFirstWeekday(viewYear, viewMonth);
    const slot = first + (day - 1);
    const el = cellRefs.current[slot];
    return el ? el.getBoundingClientRect() : null;
  };

  // Main 60fps animation loop for Orb + Touchpad + Fisheye Grid
  useEffect(() => {
    let rafId = 0;

    const updateFisheyeFrame = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const a = animRef.current;
      const ease = a.lensStrength;
      const rows = gridStateRef.current.rowCount;

      const colTracks: string[] = [];
      for (let c = 0; c < 7; c++) {
        const d = c - a.currentLensCol;
        const lensW = 0.3 + 7.2 * Math.exp(-(d * d) / 0.58);
        const weight = 1 + (lensW - 1) * ease;
        colTracks.push(`${weight.toFixed(3)}fr`);
      }

      const rowTracks: string[] = [];
      for (let r = 0; r < rows; r++) {
        const d = r - a.currentLensRow;
        const lensW = 0.3 + 5.8 * Math.exp(-(d * d) / 0.58);
        const weight = 1 + (lensW - 1) * ease;
        rowTracks.push(`${weight.toFixed(3)}fr`);
      }

      stage.style.gridTemplateColumns = colTracks.join(' ');
      stage.style.gridTemplateRows = rowTracks.join(' ');

      const cells = cellRefs.current;
      const fd = focusedDayRef.current;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (!cell) continue;
        if (ease < 0.005) {
          cell.style.transform = '';
          cell.style.filter = '';
          cell.style.opacity = '';
          continue;
        }
        const c = i % 7;
        const r = Math.floor(i / 7);
        const dx = c - a.currentLensCol;
        const dy = r - a.currentLensRow;
        const dist = Math.hypot(dx, dy);
        const cellDay = cell.dataset.day ? parseInt(cell.dataset.day, 10) : -1;

        if (cellDay === fd && ease > 0.25) {
          const z = (14 * ease).toFixed(1);
          cell.style.transform = `perspective(640px) translateZ(${z}px)`;
          cell.style.filter = 'blur(0px)';
          cell.style.opacity = '1';
        } else {
          const norm = Math.min(1, dist / 3.4);
          const rotY = Math.max(-26, Math.min(26, dx * 8.5)) * ease;
          const rotX = Math.max(-26, Math.min(26, -dy * 8.5)) * ease;
          const skewX = Math.max(-12, Math.min(12, dx * dy * 2.8)) * ease;
          const blurPx = ((0.3 + norm * 1.9) * ease).toFixed(2);
          const opacity = 1 - (1 - Math.max(0.38, 0.9 - norm * 0.48)) * ease;

          cell.style.transform = `perspective(440px) rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) skewX(${skewX.toFixed(1)}deg)`;
          cell.style.filter = `blur(${blurPx}px)`;
          cell.style.opacity = opacity.toFixed(2);
        }
      }
    };

    const tick = () => {
      const a = animRef.current;
      a.energyTime += a.inTwoSecWindow ? 0.11 : 0.032;

      // Morph progress for dot-matrix touchpad
      const morphDiff = a.morphTarget - a.morphProgress;
      if (Math.abs(morphDiff) > 0.004) {
        a.morphProgress += morphDiff * 0.16;
      } else {
        a.morphProgress = a.morphTarget;
        if (a.morphTarget === 0 && a.isTouchpadVisible) {
          a.isTouchpadVisible = false;
          setTouchpadActive(false);
        }
      }

      // Fisheye lens progress
      const sDiff = a.lensTargetStrength - a.lensStrength;
      if (Math.abs(sDiff) > 0.003) {
        a.lensStrength += sDiff * 0.16;
      } else {
        a.lensStrength = a.lensTargetStrength;
      }
      a.currentLensCol += (a.targetLensCol - a.currentLensCol) * 0.22;
      a.currentLensRow += (a.targetLensRow - a.currentLensRow) * 0.22;

      const nowLensActive = a.lensStrength > 0.35;
      if (nowLensActive !== a.lastLensActive) {
        a.lastLensActive = nowLensActive;
        setLensExpanded(nowLensActive);
      }

      if (a.lensStrength > 0.003 || Math.abs(sDiff) > 0.003) {
        updateFisheyeFrame();
      }

      // Draw fluid aurora orb (WebGL shader primary, Canvas 2D automatic fallback)
      const orbCanvas = orbCanvasRef.current;
      const orbVisibility = a.isHoldingOrb
        ? 0
        : Math.max(0, Math.min(1, 1 - a.morphProgress / 0.72));
      const flashBoost = a.inTwoSecWindow
        ? 0.5 + 0.5 * Math.sin(a.energyTime * 2.4)
        : 0;

      if (orbCanvas && orbBackendRef.current === 'webgl') {
        const renderer = webglRendererRef.current;
        if (renderer && renderer.isReady()) {
          const rect = orbCanvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            if (orbVisibility > 0.005) {
              const ok = renderer.render(
                rect.width,
                rect.height,
                a.energyTime,
                flashBoost,
                paletteRef.current,
                isDarkRef.current,
                orbVisibility
              );
              if (!ok) {
                setOrbBackend('2d');
              }
            } else {
              renderer.clear();
            }
          }
        }
      } else if (orbCanvas && orbVisibility > 0.005) {
        const rect = orbCanvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = window.devicePixelRatio || 1;
          const targetW = Math.round(rect.width * dpr);
          const targetH = Math.round(rect.height * dpr);
          if (orbCanvas.width !== targetW || orbCanvas.height !== targetH) {
            orbCanvas.width = targetW;
            orbCanvas.height = targetH;
          }
          const ctx = orbCanvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, rect.width, rect.height);
            drawVolumetricOrb(
              ctx,
              rect.width,
              rect.height,
              a.energyTime,
              flashBoost,
              paletteRef.current,
              isDarkRef.current,
              orbVisibility
            );
          }
        }
      } else if (orbCanvas) {
        const ctx = orbCanvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, orbCanvas.width, orbCanvas.height);
      }

      // Draw dot-matrix touchpad when active
      const dotCanvas = dotCanvasRef.current;
      if (dotCanvas && (a.isTouchpadVisible || a.morphProgress > 0.005)) {
        const rect = dotCanvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = window.devicePixelRatio || 1;
          const targetW = Math.round(rect.width * dpr);
          const targetH = Math.round(rect.height * dpr);
          if (dotCanvas.width !== targetW || dotCanvas.height !== targetH) {
            dotCanvas.width = targetW;
            dotCanvas.height = targetH;
          }
          const ctx = dotCanvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, rect.width, rect.height);
            drawDotMatrix(
              ctx,
              rect.width,
              rect.height,
              a.morphProgress,
              a.energyTime,
              a.pointerPadX,
              a.pointerPadY,
              paletteRef.current
            );
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (animRef.current.windowTimeout !== null) {
        window.clearTimeout(animRef.current.windowTimeout);
      }
    };
  }, []);

  // Global pointer move & up listeners for screen-safe dynamically calibrated touchpad
  useEffect(() => {
    const startTwoSecondWindow = () => {
      const a = animRef.current;
      a.inTwoSecWindow = true;
      setFlashingWindow(true);
      if (a.windowTimeout !== null) window.clearTimeout(a.windowTimeout);
      a.windowTimeout = window.setTimeout(() => {
        if (animRef.current.inTwoSecWindow) {
          animRef.current.inTwoSecWindow = false;
          animRef.current.lensTargetStrength = 0;
          setFlashingWindow(false);
        }
      }, 2200);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const a = animRef.current;
      if (!a.isHoldingOrb) return;

      const sheet = touchpadSheetRef.current;
      if (sheet) {
        const rect = sheet.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          a.pointerPadX = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
          a.pointerPadY = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));

          // Avoid jumping away from the currently focused day before deliberate dragging begins
          if (!a.hasMovedSincePress) {
            const dist = Math.hypot(
              e.clientX - a.startPointerX,
              e.clientY - a.startPointerY
            );
            if (dist < 10) return;
            a.hasMovedSincePress = true;
          }

          // Dynamic safe-area calibration:
          // Keep the entire active grid strictly inside the visible screen bounds
          // with generous bottom margin so fingers NEVER need to leave the viewport.
          const scale = SENSITIVITY_BOX_SCALE[sensitivityRef.current];
          const bottomSafeLimit = Math.min(rect.bottom, window.innerHeight);
          const bottomMargin = Math.max(54, Math.min(82, rect.height * 0.2));
          const topMargin = Math.max(22, rect.height * 0.08);

          const fullSafeTop = rect.top + topMargin;
          const fullSafeBottom = Math.max(fullSafeTop + 80, bottomSafeLimit - bottomMargin);
          const fullSafeH = fullSafeBottom - fullSafeTop;
          const activeH = fullSafeH * scale;
          const activeTop = fullSafeTop + (fullSafeH - activeH) * 0.5;

          const sideMargin = Math.max(20, rect.width * 0.07);
          const leftSafeLimit = Math.max(rect.left, 0);
          const rightSafeLimit = Math.min(rect.right, window.innerWidth);
          const fullSafeLeft = leftSafeLimit + sideMargin;
          const fullSafeRight = Math.max(fullSafeLeft + 100, rightSafeLimit - sideMargin);
          const fullSafeW = fullSafeRight - fullSafeLeft;
          const activeW = fullSafeW * scale;
          const activeLeft = fullSafeLeft + (fullSafeW - activeW) * 0.5;

          const normX = Math.max(0, Math.min(1, (e.clientX - activeLeft) / activeW));
          const normY = Math.max(0, Math.min(1, (e.clientY - activeTop) / activeH));

          const rawCol = Math.round(normX * 6);
          const rawRow = Math.round(normY * (gridStateRef.current.rowCount - 1));

          const nextDay = gridToDay(rawCol, rawRow, viewYearRef.current, viewMonthRef.current);
          if (nextDay !== focusedDayRef.current) {
            focusedDayRef.current = nextDay;
            const g = dayToGrid(nextDay, viewYearRef.current, viewMonthRef.current);
            a.targetLensCol = g.col;
            a.targetLensRow = g.row;
            onFocusDayRef.current(nextDay);
          }
        }
      }
    };

    const handlePointerUp = () => {
      const a = animRef.current;
      if (!a.isHoldingOrb) return;
      a.isHoldingOrb = false;
      a.hasMovedSincePress = false;
      a.morphTarget = 0;
      const g = dayToGrid(focusedDayRef.current, viewYearRef.current, viewMonthRef.current);
      a.targetLensCol = g.col;
      a.targetLensRow = g.row;
      startTwoSecondWindow();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const a = animRef.current;
    if (a.inTwoSecWindow) {
      if (a.windowTimeout !== null) window.clearTimeout(a.windowTimeout);
      a.inTwoSecWindow = false;
      a.lensTargetStrength = 0;
      setFlashingWindow(false);
      onOpenEditorRef.current(
        focusedDayRef.current,
        getCellRectForDay(focusedDayRef.current)
      );
      return;
    }

    a.isHoldingOrb = true;
    a.hasMovedSincePress = false;
    a.isTouchpadVisible = true;
    a.morphTarget = 1;
    a.lensTargetStrength = 1;
    a.startPointerX = e.clientX;
    a.startPointerY = e.clientY;
    const g = dayToGrid(focusedDayRef.current, viewYearRef.current, viewMonthRef.current);
    a.targetLensCol = g.col;
    a.targetLensRow = g.row;
    const sheetRect = touchpadSheetRef.current?.getBoundingClientRect();
    if (sheetRect && sheetRect.width > 0 && sheetRect.height > 0) {
      a.pointerPadX = Math.max(0.08, Math.min(0.92, (e.clientX - sheetRect.left) / sheetRect.width));
      a.pointerPadY = Math.max(0.12, Math.min(0.92, (e.clientY - sheetRect.top) / sheetRect.height));
    } else {
      a.pointerPadX = 0.5;
      a.pointerPadY = 0.78;
    }
    setTouchpadActive(true);

    try {
      orbButtonRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Safe to ignore on synthetic events
    }
  };

  const resetSwipeVisual = (animateBack: boolean) => {
    const gridEl = liveGridWrapRef.current;
    const wmEl = activeWatermarkRef.current;
    if (gridEl) {
      gridEl.style.transition = animateBack
        ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
        : '';
      gridEl.style.transform = animateBack ? 'translate3d(0px, 0, 0)' : '';
    }
    if (wmEl) {
      wmEl.style.transition = animateBack
        ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
        : '';
      wmEl.style.transform = animateBack ? 'translate3d(0px, 0, 0)' : '';
    }
    if (animateBack) {
      window.setTimeout(() => {
        if (swipeRef.current.active) return;
        if (liveGridWrapRef.current) {
          liveGridWrapRef.current.style.transition = '';
          liveGridWrapRef.current.style.transform = '';
        }
        if (activeWatermarkRef.current) {
          activeWatermarkRef.current.style.transition = '';
          activeWatermarkRef.current.style.transform = '';
        }
      }, 230);
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (touchpadActive || animRef.current.lensTargetStrength > 0.2) return;
    const target = e.target as Node | null;
    if (target && orbButtonRef.current?.contains(target)) return;
    if (target && touchpadSheetRef.current?.contains(target)) return;

    swipeRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      lastX: e.clientX,
      locked: 'none',
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = swipeRef.current;
    if (!s.active || s.pointerId !== e.pointerId) return;
    if (touchpadActive || animRef.current.lensTargetStrength > 0.2) {
      s.active = false;
      resetSwipeVisual(false);
      return;
    }

    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;
    s.lastX = e.clientX;

    if (s.locked === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        s.locked = 'horizontal';
        suppressClickAfterSwipeRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unavailable
        }
      } else {
        s.locked = 'vertical';
        return;
      }
    }

    if (s.locked !== 'horizontal') return;

    // Gentle rubbery horizontal drag feedback + watermark parallax
    const dampedX = Math.max(-140, Math.min(140, dx * 0.72));
    if (liveGridWrapRef.current) {
      liveGridWrapRef.current.style.transition = 'none';
      liveGridWrapRef.current.style.transform = `translate3d(${dampedX}px, 0, 0)`;
    }
    if (activeWatermarkRef.current) {
      activeWatermarkRef.current.style.transition = 'none';
      activeWatermarkRef.current.style.transform = `translate3d(${dampedX * 0.35}px, 0, 0)`;
    }
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const s = swipeRef.current;
    if (!s.active || s.pointerId !== e.pointerId) return;
    const wasHorizontal = s.locked === 'horizontal';
    const dx = s.lastX - s.startX;
    const elapsed = Math.max(16, performance.now() - s.startTime);
    const vx = dx / elapsed;

    s.active = false;
    s.pointerId = null;
    s.locked = 'none';

    if (!wasHorizontal) return;

    const shouldNext = dx <= -52 || (dx <= -26 && vx <= -0.35);
    const shouldPrev = dx >= 52 || (dx >= 26 && vx >= 0.35);

    if (shouldNext) {
      resetSwipeVisual(false);
      onNextMonth();
    } else if (shouldPrev) {
      resetSwipeVisual(false);
      onPrevMonth();
    } else {
      resetSwipeVisual(true);
    }

    // Clear trailing click guard shortly after pointerup
    window.setTimeout(() => {
      suppressClickAfterSwipeRef.current = false;
    }, 60);
  };

  const handleCellClick = (day: number, cellEl: HTMLDivElement | null) => {
    if (suppressClickAfterSwipeRef.current) {
      suppressClickAfterSwipeRef.current = false;
      return;
    }
    const isAlreadyFocused = day === focusedDay;
    onFocusDay(day);
    const g = dayToGrid(day, viewYear, viewMonth);
    animRef.current.targetLensCol = g.col;
    animRef.current.targetLensRow = g.row;

    if (animRef.current.lensTargetStrength > 0.5) {
      if (isAlreadyFocused) {
        animRef.current.lensTargetStrength = 0;
      }
    } else if (isAlreadyFocused) {
      onOpenEditor(day, cellEl?.getBoundingClientRect() || getCellRectForDay(day));
    }
  };

  // Render an outgoing month grid snapshot cleanly for dual-layer sliding transitions
  const renderSnapshotGrid = (snap: MonthTransitionSnap) => {
    const snapFirst = getFirstWeekday(snap.year, snap.month);
    const snapDays = getDaysInMonth(snap.year, snap.month);
    const snapRows = getMonthRowCount(snap.year, snap.month);
    const snapTotal = snapRows * 7;
    const exitClass =
      snap.direction > 0 ? 'orb-month-exit-next' : 'orb-month-exit-prev';

    const snapSegments = getMonthMultiDaySegments(
      events,
      snap.year,
      snap.month,
      isEventVisible
    );

    return (
      <div
        key={`snap-${snap.token}`}
        aria-hidden="true"
        className={`absolute inset-0 z-20 ${
          isLandscape ? 'px-5 pb-24' : 'px-2 pb-28'
        } pointer-events-none flex flex-col ${exitClass}`}
      >
        <div className="relative flex-1 min-h-0 flex flex-col">
          <div
            className="grid gap-1.5 flex-1 min-h-0"
            style={{
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gridTemplateRows: `repeat(${snapRows}, minmax(${isLandscape ? 54 : 68}px, 1fr))`,
            }}
          >
            {Array.from({ length: snapTotal }).map((_, slot) => {
              const day = slot - snapFirst + 1;
              if (day < 1 || day > snapDays) {
                return (
                  <div
                    key={`snap-empty-${slot}`}
                    className="rounded-2xl bg-orb-surface-low-40/45"
                  />
                );
              }
              const isToday = isSameDay(
                { year: snap.year, month: snap.month, day },
                DEFAULT_TODAY
              );
              const dayEvents = getVisibleSingleDayEvents(snap.year, snap.month, day);

              return (
                <div
                  key={`snap-day-${day}`}
                  className={`rounded-2xl relative p-1.5 lg:p-2 flex flex-col items-center ${
                    isToday ? 'bg-orb-surface-lowest/78' : 'bg-orb-surface-low/62'
                  }`}
                >
                  <span
                    className={
                      isToday
                        ? 'inline-flex items-center justify-center w-6 h-6 lg:w-7 lg:h-7 rounded-full bg-orb-primary text-orb-on-primary font-mono text-xs tabular-nums shrink-0 font-medium'
                        : 'font-mono text-xs text-orb-on-surface tabular-nums pt-0.5 shrink-0'
                    }
                  >
                    {day}
                  </span>
                  <div className="relative w-full flex-1 mt-0.5">
                    {dayEvents.map((ev, idx) => {
                      const r1 = seededRand(day * 37 + idx * 13 + 1 + snap.month * 7);
                      const r2 = seededRand(day * 53 + idx * 29 + 2 + snap.year);
                      const r3 = seededRand(day * 71 + idx * 19 + 3);
                      const leftPct = 16 + r1 * 64;
                      const topPct = 14 + r2 * 64;
                      const sizePx =
                        dayEvents.length >= 4
                          ? 6 + Math.round(r3 * 2)
                          : 7 + Math.round(r3 * 2);

                      return (
                        <span
                          key={ev.id}
                          className="absolute rounded-full"
                          style={{
                            backgroundColor: getGoogleColorHex(ev.colorId),
                            left: `${leftPct.toFixed(1)}%`,
                            top: `${topPct.toFixed(1)}%`,
                            width: `${sizePx}px`,
                            height: `${sizePx}px`,
                            transform: `translate(-50%, -50%) scale(${(0.9 + r3 * 0.22).toFixed(2)})`,
                            opacity: Number((0.88 + r1 * 0.12).toFixed(2)),
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {snapSegments.length > 0 && (
            <svg
              aria-hidden="true"
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible"
            >
              {snapSegments.map((seg) => (
                <path
                  key={seg.key}
                  d={buildHandDrawnSegmentPath(seg, snapRows)}
                  fill="none"
                  stroke={getGoogleColorHex(seg.event.colorId)}
                  strokeWidth={7.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  opacity={settings.themeMode === 'dark' ? 0.9 : 0.84}
                />
              ))}
            </svg>
          )}
        </div>
      </div>
    );
  };

  const incomingGridAnim = monthTransition
    ? monthTransition.direction > 0
      ? 'orb-month-enter-next'
      : 'orb-month-enter-prev'
    : '';

  const incomingWatermarkAnim = monthTransition
    ? monthTransition.direction > 0
      ? 'orb-watermark-enter-next'
      : 'orb-watermark-enter-prev'
    : '';

  const effectiveOrbPos = isLandscape ? settings.orbPosition : 'center';
  const touchpadAnchorClass =
    effectiveOrbPos === 'left'
      ? 'left-0 translate-x-0'
      : effectiveOrbPos === 'right'
      ? 'left-full -translate-x-full'
      : 'left-1/2 -translate-x-1/2';
  const orbAnchorClass =
    effectiveOrbPos === 'left'
      ? 'left-4 translate-x-0'
      : effectiveOrbPos === 'right'
      ? 'left-[calc(100%-7rem)] translate-x-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <div
      className={`relative flex flex-col flex-1 min-h-0 h-full overflow-hidden select-none ${
        isLandscape
          ? 'rounded-3xl bg-orb-surface-lowest/70 border border-orb-outline-variant/40'
          : ''
      }`}
    >
      {/* Compact Header with Inline Year Scrubber & Calendar Source Switcher */}
      <header
        className={`relative z-40 bg-orb-surface-90 backdrop-blur-md pt-3.5 pb-2.5 flex flex-col gap-2 shrink-0 ${
          isLandscape ? 'px-5' : 'px-3.5 sm:px-4'
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-baseline gap-1.5 min-w-0 shrink">
            <InlineYearScrubber year={viewYear} onChangeYear={onChangeYear} />
            <button
              type="button"
              onClick={onJumpToday}
              aria-label="回到今天"
              title={isViewingToday ? '目前位於今天' : '點擊回到今天'}
              className={`self-center inline-flex items-center justify-center w-5 h-5 rounded-full transition-all duration-200 active:scale-90 cursor-pointer shrink-0 ${
                isViewingToday ? 'opacity-45 hover:opacity-80' : 'opacity-100 hover:scale-110'
              }`}
            >
              <span
                className={`block rounded-full transition-all duration-200 ${
                  isViewingToday
                    ? 'w-1.5 h-1.5 bg-orb-outline'
                    : 'w-2.5 h-2.5 bg-orb-primary ring-2 ring-orb-primary/25'
                }`}
              />
            </button>
            <span className="hidden sm:inline font-mono text-xs text-orb-primary tabular-nums whitespace-nowrap shrink-0 ml-1">
              第 {isoWeek} 週
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onPrevMonth}
              aria-label="上個月"
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-orb-surface-low text-orb-on-surface transition-all duration-150 hover:bg-orb-surface-high active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onNextMonth}
              aria-label="下個月"
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-orb-surface-low text-orb-on-surface transition-all duration-150 hover:bg-orb-surface-high active:scale-90 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onShufflePalette}
              aria-label="隨機配色"
              title="切換調和配色"
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-orb-surface-low text-orb-on-surface transition-all duration-150 hover:bg-orb-surface-high active:scale-90 cursor-pointer"
            >
              <Palette
                className="w-4 h-4 transition-transform duration-300"
                style={{ transform: `rotate(${paletteSpinCount * 180}deg)` }}
              />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="同步與設定"
              title="同步與設定"
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-orb-surface-low text-orb-on-surface transition-all duration-150 hover:bg-orb-surface-high active:scale-90 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Composite Filter Popover Trigger & Today Jump */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div ref={filterWrapRef} className="relative flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setFilterOpen((o) => !o)}
              aria-expanded={filterOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-xs font-semibold transition-all duration-200 hover:opacity-90 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                hasActiveFilter || filterOpen
                  ? 'bg-orb-primary text-orb-on-primary'
                  : 'bg-orb-surface-mid text-orb-on-surface hover:bg-orb-surface-high'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>篩選</span>
              {hasActiveFilter && (
                <span className="font-mono text-[10px] opacity-90 tabular-nums">
                  ·{' '}
                  {settings.sourceFilter === 'local'
                    ? '本機'
                    : settings.sourceFilter === 'google'
                    ? 'Google'
                    : `${CATEGORY_LIST.length - disabledCategoryCount}類`}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onStartCreateEvent}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-orb-primary text-orb-on-primary font-label text-xs font-semibold transition-all duration-150 hover:opacity-90 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>新增行程</span>
            </button>

            {/* Smooth animated Filter Panel */}
            <div
              className={`absolute left-0 top-full mt-2 w-[280px] sm:w-[300px] rounded-3xl bg-orb-surface-lowest/95 backdrop-blur-md border border-orb-outline-variant/40 shadow-2xl p-3.5 flex flex-col gap-3 z-50 origin-top-left transition-all duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                filterOpen
                  ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 scale-95 -translate-y-1.5 pointer-events-none'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-orb-on-surface">來源篩選</span>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="text-[11px] font-semibold text-orb-primary hover:underline cursor-pointer"
                  >
                    重設篩選
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-orb-surface-low">
                {(
                  [
                    { value: 'all', label: '兩者皆顯示' },
                    { value: 'local', label: '僅本機' },
                    { value: 'google', label: '僅 Google' },
                  ] as { value: SourceFilterMode; label: string }[]
                ).map((opt) => {
                  const active = settings.sourceFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeSourceFilter(opt.value)}
                      className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-orb-surface-lowest text-orb-on-surface shadow-sm'
                          : 'text-orb-on-surface-variant hover:text-orb-on-surface'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-orb-on-surface">行程類型</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {CATEGORY_LIST.map((cat) => {
                    const checked = settings.categoryFilters[cat.key];
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => onToggleCategoryFilter(cat.key)}
                        className={`relative flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-2xl text-[11px] font-semibold transition-all duration-150 cursor-pointer ${
                          checked
                            ? 'bg-orb-surface-mid text-orb-on-surface ring-1 ring-orb-primary/40'
                            : 'bg-orb-surface-low/50 text-orb-outline opacity-60 hover:opacity-90'
                        }`}
                      >
                        <CategoryIcon category={cat.key} className="w-4 h-4" />
                        <span>{cat.label}</span>
                        {checked && (
                          <Check className="w-3 h-3 text-orb-primary absolute top-1.5 right-1.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Weekday Header */}
      <div
        className={`relative z-30 py-1.5 grid grid-cols-7 text-center shrink-0 ${
          isLandscape ? 'bg-transparent px-5' : 'bg-orb-surface-90 px-2'
        }`}
      >
        {WEEKDAY_SHORT.map((label, idx) => (
          <span
            key={label}
            className={`font-label text-xs font-semibold ${
              idx === 0 || idx === 6 ? 'text-orb-tertiary' : 'text-orb-on-surface-variant'
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      {/* Main Calendar Viewport with Full-Bleed Soft-Focus Month Watermark, Swipe Navigation & Dual-Layer Slide */}
      <main
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
        className="relative flex-1 min-h-0 overflow-hidden flex flex-col touch-pan-y select-none"
      >
        {/* Outgoing giant blurred month watermark (parallax slide, centered within calendar grid bounds) */}
        {monthTransition && (
          <div
            key={`wm-exit-${monthTransition.token}`}
            aria-hidden="true"
            className={`orb-watermark-base pointer-events-none select-none absolute inset-0 z-10 flex items-center justify-center font-headline font-bold tabular-nums text-orb-primary ${
              isLandscape ? 'px-5 pb-24' : 'px-2 pb-28'
            } ${
              monthTransition.direction > 0
                ? 'orb-watermark-exit-next'
                : 'orb-watermark-exit-prev'
            }`}
            style={{
              fontSize: 'clamp(240px, min(72vw, 70vh), 580px)',
              lineHeight: 0.78,
            }}
          >
            <span className="block -translate-y-[0.03em]">
              {monthTransition.month + 1}
            </span>
          </div>
        )}

        {/* Active giant blurred month watermark (centered within calendar grid bounds) */}
        <div
          ref={activeWatermarkRef}
          key={`wm-enter-${viewYear}-${viewMonth}`}
          aria-hidden="true"
          className={`orb-watermark-base pointer-events-none select-none absolute inset-0 z-10 flex items-center justify-center font-headline font-bold tabular-nums text-orb-primary ${
            isLandscape ? 'px-5 pb-24' : 'px-2 pb-28'
          } ${incomingWatermarkAnim}`}
          style={{
            fontSize: 'clamp(240px, min(72vw, 70vh), 580px)',
            lineHeight: 0.78,
          }}
        >
          <span className="block -translate-y-[0.03em]">
            {viewMonth + 1}
          </span>
        </div>

        {/* Outgoing month grid snapshot */}
        {monthTransition && renderSnapshotGrid(monthTransition)}

        {/* Live interactive incoming month grid */}
        <div
          ref={liveGridWrapRef}
          key={`grid-${viewYear}-${viewMonth}`}
          className={`relative z-20 flex-1 min-h-0 ${
            isLandscape ? 'px-5 pb-24' : 'px-2 pb-28'
          } flex flex-col ${incomingGridAnim}`}
        >
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div
              ref={stageRef}
              className="calendar-stage relative grid gap-1.5 flex-1 min-h-0"
              style={{
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gridTemplateRows: `repeat(${rowCount}, minmax(${isLandscape ? 54 : 68}px, 1fr))`,
              }}
            >
              {Array.from({ length: totalSlots }).map((_, slot) => {
                const day = slot - firstWeekday + 1;
                if (day < 1 || day > daysInMonth) {
                  return (
                    <div
                      key={`empty-${slot}`}
                      ref={(el) => {
                        cellRefs.current[slot] = el;
                      }}
                      className="day-cell rounded-2xl bg-orb-surface-low-40/45"
                    />
                  );
                }

                const isToday = isSameDay(
                  { year: viewYear, month: viewMonth, day },
                  DEFAULT_TODAY
                );
                const isSelected = day === focusedDay;
                const isFocusedLens = lensExpanded && isSelected;
                const singleDayEvents = getVisibleSingleDayEvents(viewYear, viewMonth, day);
                const coveringEvents = getVisibleCoveringEvents(viewYear, viewMonth, day);
                const weekday = WEEKDAYS[new Date(viewYear, viewMonth, day).getDay()];
                const isCompact = coveringEvents.length >= 4;

                return (
                  <div
                    key={`day-${day}`}
                    data-day={day}
                    ref={(el) => {
                      cellRefs.current[slot] = el;
                    }}
                    onClick={(e) => handleCellClick(day, e.currentTarget)}
                    role="button"
                    tabIndex={0}
                    aria-label={`${viewMonth + 1}月${day}日 ${weekday}，${coveringEvents.length} 項行程`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleCellClick(day, e.currentTarget);
                      }
                    }}
                    className={`day-cell cursor-pointer relative focus:outline-none focus-visible:ring-2 focus-visible:ring-orb-primary ${
                      isFocusedLens
                        ? 'is-focused bg-orb-surface-lowest/92 backdrop-blur-[2px] rounded-3xl'
                        : isSelected
                        ? 'bg-orb-surface-lowest/80 rounded-2xl ring-1.5 ring-orb-primary/50'
                        : isToday
                        ? 'bg-orb-surface-lowest/78 rounded-2xl'
                        : 'bg-orb-surface-low/62 hover:bg-orb-surface-mid/75 rounded-2xl'
                    }`}
                  >
                    {/* Normal View: day number + hand-scattered single-day dots */}
                    <div
                      className={`cell-normal-view absolute inset-0 p-1.5 lg:p-2 flex flex-col items-center ${
                        isFocusedLens
                          ? 'opacity-0 scale-90 pointer-events-none'
                          : 'opacity-100 scale-100'
                      }`}
                    >
                      <span
                        className={
                          isToday
                            ? 'inline-flex items-center justify-center w-6 h-6 lg:w-7 lg:h-7 rounded-full bg-orb-primary text-orb-on-primary font-mono text-xs tabular-nums shrink-0 font-medium transition-transform duration-200'
                            : isSelected
                            ? 'inline-flex items-center justify-center w-6 h-6 lg:w-7 lg:h-7 rounded-full bg-orb-surface-mid text-orb-primary font-mono text-xs tabular-nums shrink-0 font-semibold transition-colors duration-200'
                            : 'font-mono text-xs text-orb-on-surface tabular-nums pt-0.5 shrink-0'
                        }
                      >
                        {day}
                      </span>

                      <div className="relative w-full flex-1 mt-0.5">
                        {singleDayEvents.map((ev, idx) => {
                          const r1 = seededRand(day * 37 + idx * 13 + 1 + viewMonth * 7);
                          const r2 = seededRand(day * 53 + idx * 29 + 2 + viewYear);
                          const r3 = seededRand(day * 71 + idx * 19 + 3);
                          const leftPct = 16 + r1 * 64;
                          const topPct = 14 + r2 * 64;
                          const sizePx =
                            singleDayEvents.length >= 4
                              ? 6 + Math.round(r3 * 2)
                              : 7 + Math.round(r3 * 2);

                          return (
                            <span
                              key={ev.id}
                              className="absolute rounded-full transition-opacity duration-200"
                              style={{
                                backgroundColor: getGoogleColorHex(ev.colorId),
                                left: `${leftPct.toFixed(1)}%`,
                                top: `${topPct.toFixed(1)}%`,
                                width: `${sizePx}px`,
                                height: `${sizePx}px`,
                                transform: `translate(-50%, -50%) scale(${(0.9 + r3 * 0.22).toFixed(2)})`,
                                opacity: Number((0.88 + r1 * 0.12).toFixed(2)),
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {/* Detail View: giant translucent date watermark behind 60% frosted-glass event cards */}
                    <div
                      className={`cell-detail-view absolute inset-0 p-2 lg:p-3 flex flex-col gap-1.5 ${
                        isFocusedLens
                          ? 'opacity-100 scale-100'
                          : 'opacity-0 scale-95 pointer-events-none'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center font-headline font-bold tabular-nums text-orb-primary"
                        style={{
                          fontSize: 'clamp(112px, 34vw, 176px)',
                          lineHeight: 1,
                          opacity: 0.22,
                        }}
                      >
                        {day}
                      </div>

                      <div className="relative z-10 flex-1 flex flex-col gap-1.5 overflow-hidden justify-stretch min-h-0">
                        {coveringEvents.length === 0 ? (
                          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 text-center">
                            <CalendarCheck2 className="w-6 h-6 text-orb-outline" />
                            <p className="text-sm text-orb-on-surface-variant">本日尚無行程</p>
                          </div>
                        ) : (
                          coveringEvents.slice(0, 5).map(({ event: ev, originDateKey }) => {
                            const evHex = getGoogleColorHex(ev.colorId);
                            const multiDay = isMultiDayEvent(originDateKey, ev);
                            const shortRange = multiDay
                              ? `${originDateKey.slice(5).replace('-', '/')}–${ev.endDate!.slice(5).replace('-', '/')}`
                              : null;

                            return (
                              <div
                                key={`${originDateKey}-${ev.id}`}
                                className={`flex-1 flex items-center gap-2 px-2.5 ${
                                  isCompact ? 'py-1' : 'py-1.5'
                                } rounded-xl bg-orb-surface-low/60 backdrop-blur-[3px] ring-1 ring-orb-outline-variant/20 min-h-0 transition-colors duration-200`}
                              >
                                <span
                                  className="w-1 self-stretch rounded-full shrink-0"
                                  style={{ backgroundColor: evHex }}
                                />
                                <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="inline-flex items-center gap-1 min-w-0">
                                      <CategoryIcon
                                        category={ev.categoryIcon}
                                        className="w-3.5 h-3.5 shrink-0 text-orb-on-surface-variant"
                                      />
                                      <span className="text-xs lg:text-sm font-semibold text-orb-on-surface truncate">
                                        {ev.title}
                                      </span>
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold shrink-0 whitespace-nowrap ${
                                        ev.source === 'google'
                                          ? 'text-orb-secondary'
                                          : 'text-orb-on-surface-variant'
                                      }`}
                                    >
                                      {ev.source === 'google' ? 'Google' : '本機'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-orb-on-surface-variant min-w-0 text-[11px]">
                                    <span className="font-mono text-orb-primary tabular-nums shrink-0">
                                      {shortRange ? `${shortRange} · ` : ''}
                                      {ev.isAllDay
                                        ? '全日'
                                        : ev.endTime
                                        ? `${ev.time}–${ev.endTime}`
                                        : ev.time}
                                    </span>
                                    {ev.place && (
                                      <span className="truncate">· {ev.place}</span>
                                    )}
                                  </div>
                                  {!isCompact && ev.note && (
                                    <span className="text-[11px] text-orb-outline truncate">
                                      {ev.note}
                                    </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {activeMonthSegments.length > 0 && (
            <svg
              aria-hidden="true"
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className={`absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible transition-opacity duration-200 ${
                lensExpanded ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {activeMonthSegments.map((seg) => (
                <path
                  key={seg.key}
                  d={buildHandDrawnSegmentPath(seg, rowCount)}
                  fill="none"
                  stroke={getGoogleColorHex(seg.event.colorId)}
                  strokeWidth={7.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  opacity={settings.themeMode === 'dark' ? 0.9 : 0.84}
                />
              ))}
            </svg>
          )}
          </div>
        </div>
      </main>

      {/* Transparent Formless Flowing Energy Touchpad — follows orb left/center/right inside stage bounds */}
      <section
        ref={touchpadSheetRef}
        aria-label="光點能量觸控區"
        className={`energy-field-sheet orb-anchor-slide absolute bottom-0 ${touchpadAnchorClass} w-[min(440px,100%)] h-72 sm:h-80 bg-transparent z-40 overflow-hidden ${
          touchpadActive ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <canvas ref={dotCanvasRef} className="w-full h-full block touch-none bg-transparent" />
      </section>

      {/* Floating Dynamic Energy Orb — smoothly anchors left/center/right in landscape */}
      <div
        className={`orb-anchor-slide absolute bottom-3 ${orbAnchorClass} z-50 flex flex-col items-center justify-center pointer-events-none`}
      >
        <div
          className={`orb-energy-wrap relative w-24 h-24 flex items-center justify-center pointer-events-auto ${
            touchpadActive && !flashingWindow ? 'is-hidden-orb' : ''
          } ${flashingWindow ? 'is-flashing' : ''}`}
        >
          <button
            ref={orbButtonRef}
            type="button"
            onPointerDown={handleOrbPointerDown}
            aria-label={flashingWindow ? '點擊光球編輯當日行程' : '按住拖曳光球瀏覽日期'}
            title={flashingWindow ? '再點一次開啟編輯器' : '按住並拖曳可透視瀏覽日期'}
            className="relative w-24 h-24 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-orb-primary bg-transparent overflow-visible"
          >
            <canvas
              key={orbBackend}
              ref={orbCanvasRef}
              className="w-40 h-40 max-w-none block pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
            />
          </button>
        </div>
      </div>
    </div>
  );
};
