import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Sun,
  Moon,
  RefreshCw,
  Shuffle,
  RotateCcw,
  Download,
  Upload,
  Check,
  ChevronDown,
  LogOut,
  Mail,
  Coffee,
  AlertCircle,
  AlignLeft,
  AlignCenter,
  AlignRight,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { PALETTE_PRESETS } from '../lib/paletteEngine';
import type {
  CalendarSettings,
  EventsByDateKey,
  GoogleCalendarMeta,
  OrbPosition,
  SensitivityMode,
} from '../types/calendar';

const ORB_POSITION_OPTIONS: {
  value: OrbPosition;
  label: string;
  desc: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { value: 'left', label: '左側', desc: '光球與觸控板靠左對齊', Icon: AlignLeft },
  { value: 'center', label: '中間', desc: '光球與觸控板水平置中', Icon: AlignCenter },
  { value: 'right', label: '右側', desc: '光球與觸控板靠右對齊', Icon: AlignRight },
];

const SENSITIVITY_OPTIONS: { value: SensitivityMode; label: string; desc: string }[] = [
  { value: 'high', label: '靈敏', desc: '小幅移動即可切換日期' },
  { value: 'medium', label: '標準', desc: '平衡防手震與滑動效率' },
  { value: 'low', label: '穩定', desc: '適合長按閱讀單日行程' },
];

interface SyncSettingsPanelProps {
  settings: CalendarSettings;
  events: EventsByDateKey;
  googleUser: User | null;
  googleCalendars: GoogleCalendarMeta[];
  isSigningInGoogle: boolean;
  isSyncingGoogle: boolean;
  googleAuthError: string | null;
  isModal?: boolean;
  isDrawer?: boolean;
  onClose?: () => void;
  onUpdateSettings: (patch: Partial<CalendarSettings>) => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onToggleGoogleSyncEnabled: () => void;
  onRefreshGoogleEvents: () => void;
  onToggleGoogleCalendarId: (calendarId: string) => void;
  onSelectPresetPalette: (index: number) => void;
  onResetDefaultPalette: () => void;
  onShufflePalette: () => void;
  onImportEvents: (next: EventsByDateKey) => void;
}

