import { useEffect, useMemo, useState } from 'react';
import { BookReaderView } from './components/BookReaderView';
import { LibraryView } from './components/LibraryView';
import { NotesArchiveView } from './components/NotesArchiveView';
import { SettingsModal } from './components/SettingsModal';
import { TopAppBar } from './components/TopAppBar';
import { INITIAL_SAMPLE_NOTES, SAMPLE_BOOKS } from './data/demoBooks';
import { loadBookFromFile } from './lib/bookLoader';
import {
  getBookmarksForBook,
  removeBookmark,
  togglePageBookmark,
  updateBookmarkLabel,
} from './lib/bookmarks';
import {
  buildNoteFilePath,
  DEFAULT_READER_SETTINGS,
  normalizeMobileBooksPerRow,
  resolveResumePageIndex,
} from './lib/readerRules';
import {
  alignPaperToDarkMode,
  applyThemeToRoot,
  migrateLegacyAppearanceSettings,
  resolveEffectiveDarkMode,
  resolveToggleDarkMode,
} from './lib/systemPalette';
import type {
  AppSection,
  Bookmark,
  BookPage,
  BookRecord,
  Highlight,
  HighlightColor,
  NoteFile,
  ReaderSettings,
} from './types/ebook';

const STORAGE_KEYS = {
  settings: 'folio_reader_settings_v1',
  libraryMeta: 'folio_reader_library_meta_v1',
  highlights: 'folio_reader_highlights_v1',
  bookmarks: 'folio_reader_bookmarks_v1',
  notes: 'folio_reader_notes_v1',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export default function App() {
  const samplePagesMap = useMemo(() => {
    const map: Record<string, BookPage[]> = {};
    for (const bundle of SAMPLE_BOOKS) {
      map[bundle.record.id] = bundle.pages;
    }
    return map;
  }, []);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemPrefersDark);

  const [settings, setSettings] = useState<ReaderSettings>(() => {
    const savedRaw = readStorage<Record<string, unknown>>(STORAGE_KEYS.settings, {});
    const { themeMode, accentId } = migrateLegacyAppearanceSettings(savedRaw, 'system');
    const savedClean: Partial<ReaderSettings> = {
      ...(savedRaw as Partial<ReaderSettings>),
    };
    // Strip any migrated legacy keys so they are not re-saved
    delete (savedClean as Record<string, unknown>).darkMode;
    delete (savedClean as Record<string, unknown>).followSystemColorPalette;
    delete (savedClean as Record<string, unknown>).accentTheme;

    const initialEffectiveDark = resolveEffectiveDarkMode(themeMode, getSystemPrefersDark());
    const initialPaper =
      typeof savedRaw.paperTheme === 'string'
        ? (savedRaw.paperTheme as ReaderSettings['paperTheme'])
        : alignPaperToDarkMode(DEFAULT_READER_SETTINGS.paperTheme, initialEffectiveDark);

    return {
      ...DEFAULT_READER_SETTINGS,
      ...savedClean,
      themeMode,
      accentId,
      paperTheme: initialPaper,
      mobileBooksPerRow: normalizeMobileBooksPerRow(savedClean.mobileBooksPerRow),
    };
  });

  // Metadata list only — Web version NEVER stores copies of uploaded book files in localStorage!
  const [books, setBooks] = useState<BookRecord[]>(() => {
    const saved = readStorage<BookRecord[] | null>(STORAGE_KEYS.libraryMeta, null);
    if (!saved) {
      return SAMPLE_BOOKS.map((b) => b.record);
    }
    const sampleCoverById = new Map(
      SAMPLE_BOOKS.map((b) => [b.record.id, b.record.coverUrl])
    );
    return saved.map((book) => ({
      ...book,
      currentPage: resolveResumePageIndex(book.currentPage, book.totalPages),
      coverUrl: book.isSample
        ? (sampleCoverById.get(book.id) ?? book.coverUrl)
        : book.coverUrl,
      // Any user-imported web book has no stored binary copy across reloads
      requiresRelink: book.storageMode === 'web-path-only',
    }));
  });

  // In-memory pages for active session only (never persisted for uploaded books on Web)
  const [sessionPages, setSessionPages] = useState<Record<string, BookPage[]>>(
    () => ({ ...samplePagesMap })
  );

  const [highlights, setHighlights] = useState<Highlight[]>(() =>
    readStorage<Highlight[]>(STORAGE_KEYS.highlights, [])
  );

  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() =>
    readStorage<Bookmark[]>(STORAGE_KEYS.bookmarks, [])
  );

  const [notes, setNotes] = useState<NoteFile[]>(() =>
    readStorage<NoteFile[]>(STORAGE_KEYS.notes, INITIAL_SAMPLE_NOTES)
  );

  const [activeSection, setActiveSection] = useState<AppSection>('library');
  const [activeBookId, setActiveBookId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return SAMPLE_BOOKS[0]?.record.id ?? null;
      }
    }
    return null;
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [undoState, setUndoState] = useState<{
    record: BookRecord;
    pages?: BookPage[];
  } | null>(null);

  const [systemAccentHex, setSystemAccentHex] = useState<string | null>(null);
  const [usedSystemAccent, setUsedSystemAccent] = useState(false);

  // Track live OS light/dark color-scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
      setSettings((prev) =>
        prev.themeMode === 'system'
          ? { ...prev, paperTheme: alignPaperToDarkMode(prev.paperTheme, event.matches) }
          : prev
      );
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const effectiveDarkMode = resolveEffectiveDarkMode(settings.themeMode, systemPrefersDark);

  // Sync unified data-theme, .dark class, and accent-tinted CSS tokens on <html>
  useEffect(() => {
    const resolved = applyThemeToRoot(
      document.documentElement,
      settings.accentId,
      effectiveDarkMode
    );
    setSystemAccentHex(resolved.systemAccentHex);
    setUsedSystemAccent(resolved.usedSystemAccent);
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings, effectiveDarkMode]);

  // Persist lightweight book metadata & path references (keep compact PDF page-1 preview thumbnails; never store full book binaries)
  useEffect(() => {
    const metadataWithThumbs = books.map(({ coverUrl, ...rest }) => ({
      ...rest,
      coverUrl:
        rest.isSample ||
        (rest.format === 'pdf' && typeof coverUrl === 'string' && coverUrl.length <= 120_000)
          ? coverUrl
          : undefined,
    }));
    try {
      localStorage.setItem(STORAGE_KEYS.libraryMeta, JSON.stringify(metadataWithThumbs));
    } catch {
      try {
        const metadataNoThumbs = books.map(({ coverUrl, ...rest }) => ({
          ...rest,
          coverUrl: rest.isSample ? coverUrl : undefined,
        }));
        localStorage.setItem(STORAGE_KEYS.libraryMeta, JSON.stringify(metadataNoThumbs));
      } catch {
        // Ignore quota errors
      }
    }
  }, [books]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.highlights, JSON.stringify(highlights));
    } catch {
      // Ignore quota errors
    }
  }, [highlights]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(bookmarks));
    } catch {
      // Ignore quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(notes));
    } catch {
      // Ignore quota errors
    }
  }, [notes]);

  const handleUpdateSettings = (patch: Partial<ReaderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleImportFiles = async (files: FileList | File[]) => {
    setImportError(null);
    setIsImporting(true);
    try {
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        const loaded = await loadBookFromFile(file);
        setSessionPages((prev) => ({ ...prev, [loaded.record.id]: loaded.pages }));
        setBooks((prev) => [loaded.record, ...prev]);
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Unable to open the selected ebook file.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleRelinkBook = async (bookId: string, file: File) => {
    setImportError(null);
    setIsImporting(true);
    try {
      const loaded = await loadBookFromFile(file);
      setSessionPages((prev) => ({ ...prev, [bookId]: loaded.pages }));
      setBooks((prev) =>
        prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                totalPages: loaded.pages.length,
                currentPage: resolveResumePageIndex(b.currentPage, loaded.pages.length),
                chapters: loaded.record.chapters,
                coverUrl: loaded.record.coverUrl ?? b.coverUrl,
                filePath: loaded.record.filePath,
                requiresRelink: false,
              }
            : b
        )
      );
      setActiveBookId(bookId);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Could not re-link that book file.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleRemoveBook = (bookId: string) => {
    const target = books.find((b) => b.id === bookId);
    if (!target) return;
    setUndoState({ record: target, pages: sessionPages[bookId] });
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    if (activeBookId === bookId) {
      setActiveBookId(null);
    }
  };

  const handleUndoRemove = () => {
    if (!undoState) return;
    if (undoState.pages) {
      setSessionPages((prev) => ({
        ...prev,
        [undoState.record.id]: undoState.pages!,
      }));
    }
    setBooks((prev) => [undoState.record, ...prev]);
    setUndoState(null);
  };

  const handlePageChange = (bookId: string, nextPage: number) => {
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId
          ? {
              ...b,
              currentPage: resolveResumePageIndex(nextPage, b.totalPages),
              lastReadAt: new Date().toISOString(),
            }
          : b
      )
    );
  };

  const handleAddHighlight = (
    bookId: string,
    pageNumber: number,
    paragraphIndex: number,
    excerpt: string,
    color: HighlightColor,
    startOffset?: number,
    endOffset?: number
  ): string => {
    const id = `hl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newHighlight: Highlight = {
      id,
      bookId,
      pageNumber,
      paragraphIndex,
      startOffset,
      endOffset,
      excerpt,
      color,
      createdAt: new Date().toISOString(),
    };
    setHighlights((prev) => [newHighlight, ...prev]);
    return id;
  };

  const handleUpdateHighlight = (
    highlightId: string,
    patch: Partial<Pick<Highlight, 'startOffset' | 'endOffset' | 'excerpt' | 'color'>>
  ) => {
    setHighlights((prev) =>
      prev.map((h) => (h.id === highlightId ? { ...h, ...patch } : h))
    );
  };

  const handleRemoveHighlight = (highlightId: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== highlightId));
  };

  const handleToggleBookmark = (bookId: string, pageNumber: number) => {
    setBookmarks((prev) => togglePageBookmark(prev, bookId, pageNumber).bookmarks);
  };

  const handleUpdateBookmarkLabel = (bookmarkId: string, label: string) => {
    setBookmarks((prev) => updateBookmarkLabel(prev, bookmarkId, label));
  };

  const handleDeleteBookmark = (bookmarkId: string) => {
    setBookmarks((prev) => removeBookmark(prev, bookmarkId));
  };

  const handleCreateNote = (
    book: BookRecord,
    pageNumber: number,
    content: string,
    quote?: string
  ) => {
    const id = `note_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const pathInfo = buildNoteFilePath(book.title, pageNumber, id);
    const now = new Date().toISOString();
    const note: NoteFile = {
      id,
      bookId: book.id,
      bookTitle: book.title,
      pageNumber,
      filename: pathInfo.filename,
      directory: pathInfo.directory,
      quote,
      content,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const handleToggleDarkMode = () => {
    setSettings((prev) => ({
      ...prev,
      ...resolveToggleDarkMode(effectiveDarkMode, prev.paperTheme),
    }));
  };

  const activeBook = activeBookId
    ? books.find((b) => b.id === activeBookId) ?? null
    : null;
  const activeBookPages = activeBook ? sessionPages[activeBook.id] ?? [] : [];

  return (
    <div className="min-h-screen bg-[var(--m3-surface)] text-[var(--m3-on-surface)]">
      {activeBook && activeBookPages.length > 0 ? (
        <BookReaderView
          book={activeBook}
          pages={activeBookPages}
          allBooks={books}
          settings={settings}
          effectiveDarkMode={effectiveDarkMode}
          highlights={highlights.filter((h) => h.bookId === activeBook.id)}
          bookmarks={getBookmarksForBook(bookmarks, activeBook.id)}
          notes={notes.filter((n) => n.bookId === activeBook.id)}
          onBackToLibrary={() => setActiveBookId(null)}
          onPageChange={(page) => handlePageChange(activeBook.id, page)}
          onUpdateSettings={handleUpdateSettings}
          onToggleDarkMode={handleToggleDarkMode}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onAddHighlight={(
            pageNumber,
            paragraphIndex,
            excerpt,
            color,
            startOffset,
            endOffset
          ) =>
            handleAddHighlight(
              activeBook.id,
              pageNumber,
              paragraphIndex,
              excerpt,
              color,
              startOffset,
              endOffset
            )
          }
          onUpdateHighlight={handleUpdateHighlight}
          onRemoveHighlight={handleRemoveHighlight}
          onToggleBookmark={(pageNumber) =>
            handleToggleBookmark(activeBook.id, pageNumber)
          }
          onUpdateBookmarkLabel={handleUpdateBookmarkLabel}
          onDeleteBookmark={handleDeleteBookmark}
          onCreateNote={(pageNumber, content, quote) =>
            handleCreateNote(activeBook, pageNumber, content, quote)
          }
          onDeleteNote={handleDeleteNote}
        />
      ) : (
        <>
          <TopAppBar
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            effectiveDarkMode={effectiveDarkMode}
            onToggleDarkMode={handleToggleDarkMode}
            onOpenSettings={() => setIsSettingsOpen(true)}
            noteCount={notes.length}
          />

          {activeSection === 'library' && (
            <LibraryView
              books={books}
              mobileBooksPerRow={settings.mobileBooksPerRow}
              onChangeMobileBooksPerRow={(mobileBooksPerRow) =>
                handleUpdateSettings({ mobileBooksPerRow })
              }
              onOpenBook={(bookId) => setActiveBookId(bookId)}
              onImportFiles={handleImportFiles}
              onRelinkBook={handleRelinkBook}
              onRemoveBook={handleRemoveBook}
              isImporting={isImporting}
              importError={importError}
              onDismissError={() => setImportError(null)}
              undoBook={undoState?.record ?? null}
              onUndoRemove={handleUndoRemove}
              onDismissUndo={() => setUndoState(null)}
            />
          )}

          {activeSection === 'notes' && (
            <NotesArchiveView
              notes={notes}
              books={books}
              onOpenBookAtPage={(bookId, pageNumber) => {
                handlePageChange(bookId, pageNumber);
                setActiveBookId(bookId);
              }}
              onDeleteNote={handleDeleteNote}
            />
          )}
        </>
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        effectiveDarkMode={effectiveDarkMode}
        systemPrefersDark={systemPrefersDark}
        usedSystemAccent={usedSystemAccent}
        systemAccentHex={systemAccentHex}
        onUpdateSettings={handleUpdateSettings}
      />
    </div>
  );
}
