import type { PageAnimationStyle } from '../types/ebook';

export type SpreadMode = 'single' | 'double';

export interface PageTransitionDescriptor {
  style: PageAnimationStyle;
  direction: 'next' | 'prev';
  durationMs: number;
  outgoingClass: string;
  incomingClass: string;
  /** True when outgoing page renders on top of incoming page (e.g. curl next, fade) */
  outgoingOnTop: boolean;
  /** True when a trailing paper curl shadow should ride on the moving top layer */
  showCurlShadow: boolean;
  /** True when 2-page spread should perform a physical half-page spine book-leaf flip */
  useHalfPageBookFlip: boolean;
}

export interface DoubleSpreadCurlPlan {
  direction: 'next' | 'prev';
  durationMs: number;
  /** Page index pinned on the static left half underneath during the flip */
  staticLeftIndex: number | undefined;
  /** Page index pinned on the static right half underneath during the flip */
  staticRightIndex: number | undefined;
  /** Page index rendered on the front face of the flipping half-page leaf */
  leafFrontIndex: number | undefined;
  /** Page index rendered on the back face of the flipping half-page leaf (lands face-up on opposite side) */
  leafBackIndex: number | undefined;
  /** Which half of the open book the flipping leaf originates from */
  leafStartSide: 'right' | 'left';
  leafClass: string;
}

export function getPageTransitionDurationMs(
  style: PageAnimationStyle,
  spreadMode: SpreadMode = 'single'
): number {
  if (style === 'curl') return spreadMode === 'double' ? 540 : 420;
  if (style === 'slide') return 320;
  return 300;
}

/**
 * Computes remaining settle animation duration (ms) when releasing an interactive swipe
 * from its current dragged progress (0..1), so the page continues smoothly from where
 * the user's finger lifted rather than restarting from 0.
 */
export function computeSwipeSettleDurationMs(
  progress: number,
  willCommit: boolean,
  style: PageAnimationStyle
): number {
  const clamped = Math.max(0, Math.min(1, progress));
  const remainingFraction = willCommit ? 1 - clamped : clamped;
  const baseMs = style === 'curl' ? 320 : style === 'slide' ? 280 : 260;
  return Math.max(115, Math.round(baseMs * Math.max(0.24, remainingFraction)));
}

export function resolveDoubleSpreadCurl(
  fromIndices: number[],
  toIndices: number[],
  direction: 'next' | 'prev'
): DoubleSpreadCurlPlan {
  if (direction === 'next') {
    return {
      direction: 'next',
      durationMs: 540,
      staticLeftIndex: fromIndices[0],
      staticRightIndex: toIndices[1],
      leafFrontIndex: fromIndices[1],
      leafBackIndex: toIndices[0],
      leafStartSide: 'right',
      leafClass: 'animate-book-leaf-next',
    };
  }

  return {
    direction: 'prev',
    durationMs: 540,
    staticLeftIndex: toIndices[0],
    staticRightIndex: fromIndices[1],
    leafFrontIndex: fromIndices[0],
    leafBackIndex: toIndices[1],
    leafStartSide: 'left',
    leafClass: 'animate-book-leaf-prev',
  };
}

export function resolvePageTransition(
  style: PageAnimationStyle,
  direction: 'next' | 'prev',
  spreadMode: SpreadMode = 'single'
): PageTransitionDescriptor {
  if (style === 'curl') {
    const useHalfPageBookFlip = spreadMode === 'double';
    const durationMs = getPageTransitionDurationMs(style, spreadMode);
    if (direction === 'next') {
      return {
        style,
        direction,
        durationMs,
        outgoingClass: 'animate-turn-curl-out-next',
        incomingClass: 'animate-turn-curl-in-next',
        outgoingOnTop: true,
        showCurlShadow: true,
        useHalfPageBookFlip,
      };
    }
    return {
      style,
      direction,
      durationMs,
      outgoingClass: 'animate-turn-curl-out-prev',
      incomingClass: 'animate-turn-curl-in-prev',
      outgoingOnTop: false,
      showCurlShadow: true,
      useHalfPageBookFlip,
    };
  }

  if (style === 'slide') {
    if (direction === 'next') {
      return {
        style,
        direction,
        durationMs: 320,
        outgoingClass: 'animate-turn-slide-out-next',
        incomingClass: 'animate-turn-slide-in-next',
        outgoingOnTop: false,
        showCurlShadow: false,
        useHalfPageBookFlip: false,
      };
    }
    return {
      style,
      direction,
      durationMs: 320,
      outgoingClass: 'animate-turn-slide-out-prev',
      incomingClass: 'animate-turn-slide-in-prev',
      outgoingOnTop: false,
      showCurlShadow: false,
      useHalfPageBookFlip: false,
    };
  }

  return {
    style: 'fade',
    direction,
    durationMs: 300,
    outgoingClass: 'animate-turn-fade-out',
    incomingClass: 'animate-turn-fade-in',
    outgoingOnTop: true,
    showCurlShadow: false,
    useHalfPageBookFlip: false,
  };
}
