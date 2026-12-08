import type { BookPage } from '../types/ebook';

export interface BookSearchMatch {
  pageIndex: number;
  pageNumber: number;
  chapterTitle: string;
  occurrences: number;
  snippetBefore: string;
  snippetMatch: string;
  snippetAfter: string;
}

export interface BookSearchResult {
  query: string;
  totalOccurrences: number;
  matches: BookSearchMatch[];
}

/**
 * Searches all pages of a book case-insensitively for a word or phrase,
 * returning per-page matches with safe pre/match/post snippet segments
 * (no raw HTML injection required).
 */
export function searchBookPages(
  pages: BookPage[],
  rawQuery: string,
  contextRadius = 38
): BookSearchResult {
  const query = rawQuery.trim();
  if (!query) {
    return { query: '', totalOccurrences: 0, matches: [] };
  }

  const needle = query.toLowerCase();
  const matches: BookSearchMatch[] = [];
  let totalOccurrences = 0;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const bodyText = [page.chapterTitle, ...page.paragraphs]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const lower = bodyText.toLowerCase();
    let idx = lower.indexOf(needle);
    if (idx === -1) continue;

    const firstIdx = idx;
    let count = 0;
    while (idx !== -1) {
      count += 1;
      idx = lower.indexOf(needle, idx + needle.length);
    }

    totalOccurrences += count;

    const start = Math.max(0, firstIdx - contextRadius);
    const end = Math.min(bodyText.length, firstIdx + query.length + contextRadius);
    const prefixEllipsis = start > 0 ? '…' : '';
    const suffixEllipsis = end < bodyText.length ? '…' : '';

    matches.push({
      pageIndex: i,
      pageNumber: i + 1,
      chapterTitle: page.chapterTitle || `Page ${i + 1}`,
      occurrences: count,
      snippetBefore: prefixEllipsis + bodyText.slice(start, firstIdx),
      snippetMatch: bodyText.slice(firstIdx, firstIdx + query.length),
      snippetAfter: bodyText.slice(firstIdx + query.length, end) + suffixEllipsis,
    });
  }

  return { query, totalOccurrences, matches };
}
