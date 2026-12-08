import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSwipeSettleDurationMs,
  getPageTransitionDurationMs,
  resolveDoubleSpreadCurl,
  resolvePageTransition,
} from './pageTransitions';

test('resolvePageTransition configures distinct 3D curl directions with proper z-order and shadow', () => {
  const next = resolvePageTransition('curl', 'next', 'single');
  const prev = resolvePageTransition('curl', 'prev', 'single');

  assert.equal(next.style, 'curl');
  assert.equal(next.outgoingOnTop, true);
  assert.equal(next.showCurlShadow, true);
  assert.equal(next.useHalfPageBookFlip, false);
  assert.equal(next.outgoingClass, 'animate-turn-curl-out-next');
  assert.equal(next.incomingClass, 'animate-turn-curl-in-next');

  assert.equal(prev.outgoingOnTop, false);
  assert.equal(prev.showCurlShadow, true);
  assert.equal(prev.outgoingClass, 'animate-turn-curl-out-prev');
  assert.equal(prev.incomingClass, 'animate-turn-curl-in-prev');
  assert.equal(getPageTransitionDurationMs('curl', 'single'), 420);

  const doubleNext = resolvePageTransition('curl', 'next', 'double');
  assert.equal(doubleNext.useHalfPageBookFlip, true);
  assert.equal(doubleNext.durationMs, 540);
});

test('resolveDoubleSpreadCurl flips right page onto left page for next and left onto right for prev', () => {
  const forward = resolveDoubleSpreadCurl([2, 3], [4, 5], 'next');
  assert.equal(forward.leafStartSide, 'right');
  assert.equal(forward.staticLeftIndex, 2);
  assert.equal(forward.staticRightIndex, 5);
  assert.equal(forward.leafFrontIndex, 3);
  assert.equal(forward.leafBackIndex, 4);
  assert.equal(forward.leafClass, 'animate-book-leaf-next');

  const backward = resolveDoubleSpreadCurl([4, 5], [2, 3], 'prev');
  assert.equal(backward.leafStartSide, 'left');
  assert.equal(backward.staticLeftIndex, 2);
  assert.equal(backward.staticRightIndex, 5);
  assert.equal(backward.leafFrontIndex, 4);
  assert.equal(backward.leafBackIndex, 3);
  assert.equal(backward.leafClass, 'animate-book-leaf-prev');

  // Odd final page spread edge case ([2, 3] -> [4])
  const oddEnd = resolveDoubleSpreadCurl([2, 3], [4], 'next');
  assert.equal(oddEnd.staticLeftIndex, 2);
  assert.equal(oddEnd.staticRightIndex, undefined);
  assert.equal(oddEnd.leafFrontIndex, 3);
  assert.equal(oddEnd.leafBackIndex, 4);
});

test('resolvePageTransition configures full-width slide animations for next and prev', () => {
  const next = resolvePageTransition('slide', 'next', 'double');
  const prev = resolvePageTransition('slide', 'prev', 'double');

  assert.equal(next.style, 'slide');
  assert.equal(next.showCurlShadow, false);
  assert.equal(next.useHalfPageBookFlip, false);
  assert.equal(next.outgoingClass, 'animate-turn-slide-out-next');
  assert.equal(next.incomingClass, 'animate-turn-slide-in-next');
  assert.equal(prev.outgoingClass, 'animate-turn-slide-out-prev');
  assert.equal(prev.incomingClass, 'animate-turn-slide-in-prev');
  assert.equal(getPageTransitionDurationMs('slide'), 320);
});

test('resolvePageTransition configures true two-layer crossfade animation', () => {
  const fade = resolvePageTransition('fade', 'next', 'double');
  assert.equal(fade.style, 'fade');
  assert.equal(fade.outgoingOnTop, true);
  assert.equal(fade.showCurlShadow, false);
  assert.equal(fade.useHalfPageBookFlip, false);
  assert.equal(fade.outgoingClass, 'animate-turn-fade-out');
  assert.equal(fade.incomingClass, 'animate-turn-fade-in');
  assert.equal(getPageTransitionDurationMs('fade'), 300);
});

test('computeSwipeSettleDurationMs scales remaining settle time proportionally to dragged progress', () => {
  const earlyRelease = computeSwipeSettleDurationMs(0.2, true, 'curl');
  const lateRelease = computeSwipeSettleDurationMs(0.75, true, 'curl');
  assert.ok(lateRelease < earlyRelease);
  assert.ok(lateRelease >= 115);

  const tinyCancel = computeSwipeSettleDurationMs(0.08, false, 'slide');
  const bigCancel = computeSwipeSettleDurationMs(0.45, false, 'slide');
  assert.ok(tinyCancel < bigCancel);
  assert.equal(tinyCancel, 115);
});
