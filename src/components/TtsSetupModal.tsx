import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  X,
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

interface TtsSetupModalProps {
  isOpen: boolean;
  settings: ReaderSettings;
  onClose: () => void;
  onCompleteSetup: (patch: Partial<ReaderSettings>) => void;
}

export function TtsSetupModal({
  isOpen,
  settings,
  onClose,
  onCompleteSetup,
}: TtsSetupModalProps) {
  const [selectedEngine, setSelectedEngine] = useState<TtsEngineId>(
    settings.ttsEngine || 'system'
  );
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(settings.ttsVoiceId || '');
  const [selectedRate, setSelectedRate] = useState<number>(clampTtsRate(settings.ttsRate));
  const [systemVoices, setSystemVoices] = useState<LocalVoiceItem[]>([]);
  const [savedPacks, setSavedPacks] = useState<LocalNeuralPackMeta[]>([]);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ModelDownloadProgress | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      downloadAbortRef.current?.abort();
      downloadAbortRef.current = null;
      setIsDownloading(false);
      setDownloadProgress(null);
      return;
    }
    setSelectedEngine(settings.ttsEngine || 'system');
    setSelectedVoiceId(settings.ttsVoiceId || '');
    setSelectedRate(clampTtsRate(settings.ttsRate));
    setSavedPacks(listSavedNeuralPacks());
    setImportNote(null);
    setDownloadError(null);

    const refreshVoices = () => setSystemVoices(listSystemOfflineVoices());
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
      };
    }
  }, [isOpen, settings.ttsEngine, settings.ttsVoiceId, settings.ttsRate]);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let timer: number | undefined;
    if (isOpen) {
      setShouldRender(true);
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setIsVisible(true));
      });
    } else {
      setIsVisible(false);
      timer = window.setTimeout(() => setShouldRender(false), 260);
    }
    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!shouldRender) return null;

  const activeEngineMeta = getTtsEngineOption(selectedEngine);
  const effectiveVoiceId =
    selectedEngine === 'system'
      ? selectedVoiceId
      : selectedVoiceId &&
          activeEngineMeta.presets.some((p) => p.id === selectedVoiceId)
        ? selectedVoiceId
        : activeEngineMeta.defaultVoiceId;

  const activePreset = getTtsVoicePreset(selectedEngine, effectiveVoiceId);
  const modelAvailability = resolveOfflineModelAvailability(
    selectedEngine,
    effectiveVoiceId,
    savedPacks
  );

  const matchingPack =
    selectedEngine === 'system'
      ? null
      : savedPacks.find(
          (p) =>
            p.engine === selectedEngine &&
            (p.voiceId === effectiveVoiceId ||
              (selectedEngine === 'kokoro' &&
                activePreset &&
                p.fileName === activePreset.fileName))
        ) ?? null;

  const handleCancelDownload = () => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setIsDownloading(false);
    setDownloadProgress(null);
  };

  const handleEngineSelect = (engineId: TtsEngineId) => {
    handleCancelDownload();
    setSelectedEngine(engineId);
    const meta = getTtsEngineOption(engineId);
    setSelectedVoiceId(meta.defaultVoiceId);
    setImportNote(null);
    setDownloadError(null);
  };

  const handleDownloadModel = async () => {
    if (selectedEngine === 'system' || isDownloading) return;
    setDownloadError(null);
    setImportNote(null);
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setIsDownloading(true);
    setDownloadProgress({ loadedBytes: 0, totalBytes: 0, ratio: 0.03 });
    try {
      const meta = await downloadOfflineNeuralModel(
        selectedEngine,
        effectiveVoiceId,
        (prog) => setDownloadProgress(prog),
        controller.signal
      );
      setSavedPacks(listSavedNeuralPacks());
      setImportNote(`Downloaded ${meta.fileName} (${formatFileSize(meta.sizeBytes)}) — ready offline.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setImportNote('Model download cancelled.');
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

  const handleImportOnnx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || selectedEngine === 'system') return;
    setDownloadError(null);
    const meta = await importLocalNeuralModelFile(selectedEngine, effectiveVoiceId, file);
    setSavedPacks(listSavedNeuralPacks());
    setImportNote(`Saved local offline model: ${meta.fileName}`);
  };

  const handleRemovePack = async () => {
    if (!matchingPack) return;
    await removeLocalNeuralModelFile(matchingPack.engine, matchingPack.voiceId);
    setSavedPacks(listSavedNeuralPacks());
    setImportNote(`Removed ${matchingPack.fileName}`);
  };

  const handleConfirm = () => {
    handleCancelDownload();
    onCompleteSetup({
      ttsConfigured: true,
      ttsEngine: selectedEngine,
      ttsVoiceId: effectiveVoiceId,
      ttsRate: clampTtsRate(selectedRate),
      ttsAutoAdvance: settings.ttsAutoAdvance,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tts-setup-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 bg-black/50 transition-opacity duration-250 ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        className={`relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[26px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] text-[var(--m3-on-surface)] shadow-2xl transition-transform duration-280 ease-out will-change-transform ${
          isVisible ? 'translate-y-0' : 'translate-y-[105vh]'
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--m3-outline-variant)]/50 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="tts-setup-title" className="text-base sm:text-lg font-semibold">
                Set Up Offline Read Aloud
              </h2>
              <p className="text-xs text-[var(--m3-on-surface-variant)]">
                Choose a local voice model to listen to books hands-free
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close TTS setup"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-5">
          {/* Prominent Offline Privacy Notice */}
          <div className="flex items-start gap-3 rounded-2xl border border-[var(--m3-primary)]/35 bg-[var(--m3-primary-container)]/45 p-3.5">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--m3-primary)]"
              aria-hidden="true"
            />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-[var(--m3-on-surface)]">
                100% Offline — No audio leaves this device
              </p>
              <p className="mt-0.5 text-[var(--m3-on-surface-variant)]">
                All speech synthesis runs strictly on your device. Your book text, PDF pages,
                and generated audio are never uploaded or sent to any cloud server.
              </p>
            </div>
          </div>

          {/* Voice Engine Selection */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[var(--m3-on-surface-variant)]">
              Voice Model
            </legend>
            <div className="space-y-2">
              {TTS_ENGINE_OPTIONS.map((engine) => {
                const isSelected = selectedEngine === engine.id;
                return (
                  <button
                    key={engine.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleEngineSelect(engine.id)}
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
          </fieldset>

          {/* Voice Picker */}
          <div className="space-y-2">
            <label
              htmlFor="tts-setup-voice-select"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--m3-on-surface-variant)]"
            >
              {selectedEngine === 'system' ? 'Device Voice' : `${activeEngineMeta.shortName} Voice`}
            </label>
            <select
              id="tts-setup-voice-select"
              value={effectiveVoiceId}
              onChange={(e) => setSelectedVoiceId(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] px-3.5 text-sm text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
            >
              {selectedEngine === 'system' ? (
                <>
                  <option value="">System Default (Offline OS Voice)</option>
                  {systemVoices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </>
              ) : (
                activeEngineMeta.presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} — {preset.detail}
                  </option>
                ))
              )}
            </select>

            {selectedEngine !== 'system' && activePreset && (
              <div
                data-testid="tts-setup-model-download-card"
                className="rounded-2xl border border-[var(--m3-outline-variant)]/80 bg-[var(--m3-surface-container)] p-3 space-y-2.5"
              >
                {modelAvailability === 'installed' && matchingPack ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--m3-on-surface)]">
                          Downloaded · Ready offline
                        </p>
                        <p className="truncate text-[11px] text-[var(--m3-on-surface-variant)]">
                          {matchingPack.fileName} ({formatFileSize(matchingPack.sizeBytes)})
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemovePack()}
                      aria-label={`Remove downloaded model ${matchingPack.fileName}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--m3-surface)] text-[var(--m3-on-surface-variant)] hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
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
                    <div className="text-xs">
                      <p className="font-semibold text-[var(--m3-on-surface)]">
                        Model not downloaded ({activePreset.approxSizeLabel})
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--m3-on-surface-variant)]">
                        One-time download to your device. Once saved, Read Aloud runs 100% offline.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="tts-setup-download-model-btn"
                        onClick={() => void handleDownloadModel()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-4 text-xs font-semibold text-[var(--m3-on-primary)] shadow-xs hover:opacity-95"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Download Model ({activePreset.approxSizeLabel})
                      </button>
                      <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] px-3 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]">
                        <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Load .onnx
                        <input
                          type="file"
                          accept=".onnx,.bin,.json"
                          onChange={(e) => void handleImportOnnx(e)}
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

            {importNote && (
              <p className="text-xs font-medium text-[var(--m3-primary)]">{importNote}</p>
            )}
          </div>

          {/* Reading Speed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <label
                htmlFor="tts-setup-rate-slider"
                className="uppercase tracking-wider text-[var(--m3-on-surface-variant)]"
              >
                Reading Speed
              </label>
              <span className="tabular-nums text-[var(--m3-primary)]">
                {formatTtsRate(selectedRate)}
              </span>
            </div>
            <input
              id="tts-setup-rate-slider"
              type="range"
              min={TTS_MIN_RATE}
              max={TTS_MAX_RATE}
              step={0.05}
              value={selectedRate}
              onChange={(e) => setSelectedRate(clampTtsRate(Number(e.target.value)))}
              className="m3-slider w-full"
            />
            <div className="flex justify-between text-[11px] tabular-nums text-[var(--m3-on-surface-variant)]">
              <span>0.75×</span>
              <span>1.0×</span>
              <span>1.5×</span>
              <span>2.0×</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-low)] px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-full px-4 text-sm font-medium text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full bg-[var(--m3-primary)] px-4 sm:px-5 text-sm font-semibold text-[var(--m3-on-primary)] shadow-xs hover:opacity-95"
          >
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Save &amp; Start<span className="hidden sm:inline"> Read Aloud</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
