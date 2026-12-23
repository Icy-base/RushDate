import React, { useEffect, useRef, useState } from 'react';

interface InlineYearScrubberProps {
  year: number;
  onChangeYear: (nextYear: number) => void;
}

const STEP_PX = 52;

export const InlineYearScrubber: React.FC<InlineYearScrubberProps> = ({
  year,
  onChangeYear,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startYear: year,
    lastEmittedYear: year,
  });
  const idleTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);

  const scheduleCollapse = () => {
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      if (!dragRef.current.active) setExpanded(false);
    }, 4500);
  };

  useEffect(() => {
    if (!expanded) {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      return;
    }
    scheduleCollapse();

    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [expanded]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!expanded) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startYear: year,
      lastEmittedYear: year,
    };
    setIsDragging(true);
    setDragOffset(0);
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback on synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 5) d.moved = true;

    // Visual track offset clamped between steps for rubbery tactile feedback
    const yearDelta = Math.round(-dx / STEP_PX);
    const residual = dx + yearDelta * STEP_PX;
    setDragOffset(Math.max(-STEP_PX * 0.48, Math.min(STEP_PX * 0.48, residual)));

    const candidateYear = d.startYear + yearDelta;
    if (candidateYear !== d.lastEmittedYear) {
      d.lastEmittedYear = candidateYear;
      onChangeYear(candidateYear);
    }
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    setIsDragging(false);
    setDragOffset(0);
    scheduleCollapse();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!expanded) return;
    e.preventDefault();
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    wheelAccumRef.current += raw;
    if (Math.abs(wheelAccumRef.current) >= 40) {
      const step = wheelAccumRef.current > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
      onChangeYear(year + step);
    }
    scheduleCollapse();
  };

  const handleSelectRelative = (delta: number) => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    if (delta === 0) {
      setExpanded(false);
      return;
    }
    onChangeYear(year + delta);
    scheduleCollapse();
  };

  return (
    <div ref={containerRef} className="relative inline-flex items-center shrink-0">
      {/* Compact collapsed year button */}
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label={`目前年份 ${year}，點擊左右滑動切換年份`}
        title="點擊左右滑動切換年份"
        className={`font-headline text-[22px] sm:text-2xl lg:text-[28px] leading-tight font-bold text-orb-on-surface tabular-nums whitespace-nowrap tracking-tight cursor-pointer transition-all duration-200 hover:text-orb-primary active:scale-95 ${
          expanded
            ? 'opacity-0 scale-90 pointer-events-none absolute'
            : 'opacity-100 scale-100 relative'
        }`}
      >
        {year}年
      </button>

      {/* Inline horizontal draggable year scrubber */}
      <div
        role="group"
        aria-label="左右滑動切換年份"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className={`touch-none select-none flex items-center rounded-2xl bg-orb-surface-low/95 ring-1 ring-orb-outline-variant/50 px-1.5 py-0.5 overflow-hidden transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          expanded
            ? 'opacity-100 scale-100 max-w-[172px] pointer-events-auto cursor-grab active:cursor-grabbing'
            : 'opacity-0 scale-90 max-w-0 pointer-events-none px-0 ring-0'
        }`}
      >
        <div
          className={`flex items-center gap-1 ${
            isDragging ? '' : 'transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]'
          }`}
          style={{ transform: `translate3d(${dragOffset}px, 0, 0)` }}
        >
          <button
            type="button"
            onClick={() => handleSelectRelative(-1)}
            className="px-1.5 py-0.5 font-mono text-xs text-orb-outline hover:text-orb-on-surface tabular-nums transition-colors cursor-pointer shrink-0"
          >
            {year - 1}
          </button>
          <button
            type="button"
            onClick={() => handleSelectRelative(0)}
            className="px-2 py-0.5 rounded-xl bg-orb-primary text-orb-on-primary font-headline text-sm font-bold tabular-nums shadow-sm transition-colors cursor-pointer shrink-0"
          >
            {year}
          </button>
          <button
            type="button"
            onClick={() => handleSelectRelative(1)}
            className="px-1.5 py-0.5 font-mono text-xs text-orb-outline hover:text-orb-on-surface tabular-nums transition-colors cursor-pointer shrink-0"
          >
            {year + 1}
          </button>
        </div>
      </div>
    </div>
  );
};
