import type {
  BookChapter,
  BookFormat,
  BookPage,
  MobileBooksPerRow,
  NoteFile,
  PlatformStorageTarget,
  ReaderSettings,
  StoragePolicyResult,
} from '../types/ebook';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  themeMode: 'system',
  accentId: 'system',
  paperTheme: 'alabaster',
  fontFamily: 'lora',
  fontSize: 17,
  lineHeight: 1.72,
  textAlign: 'left',
  pageAnimationEnabled: true,
  pageAnimationStyle: 'curl',
  autoTwoPageByWindowShape: true,
  manualSpreadMode: 'single',
  pageMargins: 'standard',
  brightness: 100,
  warmNightFilter: false,
  mobileBooksPerRow: 1,
  swipePageTurnEnabled: true,
  directPdfRendering: true,
  readerZoom: 1,
  pdfPositionLocked: false,
  pdfPanX: 0,
  pdfPanY: 0,
  ttsConfigured: false,
  ttsEngine: 'system',
  ttsVoiceId: '',
  ttsRate: 1.0,
  ttsAutoAdvance: true,
};

/**
 * Determines whether the reader should display 1-page or 2-page spread
 * based on window dimensions (aspect ratio & width) when automatic
 * window-shape adaptation is enabled, or respects the manual override
 * when auto-spread is turned off.
 */
export function detectSpreadMode(
  windowWidth: number,
  windowHeight: number,
  autoTwoPageByWindowShape: boolean,
  manualSpreadMode: 'single' | 'double'
): 'single' | 'double' {
  if (!autoTwoPageByWindowShape) {
    return manualSpreadMode;
  }
  const safeHeight = Math.max(windowHeight, 1);
  const aspectRatio = windowWidth / safeHeight;
  if (windowWidth >= 900 && aspectRatio >= 1.15) {
    return 'double';
  }
  return 'single';
}

/**
 * Computes the 0-indexed page numbers currently visible on screen.
 * In double-page mode, aligns spreads to even/odd pairs (e.g., [0, 1], [2, 3]).
 */
export function computeVisiblePageIndices(
  currentPage: number,
  totalPages: number,
  spreadMode: 'single' | 'double'
): number[] {
  if (totalPages <= 0) return [];
  const clamped = Math.max(0, Math.min(currentPage, totalPages - 1));
  if (spreadMode === 'single') {
    return [clamped];
  }
  const leftIndex = clamped % 2 === 0 ? clamped : clamped - 1;
  if (leftIndex + 1 < totalPages) {
    return [leftIndex, leftIndex + 1];
  }
  return [leftIndex];
}

/**
 * Resolves the 0-indexed page a book should resume at when opened or re-linked,
 * clamping safely to the valid [0, totalPages - 1] range.
 */
export function resolveResumePageIndex(
  savedPage: number | undefined | null,
  totalPages: number
): number {
  if (!Number.isFinite(totalPages) || totalPages <= 1) return 0;
  const numeric = typeof savedPage === 'number' && Number.isFinite(savedPage)
    ? Math.floor(savedPage)
    : 0;
  return Math.max(0, Math.min(numeric, Math.floor(totalPages) - 1));
}

/**
 * Computes the next or previous anchor page index given the current spread mode.
 */
export function stepPageIndex(
  currentPage: number,
  totalPages: number,
  spreadMode: 'single' | 'double',
  direction: 'next' | 'prev'
): number {
  if (totalPages <= 1) return 0;
  const step = spreadMode === 'double' ? 2 : 1;
  const base =
    spreadMode === 'double'
      ? currentPage % 2 === 0
        ? currentPage
        : currentPage - 1
      : currentPage;

  if (direction === 'next') {
    const candidate = base + step;
    if (candidate >= totalPages) return base;
    return candidate;
  }
  return Math.max(0, base - step);
}

/**
 * Recognizes major ebook formats (EPUB, MOBI, PDF) from a filename.
 */
export function detectBookFormat(fileName: string): BookFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.pdf')) return 'pdf';
  if (
    lower.endsWith('.mobi') ||
    lower.endsWith('.prc') ||
    lower.endsWith('.azw') ||
    lower.endsWith('.azw3')
  ) {
    return 'mobi';
  }
  return null;
}

/**
 * Sanitizes a book title or filename into a safe filesystem slug.
 */
export function slugifyFilename(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'untitled-book';
}

/**
 * Enforces the exact cross-platform storage rule requested by the user:
 * - Web: NEVER copies the ebook file; stores ONLY the file path reference.
 * - Android: Copies EPUB/PDF/MOBI to the Android app-specific files directory.
 * - Linux: Copies EPUB/PDF/MOBI to a subfolder inside the user's Documents directory.
 */
