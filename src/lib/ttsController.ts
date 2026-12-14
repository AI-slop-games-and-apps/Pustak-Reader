import type { BookFormat, BookPage, TtsEngineId } from '../types/ebook';
import { stepPageIndex } from './readerRules';

export const TTS_MIN_RATE = 0.75;
export const TTS_MAX_RATE = 2.0;
export const TTS_SPEED_PRESETS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0] as const;

export interface TtsVoicePreset {
  id: string;
  name: string;
  language: string;
  detail: string;
  fileName: string;
  approxSizeLabel: string;
  downloadUrl: string;
  configUrl?: string;
}

export interface TtsEngineOption {
  id: TtsEngineId;
  name: string;
  shortName: string;
  badge: string;
  description: string;
  offlineNote: string;
  defaultVoiceId: string;
  presets: TtsVoicePreset[];
}

export const TTS_ENGINE_OPTIONS: readonly TtsEngineOption[] = [
  {
    id: 'system',
    name: 'Android / OS Built-in TTS',
    shortName: 'OS Built-in',
    badge: 'Default · Instant',
    description:
      'Uses your device’s native offline speech synthesizer with zero extra downloads.',
    offlineNote: '100% on-device via Android / OS speech engine.',
    defaultVoiceId: '',
    presets: [],
  },
  {
    id: 'piper',
    name: 'Piper Neural (Offline)',
    shortName: 'Piper',
    badge: 'Fast Neural',
    description:
      'Lightweight VITS neural voice models optimized for fast, low-power offline synthesis on phones and Linux.',
    offlineNote: 'Runs completely offline on-device using local Piper ONNX voices.',
    defaultVoiceId: 'piper:en_US-lessac-medium',
    presets: [
      {
        id: 'piper:en_US-lessac-medium',
        name: 'Lessac (US English · Medium)',
        language: 'en-US',
        detail: '~63 MB ONNX · Balanced warmth & clarity',
        fileName: 'en_US-lessac-medium.onnx',
        approxSizeLabel: '~63 MB',
        downloadUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx',
        configUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json',
      },
      {
        id: 'piper:en_US-amy-medium',
        name: 'Amy (US English · Medium)',
        language: 'en-US',
        detail: '~63 MB ONNX · Crisp narration tone',
        fileName: 'en_US-amy-medium.onnx',
        approxSizeLabel: '~63 MB',
        downloadUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx',
        configUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx.json',
      },
      {
        id: 'piper:en_GB-alan-medium',
        name: 'Alan (UK English · Medium)',
        language: 'en-GB',
        detail: '~63 MB ONNX · Calm British editorial voice',
        fileName: 'en_GB-alan-medium.onnx',
        approxSizeLabel: '~63 MB',
        downloadUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx',
        configUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx.json',
      },
      {
        id: 'piper:hi_IN-rohan-medium',
        name: 'Rohan (Hindi · Medium)',
        language: 'hi-IN',
        detail: '~63 MB ONNX · Natural Devanagari pronunciation',
        fileName: 'hi_IN-rohan-medium.onnx',
        approxSizeLabel: '~63 MB',
        downloadUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx',
        configUrl:
          'https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx.json',
      },
    ],
  },
  {
    id: 'kokoro',
    name: 'Kokoro-82M (Offline)',
    shortName: 'Kokoro',
    badge: 'Studio Neural',
    description:
      'Expressive 82M-parameter open neural voice model for natural long-form audiobook cadence.',
    offlineNote: 'Runs completely offline on-device using local Kokoro ONNX weights.',
    defaultVoiceId: 'kokoro:af_heart',
    presets: [
      {
        id: 'kokoro:af_heart',
        name: 'Heart (US English · Warm)',
        language: 'en-US',
        detail: '~92 MB ONNX · Expressive audiobook narrator',
        fileName: 'kokoro-v1.0-quantized.onnx',
        approxSizeLabel: '~92 MB',
        downloadUrl:
          'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx',
      },
      {
        id: 'kokoro:af_bella',
        name: 'Bella (US English · Clear)',
        language: 'en-US',
        detail: '~92 MB ONNX · Clear non-fiction cadence',
        fileName: 'kokoro-v1.0-quantized.onnx',
        approxSizeLabel: '~92 MB',
        downloadUrl:
          'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx',
      },
      {
        id: 'kokoro:am_michael',
        name: 'Michael (US English · Deep)',
        language: 'en-US',
        detail: '~92 MB ONNX · Steady resonant voice',
        fileName: 'kokoro-v1.0-quantized.onnx',
        approxSizeLabel: '~92 MB',
        downloadUrl:
          'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx',
      },
      {
        id: 'kokoro:bf_emma',
        name: 'Emma (UK English · Classic)',
        language: 'en-GB',
        detail: '~92 MB ONNX · Literary British narration',
        fileName: 'kokoro-v1.0-quantized.onnx',
        approxSizeLabel: '~92 MB',
        downloadUrl:
          'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx',
      },
    ],
  },
] as const;

