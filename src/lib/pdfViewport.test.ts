import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PDF_MAX_ZOOM,
  PDF_MIN_ZOOM,
  clampPdfPanRatio,
  clampPdfZoom,
  computePinchFocalPan,
  computePinchZoom,
  invertRgbPreservingHue,
  resolvePageChangePdfViewport,
  resolvePdfDarkModePresentation,
} from './pdfViewport';

test('clampPdfZoom enforces [0.75, 3.0] bounds', () => {
  assert.equal(clampPdfZoom(0.2), PDF_MIN_ZOOM);
  assert.equal(clampPdfZoom(5.0), PDF_MAX_ZOOM);
  assert.equal(clampPdfZoom(1.456), 1.46);
  assert.equal(clampPdfZoom(Number.NaN), 1);
});

test('computePinchZoom scales smoothly from two-finger distance ratio', () => {
  assert.equal(computePinchZoom(1.0, 100, 150), 1.5);
  assert.equal(computePinchZoom(1.5, 200, 100), 0.75);
  assert.equal(computePinchZoom(2.0, 100, 200), 3.0);
  assert.equal(computePinchZoom(1.2, 0, 100), 1.2);
});

test('clampPdfPanRatio allows margin repositioning at 100% and full panning when zoomed', () => {
  const at100 = clampPdfPanRatio(0.9, -0.9, 1.0);
  assert.equal(at100.panX, 0.35);
  assert.equal(at100.panY, -0.35);

  const at250 = clampPdfPanRatio(0.9, -0.8, 2.5);
  assert.equal(at250.panX, 0.9);
  assert.equal(at250.panY, -0.8);
});

test('computePinchFocalPan keeps focal area anchored when zooming in', () => {
  // Pinch centered on viewport center keeps centered pan at 0
  const centered = computePinchFocalPan(0, 0, 1.0, 2.0, 0, 0);
  assert.deepEqual(centered, { panX: 0, panY: 0 });

  // Pinching toward top-left shifts content toward bottom-right to keep top-left in view
  const topLeft = computePinchFocalPan(0, 0, 1.0, 2.0, -0.25, -0.25);
  assert.equal(topLeft.panX, 0.25);
  assert.equal(topLeft.panY, 0.25);
});

test('resolvePageChangePdfViewport preserves exact zoom and pan across all pages when locked', () => {
  const locked = resolvePageChangePdfViewport({
    zoom: 1.65,
    panX: -0.22,
    panY: 0.14,
    locked: true,
  });
  assert.deepEqual(locked, { zoom: 1.65, panX: -0.22, panY: 0.14 });

  const unlocked = resolvePageChangePdfViewport({
    zoom: 1.65,
    panX: -0.22,
    panY: 0.14,
    locked: false,
  });
  assert.deepEqual(unlocked, { zoom: 1.65, panX: 0, panY: 0 });
});

test('resolvePdfDarkModePresentation switches between original, Night Slate, and OLED Black', () => {
  const light = resolvePdfDarkModePresentation(false, 'alabaster');
  assert.equal(light.inverted, false);
  assert.equal(light.cssFilter, 'none');
  assert.equal(light.backdropColor, '#ffffff');
  assert.equal(light.invertAmount, 0);

  const nightSlate = resolvePdfDarkModePresentation(true, 'night-slate');
  assert.equal(nightSlate.inverted, true);
  assert.equal(nightSlate.cssFilter, 'invert(0.91) hue-rotate(180deg)');
  assert.equal(nightSlate.backdropColor, '#171717');
  assert.equal(nightSlate.invertAmount, 0.91);

  const oled = resolvePdfDarkModePresentation(true, 'oled-black');
  assert.equal(oled.inverted, true);
  assert.equal(oled.cssFilter, 'invert(1) hue-rotate(180deg)');
  assert.equal(oled.backdropColor, '#000000');
  assert.equal(oled.invertAmount, 1);
});

test('invertRgbPreservingHue maps white paper to dark, black ink to light, and keeps color hues', () => {
  // White paper -> dark charcoal (#171717) at 0.91 and pure black (#000000) at 1.0
  const whiteNight = invertRgbPreservingHue(255, 255, 255, 0.91);
  assert.deepEqual(whiteNight, { r: 23, g: 23, b: 23 });

  const whiteOled = invertRgbPreservingHue(255, 255, 255, 1.0);
  assert.deepEqual(whiteOled, { r: 0, g: 0, b: 0 });

  // Black ink -> crisp off-white (#e8e8e8) at 0.91 and pure white (#ffffff) at 1.0
  const blackNight = invertRgbPreservingHue(0, 0, 0, 0.91);
  assert.deepEqual(blackNight, { r: 232, g: 232, b: 232 });

  const blackOled = invertRgbPreservingHue(0, 0, 0, 1.0);
  assert.deepEqual(blackOled, { r: 255, g: 255, b: 255 });

  // Blue ink stays predominantly blue (b > r and b > g) after invert + hue-rotate(180deg)
  const blueDark = invertRgbPreservingHue(30, 80, 210, 0.91);
  assert.ok(blueDark.b > blueDark.r && blueDark.b > blueDark.g);

  // Red ink stays predominantly red (r > g and r > b) after invert + hue-rotate(180deg)
  const redDark = invertRgbPreservingHue(200, 35, 35, 0.91);
  assert.ok(redDark.r > redDark.g && redDark.r > redDark.b);
});
