import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Monitor, Moon, Sun, X } from 'lucide-react';
import {
  BUILTIN_ACCENT_LIST,
  resolvePaperThemeSelection,
  resolveThemeModeSelection,
} from '../lib/systemPalette';
import { AboutDetailPage, type AboutSectionId } from './AboutDetailPage';
import { TtsSettingsPanel } from './TtsSettingsPanel';
import type {
  MobileBooksPerRow,
  PageAnimationStyle,
  PageMarginPreset,
  PaperTheme,
  ReaderSettings,
  ReadingFont,
  ThemeMode,
} from '../types/ebook';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ReaderSettings;
  effectiveDarkMode: boolean;
  systemPrefersDark: boolean;
  usedSystemAccent: boolean;
  systemAccentHex: string | null;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
}

type SettingsTab = 'appearance' | 'typography' | 'layout' | 'tts' | 'about';

const THEME_MODE_OPTIONS: Array<{ id: ThemeMode; label: string }> = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const PAPER_THEMES: Array<{
  id: PaperTheme;
  label: string;
  bg: string;
  fg: string;
  border: string;
}> = [
  { id: 'alabaster', label: 'Alabaster', bg: '#fcfaf6', fg: '#1e1c1a', border: '#dfd9ce' },
  { id: 'sepia', label: 'Warm Sepia', bg: '#f5ecd9', fg: '#33291e', border: '#dac9ad' },
  { id: 'sage-paper', label: 'Soft Sage', bg: '#eef3ee', fg: '#1c261f', border: '#cdd9ce' },
  { id: 'night-slate', label: 'Night Slate', bg: '#191e23', fg: '#dce3ea', border: '#313a43' },
  { id: 'oled-black', label: 'OLED Black', bg: '#090a0b', fg: '#d4d8dc', border: '#272b30' },
];

const FONT_OPTIONS: Array<{ id: ReadingFont; label: string; className: string }> = [
  { id: 'lora', label: 'Lora Serif', className: 'font-book-lora' },
  { id: 'source', label: 'Source Serif 4', className: 'font-book-source' },
  { id: 'sans', label: 'Plus Jakarta Sans', className: 'font-book-sans' },
  { id: 'atkinson', label: 'Atkinson Hyperlegible', className: 'font-book-atkinson' },
  { id: 'mono', label: 'JetBrains Mono', className: 'font-book-mono' },
];

