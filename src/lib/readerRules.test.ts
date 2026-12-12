import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_READER_SETTINGS,
  buildNoteFilePath,
  calculateProgressPercent,
  computeVisiblePageIndices,
  detectBookFormat,
  detectSpreadMode,
  normalizeMobileBooksPerRow,
  paginateChapters,
  resolveResumePageIndex,
  resolveStoragePolicy,
  serializeNoteToMarkdown,
  stepPageIndex,
} from './readerRules';
import { decompressPalmDocLZ77 } from './mobiParser';
import {
  classifyGestureAxis,
  computePageTurnVisuals,
  computeSwipeProgress,
  shouldCommitSwipe,
} from './swipePhysics';
import {
  BUILTIN_ACCENT_LIST,
  SURFACE_TINT_SPEC,
  contrastRatio,
  deriveAccentRamp,
  migrateLegacyAppearanceSettings,
  mixRgb,
  parseCssRgb,
  resolveEffectiveDarkMode,
  resolvePaperThemeSelection,
  resolveThemeModeSelection,
  resolveThemeTokens,
  resolveToggleDarkMode,
} from './systemPalette';

test('detectSpreadMode adapts 2-page vs 1-page by window shape when auto is enabled', () => {
  // Wide landscape desktop -> double spread
  assert.equal(detectSpreadMode(1440, 900, true, 'single'), 'double');
  // Narrow portrait mobile -> single page
  assert.equal(detectSpreadMode(390, 844, true, 'double'), 'single');
  // Square/tall tablet -> single page
  assert.equal(detectSpreadMode(820, 1080, true, 'double'), 'single');
  // Auto disabled -> respects manual 1-page even on wide desktop
  assert.equal(detectSpreadMode(1440, 900, false, 'single'), 'single');
  // Auto disabled -> respects manual 2-page even on narrower viewport
  assert.equal(detectSpreadMode(800, 900, false, 'double'), 'double');
});

test('computeVisiblePageIndices aligns double spreads cleanly and clamps bounds', () => {
  assert.deepEqual(computeVisiblePageIndices(0, 10, 'double'), [0, 1]);
  assert.deepEqual(computeVisiblePageIndices(1, 10, 'double'), [0, 1]);
  assert.deepEqual(computeVisiblePageIndices(2, 10, 'double'), [2, 3]);
  assert.deepEqual(computeVisiblePageIndices(4, 5, 'double'), [4]);
  assert.deepEqual(computeVisiblePageIndices(3, 10, 'single'), [3]);
  assert.deepEqual(computeVisiblePageIndices(99, 5, 'single'), [4]);
});

test('stepPageIndex navigates cleanly in both single and double page spreads', () => {
  assert.equal(stepPageIndex(0, 10, 'double', 'next'), 2);
  assert.equal(stepPageIndex(2, 10, 'double', 'prev'), 0);
  assert.equal(stepPageIndex(8, 10, 'double', 'next'), 8);
  assert.equal(stepPageIndex(0, 10, 'single', 'next'), 1);
  assert.equal(stepPageIndex(1, 10, 'single', 'prev'), 0);
});

test('detectBookFormat identifies EPUB, MOBI, and PDF files', () => {
  assert.equal(detectBookFormat('Novel.EPUB'), 'epub');
  assert.equal(detectBookFormat('atlas.pdf'), 'pdf');
  assert.equal(detectBookFormat('chronicle.mobi'), 'mobi');
  assert.equal(detectBookFormat('archive.prc'), 'mobi');
  assert.equal(detectBookFormat('notes.docx'), null);
});

test('resolveStoragePolicy keeps path only on Web and copies to platform subfolder on Android/Linux', () => {
  const webPolicy = resolveStoragePolicy('web', 'design.epub', '/home/alex/Downloads/design.epub');
  assert.equal(webPolicy.shouldCopyFile, false);
  assert.equal(webPolicy.targetDirectory, null);
  assert.equal(webPolicy.storedPath, '/home/alex/Downloads/design.epub');

  const androidPolicy = resolveStoragePolicy('android', 'design.epub');
  assert.equal(androidPolicy.shouldCopyFile, true);
  assert.equal(androidPolicy.targetDirectory, '/Android/data/io.pustakreader.app/files/Books');
  assert.equal(androidPolicy.storedPath, '/Android/data/io.pustakreader.app/files/Books/design.epub');

  const linuxPolicy = resolveStoragePolicy('linux', 'atlas.pdf');
  assert.equal(linuxPolicy.shouldCopyFile, true);
  assert.equal(linuxPolicy.targetDirectory, '~/Documents/PustakReader/Books');
  assert.equal(linuxPolicy.storedPath, '~/Documents/PustakReader/Books/atlas.pdf');
});

