import assert from 'node:assert/strict';
import test from 'node:test';
import { searchBookPages } from './bookSearch';
import type { BookPage } from '../types/ebook';

const SAMPLE_PAGES: BookPage[] = [
  {
    pageNumber: 0,
    chapterTitle: 'Chapter 1: Daylight',
    paragraphs: [
      'Quiet light enters the reading room across pale limestone walls.',
      'Morning light reveals texture without glare.',
    ],
  },
  {
    pageNumber: 1,
    chapterTitle: 'Chapter 2: Stillness',
    paragraphs: ['Timber ceilings absorb harsh echoes and soften every step.'],
  },
  {
    pageNumber: 2,
    chapterTitle: 'Chapter 3: Evening',
    paragraphs: ['By dusk, warm lamp LIGHT turns the desk into a calm refuge.'],
  },
];

test('searchBookPages finds case-insensitive word matches across pages with counts and snippets', () => {
  const res = searchBookPages(SAMPLE_PAGES, 'light');
  assert.equal(res.query, 'light');
  assert.equal(res.matches.length, 2);
  // Page 0 has "Daylight", "light", "light" = 3 occurrences; Page 2 has "LIGHT" = 1 occurrence
  assert.equal(res.matches[0].pageIndex, 0);
  assert.equal(res.matches[0].occurrences, 3);
  assert.equal(res.matches[0].snippetMatch.toLowerCase(), 'light');

  assert.equal(res.matches[1].pageIndex, 2);
  assert.equal(res.matches[1].pageNumber, 3);
  assert.equal(res.matches[1].occurrences, 1);
  assert.equal(res.matches[1].snippetMatch, 'LIGHT');
  assert.equal(res.totalOccurrences, 4);
});

test('searchBookPages returns empty results for blank query or missing word', () => {
  assert.deepEqual(searchBookPages(SAMPLE_PAGES, '   '), {
    query: '',
    totalOccurrences: 0,
    matches: [],
  });

  const missing = searchBookPages(SAMPLE_PAGES, 'astronomy');
  assert.equal(missing.query, 'astronomy');
  assert.equal(missing.totalOccurrences, 0);
  assert.equal(missing.matches.length, 0);
});
