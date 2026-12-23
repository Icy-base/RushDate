import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface OrbSelectOption<T extends string = string> {
  value: T;
  label: string;
  dotColor?: string;
}

interface OrbSelectProps<T extends string = string> {
  id?: string;
  value: T;
  options: OrbSelectOption<T>[];
  onChange: (nextValue: T) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  variant?: 'low' | 'lowest';
  size?: 'sm' | 'md';
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function OrbSelect<T extends string = string>({
  id,
  value,
  options,
  onChange,
  disabled = false,
  placeholder = '請選擇',
  ariaLabel,
  variant = 'low',
  size = 'md',
}: OrbSelectProps<T>) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [coords, setCoords] = useState<MenuCoords>({
    top: 0,
    left: 0,
    width: 180,
    maxHeight: 240,
    placement: 'bottom',
  });

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const selectedOption = options.find((opt) => opt.value === value) || null;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const viewportPadding = 12;
    const estimatedHeight = Math.min(260, options.length * 38 + 12);
    const spaceBelow = window.innerHeight - rect.bottom - viewportPadding - gap;
    const spaceAbove = rect.top - viewportPadding - gap;

    const placeTop = spaceBelow < Math.min(estimatedHeight, 160) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(260, placeTop ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 132);
    const clampedLeft = Math.max(
      viewportPadding,
      Math.min(window.innerWidth - width - viewportPadding, rect.left)
    );

    const top = placeTop ? rect.top - gap : rect.bottom + gap;
    setCoords({
      top,
      left: clampedLeft,
      width,
      maxHeight,
      placement: placeTop ? 'top' : 'bottom',
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (open) {
      updatePosition();
    }
  }, [open, updatePosition]);

  useEffect(() => {
    if (open) {
      setHighlightedIdx(selectedIndex);
      setRendered(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setVisible(true);
          const activeEl = optionRefs.current[selectedIndex];
          if (activeEl) {
            activeEl.scrollIntoView({ block: 'nearest' });
          }
        });
      });
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => setRendered(false), 180);
    return () => window.clearTimeout(timer);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx((idx) => (idx + 1) % Math.max(1, options.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx((idx) => (idx - 1 + Math.max(1, options.length)) % Math.max(1, options.length));
      } else if (e.key === 'Enter' || e.key === ' ') {
        const opt = options[highlightedIdx];
        if (opt) {
          e.preventDefault();
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, options, highlightedIdx, onChange, updatePosition]);

  const bgClass =
    variant === 'lowest'
      ? 'bg-orb-surface-lowest hover:bg-orb-surface-mid/70'
      : 'bg-orb-surface-low hover:bg-orb-surface-mid';
  const paddingClass = size === 'sm' ? 'px-2.5 py-1.5' : 'px-3 py-2';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
        }}
        className={`w-full ${paddingClass} rounded-xl ${bgClass} text-orb-on-surface text-xs font-semibold flex items-center justify-between gap-2 border border-transparent transition-all focus:outline-none focus-visible:border-orb-primary disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer ${
          open ? 'border-orb-primary ring-1 ring-orb-primary/35' : ''
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {selectedOption?.dotColor && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selectedOption.dotColor }}
              aria-hidden="true"
            />
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-orb-outline shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-orb-primary' : ''
          }`}
        />
      </button>

      {rendered &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            className="fixed z-[85] rounded-2xl bg-orb-surface-lowest text-orb-on-surface border border-orb-outline-variant/45 shadow-2xl p-1.5 overflow-y-auto orb-scroll will-change-transform"
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              transformOrigin: coords.placement === 'top' ? 'bottom center' : 'top center',
              opacity: visible ? 1 : 0,
              transform:
                coords.placement === 'top'
                  ? visible
                    ? 'translate3d(0, -100%, 0) scale(1)'
                    : 'translate3d(0, calc(-100% + 6px), 0) scale(0.96)'
                  : visible
                  ? 'translate3d(0, 0, 0) scale(1)'
                  : 'translate3d(0, -6px, 0) scale(0.96)',
              transition:
                'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease-out',
            }}
          >
            <div className="flex flex-col gap-0.5">
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orb-primary/15 text-orb-primary'
                        : isHighlighted
                        ? 'bg-orb-surface-mid text-orb-on-surface'
                        : 'text-orb-on-surface hover:bg-orb-surface-mid'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      {opt.dotColor && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: opt.dotColor }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-orb-primary" />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