export const SyncSettingsPanel: React.FC<SyncSettingsPanelProps> = ({
  settings,
  events,
  googleUser,
  googleCalendars,
  isSigningInGoogle,
  isSyncingGoogle,
  googleAuthError,
  isModal = false,
  isDrawer = false,
  onClose,
  onUpdateSettings,
  onGoogleSignIn,
  onGoogleSignOut,
  onToggleGoogleSyncEnabled,
  onRefreshGoogleEvents,
  onToggleGoogleCalendarId,
  onSelectPresetPalette,
  onResetDefaultPalette,
  onShufflePalette,
  onImportEvents,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  // Collapsible palette panel — collapsed by default per user requirement
  const [paletteOpen, setPaletteOpen] = useState(false);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2600);
  };

  const handleExport = () => {
    const localOnly: EventsByDateKey = {};
    Object.entries(events).forEach(([k, list]) => {
      const filtered = list.filter((e) => e.source === 'local');
      if (filtered.length > 0) localOnly[k] = filtered;
    });
    const blob = new Blob([JSON.stringify(localOnly, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'orbcal-events-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出本機行程備份檔');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          onImportEvents(parsed as EventsByDateKey);
          showToast('已成功匯入行程資料');
        } else {
          showToast('檔案格式不正確');
        }
      } catch {
        showToast('無法解析 JSON 檔案');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReportClick = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText('support@icyproduction.app').catch(() => {});
    }
    showToast('已開啟回報信件並複製 support@icyproduction.app');
  };

  return (
    <div
      className={`flex flex-col h-full bg-orb-surface text-orb-on-surface ${
        isModal || isDrawer
          ? ''
          : 'rounded-3xl bg-orb-surface-lowest/75 border border-orb-outline-variant/40'
      } overflow-hidden`}
    >
      {/* Header */}
      <div className="px-4 lg:px-5 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0 border-b border-orb-outline-variant/30">
        <div className="flex items-center gap-2">
          {isModal && !isDrawer && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="返回行事曆"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-orb-surface-low text-orb-on-surface hover:bg-orb-surface-high active:scale-95 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h2 className="font-headline text-xl font-bold text-orb-on-surface">
            同步與設定
          </h2>
        </div>
        {isDrawer && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉設定面板"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-orb-surface-low text-orb-on-surface hover:bg-orb-surface-high active:scale-95 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable Settings Body */}
      <div className="flex-1 overflow-y-auto orb-scroll px-4 lg:px-5 py-4 flex flex-col gap-5 min-h-0">
        {feedback && (
          <div className="px-3.5 py-2 rounded-xl bg-orb-primary text-orb-on-primary text-xs font-semibold flex items-center gap-1.5 orb-toast-enter">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{feedback}</span>
          </div>
        )}

        {/* Sync Other Calendars — Google Calendar only */}
        <section className="flex flex-col gap-2.5">
          <h3 className="text-xs font-semibold text-orb-on-surface-variant">
            同步其他行事曆
          </h3>

          <div className="rounded-2xl bg-orb-surface-low p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-orb-surface-lowest flex items-center justify-center shrink-0 shadow-sm">
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-orb-on-surface">
                    Google 行事曆
                  </div>
                  {googleUser && (
                    <div className="text-[11px] text-orb-outline truncate">
                      {googleUser.email || googleUser.displayName || '已連結帳號'}
                    </div>
                  )}
                </div>
              </div>

              {googleUser && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.googleSyncEnabled}
                  aria-label="開啟或關閉 Google 行事曆同步"
                  onClick={onToggleGoogleSyncEnabled}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
                    settings.googleSyncEnabled
                      ? 'bg-orb-primary justify-end'
                      : 'bg-orb-surface-highest justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-orb-surface-lowest shadow-sm transition-transform" />
                </button>
              )}
            </div>

            {googleAuthError && (
              <div className="px-3 py-2 rounded-xl bg-orb-error-container text-orb-on-error-container text-xs flex items-start gap-2 orb-panel-enter">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{googleAuthError}</span>
              </div>
            )}

            {!googleUser ? (
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={isSigningInGoogle}
                className="w-full py-2.5 px-4 rounded-full bg-white text-[#1f1f1f] border border-[#dadce0] hover:bg-[#f7f8f8] active:scale-[0.98] transition-all text-xs font-semibold flex items-center justify-center gap-2.5 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>{isSigningInGoogle ? '登入驗證中…' : 'Sign in with Google'}</span>
              </button>
            ) : (
              <div className="flex flex-col gap-2.5 pt-1 border-t border-orb-outline-variant/25">
                <div className="flex items-center justify-between text-[11px] text-orb-on-surface-variant">
                  <span>
                    {settings.googleSyncEnabled
                      ? isSyncingGoogle
                        ? '正在同步行事曆…'
                        : '同步已開啟'
                      : '已暫停同步（本機行程仍可使用）'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {settings.googleSyncEnabled && (
                      <button
                        type="button"
                        onClick={onRefreshGoogleEvents}
                        disabled={isSyncingGoogle}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orb-surface-lowest text-orb-on-surface font-semibold hover:bg-orb-surface-mid transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isSyncingGoogle ? 'animate-spin' : ''}`}
                        />
                        <span>立即同步</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onGoogleSignOut}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orb-surface-lowest text-orb-on-surface-variant font-semibold hover:bg-orb-error-container hover:text-orb-on-error-container transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>登出</span>
                    </button>
                  </div>
                </div>

                {settings.googleSyncEnabled && googleCalendars.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-orb-outline">
                      要同步的 Google 行事曆
                    </span>
                    {googleCalendars.map((cal) => {
                      const checked = settings.selectedGoogleCalendarIds.includes(cal.id);
                      return (
                        <button
                          key={cal.id}
                          type="button"
                          onClick={() => onToggleGoogleCalendarId(cal.id)}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-orb-surface-lowest hover:bg-orb-surface-mid flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: cal.backgroundColor || '#039BE5' }}
                            />
                            <span className="truncate text-orb-on-surface">
                              {cal.summary}
                              {cal.primary ? '（主要）' : ''}
                            </span>
                          </span>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? 'bg-orb-primary text-orb-on-primary'
                                : 'bg-orb-surface-highest'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Theme Mode */}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-orb-on-surface-variant">外觀模式</h3>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-orb-surface-low">
            <button
              type="button"
              onClick={() => onUpdateSettings({ themeMode: 'light' })}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                settings.themeMode === 'light'
                  ? 'bg-orb-surface-lowest text-orb-on-surface shadow-sm'
                  : 'text-orb-on-surface-variant hover:text-orb-on-surface'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>淺色模式</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ themeMode: 'dark' })}
              className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                settings.themeMode === 'dark'
                  ? 'bg-orb-primary text-orb-on-primary shadow-sm'
                  : 'text-orb-on-surface-variant hover:text-orb-on-surface'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>深色模式</span>
            </button>
          </div>
        </section>

        {/* Orb Touchpad Sensitivity */}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-orb-on-surface-variant">光球觸控靈敏度</h3>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-orb-surface-low">
            {SENSITIVITY_OPTIONS.map((opt) => {
              const active = settings.sensitivity === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({ sensitivity: opt.value })}
                  title={opt.desc}
                  className={`py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                    active
                      ? 'bg-orb-primary text-orb-on-primary shadow-sm'
                      : 'text-orb-on-surface-variant hover:text-orb-on-surface'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Landscape Orb Position (hidden on mobile portrait) */}
        {isDrawer && (
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold text-orb-on-surface-variant">
              光球位置
            </h3>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-orb-surface-low">
              {ORB_POSITION_OPTIONS.map(({ value, label, desc, Icon }) => {
                const active = settings.orbPosition === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => onUpdateSettings({ orbPosition: value })}
                    title={desc}
                    aria-pressed={active}
                    className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                      active
                        ? 'bg-orb-primary text-orb-on-primary shadow-sm'
                        : 'text-orb-on-surface-variant hover:text-orb-on-surface'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Collapsible Dynamic Color Palette Panel (Collapsed by default) */}
        <section className="rounded-2xl bg-orb-surface-low overflow-hidden">
          <button
            type="button"
            onClick={() => setPaletteOpen((o) => !o)}
            aria-expanded={paletteOpen}
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-orb-surface-mid transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xs font-semibold text-orb-on-surface">
                光球與介面配色
              </span>
              <span className="text-[11px] text-orb-outline truncate">
                {settings.paletteIndex >= 0 && settings.paletteIndex < PALETTE_PRESETS.length
                  ? PALETTE_PRESETS[settings.paletteIndex].zhName
                  : settings.customPalette
                  ? '自訂隨機'
                  : '預設'}
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-orb-outline shrink-0 transition-transform duration-250 ${
                paletteOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div
            className={`grid transition-[grid-template-rows,opacity] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              paletteOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
            }`}
          >
            <div className="overflow-hidden">
              <div className="px-3.5 pb-3.5 pt-2 flex flex-col gap-2.5 border-t border-orb-outline-variant/25">
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={onShufflePalette}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orb-surface-lowest text-orb-on-surface text-[11px] font-semibold hover:bg-orb-surface-high cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>隨機</span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetDefaultPalette}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orb-surface-lowest text-orb-on-surface-variant text-[11px] font-semibold hover:bg-orb-surface-high cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>預設</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {PALETTE_PRESETS.map((preset, idx) => {
                    const active = settings.paletteIndex === idx;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPresetPalette(idx)}
                        className={`p-2.5 rounded-2xl text-left flex flex-col gap-2 transition-all cursor-pointer ${
                          active
                            ? 'bg-orb-surface-lowest ring-1.5 ring-orb-primary shadow-sm'
                            : 'bg-orb-surface-lowest/60 hover:bg-orb-surface-lowest'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          {preset.colors.slice(0, 4).map((hex, cIdx) => (
                            <span
                              key={`${preset.id}-${cIdx}`}
                              className="w-4 h-4 rounded-full border border-black/10"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-semibold text-orb-on-surface truncate">
                          {preset.zhName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Data Backup & Reset */}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-orb-on-surface-variant">本機資料管理</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface text-xs font-semibold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>匯出備份</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface text-xs font-semibold transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>匯入 JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </section>

        {/* Bottom Support Actions: Report Issue & Ko-fi */}
        <section className="pt-2 mt-auto border-t border-orb-outline-variant/25 grid grid-cols-2 gap-2">
          <a
            href="mailto:support@icyproduction.app?subject=OrbCal%20%E5%95%8F%E9%A1%8C%E5%9B%9E%E5%A0%B1"
            onClick={handleReportClick}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full bg-orb-surface-low hover:bg-orb-surface-mid text-orb-on-surface text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span>回報問題</span>
          </a>

          <a
            href="https://ko-fi.com/icy1964"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full bg-orb-primary text-orb-on-primary hover:opacity-90 active:scale-[0.98] text-xs font-semibold transition-all whitespace-nowrap"
          >
            <Coffee className="w-3.5 h-3.5 shrink-0" />
            <span>請我喝飲料</span>
          </a>
        </section>
      </div>
    </div>
  );
};
