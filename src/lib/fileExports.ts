import JSZip from 'jszip';
import { serializeNoteToMarkdown } from './readerRules';
import type { BookRecord, NoteFile } from '../types/ebook';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Downloads a single note as its own separate standalone Markdown (.md) file.
 */
export function downloadSeparateNoteFile(note: NoteFile, bookAuthor: string) {
  const markdown = serializeNoteToMarkdown(note, bookAuthor);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, note.filename);
}

/**
 * Exports all notes as individual separate .md files organized into per-book
 * folders inside a single .zip archive.
 */
export async function downloadAllNotesAsSeparateFilesZip(
  notes: NoteFile[],
  books: BookRecord[]
) {
  const zip = new JSZip();
  const bookMap = new Map(books.map((b) => [b.id, b]));

  for (const note of notes) {
    const author = bookMap.get(note.bookId)?.author ?? 'Unknown Author';
    const content = serializeNoteToMarkdown(note, author);
    zip.file(`${note.directory}/${note.filename}`, content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, 'pustak-reader-notes-separate-files.zip');
}
