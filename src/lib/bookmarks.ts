import type { Bookmark } from '../types/ebook';

export const MAX_BOOKMARK_LABEL_LENGTH = 120;

export function normalizeBookmarkLabel(raw: string): string {
  return raw.trim().slice(0, MAX_BOOKMARK_LABEL_LENGTH);
}

export function getBookmarksForBook(bookmarks: Bookmark[], bookId: string): Bookmark[] {
  return bookmarks
    .filter((b) => b.bookId === bookId)
    .sort((a, b) => a.pageNumber - b.pageNumber);
}

export function isPageBookmarked(
  bookmarks: Bookmark[],
  bookId: string,
  pageNumber: number
): boolean {
  return bookmarks.some((b) => b.bookId === bookId && b.pageNumber === pageNumber);
}

export function togglePageBookmark(
  bookmarks: Bookmark[],
  bookId: string,
  pageNumber: number,
  nowIso = new Date().toISOString(),
  idFactory: () => string = () =>
    `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
): { bookmarks: Bookmark[]; added: boolean; bookmark?: Bookmark } {
  const safePage = Math.max(0, Math.floor(pageNumber));
  const existing = bookmarks.find(
    (b) => b.bookId === bookId && b.pageNumber === safePage
  );
  if (existing) {
    return {
      bookmarks: bookmarks.filter((b) => b.id !== existing.id),
      added: false,
    };
  }
  const created: Bookmark = {
    id: idFactory(),
    bookId,
    pageNumber: safePage,
    label: '',
    createdAt: nowIso,
  };
  return {
    bookmarks: [...bookmarks, created].sort((a, b) =>
      a.bookId === b.bookId ? a.pageNumber - b.pageNumber : a.bookId.localeCompare(b.bookId)
    ),
    added: true,
    bookmark: created,
  };
}

export function updateBookmarkLabel(
  bookmarks: Bookmark[],
  bookmarkId: string,
  label: string
): Bookmark[] {
  const cleaned = normalizeBookmarkLabel(label);
  return bookmarks.map((b) =>
    b.id === bookmarkId ? { ...b, label: cleaned } : b
  );
}

export function removeBookmark(bookmarks: Bookmark[], bookmarkId: string): Bookmark[] {
  return bookmarks.filter((b) => b.id !== bookmarkId);
}
