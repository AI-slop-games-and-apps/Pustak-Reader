import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBottomBarTtsIconClick,
  applyStopTtsAction,
  clampTtsRate,
  extractReadablePageText,
  extractReadableSpreadText,
  formatTtsRate,
  getTtsVoicePreset,
  INITIAL_TTS_UI_STATE,
  nextTtsSpeedPreset,
  resolveAutoAdvanceTarget,
  resolveOfflineModelAvailability,
  splitIntoSpeakableChunks,
  TTS_ENGINE_OPTIONS,
} from './ttsController';
import type { BookPage } from '../types/ebook';

test('default TTS engine is Android / OS Built-in TTS alongside Piper and Kokoro', () => {
  assert.equal(TTS_ENGINE_OPTIONS[0]?.id, 'system');
  assert.match(TTS_ENGINE_OPTIONS[0]?.name ?? '', /Android \/ OS/i);
  const ids = TTS_ENGINE_OPTIONS.map((e) => e.id);
  assert.deepEqual(ids, ['system', 'piper', 'kokoro']);
});

test('offline neural voice presets expose valid download URLs and availability states', () => {
  assert.equal(resolveOfflineModelAvailability('system', '', []), 'built-in');
  assert.equal(
    resolveOfflineModelAvailability('piper', 'piper:en_US-lessac-medium', []),
    'not-downloaded'
  );
  assert.equal(
    resolveOfflineModelAvailability('piper', 'piper:en_US-lessac-medium', [
      {
        engine: 'piper',
        voiceId: 'piper:en_US-lessac-medium',
        fileName: 'en_US-lessac-medium.onnx',
      },
    ]),
    'installed'
  );
  // Kokoro voices share the single Kokoro-82M ONNX weight file
  assert.equal(
    resolveOfflineModelAvailability('kokoro', 'kokoro:am_michael', [
      {
        engine: 'kokoro',
        voiceId: 'kokoro:af_heart',
        fileName: 'kokoro-v1.0-quantized.onnx',
      },
    ]),
    'installed'
  );

  for (const engine of TTS_ENGINE_OPTIONS) {
    if (engine.id === 'system') continue;
    assert.ok(engine.presets.length > 0);
    for (const preset of engine.presets) {
      const resolved = getTtsVoicePreset(engine.id, preset.id);
      assert.equal(resolved?.id, preset.id);
      assert.match(preset.downloadUrl, /^https:\/\/huggingface\.co\/.+\.onnx$/);
      assert.ok(preset.fileName.endsWith('.onnx'));
      assert.ok(preset.approxSizeLabel.length > 0);
    }
  }
});

test('clampTtsRate enforces 0.75x to 2.0x bounds and formats cleanly', () => {
  assert.equal(clampTtsRate(0.2), 0.75);
  assert.equal(clampTtsRate(3.5), 2.0);
  assert.equal(clampTtsRate(1.25), 1.25);
  assert.equal(clampTtsRate(Number.NaN), 1.0);
  assert.equal(formatTtsRate(1.0), '1.0×');
  assert.equal(formatTtsRate(1.25), '1.25×');
  assert.equal(nextTtsSpeedPreset(1.0), 1.25);
  assert.equal(nextTtsSpeedPreset(2.0), 0.75);
});

test('bottom bar icon opens Setup Popup when not yet configured', () => {
  const first = applyBottomBarTtsIconClick(INITIAL_TTS_UI_STATE, false);
  assert.equal(first.nextState.setupOpen, true);
  assert.equal(first.nextState.barVisible, false);
  assert.equal(first.shouldAutoStart, false);
});

