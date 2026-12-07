export const PDF_MIN_ZOOM = 0.75;
export const PDF_MAX_ZOOM = 3.0;

export interface PdfViewportState {
  zoom: number;
  panX: number; // Normalized offset relative to viewport width (0 = centered)
  panY: number; // Normalized offset relative to viewport height (0 = centered)
  locked: boolean;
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