export function resolveStoragePolicy(
  platform: PlatformStorageTarget,
  originalFileName: string,
  originalPath?: string
): StoragePolicyResult {
  const safeName = originalFileName.replace(/[/\\]/g, '_').trim() || 'book.epub';

  if (platform === 'web') {
    return {
      platform: 'web',
      shouldCopyFile: false,
      targetDirectory: null,
      storedPath: originalPath?.trim() || safeName,
      policySummary: 'Web mode keeps no duplicate file — stores file path reference only.',
    };
  }

  if (platform === 'android') {
    const targetDirectory = '/Android/data/io.pustakreader.app/files/Books';
    return {
      platform: 'android',
      shouldCopyFile: true,
      targetDirectory,
      storedPath: `${targetDirectory}/${safeName}`,
      policySummary: 'Android copies selected books into the app-specific Books directory.',
    };
  }

  const targetDirectory = '~/Documents/PustakReader/Books';
  return {
    platform: 'linux',
    shouldCopyFile: true,
    targetDirectory,
    storedPath: `${targetDirectory}/${safeName}`,
    policySummary: 'Linux copies selected books into ~/Documents/PustakReader/Books.',
  };
}

/**
 * Generates an individual filename & directory path so every note is kept
 * as its own separate Markdown file.
 */
export function buildNoteFilePath(
  bookTitle: string,
  pageNumber: number,
  noteId: string
): { directory: string; filename: string; fullPath: string } {
  const slug = slugifyFilename(bookTitle);
  const paddedPage = String(pageNumber + 1).padStart(3, '0');
  const shortId = noteId.replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'note01';
  const directory = `Notes/${slug}`;
  const filename = `${slug}_p${paddedPage}_${shortId}.md`;
  return {
    directory,
    filename,
    fullPath: `${directory}/${filename}`,
  };
}

/**
 * Serializes a single NoteFile into a standalone Markdown file with YAML frontmatter.
 */
export function serializeNoteToMarkdown(note: NoteFile, bookAuthor: string): string {
  const escapedTitle = note.bookTitle.replace(/"/g, '\\"');
  const escapedAuthor = bookAuthor.replace(/"/g, '\\"');
  const lines = [
    '---',
    `book: "${escapedTitle}"`,
    `author: "${escapedAuthor}"`,
    `page: ${note.pageNumber + 1}`,
    `note_id: "${note.id}"`,
    `file: "${note.directory}/${note.filename}"`,
    `created_at: "${note.createdAt}"`,
    `updated_at: "${note.updatedAt}"`,
    '---',
    '',
    `# ${note.bookTitle} — Page ${note.pageNumber + 1}`,
    '',
  ];

  if (note.quote && note.quote.trim().length > 0) {
    lines.push(`> ${note.quote.trim()}`);
    lines.push('');
  }

  lines.push(note.content.trim());
  lines.push('');

  return lines.join('\n');
}

/**
 * Splits structured chapters into balanced readable BookPages and builds
 * a matching chapter table of contents.
 */
export function paginateChapters(
  chapters: Array<{ title: string; subheading?: string; paragraphs: string[] }>,
  charsPerPage = 1050
): { pages: BookPage[]; toc: BookChapter[] } {
  const pages: BookPage[] = [];
  const toc: BookChapter[] = [];

  for (const chapter of chapters) {
    const cleanParagraphs = chapter.paragraphs
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length > 0);

    if (cleanParagraphs.length === 0) continue;

    const chapterStartPage = pages.length;
    toc.push({ title: chapter.title, startPage: chapterStartPage });

    let buffer: string[] = [];
    let bufferChars = 0;
    let isFirstPageOfChapter = true;

    const flush = () => {
      if (buffer.length === 0) return;
      pages.push({
        pageNumber: pages.length,
        chapterTitle: chapter.title,
        heading: isFirstPageOfChapter ? chapter.title : undefined,
        subheading: isFirstPageOfChapter ? chapter.subheading : undefined,
        paragraphs: buffer,
      });
      buffer = [];
      bufferChars = 0;
      isFirstPageOfChapter = false;
    };

    for (const para of cleanParagraphs) {
      if (buffer.length > 0 && bufferChars + para.length > charsPerPage) {
        flush();
      }
      buffer.push(para);
      bufferChars += para.length + 40;
    }
    flush();
  }

  if (pages.length === 0) {
    pages.push({
      pageNumber: 0,
      chapterTitle: 'Document',
      heading: 'Document',
      paragraphs: ['No readable text content was found in this file.'],
    });
    toc.push({ title: 'Document', startPage: 0 });
  }

  return { pages, toc };
}

/**
 * Formats byte size into human-readable MB / KB label.
 */
export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Calculates reading progress percentage (0 - 100).
 * Returns 0% if the book has never been opened and is still on page 0.
 */
export function calculateProgressPercent(
  currentPage: number,
  totalPages: number,
  hasStarted = true
): number {
  if (totalPages <= 0) return 0;
  if (!hasStarted && currentPage === 0) return 0;
  if (totalPages === 1) return 100;
  return Math.min(100, Math.max(0, Math.round(((currentPage + 1) / totalPages) * 100)));
}

/**
 * Validates and clamps the small-screen library column count to 1, 2, 3, or 4.
 */
export function normalizeMobileBooksPerRow(value: unknown): MobileBooksPerRow {
  if (value === 2 || value === 3 || value === 4) return value;
  return 1;
}
