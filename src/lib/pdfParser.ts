import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BookChapter, BookPage } from '../types/ebook';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedPdfBook {
  title: string;
  author: string;
  description: string;
  coverUrl?: string;
  pages: BookPage[];
  chapters: BookChapter[];
}

/**
 * Parses a local PDF file completely in-browser via pdfjs-dist, rendering high-clarity
 * page images and extracting text paragraphs for highlighting & note-taking.
 */
export async function parsePdfFile(file: File): Promise<ParsedPdfBook> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const fallbackTitle = file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ');
  let title = fallbackTitle;
  let author = 'PDF Document';

  try {
    const meta = await pdf.getMetadata();
    const info = meta.info as Record<string, unknown> | undefined;
    if (typeof info?.Title === 'string' && info.Title.trim()) {
      title = info.Title.trim();
    }
    if (typeof info?.Author === 'string' && info.Author.trim()) {
      author = info.Author.trim();
    }
  } catch {
    // Metadata is optional in some PDF files
  }

  const pages: BookPage[] = [];
  const chapters: BookChapter[] = [];
  const maxPagesToRender = Math.min(pdf.numPages, 60);

  let coverUrl: string | undefined;

  for (let p = 1; p <= maxPagesToRender; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    let pdfImageDataUrl: string | undefined;
    if (context) {
      await page.render({ canvasContext: context, viewport, canvas }).promise;
      pdfImageDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      if (p === 1) {
        coverUrl = pdfImageDataUrl;
      }
    }

    // Extract text layer for search, highlighting, and note quotes
    const textContent = await page.getTextContent();
    const rawStrings = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter((s) => s.trim().length > 0);

    const paragraphs: string[] = [];
    let currentLine = '';
    for (const piece of rawStrings) {
      if (currentLine.length + piece.length > 260) {
        paragraphs.push(currentLine.trim());
        currentLine = piece;
      } else {
        currentLine = currentLine ? `${currentLine} ${piece}` : piece;
      }
    }
    if (currentLine.trim()) {
      paragraphs.push(currentLine.trim());
    }

    const chapterTitle = `Page ${p}`;
    if (p === 1 || p % 5 === 0) {
      chapters.push({ title: `Page ${p}`, startPage: p - 1 });
    }

    pages.push({
      pageNumber: p - 1,
      chapterTitle,
      paragraphs: paragraphs.length > 0 ? paragraphs : [`Rendered PDF Page ${p}`],
      pdfImageDataUrl,
    });
  }

  return {
    title,
    author,
    description: `${pdf.numPages} page PDF document opened via path reference (no copy saved on web).`,
    coverUrl,
    pages,
    chapters: chapters.length > 0 ? chapters : [{ title: 'Page 1', startPage: 0 }],
  };
}
