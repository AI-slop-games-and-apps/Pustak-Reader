import { Moon, Settings, Sun } from 'lucide-react';
import type { AppSection } from '../types/ebook';

interface TopAppBarProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  effectiveDarkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  noteCount: number;
}

export function TopAppBar({
  activeSection,
  onSelectSection,
  effectiveDarkMode,
  onToggleDarkMode,
  onOpenSettings,
  noteCount,
}: TopAppBarProps) {
  const navItems: Array<{ id: AppSection; label: string }> = [
    { id: 'library', label: 'Library' },
    { id: 'notes', label: noteCount > 0 ? `Notes (${noteCount})` : 'Notes' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--m3-outline-variant)]/70 bg-[var(--m3-surface)]/92 backdrop-blur-md">
      <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-2 sm:gap-8 px-3 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectSection('library')}
          className="text-[15px] sm:text-xl font-bold tracking-tight text-[var(--m3-on-surface)] whitespace-nowrap shrink-0 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)]"
        >
          Pustak Reader
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav aria-label="Primary" className="flex items-center gap-3.5 sm:gap-8">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 text-[13px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                  isActive
                    ? 'text-[var(--m3-primary)] font-semibold'
                    : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[11px] sm:-bottom-[15px] h-[2.5px] rounded-full bg-[var(--m3-primary)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick Light/Dark Toggle + Settings icon actions */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleDarkMode}
            data-testid="top-bar-theme-toggle"
            aria-label={effectiveDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            title={effectiveDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)]"
          >
            {effectiveDarkMode ? (
              <Sun className="h-[19px] w-[19px] sm:h-5 sm:w-5" aria-hidden="true" />
            ) : (
              <Moon className="h-[19px] w-[19px] sm:h-5 sm:w-5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            title="Settings"
            className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)]"
          >
            <Settings className="h-[19px] w-[19px] sm:h-5 sm:w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