test('buildNoteFilePath and serializeNoteToMarkdown create standalone per-note files', () => {
  const pathInfo = buildNoteFilePath('The Architecture of Quiet Light', 3, 'note_abc123');
  assert.equal(pathInfo.directory, 'Notes/the-architecture-of-quiet-light');
  assert.equal(pathInfo.filename, 'the-architecture-of-quiet-light_p004_abc123.md');

  const md = serializeNoteToMarkdown(
    {
      id: 'note_abc123',
      bookId: 'b1',
      bookTitle: 'The Architecture of Quiet Light',
      pageNumber: 3,
      filename: pathInfo.filename,
      directory: pathInfo.directory,
      quote: 'Light defines the volume before stone does.',
      content: 'Connects directly with courtyard daylight studies.',
      createdAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-05T10:00:00.000Z',
    },
    'Elena Vance'
  );

  assert.match(md, /book: "The Architecture of Quiet Light"/);
  assert.match(md, /page: 4/);
  assert.match(md, /> Light defines the volume before stone does\./);
  assert.match(md, /Connects directly with courtyard daylight studies\./);
});

test('paginateChapters splits long chapters cleanly and records chapter TOC starts', () => {
  const longPara = 'A'.repeat(600);
  const { pages, toc } = paginateChapters(
    [
      { title: 'Chapter 1', paragraphs: [longPara, longPara] },
      { title: 'Chapter 2', paragraphs: ['Short ending paragraph.'] },
    ],
    900
  );
  assert.equal(pages.length, 3);
  assert.equal(toc.length, 2);
  assert.equal(toc[0].startPage, 0);
  assert.equal(toc[1].startPage, 2);
  assert.equal(calculateProgressPercent(0, 3, false), 0);
  assert.equal(calculateProgressPercent(0, 3, true), 33);
  assert.equal(calculateProgressPercent(2, 3, true), 100);
});

test('decompressPalmDocLZ77 accurately decodes literal and space-pair bytes', () => {
  // 'H','i', then 0xC0 | ('t' ^ 0x80) => ' t' (space + 't'), 'o'
  const compressed = new Uint8Array([0x48, 0x69, 0x74 | 0x80, 0x6f]);
  const output = new TextDecoder().decode(decompressPalmDocLZ77(compressed));
  assert.equal(output, 'Hi to');
});

test('normalizeMobileBooksPerRow validates small-screen shelf column counts', () => {
  assert.equal(normalizeMobileBooksPerRow(1), 1);
  assert.equal(normalizeMobileBooksPerRow(2), 2);
  assert.equal(normalizeMobileBooksPerRow(3), 3);
  assert.equal(normalizeMobileBooksPerRow(4), 4);
  assert.equal(normalizeMobileBooksPerRow(5), 1);
  assert.equal(normalizeMobileBooksPerRow(undefined), 1);
});

test('swipePhysics classifies horizontal vs vertical gestures cleanly', () => {
  assert.equal(classifyGestureAxis(4, 3), 'pending');
  assert.equal(classifyGestureAxis(-28, 6), 'horizontal');
  assert.equal(classifyGestureAxis(8, 30), 'vertical');
});

test('swipePhysics computes progress, boundary resistance, and commit thresholds', () => {
  const midNext = computeSwipeProgress(-150, 390, true, true);
  assert.equal(midNext.direction, 'next');
  assert.equal(midNext.atBoundary, false);
  assert.ok(midNext.progress > 0.35 && midNext.progress < 0.42);
  assert.equal(shouldCommitSwipe(midNext.progress, 0.1, 'next', true, true), true);

  // Fast flick commits even on short drag
  assert.equal(shouldCommitSwipe(0.1, 0.55, 'next', true, true), true);
  // Short slow drag springs back
  assert.equal(shouldCommitSwipe(0.1, 0.12, 'next', true, true), false);

  // Boundary resistance when at last page
  const blocked = computeSwipeProgress(-200, 390, false, true);
  assert.equal(blocked.atBoundary, true);
  assert.ok(blocked.progress <= 0.14);
  assert.equal(shouldCommitSwipe(blocked.progress, 0.9, 'next', false, true), false);

  const visuals = computePageTurnVisuals(0.5, 'next');
  assert.ok(visuals.topTranslateXPercent < -45);
  assert.ok(visuals.edgeShadowOpacity > 0.35);
});

