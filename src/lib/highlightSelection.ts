import type { Highlight, HighlightColor } from '../types/ebook';

export interface TextToken {
  index: number;
  text: string;
  start: number;
  end: number;
  isWord: boolean;
}

export interface TextRange {
  start: number;
  end: number;
}

export interface HighlightSegment {
  text: string;
  start: number;
  end: number;
  color: HighlightColor | null;
  highlightId: string | null;
  isActiveSelection: boolean;
}

const WORD_CHAR_RE = /[\p{L}\p{N}'’-]/u;

/**
 * Splits a paragraph into contiguous word, whitespace, and punctuation tokens
 * while preserving exact character offsets.
 */
export function tokenizeParagraph(text: string): TextToken[] {
  const tokens: TextToken[] = [];
  let i = 0;
  let tokenIndex = 0;

  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      const start = i;
      while (i < text.length && /\s/.test(text[i])) i++;
      tokens.push({
        index: tokenIndex++,
        text: text.slice(start, i),
        start,
        end: i,
        isWord: false,
      });
    } else if (WORD_CHAR_RE.test(ch)) {
      const start = i;
      while (i < text.length && WORD_CHAR_RE.test(text[i])) i++;
      tokens.push({
        index: tokenIndex++,
        text: text.slice(start, i),
        start,
        end: i,
        isWord: true,
      });
    } else {
      tokens.push({
        index: tokenIndex++,
        text: ch,
        start: i,
        end: i + 1,
        isWord: false,
      });
      i++;
    }
  }

  return tokens;
}

/**
 * Finds the start/end character bounds of the word containing `offset`.
 * If `offset` lands on whitespace or punctuation, snaps to the nearest word.
 */
export function findWordBoundsAtOffset(text: string, offset: number): TextRange | null {
  if (!text) return null;
  const tokens = tokenizeParagraph(text);
  const words = tokens.filter((t) => t.isWord);
  if (words.length === 0) {
    return { start: 0, end: text.length };
  }

  const clamped = Math.max(0, Math.min(text.length - 1, Math.floor(offset)));
  for (const w of words) {
    if (clamped >= w.start && clamped < w.end) {
      return { start: w.start, end: w.end };
    }
  }

  // Snap to closest word
  let best = words[0];
  let bestDist = Infinity;
  for (const w of words) {
    const dist =
      clamped < w.start ? w.start - clamped : clamped >= w.end ? clamped - w.end + 1 : 0;
    if (dist < bestDist) {
      bestDist = dist;
      best = w;
    }
  }
  return { start: best.start, end: best.end };
}

/**
 * Updates a selection range when dragging either the start or end handle to a target
 * token range. Automatically swaps handles if the user drags one past the other so
 * selection stays smooth and never collapses to empty.
 */
export function resizeSelectionByHandle(
  current: TextRange,
  handle: 'start' | 'end',
  targetToken: TextRange
): { range: TextRange; activeHandle: 'start' | 'end' } {
  if (handle === 'start') {
    if (targetToken.start < current.end) {
      return {
        range: { start: targetToken.start, end: current.end },
        activeHandle: 'start',
      };
    }
    return {
      range: { start: current.end, end: Math.max(current.end, targetToken.end) },
      activeHandle: 'end',
    };
  }

  if (targetToken.end > current.start) {
    return {
      range: { start: current.start, end: targetToken.end },
      activeHandle: 'end',
    };
  }
  return {
    range: { start: Math.min(current.start, targetToken.start), end: current.start },
    activeHandle: 'start',
  };
}

/**
 * Resolves a saved Highlight's character range within a paragraph (supporting both
 * precise startOffset/endOffset highlights and legacy full-paragraph highlights).
 */
export function resolveHighlightRange(
  paragraphText: string,
  hl: Pick<Highlight, 'startOffset' | 'endOffset' | 'excerpt'>
): TextRange {
  if (
    typeof hl.startOffset === 'number' &&
    typeof hl.endOffset === 'number' &&
    hl.startOffset >= 0 &&
    hl.endOffset > hl.startOffset &&
    hl.endOffset <= paragraphText.length
  ) {
    return { start: hl.startOffset, end: hl.endOffset };
  }
  if (hl.excerpt) {
    const idx = paragraphText.indexOf(hl.excerpt);
    if (idx >= 0) {
      return { start: idx, end: idx + hl.excerpt.length };
    }
  }
  return { start: 0, end: paragraphText.length };
}

/**
 * Slices a paragraph into non-overlapping segments for rendering saved highlights
 * and an optional live active selection.
 */
export function buildParagraphHighlightSegments(
  paragraphText: string,
  paragraphHighlights: Highlight[],
  activeSelection?: {
    start: number;
    end: number;
    color: HighlightColor;
    highlightId?: string | null;
  } | null
): HighlightSegment[] {
  if (!paragraphText) return [];

  const points = new Set<number>([0, paragraphText.length]);
  const resolved = paragraphHighlights.map((hl) => ({
    hl,
    range: resolveHighlightRange(paragraphText, hl),
  }));

  for (const item of resolved) {
    points.add(Math.max(0, Math.min(paragraphText.length, item.range.start)));
    points.add(Math.max(0, Math.min(paragraphText.length, item.range.end)));
  }

  let clampedActive: {
    start: number;
    end: number;
    color: HighlightColor;
    highlightId?: string | null;
  } | null = null;

  if (activeSelection) {
    const s = Math.max(0, Math.min(paragraphText.length, activeSelection.start));
    const e = Math.max(s, Math.min(paragraphText.length, activeSelection.end));
    if (e > s) {
      clampedActive = { ...activeSelection, start: s, end: e };
      points.add(s);
      points.add(e);
    }
  }

  const sorted = Array.from(points).sort((a, b) => a - b);
  const segments: HighlightSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;

    const isActive =
      clampedActive !== null && start >= clampedActive.start && end <= clampedActive.end;

    if (isActive && clampedActive) {
      segments.push({
        text: paragraphText.slice(start, end),
        start,
        end,
        color: clampedActive.color,
        highlightId: clampedActive.highlightId ?? null,
        isActiveSelection: true,
      });
      continue;
    }

    // Find topmost saved highlight covering this slice (excluding the one currently being actively edited)
    let matched: Highlight | null = null;
    for (const item of resolved) {
      if (clampedActive?.highlightId && item.hl.id === clampedActive.highlightId) {
        continue;
      }
      if (start >= item.range.start && end <= item.range.end) {
        matched = item.hl;
        break;
      }
    }

    segments.push({
      text: paragraphText.slice(start, end),
      start,
      end,
      color: matched ? matched.color : null,
      highlightId: matched ? matched.id : null,
      isActiveSelection: false,
    });
  }

  return segments;
}