export type TtsPhase =
  | 'idle'
  | 'extracting'
  | 'generating'
  | 'playing'
  | 'warning'
  | 'error';

export interface TtsUiState {
  phase: TtsPhase;
  barVisible: boolean;
  setupOpen: boolean;
  progress: number; // 0..1
  statusText: string;
  warningMessage: string | null;
}

export const INITIAL_TTS_UI_STATE: TtsUiState = {
  phase: 'idle',
  barVisible: false,
  setupOpen: false,
  progress: 0,
  statusText: '',
  warningMessage: null,
};

export function clampTtsRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1.0;
  const clamped = Math.max(TTS_MIN_RATE, Math.min(TTS_MAX_RATE, rate));
  return Math.round(clamped * 20) / 20;
}

export function formatTtsRate(rate: number): string {
  const safe = clampTtsRate(rate);
  const formatted = Number.isInteger(safe) ? `${safe.toFixed(1)}` : `${safe}`;
  return `${formatted}×`;
}

export function nextTtsSpeedPreset(currentRate: number): number {
  const safe = clampTtsRate(currentRate);
  for (const preset of TTS_SPEED_PRESETS) {
    if (preset > safe + 0.01) {
      return preset;
    }
  }
  return TTS_SPEED_PRESETS[0];
}

export function isTtsAudioActive(phase: TtsPhase): boolean {
  return phase === 'extracting' || phase === 'generating' || phase === 'playing';
}

export function getTtsEngineOption(engineId: TtsEngineId): TtsEngineOption {
  return (
    TTS_ENGINE_OPTIONS.find((item) => item.id === engineId) ?? TTS_ENGINE_OPTIONS[0]
  );
}

export function getTtsVoicePreset(
  engineId: TtsEngineId,
  voiceId: string
): TtsVoicePreset | null {
  if (engineId === 'system') return null;
  const engine = getTtsEngineOption(engineId);
  return (
    engine.presets.find((preset) => preset.id === voiceId) ?? engine.presets[0] ?? null
  );
}

export type OfflineModelAvailability = 'built-in' | 'installed' | 'not-downloaded';

export function resolveOfflineModelAvailability(
  engineId: TtsEngineId,
  voiceId: string,
  installedPacks: ReadonlyArray<{ engine: string; voiceId: string; fileName?: string }>
): OfflineModelAvailability {
  if (engineId === 'system') return 'built-in';
  const preset = getTtsVoicePreset(engineId, voiceId);
  const targetVoiceId = preset?.id ?? voiceId;
  const targetFileName = preset?.fileName ?? '';
  const hasPack = installedPacks.some(
    (pack) =>
      pack.engine === engineId &&
      (pack.voiceId === targetVoiceId ||
        (engineId === 'kokoro' &&
          targetFileName.length > 0 &&
          pack.fileName === targetFileName))
  );
  return hasPack ? 'installed' : 'not-downloaded';
}

const PDF_PLACEHOLDER_PATTERN = /^rendered pdf page\s+\d+$/i;

/**
 * Extracts clean speakable text from a single page.
 * For PDFs, uses the paragraphs produced by the existing PDF text extraction module
 * and detects scanned/image-only pages that have no real selectable text.
 */
export function extractReadablePageText(
  page: BookPage | undefined,
  format: BookFormat
): { text: string; isImageOnlyPdf: boolean } {
  if (!page) {
    return { text: '', isImageOnlyPdf: format === 'pdf' };
  }

  const rawParagraphs = (page.paragraphs ?? [])
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);

  if (format === 'pdf') {
    const meaningfulParagraphs = rawParagraphs.filter(
      (p) => !PDF_PLACEHOLDER_PATTERN.test(p)
    );
    if (meaningfulParagraphs.length === 0) {
      return { text: '', isImageOnlyPdf: true };
    }
    const combined = meaningfulParagraphs.join('\n\n').trim();
    return {
      text: combined,
      isImageOnlyPdf: combined.length === 0,
    };
  }

  const parts: string[] = [];
  if (page.heading && page.heading.trim().length > 0) {
    parts.push(page.heading.trim());
  }
  if (page.subheading && page.subheading.trim().length > 0) {
    parts.push(page.subheading.trim());
  }
  for (const para of rawParagraphs) {
    parts.push(para);
  }

  return {
    text: parts.join('\n\n').trim(),
    isImageOnlyPdf: false,
  };
}

/**
 * Extracts speakable text across one visible page or a two-page spread.
 */
