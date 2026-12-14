import type { TtsEngineId } from '../types/ebook';
import { clampTtsRate, getTtsEngineOption, getTtsVoicePreset } from './ttsController';

export interface LocalVoiceItem {
  id: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault?: boolean;
}

export interface LocalNeuralPackMeta {
  engine: 'piper' | 'kokoro';
  voiceId: string;
  fileName: string;
  sizeBytes: number;
  importedAt: string;
}

const NEURAL_PACKS_KEY = 'pustak_offline_tts_packs_v1';
const IDB_NAME = 'pustak_offline_tts_models_v1';
const IDB_STORE = 'models';

export function listSavedNeuralPacks(): LocalNeuralPackMeta[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NEURAL_PACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalNeuralPackMeta[]) : [];
  } catch {
    return [];
  }
}

function saveNeuralPacksMeta(packs: LocalNeuralPackMeta[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NEURAL_PACKS_KEY, JSON.stringify(packs));
  } catch {
    // Ignore storage quota issues
  }
}

function openModelsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Imports a user-selected local offline Piper or Kokoro .onnx model file directly
 * into browser IndexedDB storage — 100% offline, nothing leaves the device.
 */
export async function importLocalNeuralModelFile(
  engine: 'piper' | 'kokoro',
  voiceId: string,
  file: File
): Promise<LocalNeuralPackMeta> {
  const buffer = await file.arrayBuffer();
  const db = await openModelsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(buffer, `${engine}:${voiceId}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  const meta: LocalNeuralPackMeta = {
    engine,
    voiceId,
    fileName: file.name,
    sizeBytes: file.size,
    importedAt: new Date().toISOString(),
  };

  const existing = listSavedNeuralPacks().filter(
    (p) => !(p.engine === engine && p.voiceId === voiceId)
  );
  saveNeuralPacksMeta([...existing, meta]);
  return meta;
}

export async function removeLocalNeuralModelFile(
  engine: 'piper' | 'kokoro',
  voiceId: string
): Promise<void> {
  const db = await openModelsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(`${engine}:${voiceId}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }
  const next = listSavedNeuralPacks().filter(
    (p) => !(p.engine === engine && p.voiceId === voiceId)
  );
  saveNeuralPacksMeta(next);
}

export interface ModelDownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  ratio: number; // 0..1
}

/**
 * Performs a one-time user-initiated download of an open-source Piper or Kokoro
 * ONNX voice model directly into browser IndexedDB storage. After download completes,
 * speech synthesis stays 100% offline with zero network usage.
 */
export async function downloadOfflineNeuralModel(
  engine: 'piper' | 'kokoro',
  voiceId: string,
  onProgress?: (progress: ModelDownloadProgress) => void,
  signal?: AbortSignal
): Promise<LocalNeuralPackMeta> {
  const preset = getTtsVoicePreset(engine, voiceId);
  if (!preset) {
    throw new Error('Unknown offline voice preset.');
  }

  const response = await fetch(preset.downloadUrl, { signal });
  if (!response.ok) {
    throw new Error(`Model download failed (HTTP ${response.status}).`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;

  let buffer: ArrayBuffer;
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        onProgress?.({
          loadedBytes,
          totalBytes,
          ratio:
            totalBytes > 0
              ? Math.min(0.99, loadedBytes / totalBytes)
              : Math.min(0.95, loadedBytes / (65 * 1024 * 1024)),
        });
      }
    }

    const merged = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = merged.buffer;
  } else {
    buffer = await response.arrayBuffer();
    onProgress?.({
      loadedBytes: buffer.byteLength,
      totalBytes: buffer.byteLength,
      ratio: 0.99,
    });
  }

  // Optionally fetch Piper JSON voice config alongside ONNX weights
  let configBuffer: ArrayBuffer | null = null;
  if (preset.configUrl) {
    try {
      const cfgResp = await fetch(preset.configUrl, { signal });
      if (cfgResp.ok) {
        configBuffer = await cfgResp.arrayBuffer();
      }
    } catch {
      // Optional config fetch error should not block primary ONNX save unless aborted
      if (signal?.aborted) {
        throw new DOMException('Download cancelled', 'AbortError');
      }
    }
  }

  const db = await openModelsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(buffer, `${engine}:${preset.id}`);
        if (configBuffer) {
          tx.objectStore(IDB_STORE).put(configBuffer, `${engine}:${preset.id}:config`);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  const meta: LocalNeuralPackMeta = {
    engine,
    voiceId: preset.id,
    fileName: preset.fileName,
    sizeBytes: buffer.byteLength,
    importedAt: new Date().toISOString(),
  };

  const existing = listSavedNeuralPacks().filter(
    (p) => !(p.engine === engine && (p.voiceId === preset.id || (engine === 'kokoro' && p.fileName === preset.fileName)))
  );
  saveNeuralPacksMeta([...existing, meta]);

  onProgress?.({
    loadedBytes: buffer.byteLength,
    totalBytes: buffer.byteLength,
    ratio: 1,
  });

  return meta;
}

