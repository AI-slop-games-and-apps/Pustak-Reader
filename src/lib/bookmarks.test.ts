import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBookmarksForBook,
  isPageBookmarked,
  removeBookmark,
  togglePageBookmark,
  updateBookmarkLabel,
} from './bookmarks';
import type { Bookmark } from '../types/ebook';

test('togglePageBookmark adds a page bookmark sorted ascending and toggles off when clicked again', () => {
  let list: Bookmark[] = [];

  const first = togglePageBookmark(list, 'book-1', 4, '2026-01-01T00:00:00Z', () => 'bm-1');
  assert.equal(first.added, true);
  list = first.bookmarks;

  const second = togglePageBookmark(list, 'book-1', 1, '2026-01-01T00:01:00Z', () => 'bm-2');
  assert.equal(second.added, true);
  list = second.bookmarks;

  assert.equal(isPageBookmarked(list, 'book-1', 1), true);
  assert.equal(isPageBookmarked(list, 'book-1', 4), true);
  assert.equal(isPageBookmarked(list, 'book-1', 2), false);

  const forBook1 = getBookmarksForBook(list, 'book-1');
  assert.deepEqual(
    forBook1.map((b) => b.pageNumber),
    [1, 4]
  );

  // Toggling page 4 again removes it
  const toggledOff = togglePageBookmark(list, 'book-1', 4, '2026-01-01T00:02:00Z', () => 'bm-3');
  assert.equal(toggledOff.added, false);
  assert.equal(isPageBookmarked(toggledOff.bookmarks, 'book-1', 4), false);
  assert.equal(getBookmarksForBook(toggledOff.bookmarks, 'book-1').length, 1);
});

test('updateBookmarkLabel trims label and isolates updates by bookmark id', () => {
  let list: Bookmark[] = [];
  list = togglePageBookmark(list, 'book-1', 0, '2026-01-01T00:00:00Z', () => 'bm-a').bookmarks;
  list = togglePageBookmark(list, 'book-2', 3, '2026-01-01T00:00:00Z', () => 'bm-b').bookmarks;

  const updated = updateBookmarkLabel(list, 'bm-a', '  Opening chapter thesis  ');
  assert.equal(getBookmarksForBook(updated, 'book-1')[0].label, 'Opening chapter thesis');
  assert.equal(getBookmarksForBook(updated, 'book-2')[0].label, '');
});

test('removeBookmark deletes only the matching bookmark', () => {
  let list: Bookmark[] = [];
  list = togglePageBookmark(list, 'book-1', 2, '2026-01-01T00:00:00Z', () => 'bm-1').bookmarks;
  list = togglePageBookmark(list, 'book-1', 5, '2026-01-01T00:00:00Z', () => 'bm-2').bookmarks;

  const remaining = removeBookmark(list, 'bm-1');
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, 'bm-2');
  assert.equal(remaining[0].pageNumber, 5);
});
