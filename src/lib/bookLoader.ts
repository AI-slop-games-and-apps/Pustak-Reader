import { parseEpubFile } from './epubParser';
import { parseMobiBuffer } from './mobiParser';
import { parsePdfFile } from './pdfParser';
import { detectBookFormat, resolveStoragePolicy } from './readerRules';
import type { BookPage, BookRecord } from '../types/ebook';

export interface LoadedBookResult {
  record: BookRecord;
  pages: BookPage[];
}

const COVER_ACCENTS = ['#2F5D46', '#3B4F92', '#8A432B', '#1A626A', '#5B4B3A'];

/**
 * Loads a local EPUB, MOBI, or PDF file in the browser.
 * Strictly enforces the Web storage policy: keeps NO copy of the file in browser
 * storage — only records the file path reference in metadata and holds parsed pages
 * transiently in memory for the current reading session.
 */
export async function loadBookFromFile(
  file: File,
  explicitPath?: string
): Promise<LoadedBookResult> {
  const format = detectBookFormat(file.name);
  if (!format) {
    throw new Error(
      `Unsupported file format "${file.name}". Please select an EPUB, MOBI, or PDF file.`
    );
  }

  // Derive path string (browsers expose webkitRelativePath or filename; File System Access can supply name)
  const webPath =
    explicitPath ||
    (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
    file.name;

  const storagePolicy = resolveStoragePolicy('web', file.name, webPath);
  const id = `book_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const coverAccent = COVER_ACCENTS[Math.floor(Math.random() * COVER_ACCENTS.length)];

  if (format === 'epub') {
    const parsed = await parseEpubFile(file);
    return {
      record: {
        id,
        title: parsed.title,
        author: parsed.author,
        format: 'epub',
        description: parsed.description,
        coverUrl: parsed.coverUrl,
        coverAccent,
        totalPages: parsed.pages.length,
        currentPage: 0,
        addedAt: new Date().toISOString(),
        filePath: storagePolicy.storedPath,
        storageMode: 'web-path-only',
        fileSizeBytes: file.size,
        chapters: parsed.chapters,
      },
      pages: parsed.pages,
    };
  }

  if (format === 'pdf') {
    const parsed = await parsePdfFile(file);
    return {
      record: {
        id,
        title: parsed.title,
        author: parsed.author,
        format: 'pdf',
        description: parsed.description,
        coverUrl: parsed.coverUrl,
        coverAccent,
        totalPages: parsed.pages.length,
        currentPage: 0,
        addedAt: new Date().toISOString(),
        filePath: storagePolicy.storedPath,
        storageMode: 'web-path-only',
        fileSizeBytes: file.size,
        chapters: parsed.chapters,
      },
      pages: parsed.pages,
    };
  }

  // MOBI / PRC / AZW
  const arrayBuffer = await file.arrayBuffer();
  const parsed = parseMobiBuffer(arrayBuffer, file.name);
  return {
    record: {
      id,
      title: parsed.title,
      author: parsed.author,
      format: 'mobi',
      description: 'Parsed from local MOBI file (web path reference only, no copy stored).',
      coverAccent,
      totalPages: parsed.pages.length,
      currentPage: 0,
      addedAt: new Date().toISOString(),
      filePath: storagePolicy.storedPath,
      storageMode: 'web-path-only',
      fileSizeBytes: file.size,
      chapters: parsed.chapters,
    },
    pages: parsed.pages,
  };
}
