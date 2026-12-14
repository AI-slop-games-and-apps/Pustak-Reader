import { AlertTriangle, ChevronRight, Play, ShieldCheck, Square } from 'lucide-react';
import {
  formatTtsRate,
  getTtsEngineOption,
  isTtsAudioActive,
  type TtsUiState,
} from '../lib/ttsController';
import type { TtsEngineId } from '../types/ebook';

interface TtsPlayerBarProps {
  state: TtsUiState;
  engineId: TtsEngineId;
  rate: number;
  canSkipNextPage: boolean;
  onStartOrStop: () => void;
  onCycleSpeed: () => void;
  onSkipNextPage: () => void;
}

export function TtsPlayerBar({
  state,
  engineId,
  rate,
  canSkipNextPage,
  onStartOrStop,
  onCycleSpeed,
  onSkipNextPage,
}: TtsPlayerBarProps) {
  if (!state.barVisible) return null;

  const isActive = isTtsAudioActive(state.phase);
  const isGenerating = state.phase === 'generating' || state.phase === 'extracting';
  const isWarning = state.phase === 'warning' || state.phase === 'error';
  const engineMeta = getTtsEngineOption(engineId);
  const clampedPercent = Math.max(0, Math.min(100, Math.round(state.progress * 100)));

  const displayStatus =
    state.statusText ||
    (isGenerating
      ? 'Generating audio…'
      : state.phase === 'playing'
        ? 'Reading aloud'
        : 'Ready to read aloud');

  return (
    <div
      role="region"
      aria-label="Offline Text-to-Speech controls"
      aria-live="polite"
      className="mx-auto mb-2 w-full max-w-6xl px-3 sm:px-6"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] px-3.5 py-2.5 shadow-xl">
        {/* Progress & Status Area */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {isWarning ? (
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-[var(--m3-primary)]"
                  aria-hidden="true"
                />
              )}
              <span className="truncate text-xs sm:text-sm font-semibold text-[var(--m3-on-surface)]">
                {displayStatus}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="hidden md:inline-flex items-center rounded-full bg-[var(--m3-surface-container)] px-2 py-0.5 text-[11px] font-medium text-[var(--m3-on-surface-variant)]">
                {engineMeta.shortName} · Offline
              </span>
              <button
                type="button"
                onClick={onCycleSpeed}
                aria-label={`Change reading speed, currently ${formatTtsRate(rate)}`}
                title="Tap to cycle reading speed (0.75× – 2.0×)"
                className="inline-flex min-h-[32px] items-center justify-center rounded-full bg-[var(--m3-surface-container)] px-2.5 text-xs font-semibold tabular-nums text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
              >
                {formatTtsRate(rate)}
              </button>
            </div>
          </div>

          {isWarning && state.warningMessage ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--m3-on-surface-variant)]">
              <span className="truncate">{state.warningMessage}</span>
              {canSkipNextPage && (
                <button
                  type="button"
                  onClick={onSkipNextPage}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--m3-secondary-container)] px-2.5 py-1 text-[11px] font-semibold text-[var(--m3-on-secondary-container)] hover:opacity-90"
                >
                  Next Page
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <div
                role="progressbar"
                aria-label={isGenerating ? 'Generating audio' : 'Read aloud progress'}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={clampedPercent}
                className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--m3-surface-highest)]"
              >
                <div
                  className={`h-full rounded-full bg-[var(--m3-primary)] transition-[width] duration-150 ${
                    isGenerating ? 'animate-pulse' : ''
                  }`}
                  style={{ width: `${Math.max(isActive ? 8 : 0, clampedPercent)}%` }}
                />
              </div>
              <span className="w-9 text-right text-[11px] font-medium tabular-nums text-[var(--m3-on-surface-variant)]">
                {clampedPercent}%
              </span>
            </div>
          )}
        </div>

        {/* Far-End Start / Stop Transcription Button */}
        <button
          type="button"
          onClick={onStartOrStop}
          aria-label={isActive ? 'Stop transcription and audio' : 'Start transcription'}
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 sm:px-4 text-xs sm:text-sm font-semibold transition-colors ${
            isActive
              ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] hover:opacity-95'
              : 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] hover:opacity-95'
          }`}
        >
          {isActive ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current shrink-0" aria-hidden="true" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Start Transcription</span>
              <span className="sm:hidden">Start</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