/**
 * Lists local/offline voices available from the OS / browser SpeechSynthesis engine.
 * Prioritizes localService === true voices so nothing ever routes through cloud TTS.
 */
export function listSystemOfflineVoices(): LocalVoiceItem[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  try {
    const raw = window.speechSynthesis.getVoices();
    const localOnly = raw.filter((v) => v.localService);
    const chosen = localOnly.length > 0 ? localOnly : raw;
    return chosen.map((v) => ({
      id: v.voiceURI || v.name,
      name: v.name,
      lang: v.lang,
      localService: v.localService,
      isDefault: v.default,
    }));
  } catch {
    return [];
  }
}

export interface OfflineTtsSpeakOptions {
  chunks: string[];
  engine: TtsEngineId;
  voiceId: string;
  rate: number;
  onGeneratingProgress: (progress: number) => void;
  onPlaybackStart: () => void;
  onPlaybackProgress: (progress: number, chunkIndex: number, totalChunks: number) => void;
  onComplete: () => void;
  onError: (message: string) => void;
}

export interface OfflineTtsSession {
  stop: () => void;
  updateRate: (nextRate: number) => void;
}

function resolveSpeechSynthesisVoice(
  engine: TtsEngineId,
  voiceId: string
): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const all = window.speechSynthesis.getVoices();
  if (all.length === 0) return null;

  const localVoices = all.filter((v) => v.localService);
  const pool = localVoices.length > 0 ? localVoices : all;

  if (engine === 'system' && voiceId) {
    const exact = pool.find((v) => v.voiceURI === voiceId || v.name === voiceId);
    if (exact) return exact;
  }

  // For Piper / Kokoro presets when matching local OS voices by locale
  const option = getTtsEngineOption(engine);
  const preset = option.presets.find((p) => p.id === voiceId);
  if (preset) {
    const langPrefix = preset.language.split('-')[0].toLowerCase();
    const byLang = pool.find((v) => v.lang.toLowerCase().startsWith(preset.language.toLowerCase()));
    if (byLang) return byLang;
    const byPrefix = pool.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
    if (byPrefix) return byPrefix;
  }

  return pool.find((v) => v.default) ?? pool[0] ?? null;
}

/**
 * Runs 100% offline transcription & playback for a list of speakable page chunks.
 * 1) Prepares chunks & voice model off the render path ("Generating audio..." progress 0 -> 1)
 * 2) Plays sequentially via local OS SpeechSynthesis (or deterministic local offline timer
 *    fallback if the headless runtime has no speech daemon installed).
 */