test('resolvePaperThemeSelection switches themeMode to dark for dark papers and light for light papers', () => {
  assert.deepEqual(resolvePaperThemeSelection('night-slate'), {
    paperTheme: 'night-slate',
    themeMode: 'dark',
  });
  assert.deepEqual(resolvePaperThemeSelection('oled-black'), {
    paperTheme: 'oled-black',
    themeMode: 'dark',
  });
  assert.deepEqual(resolvePaperThemeSelection('alabaster'), {
    paperTheme: 'alabaster',
    themeMode: 'light',
  });
  assert.deepEqual(resolvePaperThemeSelection('sepia'), {
    paperTheme: 'sepia',
    themeMode: 'light',
  });
  assert.deepEqual(resolvePaperThemeSelection('sage-paper'), {
    paperTheme: 'sage-paper',
    themeMode: 'light',
  });
});

test('themeMode toggles and system resolution never mutate accentId and align reading paper', () => {
  assert.equal(resolveEffectiveDarkMode('system', true), true);
  assert.equal(resolveEffectiveDarkMode('system', false), false);
  assert.equal(resolveEffectiveDarkMode('light', true), false);
  assert.equal(resolveEffectiveDarkMode('dark', false), true);

  assert.deepEqual(resolveToggleDarkMode(false, 'alabaster'), {
    themeMode: 'dark',
    paperTheme: 'night-slate',
  });
  assert.deepEqual(resolveToggleDarkMode(true, 'oled-black'), {
    themeMode: 'light',
    paperTheme: 'alabaster',
  });
  assert.deepEqual(resolveThemeModeSelection('system', true, 'sepia'), {
    themeMode: 'system',
    paperTheme: 'night-slate',
  });
});

test('all preserved built-in Pustak Reader palettes achieve >= 4.5:1 contrast on tinted surfaces', () => {
  for (const palette of BUILTIN_ACCENT_LIST) {
    for (const isDark of [false, true]) {
      const ramp = isDark ? palette.dark : palette.light;
      const accentRgb = parseCssRgb(ramp.accent);
      const onAccentRgb = parseCssRgb(ramp.onAccent);
      assert.ok(accentRgb, `valid accent hex for ${palette.id}`);
      assert.ok(onAccentRgb, `valid onAccent hex for ${palette.id}`);
      const spec = isDark ? SURFACE_TINT_SPEC.dark : SURFACE_TINT_SPEC.light;
      const canvas = mixRgb(spec.canvas.base, accentRgb, spec.canvas.ratio);
      const surface = mixRgb(spec.surface.base, accentRgb, spec.surface.ratio);
      const subtle = mixRgb(spec.surfaceSubtle.base, accentRgb, spec.surfaceSubtle.ratio);

      assert.ok(contrastRatio(accentRgb, canvas) >= 4.5, `${palette.id} dark=${isDark} canvas`);
      assert.ok(contrastRatio(accentRgb, surface) >= 4.5, `${palette.id} dark=${isDark} surface`);
      assert.ok(contrastRatio(accentRgb, subtle) >= 4.5, `${palette.id} dark=${isDark} subtle`);
      assert.ok(contrastRatio(accentRgb, onAccentRgb) >= 4.5, `${palette.id} dark=${isDark} onAccent`);
    }
  }
});