test('bottom bar icon hides popup while playing and closes popup when not playing', () => {
  // Configured & closed -> opens floating bar and starts transcription
  const opened = applyBottomBarTtsIconClick(INITIAL_TTS_UI_STATE, true);
  assert.equal(opened.nextState.barVisible, true);
  assert.equal(opened.shouldAutoStart, true);

  // While playing -> clicking bottom bar icon HIDES bar while audio stays playing
  const playingState = {
    ...opened.nextState,
    phase: 'playing' as const,
    progress: 0.45,
    statusText: 'Reading page 1 of 6',
  };
  const hiddenWhilePlaying = applyBottomBarTtsIconClick(playingState, true);
  assert.equal(hiddenWhilePlaying.nextState.barVisible, false);
  assert.equal(hiddenWhilePlaying.nextState.phase, 'playing');
  assert.equal(hiddenWhilePlaying.shouldAutoStart, false);

  // Clicking bottom bar icon again while playing in background reveals bar without restarting
  const revealed = applyBottomBarTtsIconClick(hiddenWhilePlaying.nextState, true);
  assert.equal(revealed.nextState.barVisible, true);
  assert.equal(revealed.nextState.phase, 'playing');
  assert.equal(revealed.shouldAutoStart, false);

  // While NOT playing (warning/idle) -> clicking bottom bar icon CLOSES popup cleanly
  const warningState = {
    ...INITIAL_TTS_UI_STATE,
    barVisible: true,
    phase: 'warning' as const,
    warningMessage: 'Image-only PDF page',
  };
  const closedWhenIdle = applyBottomBarTtsIconClick(warningState, true);
  assert.equal(closedWhenIdle.nextState.barVisible, false);
  assert.equal(closedWhenIdle.nextState.phase, 'idle');
  assert.equal(closedWhenIdle.nextState.warningMessage, null);
});

test('stopping audio resets playback state and hides/closes popup', () => {
  const stopped = applyStopTtsAction({
    ...INITIAL_TTS_UI_STATE,
    phase: 'playing',
    barVisible: true,
    progress: 0.6,
    statusText: 'Reading page 2',
  });
  assert.equal(stopped.phase, 'idle');
  assert.equal(stopped.barVisible, false);
  assert.equal(stopped.progress, 0);
});

test('extractReadablePageText detects image-only PDF pages vs text PDF pages', () => {
  const imageOnlyPdfPage: BookPage = {
    pageNumber: 0,
    chapterTitle: 'Page 1',
    paragraphs: ['Rendered PDF Page 1'],
    pdfImageDataUrl: 'data:image/jpeg;base64,abc',
  };
  const imgResult = extractReadablePageText(imageOnlyPdfPage, 'pdf');
  assert.equal(imgResult.isImageOnlyPdf, true);
  assert.equal(imgResult.text, '');

  const textPdfPage: BookPage = {
    pageNumber: 1,
    chapterTitle: 'Page 2',
    paragraphs: ['Architecture is the thoughtful making of space.', 'Light gives form to every room.'],
  };
  const textResult = extractReadablePageText(textPdfPage, 'pdf');
  assert.equal(textResult.isImageOnlyPdf, false);
  assert.match(textResult.text, /Architecture is the thoughtful making of space/);
});

test('extractReadableSpreadText combines headings and splits sentences cleanly', () => {
  const pages: BookPage[] = [
    {
      pageNumber: 0,
      chapterTitle: 'Chapter 1',
      heading: 'Quiet Light',
      paragraphs: [
        'First sentence arrives softly. Second sentence follows right behind it!',
      ],
    },
    {
      pageNumber: 1,
      chapterTitle: 'Chapter 1',
      paragraphs: ['Third sentence continues on the right page.'],
    },
  ];
  const spread = extractReadableSpreadText(pages, [0, 1], 'epub');
  assert.equal(spread.isImageOnlyPdf, false);
  assert.ok(spread.chunks.length >= 2);
  assert.match(spread.text, /Quiet Light/);
  assert.match(spread.text, /Third sentence/);

  const longChunks = splitIntoSpeakableChunks(
    'Word '.repeat(80).trim() + '.',
    100
  );
  assert.ok(longChunks.length >= 3);
  for (const chunk of longChunks) {
    assert.ok(chunk.length <= 105);
  }
});

test('resolveAutoAdvanceTarget advances continuously until final page', () => {
  assert.equal(resolveAutoAdvanceTarget(0, 5, 'single', true), 1);
  assert.equal(resolveAutoAdvanceTarget(4, 5, 'single', true), null);
  assert.equal(resolveAutoAdvanceTarget(0, 5, 'double', true), 2);
  assert.equal(resolveAutoAdvanceTarget(4, 5, 'double', true), null);
  assert.equal(resolveAutoAdvanceTarget(0, 5, 'single', false), null);
});
