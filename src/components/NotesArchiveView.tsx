import { BookOpen, Download, FileText, Trash2 } from 'lucide-react';
import {
  downloadAllNotesAsSeparateFilesZip,
  downloadSeparateNoteFile,
} from '../lib/fileExports';
import type { BookRecord, NoteFile } from '../types/ebook';

interface NotesArchiveViewProps {
  notes: NoteFile[];
  books: BookRecord[];
  onOpenBookAtPage: (bookId: string, pageNumber: number) => void;
  onDeleteNote: (noteId: string) => void;
}

export function NotesArchiveView({
  notes,
  books,
  onOpenBookAtPage,
  onDeleteNote,
}: NotesArchiveViewProps) {
  const bookMap = new Map(books.map((b) => [b.id, b]));

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 pb-20">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--m3-on-surface)]">
            Separate Note Files
          </h1>
          <p className="text-sm text-[var(--m3-on-surface-variant)]">
            {notes.length} {notes.length === 1 ? 'note file' : 'note files'} · Each reading note is stored as its own standalone Markdown (.md) file
          </p>
        </div>

        {notes.length > 0 && (
          <button
            type="button"
            onClick={() => void downloadAllNotesAsSeparateFilesZip(notes, books)}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[var(--m3-primary)] px-6 py-3 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-95 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export All Separate Files (.zip)
          </button>
        )}
      </section>

      {notes.length === 0 ? (
        <section className="mt-10 rounded-[28px] bg-[var(--m3-surface-low)] px-6 py-16 text-center">
          <FileText
            className="mx-auto h-10 w-10 text-[var(--m3-on-surface-variant)]"
            aria-hidden="true"
          />
          <h2 className="mt-4 text-lg font-semibold">No note files saved yet</h2>
          <p className="mt-1.5 text-sm text-[var(--m3-on-surface-variant)]">
            Open any book and tap Notes in the reader toolbar to create standalone Markdown note files.
          </p>
        </section>
      ) : (
        <section className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
          {notes.map((note) => {
            const book = bookMap.get(note.bookId);
            return (
              <article
                key={note.id}
                className="flex flex-col justify-between rounded-[22px] border border-[var(--m3-outline-variant)]/55 bg-[var(--m3-surface-low)] p-5 space-y-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-[var(--m3-on-surface)]">
                        {note.bookTitle}
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
                        Page {note.pageNumber + 1} · {book?.author ?? 'Local Edition'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      aria-label={`Delete note ${note.filename}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <p className="truncate rounded-xl bg-[var(--m3-surface-container)] px-3 py-2 font-book-mono text-xs text-[var(--m3-on-surface-variant)]">
                    {note.directory}/{note.filename}
                  </p>

                  {note.quote && (
                    <blockquote className="text-xs italic text-[var(--m3-on-surface-variant)] leading-relaxed">
                      &ldquo;{note.quote}&rdquo;
                    </blockquote>
                  )}

                  <p className="text-sm leading-relaxed text-[var(--m3-on-surface)]">
                    {note.content}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      downloadSeparateNoteFile(note, book?.author ?? 'Unknown Author')
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--m3-secondary-container)] px-4 text-xs font-semibold text-[var(--m3-on-secondary-container)] hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download .md File
                  </button>

                  {book && !book.requiresRelink && (
                    <button
                      type="button"
                      onClick={() => onOpenBookAtPage(book.id, note.pageNumber)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--m3-outline-variant)] px-4 text-xs font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Jump to Page {note.pageNumber + 1}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
