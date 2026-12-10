import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildParagraphHighlightSegments,
  findWordBoundsAtOffset,
  resizeSelectionByHandle,
  tokenizeParagraph,
} from './highlightSelection';
import type { Highlight } from '../types/ebook';

test('tokenizeParagraph preserves exact offsets across words, spaces, and punctuation', () => {
  const text = 'Quiet light, calm stone.';
  const tokens = tokenizeParagraph(text);
  assert.equal(tokens.map((t) => t.text).join(''), text);
  const words = tokens.filter((t) => t.isWord).map((t) => t.text);
  assert.deepEqual(words, ['Quiet', 'light', 'calm', 'stone']);
});

test('findWordBoundsAtOffset selects pressed word and snaps whitespace to nearest word', () => {
  const text = 'Silence in architecture is never empty.';
  const bounds = findWordBoundsAtOffset(text, 14); // inside "architecture"
  assert.deepEqual(bounds, { start: 11, end: 23 });
  assert.equal(text.slice(bounds!.start, bounds!.end), 'architecture');

  const snapped = findWordBoundsAtOffset(text, 10); // space before "architecture"
  assert.ok(snapped !== null);
  assert.ok(snapped!.end > snapped!.start);
});

test('resizeSelectionByHandle extends and shrinks cleanly and swaps handles when crossing', () => {
  const initial = { start: 11, end: 23 }; // "architecture"
  const extendedEnd = resizeSelectionByHandle(initial, 'end', { start: 27, end: 32 }); // "never"
  assert.deepEqual(extendedEnd.range, { start: 11, end: 32 });
  assert.equal(extendedEnd.activeHandle, 'end');

  const extendedStart = resizeSelectionByHandle(extendedEnd.range, 'start', { start: 0, end: 7 }); // "Silence"
  assert.deepEqual(extendedStart.range, { start: 0, end: 32 });
  assert.equal(extendedStart.activeHandle, 'start');

  // Crossing end handle before start flips cleanly
  const crossed = resizeSelectionByHandle({ start: 11, end: 23 }, 'end', { start: 0, end: 7 });
  assert.deepEqual(crossed.range, { start: 0, end: 11 });
  assert.equal(crossed.activeHandle, 'start');
});

test('buildParagraphHighlightSegments merges saved highlights with active live selection', () => {
  const text = 'Silence in architecture is never empty.';
  const saved: Highlight[] = [
    {
      id: 'hl-1',
      bookId: 'b1',
      pageNumber: 0,
      paragraphIndex: 0,
      startOffset: 0,
      endOffset: 7,
      excerpt: 'Silence',
      color: 'amber',
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  const segs = buildParagraphHighlightSegments(text, saved, {
    start: 11,
    end: 23,
    color: 'mint',
  });
  assert.equal(segs.map((s) => s.text).join(''), text);
  const hlSeg = segs.find((s) => s.text === 'Silence');
  assert.equal(hlSeg?.color, 'amber');
  const activeSeg = segs.find((s) => s.text === 'architecture');
  assert.equal(activeSeg?.color, 'mint');
  assert.equal(activeSeg?.isActiveSelection, true);
});
