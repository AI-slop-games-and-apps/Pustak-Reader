import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  downloadOfflineNeuralModel,
  importLocalNeuralModelFile,
  listSavedNeuralPacks,
  listSystemOfflineVoices,
  removeLocalNeuralModelFile,
  type LocalNeuralPackMeta,
  type LocalVoiceItem,
  type ModelDownloadProgress,
} from '../lib/offlineTtsEngine';
import { formatFileSize } from '../lib/readerRules';
import {
  clampTtsRate,
  formatTtsRate,
  getTtsEngineOption,
  getTtsVoicePreset,
  resolveOfflineModelAvailability,
  TTS_ENGINE_OPTIONS,
  TTS_MAX_RATE,
  TTS_MIN_RATE,
} from '../lib/ttsController';
import type { ReaderSettings, TtsEngineId } from '../types/ebook';

interface TtsSettingsPanelProps {
  settings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
}

export function TtsSettingsPanel({
  settings,
  onUpdateSettings,
}: TtsSettingsPanelProps) {
  const [systemVoices, setSystemVoices] = useState<LocalVoiceItem[]>([]);
  const [savedPacks, setSavedPacks] = useState<LocalNeuralPackMeta[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ModelDownloadProgress | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSavedPacks(listSavedNeuralPacks());
    const refreshVoices = () => setSystemVoices(listSystemOfflineVoices());
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
        downloadAbortRef.current?.abort();
      };
    }
    return () => {
      downloadAbortRef.current?.abort();
    };
  }, []);

  const activeEngine = settings.ttsEngine || 'system';
  const engineMeta = getTtsEngineOption(activeEngine);
  const effectiveVoiceId =
    activeEngine === 'system'
      ? settings.ttsVoiceId || ''
      : settings.ttsVoiceId &&
          engineMeta.presets.some((p) => p.id === settings.ttsVoiceId)
        ? settings.ttsVoiceId
        : engineMeta.defaultVoiceId;

  const activePreset = getTtsVoicePreset(activeEngine, effectiveVoiceId);
  const modelAvailability = resolveOfflineModelAvailability(
    activeEngine,
    effectiveVoiceId,
    savedPacks
  );

  const matchingPack =
    activeEngine === 'system'
      ? null
      : savedPacks.find(
          (p) =>
            p.engine === activeEngine &&
            (p.voiceId === effectiveVoiceId ||
              (activeEngine === 'kokoro' &&
                activePreset &&
                p.fileName === activePreset.fileName))
        ) ?? null;

  const handleCancelDownload = () => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setIsDownloading(false);
    setDownloadProgress(null);
  };

  const handleEngineChange = (nextEngine: TtsEngineId) => {
    handleCancelDownload();
    const nextMeta = getTtsEngineOption(nextEngine);
    setStatusNote(null);
    setDownloadError(null);
    onUpdateSettings({
      ttsConfigured: true,
      ttsEngine: nextEngine,
      ttsVoiceId: nextMeta.defaultVoiceId,
    });
  };

  const handleDownloadModel = async () => {
    if (activeEngine === 'system' || isDownloading) return;
    setDownloadError(null);
    setStatusNote(null);
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setIsDownloading(true);
    setDownloadProgress({ loadedBytes: 0, totalBytes: 0, ratio: 0.03 });
    try {
      const saved = await downloadOfflineNeuralModel(
        activeEngine,
        effectiveVoiceId,
        (prog) => setDownloadProgress(prog),
        controller.signal
      );
      setSavedPacks(listSavedNeuralPacks());
      setStatusNote(`Downloaded ${saved.fileName} (${formatFileSize(saved.sizeBytes)}) — ready offline.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusNote('Model download cancelled.');
      } else {
        setDownloadError(
          err instanceof Error
            ? err.message
            : 'Could not download model. Check your connection or load a local .onnx file.'
        );
      }
    } finally {
      downloadAbortRef.current = null;
      setIsDownloading(false);
      setDownloadProgress(null);
    }
  };

  const handleImportModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || activeEngine === 'system') return;
    setDownloadError(null);
    const saved = await importLocalNeuralModelFile(activeEngine, effectiveVoiceId, file);
    setSavedPacks(listSavedNeuralPacks());
    setStatusNote(`Loaded offline model: ${saved.fileName}`);
  };

  const handleRemovePack = async (pack: LocalNeuralPackMeta) => {
    await removeLocalNeuralModelFile(pack.engine, pack.voiceId);
    setSavedPacks(listSavedNeuralPacks());
    setStatusNote(`Removed local model ${pack.fileName}`);
  };

  return (
    <div className="space-y-6">
      {/* Offline Privacy Guarantee */}
      <div className="flex items-start gap-3 rounded-2xl border border-[var(--m3-primary)]/35 bg-[var(--m3-primary-container)]/40 p-4">
        <ShieldCheck
          className="mt-0.5 h-5 w-5 shrink-0 text-[var(--m3-primary)]"
          aria-hidden="true"
        />
        <div className="space-y-0.5 text-xs leading-relaxed">
          <p className="font-semibold text-[var(--m3-on-surface)]">
            100% Offline Text-to-Speech — No audio leaves this device
          </p>
          <p className="text-[var(--m3-on-surface-variant)]">
            Read Aloud runs locally using your device’s built-in TTS engine by default or
            local Piper and Kokoro neural models. PDF pages are processed through the
            built-in local PDF text extractor.
          </p>
        </div>
      </div>

      {/* Voice Model Selector */}
      <div className="space-y-2.5">
        <div>
          <h3 className="text-sm font-semibold">Voice Model</h3>
          <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
            Android / OS Built-in TTS is selected by default for instant zero-download speech.
          </p>
        </div>
        <div className="space-y-2" role="radiogroup" aria-label="Offline TTS voice model">
          {TTS_ENGINE_OPTIONS.map((engine) => {
            const isSelected = activeEngine === engine.id;
            return (
              <button
                key={engine.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleEngineChange(engine.id)}
                className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                  isSelected
                    ? 'border-[var(--m3-primary)] bg-[var(--m3-secondary-container)]/70 ring-1 ring-[var(--m3-primary)]'
                    : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] hover:bg-[var(--m3-surface-container)]'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--m3-on-surface)]">
                      {engine.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        engine.id === 'system'
                          ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                          : 'bg-[var(--m3-surface-highest)] text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      {engine.badge}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--m3-on-surface-variant)]">
                    {engine.description}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    isSelected
                      ? 'border-[var(--m3-primary)] bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                      : 'border-[var(--m3-outline)]'
                  }`}
                >
                  {isSelected && <Check className="h-3.5 w-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Voice Selector & Optional Local ONNX Model File */}
      <div className="space-y-2.5">
        <label
          htmlFor="settings-tts-voice-select"
          className="block text-sm font-semibold text-[var(--m3-on-surface)]"
        >
          {activeEngine === 'system' ? 'OS / Device Voice' : `${engineMeta.shortName} Voice`}
        </label>
        <select
          id="settings-tts-voice-select"
          value={effectiveVoiceId}
          onChange={(e) =>
            onUpdateSettings({ ttsConfigured: true, ttsVoiceId: e.target.value })
          }
          className="min-h-[44px] w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] px-3.5 text-sm text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
        >
          {activeEngine === 'system' ? (
            <>
              <option value="">System Default (Offline Device Voice)</option>
              {systemVoices.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.name} ({voice.lang})
                </option>
              ))}
            </>
          ) : (
            engineMeta.presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name} — {preset.detail}
              </option>
            ))
          )}
        </select>

        {activeEngine !== 'system' && activePreset && (
          <div
            data-testid="settings-tts-model-download-card"
            className="rounded-2xl border border-[var(--m3-outline-variant)]/70 bg-[var(--m3-surface-low)] p-3.5 space-y-2.5"
          >
            {modelAvailability === 'installed' && matchingPack ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5 text-xs">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--m3-on-surface)]">
                      Downloaded · Ready offline ({engineMeta.shortName})
                    </p>
                    <p className="truncate text-[var(--m3-on-surface-variant)]">
                      {matchingPack.fileName} ({formatFileSize(matchingPack.sizeBytes)}) stored locally
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemovePack(matchingPack)}
                  aria-label={`Remove local model ${matchingPack.fileName}`}
                  className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : isDownloading ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--m3-on-surface)]">
                    Downloading {activePreset.fileName}…{' '}
                    {Math.round((downloadProgress?.ratio ?? 0) * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
                  >
                    Cancel
                  </button>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--m3-surface-highest)]">
                  <div
                    className="h-full rounded-full bg-[var(--m3-primary)] transition-[width] duration-150"
                    style={{
                      width: `${Math.max(4, Math.round((downloadProgress?.ratio ?? 0) * 100))}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-[var(--m3-on-surface-variant)] tabular-nums">
                  {downloadProgress && downloadProgress.loadedBytes > 0
                    ? `${formatFileSize(downloadProgress.loadedBytes)}${
                        downloadProgress.totalBytes > 0
                          ? ` / ${formatFileSize(downloadProgress.totalBytes)}`
                          : ''
                      }`
                    : `Connecting to open-source model mirror (${activePreset.approxSizeLabel})…`}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-[var(--m3-on-surface)]">
                    Offline Voice Model Not Downloaded ({activePreset.approxSizeLabel})
                  </p>
                  <p className="mt-0.5 text-[var(--m3-on-surface-variant)]">
                    Download once to store locally on this device — runs 100% offline afterward.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="settings-tts-download-model-btn"
                    onClick={() => void handleDownloadModel()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-4 text-xs font-semibold text-[var(--m3-on-primary)] shadow-xs hover:opacity-95"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Download Model ({activePreset.approxSizeLabel})
                  </button>
                  <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--m3-primary-container)] px-3.5 text-xs font-semibold text-[var(--m3-on-primary-container)] hover:opacity-90">
                    <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Load .onnx
                    <input
                      type="file"
                      accept=".onnx,.bin,.json"
                      onChange={(e) => void handleImportModel(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {downloadError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">
            {downloadError}
          </p>
        )}

        {statusNote && (
          <p className="text-xs font-medium text-[var(--m3-primary)]">{statusNote}</p>
        )}
      </div>

      {/* Reading Speed Slider (0.75x - 2.0x) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label htmlFor="settings-tts-rate-slider" className="text-sm font-semibold">
            Reading speed
          </label>
          <span className="text-sm font-semibold tabular-nums text-[var(--m3-primary)]">
            {formatTtsRate(settings.ttsRate)}
          </span>
        </div>
        <input
          id="settings-tts-rate-slider"
          type="range"
          min={TTS_MIN_RATE}
          max={TTS_MAX_RATE}
          step={0.05}
          value={clampTtsRate(settings.ttsRate)}
          onChange={(e) =>
            onUpdateSettings({ ttsRate: clampTtsRate(Number(e.target.value)) })
          }
          className="m3-slider w-full"
        />
        <div className="flex justify-between text-xs tabular-nums text-[var(--m3-on-surface-variant)]">
          <span>0.75×</span>
          <span>1.0×</span>
          <span>1.25×</span>
          <span>1.5×</span>
          <span>2.0×</span>
        </div>
      </div>

      {/* Auto-Advance & Setup Reset */}
      <div className="rounded-2xl bg-[var(--m3-surface-low)] px-4 py-1 divide-y divide-[var(--m3-outline-variant)]/50">
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <label
              htmlFor="switch-tts-auto-advance"
              className="block text-sm font-semibold text-[var(--m3-on-surface)] cursor-pointer"
            >
              Continuous auto-advance
            </label>
            <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
              Automatically turn to the next page and continue reading aloud when a page finishes.
            </p>
          </div>
          <button
            id="switch-tts-auto-advance"
            type="button"
            role="switch"
            aria-checked={settings.ttsAutoAdvance}
            onClick={() => onUpdateSettings({ ttsAutoAdvance: !settings.ttsAutoAdvance })}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
              settings.ttsAutoAdvance
                ? 'border-[var(--m3-primary)] bg-[var(--m3-primary)]'
                : 'border-[var(--m3-outline)] bg-[var(--m3-surface-highest)]'
            }`}
          >
            <span
              className={`inline-block rounded-full transition-transform ${
                settings.ttsAutoAdvance
                  ? 'h-6 w-6 translate-x-6 bg-[var(--m3-on-primary)] shadow-xs'
                  : 'h-4 w-4 translate-x-1.5 bg-[var(--m3-outline)]'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--m3-on-surface)]">
              First-time setup prompt
            </p>
            <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
              {settings.ttsConfigured
                ? 'Configured — tapping the reader TTS icon opens the quick bottom bar.'
                : 'Not configured yet — tapping the reader TTS icon shows the offline setup guide.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ttsConfigured: !settings.ttsConfigured })
            }
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] px-3.5 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {settings.ttsConfigured ? 'Reset setup' : 'Mark ready'}
          </button>
        </div>
      </div>
    </div>
  );
}
