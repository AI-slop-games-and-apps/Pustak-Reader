export type GestureAxis = 'pending' | 'horizontal' | 'vertical';
export type SwipeDirection = 'next' | 'prev' | null;

export interface SwipeProgressState {
  direction: SwipeDirection;
  progress: number; // 0..1
  resistedDx: number;
  atBoundary: boolean;
}

export interface PageTurnVisualState {
  topTranslateXPercent: number;
  topRotateYDeg: number;
  edgeShadowOpacity: number;
  underScale: number;
  underOpacity: number;
  underDimOpacity: number;
}

/**
 * Classifies a touch/pointer drag gesture so vertical reading scroll
 * never accidentally triggers a horizontal page turn.
 */
export function classifyGestureAxis(
  dx: number,
  dy: number,
  lockThreshold = 12
): GestureAxis {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < lockThreshold && absY < lockThreshold) {
    return 'pending';
  }
  if (absX >= absY * 1.2) {
    return 'horizontal';
  }
  return 'vertical';
}

/**
 * Computes normalized swipe progress (0..1) and gentle boundary rubber-band
 * resistance when swiping past the first or last page.
 */
export function computeSwipeProgress(
  dx: number,
  containerWidth: number,
  canGoNext: boolean,
  canGoPrev: boolean
): SwipeProgressState {
  const safeWidth = Math.max(containerWidth, 240);
  if (dx === 0) {
    return { direction: null, progress: 0, resistedDx: 0, atBoundary: false };
  }

  const direction: SwipeDirection = dx < 0 ? 'next' : 'prev';
  const allowed = direction === 'next' ? canGoNext : canGoPrev;

  if (!allowed) {
    const resisted = dx * 0.18;
    const progress = Math.min(0.14, Math.abs(resisted) / safeWidth);
    return { direction, progress, resistedDx: resisted, atBoundary: true };
  }

  const progress = Math.min(1, Math.max(0, Math.abs(dx) / safeWidth));
  return { direction, progress, resistedDx: dx, atBoundary: false };
}

/**
 * Decides whether releasing a swipe gesture should commit the page turn
 * based on drag distance OR quick flick velocity.
 */
export function shouldCommitSwipe(
  progress: number,
  velocityPxPerMs: number,
  direction: SwipeDirection,
  canGoNext: boolean,
  canGoPrev: boolean
): boolean {
  if (!direction) return false;
  if (direction === 'next' && !canGoNext) return false;
  if (direction === 'prev' && !canGoPrev) return false;
  return progress >= 0.22 || Math.abs(velocityPxPerMs) >= 0.35;
}

/**
 * Computes GPU-composited transform values simulating a physical paper page
 * peeling away (next) or folding back over (prev) with realistic depth and edge shadow.
 */
export function computePageTurnVisuals(
  progress: number,
  direction: SwipeDirection
): PageTurnVisualState {
  const clamped = Math.min(1, Math.max(0, progress));

  if (direction === 'next') {
    // Active page peels leftward, revealing the next page underneath
    return {
      topTranslateXPercent: -clamped * 104,
      topRotateYDeg: -clamped * 16,
      edgeShadowOpacity: Math.sin(clamped * Math.PI) * 0.42 + (clamped > 0 ? 0.08 : 0),
      underScale: 0.97 + clamped * 0.03,
      underOpacity: 0.72 + clamped * 0.28,
      underDimOpacity: (1 - clamped) * 0.18,
    };
  }

  if (direction === 'prev') {
    // Previous page sweeps in from the left over the current page
    const remaining = 1 - clamped;
    return {
      topTranslateXPercent: -remaining * 104,
      topRotateYDeg: -remaining * 16,
      edgeShadowOpacity: Math.sin(clamped * Math.PI) * 0.42 + (clamped > 0 ? 0.08 : 0),
      underScale: 1 - clamped * 0.025,
      underOpacity: 1 - clamped * 0.18,
      underDimOpacity: clamped * 0.16,
    };
  }

  return {
    topTranslateXPercent: 0,
    topRotateYDeg: 0,
    edgeShadowOpacity: 0,
    underScale: 1,
    underOpacity: 1,
    underDimOpacity: 0,
  };
}
