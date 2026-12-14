import type { PaperTheme } from '../types/ebook';

export const PDF_MIN_ZOOM = 0.75;
export const PDF_MAX_ZOOM = 3.0;

export interface PdfViewportState {
  zoom: number;
  panX: number; // Normalized offset relative to viewport width (0 = centered)
  panY: number; // Normalized offset relative to viewport height (0 = centered)
  locked: boolean;
}

export interface PdfDarkModePresentation {
  inverted: boolean;
  cssFilter: string;
  backdropColor: string;
  invertAmount: number;
}

/**
 * Clamps PDF/reader zoom into the supported [0.75, 3.0] range.
 */
export function clampPdfZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.round(Math.min(PDF_MAX_ZOOM, Math.max(PDF_MIN_ZOOM, zoom)) * 100) / 100;
}

/**
 * Computes new zoom factor from a two-finger pinch distance ratio.
 */
export function computePinchZoom(
  startZoom: number,
  startDistance: number,
  currentDistance: number
): number {
  if (!Number.isFinite(startDistance) || startDistance <= 1 || !Number.isFinite(currentDistance)) {
    return clampPdfZoom(startZoom);
  }
  return clampPdfZoom(startZoom * (currentDistance / startDistance));
}

/**
 * Clamps normalized pan offsets so the user can freely position a PDF page
 * at any zoom level without ever losing the page completely offscreen.
 */
export function clampPdfPanRatio(
  panX: number,
  panY: number,
  zoom: number
): { panX: number; panY: number } {
  const safeZoom = clampPdfZoom(zoom);
  const maxPan = Math.max(0.35, (safeZoom - 1) * 0.6 + 0.25);
  const clampedX = Math.max(-maxPan, Math.min(maxPan, Number.isFinite(panX) ? panX : 0));
  const clampedY = Math.max(-maxPan, Math.min(maxPan, Number.isFinite(panY) ? panY : 0));
  return {
    panX: Math.round(clampedX * 10000) / 10000,
    panY: Math.round(clampedY * 10000) / 10000,
  };
}

/**
 * Keeps the pinch focal point anchored under the user's fingers while zooming.
 * focalRelX / focalRelY are in [-0.5, 0.5] relative to the viewport center.
 */
export function computePinchFocalPan(
  startPanX: number,
  startPanY: number,
  startZoom: number,
  nextZoom: number,
  focalRelX: number,
  focalRelY: number
): { panX: number; panY: number } {
  const safeStart = Math.max(0.1, startZoom);
  const safeNext = clampPdfZoom(nextZoom);
  const ratio = safeNext / safeStart;
  const nextX = focalRelX - (focalRelX - startPanX) * ratio;
  const nextY = focalRelY - (focalRelY - startPanY) * ratio;
  return clampPdfPanRatio(nextX, nextY, safeNext);
}

/**
 * Determines the zoom & pan offset to apply when turning to another PDF page.
 * When locked, the exact saved zoom & position are preserved across ALL pages.
 */
export function resolvePageChangePdfViewport(
  state: PdfViewportState
): { zoom: number; panX: number; panY: number } {
  const safeZoom = clampPdfZoom(state.zoom);
  if (state.locked) {
    const clamped = clampPdfPanRatio(state.panX, state.panY, safeZoom);
    return { zoom: safeZoom, panX: clamped.panX, panY: clamped.panY };
  }
  return { zoom: safeZoom, panX: 0, panY: 0 };
}

/**
 * Resolves dark-mode inversion styling for rendered PDF pages.
 * Uses invert() + hue-rotate(180deg) so white paper becomes comfortable dark slate
 * (or true black in OLED Black) and dark ink becomes crisp light text while keeping
 * photos, charts, and colored highlights close to their original hue.
 */
export function resolvePdfDarkModePresentation(
  effectiveDarkMode: boolean,
  paperTheme: PaperTheme
): PdfDarkModePresentation {
  if (!effectiveDarkMode) {
    return {
      inverted: false,
      cssFilter: 'none',
      backdropColor: '#ffffff',
      invertAmount: 0,
    };
  }

  if (paperTheme === 'oled-black') {
    return {
      inverted: true,
      cssFilter: 'invert(1) hue-rotate(180deg)',
      backdropColor: '#000000',
      invertAmount: 1,
    };
  }

  return {
    inverted: true,
    cssFilter: 'invert(0.91) hue-rotate(180deg)',
    backdropColor: '#171717',
    invertAmount: 0.91,
  };
}

/**
 * Applies W3C invert(amount) + hue-rotate(180deg) to an sRGB pixel (0-255).
 * Mirrors the exact per-pixel transform used in Qt's PdfRenderProvider.
 */
export function invertRgbPreservingHue(
  r: number,
  g: number,
  b: number,
  invertAmount: number
): { r: number; g: number; b: number } {
  const amt = Math.max(0, Math.min(1, invertAmount));
  if (amt <= 0) {
    return {
      r: Math.round(Math.max(0, Math.min(255, r))),
      g: Math.round(Math.max(0, Math.min(255, g))),
      b: Math.round(Math.max(0, Math.min(255, b))),
    };
  }

  const rn = Math.max(0, Math.min(1, r / 255));
  const gn = Math.max(0, Math.min(1, g / 255));
  const bn = Math.max(0, Math.min(1, b / 255));

  const r1 = rn * (1 - amt) + (1 - rn) * amt;
  const g1 = gn * (1 - amt) + (1 - gn) * amt;
  const b1 = bn * (1 - amt) + (1 - bn) * amt;

  // W3C SVG/CSS feColorMatrix hueRotate(180deg): cos = -1, sin = 0
  const r2 = -0.574 * r1 + 1.430 * g1 + 0.144 * b1;
  const g2 = 0.426 * r1 + 0.430 * g1 + 0.144 * b1;
  const b2 = 0.426 * r1 + 1.430 * g1 - 0.856 * b1;

  return {
    r: Math.round(Math.max(0, Math.min(1, r2)) * 255),
    g: Math.round(Math.max(0, Math.min(1, g2)) * 255),
    b: Math.round(Math.max(0, Math.min(1, b2)) * 255),
  };
}
