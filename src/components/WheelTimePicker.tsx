import React, { useEffect, useRef } from 'react';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
const ITEM_HEIGHT = 36;

interface WheelColumnProps {
  items: string[];
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}

const WheelColumn: React.FC<WheelColumnProps> = ({
  items,
  value,
  onChange,
  ariaLabel,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const isUserScrollingRef = useRef(false);

  // Sync scroll position when value changes externally
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || isUserScrollingRef.current) return;
    const idx = Math.max(0, items.indexOf(value));
    const targetTop = idx * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      el.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  }, [value, items]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    isUserScrollingRef.current = true;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
      const next = items[idx];
      if (next !== value) onChange(next);
      isUserScrollingRef.current = false;
    }, 90);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleSelectItem = (item: string, idx: number) => {
    const el = scrollRef.current;
    el?.scrollTo({ top: idx * ITEM_HEIGHT, behavior: 'smooth' });
    onChange(item);
  };

  return (
    <div className="relative h-[108px] flex-1 overflow-hidden">
      {/* Center highlight bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1 right-1 top-[36px] h-[36px] rounded-xl bg-orb-surface-lowest/90 shadow-sm ring-1 ring-orb-outline-variant/40"
      />
      {/* Top & bottom fade masks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-orb-surface-low via-orb-surface-low/70 to-transparent z-10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-orb-surface-low via-orb-surface-low/70 to-transparent z-10"
      />

      <div
        ref={scrollRef}
        role="listbox"
        aria-label={ariaLabel}
        onScroll={handleScroll}
        className="relative z-[5] h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Top spacer (1 item) */}
        <div style={{ height: ITEM_HEIGHT }} aria-hidden="true" />
        {items.map((item, idx) => {
          const isSelected = item === value;
          return (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => handleSelectItem(item, idx)}
              style={{ height: ITEM_HEIGHT }}
              className={`w-full snap-center flex items-center justify-center font-mono tabular-nums transition-all duration-150 cursor-pointer ${
                isSelected
                  ? 'text-base font-bold text-orb-on-surface scale-105'
                  : 'text-xs text-orb-outline hover:text-orb-on-surface-variant'
              }`}
            >
              {item}
            </button>
          );
        })}
        {/* Bottom spacer (1 item) */}
        <div style={{ height: ITEM_HEIGHT }} aria-hidden="true" />
      </div>
    </div>
  );
};

interface WheelTimePickerProps {
  label: string;
  value: string; // HH:mm
  onChange: (nextHHMM: string) => void;
}

function snapToFiveMinute(value: string): { hour: string; minute: string } {
  const [hRaw, mRaw] = (value || '09:00').split(':').map(Number);
  const h = Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : 9;
  const m = Number.isFinite(mRaw) ? Math.round(mRaw / 5) * 5 : 0;
  const clampedM = m >= 60 ? 55 : Math.max(0, m);
  return {
    hour: String(h).padStart(2, '0'),
    minute: String(clampedM).padStart(2, '0'),
  };
}

export const WheelTimePicker: React.FC<WheelTimePickerProps> = ({
  label,
  value,
  onChange,
}) => {
  const { hour, minute } = snapToFiveMinute(value);

  return (
    <div className="rounded-2xl bg-orb-surface-low p-2 flex flex-col gap-1">
      <div className="flex items-center justify-between px-1.5">
        <span className="text-[11px] font-semibold text-orb-on-surface-variant">
          {label}
        </span>
        <span className="font-mono text-xs font-semibold text-orb-primary tabular-nums">
          {hour}:{minute}
        </span>
      </div>
      <div className="flex items-center gap-0.5">
        <WheelColumn
          items={HOURS}
          value={hour}
          ariaLabel={`${label} 小時`}
          onChange={(nextHour) => onChange(`${nextHour}:${minute}`)}
        />
        <span className="font-mono text-sm font-bold text-orb-outline select-none px-0.5">
          :
        </span>
        <WheelColumn
          items={MINUTES}
          value={minute}
          ariaLabel={`${label} 分鐘`}
          onChange={(nextMinute) => onChange(`${hour}:${nextMinute}`)}
        />
      </div>
    </div>
  );
};