function M3Switch({
  checked,
  onChange,
  label,
  description,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
  id: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block text-sm font-semibold text-[var(--m3-on-surface)] cursor-pointer"
        >
          {label}
        </label>
        <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
          {description}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
          checked
            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary)]'
            : 'border-[var(--m3-outline)] bg-[var(--m3-surface-highest)]'
        }`}
      >
        <span
          className={`inline-block rounded-full transition-transform ${
            checked
              ? 'h-6 w-6 translate-x-6 bg-[var(--m3-on-primary)] shadow-xs'
              : 'h-4 w-4 translate-x-1.5 bg-[var(--m3-outline)]'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  effectiveDarkMode,
  systemPrefersDark,
  usedSystemAccent,
  systemAccentHex,
  onUpdateSettings,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [expandedAbout, setExpandedAbout] = useState<AboutSectionId | null>(null);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    startTime: number;
  }>({ active: false, pointerId: null, startY: 0, startTime: 0 });

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let closeTimer: number | undefined;

    if (isOpen) {
      setShouldRender(true);
      setDragOffsetY(0);
      setIsDraggingSheet(false);
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    } else {
      setIsVisible(false);
      setIsDraggingSheet(false);
      closeTimer = window.setTimeout(() => {
        setShouldRender(false);
        setDragOffsetY(0);
        setExpandedAbout(null);
      }, 330);
    }

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (expandedAbout) {
          setExpandedAbout(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, expandedAbout]);

  if (!shouldRender) return null;

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Don't hijack button clicks (e.g. Close button)
    if ((e.target as HTMLElement).closest('button')) return;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: performance.now(),
    };
    setIsDraggingSheet(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    const deltaY = Math.max(0, e.clientY - state.startY);
    setDragOffsetY(deltaY);
  };

  const handleSheetPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    state.active = false;
    state.pointerId = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const deltaY = Math.max(0, e.clientY - state.startY);
    const elapsed = Math.max(16, performance.now() - state.startTime);
    const velocity = deltaY / elapsed;
    setIsDraggingSheet(false);

    if (deltaY >= 88 || velocity >= 0.55) {
      onClose();
    } else {
      setDragOffsetY(0);
    }
  };

  const activeFontClass =
    FONT_OPTIONS.find((f) => f.id === settings.fontFamily)?.className ?? 'font-book-lora';
  const activePaper =
    PAPER_THEMES.find((p) => p.id === settings.paperTheme) ?? PAPER_THEMES[0];

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'appearance', label: 'Appearance' },
    { id: 'typography', label: 'Fonts' },
    { id: 'layout', label: 'Layout' },
    { id: 'tts', label: 'TTS' },
    { id: 'about', label: 'About' },
  ];

  const aboutItems: Array<{
    id: AboutSectionId;
    heading: string;
    subtitle: string;
  }> = [
    {
      id: 'storage',
      heading: 'Storage Policy',
      subtitle: 'Web stores file paths only; Android & Linux copy into dedicated folders.',
    },
    {
      id: 'app',
      heading: 'About Pustak Reader',
      subtitle: 'Cross-platform Material 3 ebook reader for EPUB, MOBI, and PDF.',
    },
    {
      id: 'license',
      heading: 'License',
      subtitle: 'GNU General Public License v3.0 (GPLv3)',
    },
    {
      id: 'sources',
      heading: 'Sources',
      subtitle: 'Browse the Qt 6 / QML & C++ project source files.',
    },
  ];

  const backdropDragFactor = Math.max(0.15, 1 - dragOffsetY / 380);
  const cardDragScale = Math.max(0.95, 1 - dragOffsetY / 2400);

  return (
    <div
      data-testid="settings-overlay"
      data-state={isVisible ? 'open' : 'closing'}
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center overflow-hidden sm:p-6 ${
        isVisible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Separate backdrop scrim so the Settings card stays 100% solid opaque while swiping */}
      <div
        data-testid="settings-backdrop"
        data-state={isVisible ? 'open' : 'closing'}
        aria-hidden="true"
        style={{
          opacity: isVisible ? backdropDragFactor : 0,
        }}
        onClick={onClose}
        className={`absolute inset-0 bg-black/55 backdrop-blur-xs motion-reduce:transition-none ${
          isDraggingSheet
            ? 'transition-none'
            : 'transition-opacity duration-300 ease-out'
        }`}
      />

      {/* Solid physical Settings card swiping up from bottom edge and back down */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        data-testid="settings-dialog-sheet"
        data-state={isVisible ? 'open' : 'closing'}
        style={
          isDraggingSheet
            ? {
                transform: `translate3d(0, ${dragOffsetY}px, 0) scale(${cardDragScale})`,
              }
            : undefined
        }
        className={`relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px] bg-[var(--m3-surface)] text-[var(--m3-on-surface)] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.45)] border border-[var(--m3-outline-variant)]/70 will-change-transform motion-reduce:transition-none ${
          isDraggingSheet
            ? 'transition-none'
            : isVisible
            ? 'translate-y-0 scale-100 transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
            : 'translate-y-[105vh] scale-[0.95] transition-transform duration-[300ms] ease-[cubic-bezier(0.32,0,0.67,0)]'
        }`}
      >
        {/* Interactive swipe-down handle + header zone */}
        <div
          onPointerDown={handleSheetPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerEnd}
          onPointerCancel={handleSheetPointerEnd}
          style={{ touchAction: 'none' }}
          className="select-none cursor-grab active:cursor-grabbing"
        >
          {/* Grab handle */}
          <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-[var(--m3-outline-variant)]" />

          {/* Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 pt-3 pb-3 sm:pt-4">
            <div>
              <h2 id="settings-dialog-title" className="text-xl font-semibold tracking-tight">
                Reader Settings
              </h2>
              <p className="text-xs text-[var(--m3-on-surface-variant)]">
                Customize fonts, colors, page layout, and animation behavior
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Material 3 Segmented Section Tabs */}
        <div className="px-4 sm:px-6 pb-4">
          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex items-center gap-0.5 sm:gap-1 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] p-1"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-auto min-h-[38px] rounded-full px-2 sm:px-3.5 text-center text-[11px] sm:text-sm font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                      : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-6 space-y-6">
          {activeTab === 'appearance' && (
            <>
              {/* Theme Mode (Three-way: System / Light / Dark) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                      Theme Mode
                    </h3>
                    <p className="text-xs text-[var(--m3-on-surface-variant)]">
                      Controls light and dark surfaces across the entire app without changing your accent color.
                    </p>
                  </div>
                </div>
                <div
                  role="group"
                  aria-label="Theme mode"
                  className="grid grid-cols-3 gap-1 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] p-1"
                >
                  {THEME_MODE_OPTIONS.map((opt) => {
                    const active = settings.themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`theme-mode-${opt.id}`}
                        onClick={() =>
                          onUpdateSettings(
                            resolveThemeModeSelection(
                              opt.id,
                              systemPrefersDark,
                              settings.paperTheme
                            )
                          )
                        }
                        aria-pressed={active}
                        className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-3 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                          active
                            ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-semibold'
                            : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                        }`}
                      >
                        {opt.id === 'system' && (
                          <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {opt.id === 'light' && (
                          <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {opt.id === 'dark' && (
                          <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color (System + Pustak Reader's 4 Preserved Built-In Palettes) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                      Accent Color
                    </h3>
                    <p className="text-xs text-[var(--m3-on-surface-variant)]">
                      Subtly tints surfaces, borders, and controls across every view.
                    </p>
                  </div>
                </div>

                {/* System Accent Choice */}
                <button
                  type="button"
                  data-testid="accent-option-system"
                  onClick={() => onUpdateSettings({ accentId: 'system' })}
                  aria-pressed={settings.accentId === 'system'}
                  className={`flex min-h-[50px] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                    settings.accentId === 'system'
                      ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                      : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      style={{
                        backgroundColor:
                          systemAccentHex ??
                          (effectiveDarkMode ? '#93d5b2' : '#2f5d46'),
                      }}
                      className="h-4 w-4 shrink-0 rounded-full border border-[var(--m3-outline-variant)]"
                      aria-hidden="true"
                    />
                    <span className="text-xs sm:text-sm font-semibold truncate">
                      System accent
                    </span>
                  </div>
                  <span className="text-xs opacity-80 whitespace-nowrap shrink-0">
                    {usedSystemAccent && systemAccentHex
                      ? 'Following OS'
                      : systemAccentHex
                      ? 'OS accent detected'
                      : 'Forest Sage fallback'}
                  </span>
                </button>

                {/* Built-in 2x2 Palette Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  {BUILTIN_ACCENT_LIST.map((opt) => {
                    const active = settings.accentId === opt.id;
                    const displaySwatch = effectiveDarkMode
                      ? opt.dark.accent
                      : opt.light.accent;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`accent-option-${opt.id}`}
                        onClick={() => onUpdateSettings({ accentId: opt.id })}
                        aria-pressed={active}
                        className={`flex min-h-[48px] items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                          active
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                            : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: displaySwatch }}
                          className="h-4 w-4 shrink-0 rounded-full border border-[var(--m3-outline-variant)]"
                          aria-hidden="true"
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Warm Amber Night Filter */}
              <div className="rounded-2xl border border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-low)] px-4 py-1">
                <M3Switch
                  id="setting-warm-filter"
                  checked={settings.warmNightFilter}
                  onChange={(warmNightFilter) => onUpdateSettings({ warmNightFilter })}
                  label="Warm amber night filter"
                  description="Applies a gentle warm tint over book pages to ease eye strain in dark rooms."
                />
              </div>

              {/* Reading Paper Colors */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Reading Paper Surface
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {PAPER_THEMES.map((paper) => {
                    const active = settings.paperTheme === paper.id;
                    const isDarkPaper =
                      paper.id === 'night-slate' || paper.id === 'oled-black';
                    return (
                      <button
                        key={paper.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings(resolvePaperThemeSelection(paper.id))
                        }
                        aria-pressed={active}
                        style={{
                          backgroundColor: paper.bg,
                          color: paper.fg,
                          borderColor: active ? 'var(--m3-primary)' : paper.border,
                        }}
                        className={`flex min-h-[68px] flex-col items-start justify-between rounded-2xl border-2 p-3 text-left transition-transform active:scale-[0.98] ${
                          active ? 'ring-2 ring-[var(--m3-primary)]/35' : ''
                        }`}
                      >
                        {isDarkPaper ? (
                          <Moon className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                        ) : (
                          <Sun className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                        )}
                        <span className="text-xs font-semibold">{paper.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {activeTab === 'typography' && (
            <>
              {/* Font Family Selector */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Reading Typeface
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {FONT_OPTIONS.map((font) => {
                    const active = settings.fontFamily === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => onUpdateSettings({ fontFamily: font.id })}
                        aria-pressed={active}
                        className={`flex min-h-[48px] items-center justify-between rounded-2xl border px-4 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                            : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]'
                        }`}
                      >
                        <span className={`text-sm font-semibold ${font.className}`}>
                          {font.label}
                        </span>
                        <span className={`text-base opacity-75 ${font.className}`}>
                          Aa
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Size & Line Height Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-[var(--m3-surface-low)] p-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <label htmlFor="setting-font-size">Font size</label>
                    <span className="tabular-nums font-semibold">{settings.fontSize}px</span>
                  </div>
                  <input
                    id="setting-font-size"
                    type="range"
                    min={14}
                    max={26}
                    step={1}
                    value={settings.fontSize}
                    onChange={(e) =>
                      onUpdateSettings({ fontSize: Number(e.target.value) })
                    }
                    className="m3-slider w-full"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <label htmlFor="setting-line-height">Line spacing</label>
                    <span className="tabular-nums font-semibold">
                      {settings.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="setting-line-height"
                    type="range"
                    min={1.35}
                    max={2.15}
                    step={0.05}
                    value={settings.lineHeight}
                    onChange={(e) =>
                      onUpdateSettings({ lineHeight: Number(e.target.value) })
                    }
                    className="m3-slider w-full"
                  />
                </div>
              </div>

              {/* Text Alignment */}
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm font-semibold">Text alignment</span>
                <div className="inline-flex rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] p-1">
                  {(['left', 'justify'] as const).map((align) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => onUpdateSettings({ textAlign: align })}
                      aria-pressed={settings.textAlign === align}
                      className={`min-h-[36px] rounded-full px-4 text-xs font-medium capitalize ${
                        settings.textAlign === align
                          ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                          : 'text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      {align === 'left' ? 'Left aligned' : 'Justified'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Sample Preview */}
              <div
                style={{
                  backgroundColor: activePaper.bg,
                  color: activePaper.fg,
                  borderColor: activePaper.border,
                }}
                className="rounded-2xl border p-5"
              >
                <p
                  style={{
                    fontSize: `${settings.fontSize}px`,
                    lineHeight: settings.lineHeight,
                    textAlign: settings.textAlign,
                  }}
                  className={activeFontClass}
                >
                  Every memorable room begins long before its four walls are measured. It
                  begins at the threshold where exterior glare yields to tempered interior
                  calm.
                </p>
              </div>
            </>
          )}

          {activeTab === 'layout' && (
            <>
              <div className="rounded-2xl bg-[var(--m3-surface-low)] px-4 py-1 divide-y divide-[var(--m3-outline-variant)]/50">
                <M3Switch
                  id="setting-page-animation"
                  checked={settings.pageAnimationEnabled}
                  onChange={(pageAnimationEnabled) =>
                    onUpdateSettings({ pageAnimationEnabled })
                  }
                  label="Page change animation"
                  description="Smooth animated transitions when turning pages. Turn off for instant page swaps."
                />

                <M3Switch
                  id="setting-swipe-turn"
                  checked={settings.swipePageTurnEnabled}
                  onChange={(swipePageTurnEnabled) =>
                    onUpdateSettings({ swipePageTurnEnabled })
                  }
                  label="Page swipe animation (phone & touch)"
                  description="Swipe left or right to peel and turn pages interactively on phones. Turn off to disable swipe turning."
                />

                <M3Switch
                  id="setting-auto-spread"
                  checked={settings.autoTwoPageByWindowShape}
                  onChange={(autoTwoPageByWindowShape) =>
                    onUpdateSettings({ autoTwoPageByWindowShape })
                  }
                  label="Auto 2-page view by window shape"
                  description="Uses 2-page book spread on wide landscape windows and 1-page view on portrait screens."
                />

                <M3Switch
                  id="setting-direct-pdf"
                  checked={settings.directPdfRendering}
                  onChange={(directPdfRendering) =>
                    onUpdateSettings({ directPdfRendering })
                  }
                  label="Direct PDF rendering"
                  description="Render PDF pages directly with original typography and layout. Turn off to reflow extracted text by paragraph."
                />
              </div>

              {settings.pageAnimationEnabled && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold">Animation style</h3>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'curl', label: '3D Page Curl' },
                        { id: 'slide', label: 'Smooth Slide' },
                        { id: 'fade', label: 'Crossfade' },
                      ] as Array<{ id: PageAnimationStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ pageAnimationStyle: opt.id })
                        }
                        aria-pressed={settings.pageAnimationStyle === opt.id}
                        className={`min-h-[44px] rounded-2xl border px-3 text-xs sm:text-sm font-medium transition-colors ${
                          settings.pageAnimationStyle === opt.id
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                            : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!settings.autoTwoPageByWindowShape && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold">Fixed page layout</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { id: 'single', label: 'Always 1-Page View' },
                        { id: 'double', label: 'Always 2-Page Spread' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ manualSpreadMode: opt.id })}
                        aria-pressed={settings.manualSpreadMode === opt.id}
                        className={`min-h-[44px] rounded-2xl border px-4 text-xs sm:text-sm font-medium ${
                          settings.manualSpreadMode === opt.id
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                            : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Page Margins */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold">Page margins</h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'compact', label: 'Compact' },
                      { id: 'standard', label: 'Standard' },
                      { id: 'wide', label: 'Generous' },
                    ] as Array<{ id: PageMarginPreset; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ pageMargins: opt.id })}
                      aria-pressed={settings.pageMargins === opt.id}
                      className={`min-h-[44px] rounded-2xl border px-3 text-xs sm:text-sm font-medium ${
                        settings.pageMargins === opt.id
                          ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                          : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Small-screen Library Preview Columns */}
              <div className="space-y-2.5">
                <div>
                  <h3 className="text-sm font-semibold">Library books per row (small screen)</h3>
                  <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
                    Choose how many book previews appear side-by-side on mobile screens.
                  </p>
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {([1, 2, 3, 4] as MobileBooksPerRow[]).map((cols) => (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => onUpdateSettings({ mobileBooksPerRow: cols })}
                      aria-pressed={settings.mobileBooksPerRow === cols}
                      className={`min-h-[44px] rounded-2xl border px-3 text-xs sm:text-sm font-medium tabular-nums ${
                        settings.mobileBooksPerRow === cols
                          ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                          : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)]'
                      }`}
                    >
                      {cols} {cols === 1 ? 'book' : 'books'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'tts' && (
            <TtsSettingsPanel
              settings={settings}
              onUpdateSettings={onUpdateSettings}
            />
          )}

          {activeTab === 'about' && (
            <div className="overflow-hidden rounded-2xl bg-[var(--m3-surface-low)] divide-y divide-[var(--m3-outline-variant)]/50">
              {aboutItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setExpandedAbout(item.id)}
                  className="flex min-h-[68px] w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-[var(--m3-surface-container)] active:bg-[var(--m3-surface-high)]"
                >
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-[var(--m3-on-surface)]">
                      {item.heading}
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--m3-on-surface-variant)]">
                      {item.subtitle}
                    </span>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {expandedAbout && (
        <AboutDetailPage
          section={expandedAbout}
          onBack={() => setExpandedAbout(null)}
          onCloseAll={onClose}
        />
      )}
    </div>
  );
}