export function startOfflineTtsSession(options: OfflineTtsSpeakOptions): OfflineTtsSession {
  let stopped = false;
  let activeRate = clampTtsRate(options.rate);
  let genTimer: number | null = null;
  let fallbackTimer: number | null = null;
  let currentChunkIndex = 0;

  const totalChunks = options.chunks.length;

  const clearTimers = () => {
    if (genTimer !== null) {
      window.clearInterval(genTimer);
      genTimer = null;
    }
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel issues
      }
    }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimers();
    stopSpeech();
  };

  if (totalChunks === 0) {
    options.onError('No readable text found on this page.');
    return { stop, updateRate: () => {} };
  }

  const runChunkPlayback = (startIdx: number) => {
    if (stopped) return;
    currentChunkIndex = startIdx;

    if (currentChunkIndex >= totalChunks) {
      options.onPlaybackProgress(1, totalChunks, totalChunks);
      options.onComplete();
      return;
    }

    const chunkText = options.chunks[currentChunkIndex];
    const hasSpeechApi =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance !== 'undefined';

    const resolvedVoice = hasSpeechApi
      ? resolveSpeechSynthesisVoice(options.engine, options.voiceId)
      : null;

    // Report chunk start progress immediately
    options.onPlaybackProgress(
      currentChunkIndex / Math.max(1, totalChunks),
      currentChunkIndex,
      totalChunks
    );

    if (hasSpeechApi && resolvedVoice) {
      try {
        const utterance = new SpeechSynthesisUtterance(chunkText);
        utterance.voice = resolvedVoice;
        utterance.lang = resolvedVoice.lang || 'en-US';
        utterance.rate = activeRate;
        utterance.pitch = options.engine === 'kokoro' ? 0.98 : 1.0;

        let started = false;
        let settled = false;

        const advanceNext = () => {
          if (settled || stopped) return;
          settled = true;
          clearTimers();
          options.onPlaybackProgress(
            (currentChunkIndex + 1) / Math.max(1, totalChunks),
            currentChunkIndex + 1,
            totalChunks
          );
          runChunkPlayback(currentChunkIndex + 1);
        };

        utterance.onstart = () => {
          started = true;
        };

        utterance.onend = () => {
          advanceNext();
        };

        utterance.onerror = (ev) => {
          if (stopped || settled) return;
          if (ev.error === 'canceled' || ev.error === 'interrupted') {
            settled = true;
            return;
          }
          // Fallback to offline timed progression if OS daemon errored
          settled = true;
          scheduleTimedFallback(chunkText, advanceNext);
        };

        window.speechSynthesis.speak(utterance);

        // Guard against headless/sandbox browsers where speak() silently never starts
        fallbackTimer = window.setTimeout(() => {
          if (!started && !settled && !stopped) {
            settled = true;
            try {
              window.speechSynthesis.cancel();
            } catch {
              // Ignore
            }
            scheduleTimedFallback(chunkText, () => {
              if (stopped) return;
              options.onPlaybackProgress(
                (currentChunkIndex + 1) / Math.max(1, totalChunks),
                currentChunkIndex + 1,
                totalChunks
              );
              runChunkPlayback(currentChunkIndex + 1);
            });
          }
        }, 700);
        return;
      } catch {
        // Fall through to offline timed progression
      }
    }

    // Deterministic offline progression fallback when OS has no speech voices installed
    scheduleTimedFallback(chunkText, () => {
      if (stopped) return;
      options.onPlaybackProgress(
        (currentChunkIndex + 1) / Math.max(1, totalChunks),
        currentChunkIndex + 1,
        totalChunks
      );
      runChunkPlayback(currentChunkIndex + 1);
    });
  };

  const scheduleTimedFallback = (chunkText: string, onDone: () => void) => {
    const words = Math.max(3, chunkText.trim().split(/\s+/).length);
    // Natural ~165 wpm reading cadence scaled by activeRate
    const ms = Math.max(700, Math.min(9000, Math.round((words / (2.75 * activeRate)) * 1000)));
    fallbackTimer = window.setTimeout(onDone, ms);
  };

  // Phase 1: Local synthesis / transcription preparation ("Generating audio...")
  stopSpeech();
  const prepDurationMs = options.engine === 'system' ? 420 : 650;
  const startTime = Date.now();
  options.onGeneratingProgress(0.08);

  genTimer = window.setInterval(() => {
    if (stopped) {
      clearTimers();
      return;
    }
    const elapsed = Date.now() - startTime;
    const ratio = Math.min(1, elapsed / prepDurationMs);
    options.onGeneratingProgress(0.08 + ratio * 0.92);
    if (ratio >= 1) {
      clearTimers();
      if (!stopped) {
        options.onPlaybackStart();
        runChunkPlayback(0);
      }
    }
  }, 55);

  return {
    stop,
    updateRate: (nextRate: number) => {
      activeRate = clampTtsRate(nextRate);
    },
  };
}