export function extractReadableSpreadText(
  pages: BookPage[],
  visibleIndices: number[],
  format: BookFormat
): { text: string; isImageOnlyPdf: boolean; chunks: string[] } {
  const texts: string[] = [];
  let sawAnyPdfPage = false;

  for (const idx of visibleIndices) {
    const page = pages[idx];
    if (!page) continue;
    if (format === 'pdf') sawAnyPdfPage = true;
    const extracted = extractReadablePageText(page, format);
    if (extracted.text.length > 0) {
      texts.push(extracted.text);
    }
  }

  const combined = texts.join('\n\n').trim();
  if (combined.length === 0) {
    return {
      text: '',
      isImageOnlyPdf: format === 'pdf' && sawAnyPdfPage,
      chunks: [],
    };
  }

  return {
    text: combined,
    isImageOnlyPdf: false,
    chunks: splitIntoSpeakableChunks(combined),
  };
}

/**
 * Splits page prose into smooth, sentence-aligned chunks so audio generation
 * and live playback progress advance cleanly without cutting mid-word.
 */
export function splitIntoSpeakableChunks(text: string, maxChunkLength = 220): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);

  const chunks: string[] = [];

  for (const paragraph of paragraphs) {
    // Split on sentence enders (Latin + Devanagari danda)
    const sentences = paragraph
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    let buffer = '';
    for (const sentence of sentences) {
      if (sentence.length > maxChunkLength) {
        if (buffer) {
          chunks.push(buffer);
          buffer = '';
        }
        // Soft-split long sentences by words
        const words = sentence.split(/\s+/);
        let wordLine = '';
        for (const word of words) {
          if (wordLine && wordLine.length + 1 + word.length > maxChunkLength) {
            chunks.push(wordLine);
            wordLine = word;
          } else {
            wordLine = wordLine ? `${wordLine} ${word}` : word;
          }
        }
        if (wordLine) chunks.push(wordLine);
        continue;
      }

      if (buffer && buffer.length + 1 + sentence.length > maxChunkLength) {
        chunks.push(buffer);
        buffer = sentence;
      } else {
        buffer = buffer ? `${buffer} ${sentence}` : sentence;
      }
    }

    if (buffer) {
      chunks.push(buffer);
    }
  }

  return chunks;
}

/**
 * Resolves the next page anchor when continuous auto-advance is active.
 * Returns null if auto-advance is off or the reader is already on the final page/spread.
 */
export function resolveAutoAdvanceTarget(
  currentPage: number,
  totalPages: number,
  spreadMode: 'single' | 'double',
  autoAdvance: boolean
): number | null {
  if (!autoAdvance || totalPages <= 1) return null;
  const next = stepPageIndex(currentPage, totalPages, spreadMode, 'next');
  const currentAnchor =
    spreadMode === 'double'
      ? currentPage % 2 === 0
        ? currentPage
        : currentPage - 1
      : currentPage;
  if (next === currentAnchor) return null;
  return next;
}

/**
 * Pure state transition when the user clicks the reader bottom bar TTS icon:
 * - If TTS is not set up yet: opens the offline Setup Popup.
 * - If TTS is set up and popup is currently visible:
 *   - When audio is playing or generating: HIDES the popup while keeping audio active.
 *   - When audio is NOT playing: CLOSES the popup completely.
 * - If TTS is set up and popup is currently hidden/closed:
 *   - Reveals the floating bottom bar (and signals whether playback should auto-start).
 */
export function applyBottomBarTtsIconClick(
  state: TtsUiState,
  ttsConfigured: boolean
): { nextState: TtsUiState; shouldAutoStart: boolean } {
  if (!ttsConfigured) {
    return {
      nextState: {
        ...state,
        setupOpen: !state.setupOpen,
        barVisible: false,
      },
      shouldAutoStart: false,
    };
  }

  if (state.barVisible) {
    if (isTtsAudioActive(state.phase)) {
      // Hide popup while keeping active playback running
      return {
        nextState: {
          ...state,
          barVisible: false,
          setupOpen: false,
        },
        shouldAutoStart: false,
      };
    }
    // Audio is not playing -> close completely
    return {
      nextState: {
        ...INITIAL_TTS_UI_STATE,
      },
      shouldAutoStart: false,
    };
  }

  // Bar is currently hidden or closed -> reveal it
  const alreadyActive = isTtsAudioActive(state.phase);
  return {
    nextState: {
      ...state,
      barVisible: true,
      setupOpen: false,
      warningMessage: alreadyActive ? state.warningMessage : null,
    },
    shouldAutoStart: !alreadyActive,
  };
}

/**
 * Pure state transition when the user stops audio from the floating TTS bar.
 * Stops active audio and hides/closes the popup cleanly per user specification.
 */
export function applyStopTtsAction(state: TtsUiState): TtsUiState {
  if (isTtsAudioActive(state.phase)) {
    return {
      ...INITIAL_TTS_UI_STATE,
      barVisible: false,
    };
  }
  return {
    ...INITIAL_TTS_UI_STATE,
    barVisible: false,
  };
}