test('deriveAccentRamp enforces WCAG 4.5:1 across reference vectors and falls back to Forest Sage when unusable', () => {
  assert.deepEqual(parseCssRgb('rgb(59, 130, 246)'), { r: 59, g: 130, b: 246 });
  assert.deepEqual(parseCssRgb('rgba(16, 185, 129, 1)'), { r: 16, g: 185, b: 129 });
  assert.equal(parseCssRgb('rgba(0, 0, 0, 0)'), null);
  assert.deepEqual(parseCssRgb('#6750a4'), { r: 103, g: 80, b: 164 });

  const vectors = ['#2563EB', '#FBC02D', '#E91E63', '#4CAF50'];
  for (const hex of vectors) {
    const seed = parseCssRgb(hex)!;
    for (const isDark of [false, true]) {
      const ramp = deriveAccentRamp(seed, isDark);
      assert.ok(ramp, `derived ramp for ${hex} dark=${isDark}`);
      const accentRgb = parseCssRgb(ramp.accent)!;
      const onAccentRgb = parseCssRgb(ramp.onAccent)!;
      const spec = isDark ? SURFACE_TINT_SPEC.dark : SURFACE_TINT_SPEC.light;
      const canvas = mixRgb(spec.canvas.base, accentRgb, spec.canvas.ratio);
      const surface = mixRgb(spec.surface.base, accentRgb, spec.surface.ratio);
      const subtle = mixRgb(spec.surfaceSubtle.base, accentRgb, spec.surfaceSubtle.ratio);

      assert.ok(contrastRatio(accentRgb, canvas) >= 4.5, `${hex} dark=${isDark} canvas`);
      assert.ok(contrastRatio(accentRgb, surface) >= 4.5, `${hex} dark=${isDark} surface`);
      assert.ok(contrastRatio(accentRgb, subtle) >= 4.5, `${hex} dark=${isDark} subtle`);
      assert.ok(contrastRatio(accentRgb, onAccentRgb) >= 4.5, `${hex} dark=${isDark} onAccent`);
    }
  }

  // Yellow must be significantly darkened in light mode and preserved in dark mode
  const yellowLight = deriveAccentRamp(parseCssRgb('#FBC02D')!, false)!;
  const yellowDark = deriveAccentRamp(parseCssRgb('#FBC02D')!, true)!;
  assert.notEqual(yellowLight.accent, '#fbc02d');
  assert.equal(yellowDark.accent, '#fbc02d');

  // Desaturated gray is rejected and resolveThemeTokens falls back to Forest Sage
  assert.equal(deriveAccentRamp({ r: 128, g: 128, b: 128 }, false), null);
  const fallback = resolveThemeTokens('system', false, { r: 128, g: 128, b: 128 });
  assert.equal(fallback.usedSystemAccent, false);
  assert.equal(fallback.resolvedPaletteId, 'sage');
  assert.equal(fallback.ramp.accent, '#2f5d46');
});

test('migrateLegacyAppearanceSettings converts old keys cleanly and defaults fresh installs to system', () => {
  assert.deepEqual(migrateLegacyAppearanceSettings({}), {
    themeMode: 'system',
    accentId: 'system',
    migrated: false,
  });
  assert.deepEqual(
    migrateLegacyAppearanceSettings({
      followSystemColorPalette: true,
      darkMode: false,
      accentTheme: 'indigo',
    }),
    {
      themeMode: 'system',
      accentId: 'system',
      migrated: true,
    }
  );
  assert.deepEqual(
    migrateLegacyAppearanceSettings({
      followSystemColorPalette: false,
      darkMode: true,
      accentTheme: 'clay',
    }),
    {
      themeMode: 'dark',
      accentId: 'clay',
      migrated: true,
    }
  );
  assert.deepEqual(
    migrateLegacyAppearanceSettings({
      themeMode: 'light',
      accentId: 'teal',
    }),
    {
      themeMode: 'light',
      accentId: 'teal',
      migrated: false,
    }
  );
});

test('DEFAULT_READER_SETTINGS defaults to system theme & accent, direct PDF rendering, and 100% zoom', () => {
  assert.equal(DEFAULT_READER_SETTINGS.themeMode, 'system');
  assert.equal(DEFAULT_READER_SETTINGS.accentId, 'system');
  assert.equal(DEFAULT_READER_SETTINGS.directPdfRendering, true);
  assert.equal(DEFAULT_READER_SETTINGS.readerZoom, 1);
});

test('resolveResumePageIndex restores saved pages accurately and clamps bounds safely', () => {
  assert.equal(resolveResumePageIndex(4, 10), 4);
  assert.equal(resolveResumePageIndex(0, 10), 0);
  assert.equal(resolveResumePageIndex(15, 6), 5);
  assert.equal(resolveResumePageIndex(-3, 6), 0);
  assert.equal(resolveResumePageIndex(undefined, 6), 0);
  assert.equal(resolveResumePageIndex(Number.NaN, 6), 0);
  assert.equal(resolveResumePageIndex(3, 1), 0);
  assert.equal(resolveResumePageIndex(2.8, 10), 2);
});


