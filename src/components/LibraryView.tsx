import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  Link2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { calculateProgressPercent, formatFileSize } from '../lib/readerRules';
import type { BookFormat, BookRecord, MobileBooksPerRow } from '../types/ebook';

interface LibraryViewProps {
  books: BookRecord[];
  mobileBooksPerRow: MobileBooksPerRow;
  onChangeMobileBooksPerRow: (cols: MobileBooksPerRow) => void;
  onOpenBook: (bookId: string) => void;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onRelinkBook: (bookId: string, file: File) => Promise<void>;
  onRemoveBook: (bookId: string) => void;
  isImporting: boolean;
  importError: string | null;
  onDismissError: () => void;
  undoBook: BookRecord | null;
  onUndoRemove: () => void;
  onDismissUndo: () => void;
}

type FormatFilter = 'all' | BookFormat;

const FORMAT_FILTERS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'epub', label: 'EPUB' },
  { id: 'pdf', label: 'PDF' },
  { id: 'mobi', label: 'MOBI' },
];

const MOBILE_COLUMN_OPTIONS: MobileBooksPerRow[] = [1, 2, 3, 4];

const MOBILE_GRID_CLASS_MAP: Record<MobileBooksPerRow, string> = {
  1: 'grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 sm:gap-6',
  2: 'grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-6',
  3: 'grid-cols-3 gap-2 sm:grid-cols-2 lg:grid-cols-4 sm:gap-6',
  4: 'grid-cols-4 gap-1.5 sm:grid-cols-2 lg:grid-cols-4 sm:gap-6',
};

export function LibraryView({
  books,
  mobileBooksPerRow,
  onChangeMobileBooksPerRow,
  onOpenBook,
  onImportFiles,
  onRelinkBook,
  onRemoveBook,
  isImporting,
  importError,
  onDismissError,
  undoBook,
  onUndoRemove,
  onDismissUndo,
}: LibraryViewProps) {
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const viewMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const [relinkingBookId, setRelinkingBookId] = useState<string | null>(null);

  // Close mobile view dropdown on outside click or Escape
  useEffect(() => {
    if (!viewMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        viewMenuContainerRef.current &&
        !viewMenuContainerRef.current.contains(e.target as Node)
      ) {
        setViewMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [viewMenuOpen]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredBooks = books.filter((book) => {
    const matchesFormat = formatFilter === 'all' || book.format === formatFilter;
    const matchesQuery =
      !normalizedQuery ||
      book.title.toLowerCase().includes(normalizedQuery) ||
      book.author.toLowerCase().includes(normalizedQuery) ||
      book.format.toLowerCase().includes(normalizedQuery);
    return matchesFormat && matchesQuery;
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await onImportFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleRelinkChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (relinkingBookId && e.target.files && e.target.files[0]) {
      await onRelinkBook(relinkingBookId, e.target.files[0]);
      setRelinkingBookId(null);
      e.target.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onImportFiles(e.dataTransfer.files);
    }
  };

  const isDenseMobile = mobileBooksPerRow >= 3;
  const isTwoColMobile = mobileBooksPerRow === 2;

  return (
    <main
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className="mx-auto max-w-7xl px-3.5 py-4 sm:px-6 sm:py-8 lg:px-8 pb-24"
    >
      {/* Hidden native file inputs for EPUB / MOBI / PDF */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,.pdf,.mobi,.prc,.azw,.azw3"
        multiple
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Choose EPUB, MOBI, or PDF books"
        data-testid="book-file-input"
      />
      <input
        ref={relinkInputRef}
        type="file"
        accept=".epub,.pdf,.mobi,.prc,.azw,.azw3"
        onChange={handleRelinkChange}
        className="sr-only"
        aria-label="Re-select local book file"
      />

      {/* Library Overview Header */}
      <section className="flex items-center justify-between gap-3 sm:items-end">
        <div className="min-w-0 space-y-0.5 sm:space-y-1.5">
          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[var(--m3-on-surface)] [text-wrap:balance]">
            Your Library
          </h1>
          <p className="text-xs sm:text-sm text-[var(--m3-on-surface-variant)] truncate sm:whitespace-normal">
            <span className="sm:hidden">
              {books.length} {books.length === 1 ? 'volume' : 'volumes'}
              {formatFilter !== 'all' ? ` · ${formatFilter.toUpperCase()}` : ''}
            </span>
            <span className="hidden sm:inline">
              {books.length} {books.length === 1 ? 'volume' : 'volumes'} · Supports EPUB, MOBI, and PDF · Web stores file path only
            </span>
          </p>
        </div>

        {/* Small Screen Compact Icon Action Bar (Search, Add Book, View Mode Dropdown) */}
        <div
          ref={viewMenuContainerRef}
          className="relative flex sm:hidden items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => {
              const next = !mobileSearchOpen;
              setMobileSearchOpen(next);
              setViewMenuOpen(false);
              if (next) {
                setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
              }
            }}
            aria-label="Search books"
            aria-expanded={mobileSearchOpen}
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
              mobileSearchOpen || searchQuery.trim().length > 0
                ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]'
            }`}
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            aria-label="Load book"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)] shadow-xs transition-opacity hover:opacity-95 active:scale-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)]"
          >
            <FilePlus2 className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMenuOpen((prev) => !prev);
            }}
            aria-label="View mode and format filter"
            aria-expanded={viewMenuOpen}
            aria-haspopup="menu"
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
              viewMenuOpen || formatFilter !== 'all' || mobileBooksPerRow > 1
                ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]'
            }`}
          >
            <LayoutGrid className="h-5 w-5" aria-hidden="true" />
          </button>

          {/* Small Screen View Mode & Format Dropdown Menu (2 rows) */}
          {viewMenuOpen && (
            <div
              role="menu"
              aria-label="Library view mode options"
              className="absolute right-0 top-[52px] z-40 w-[296px] max-w-[calc(100vw-1.75rem)] rounded-[24px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] p-4 shadow-xl space-y-4"
            >
              {/* Row 1: Book Format Selection */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  Book format
                </span>
                <div
                  role="group"
                  aria-label="Filter by book format"
                  className="grid grid-cols-4 gap-1 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] p-1"
                >
                  {FORMAT_FILTERS.map((item) => {
                    const active = formatFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFormatFilter(item.id)}
                        aria-pressed={active}
                        className={`min-h-[36px] rounded-full px-2 text-xs font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                            : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2: Books Per Row Preview Density */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  Books per row
                </span>
                <div
                  role="group"
                  aria-label="Books per row in preview"
                  className="grid grid-cols-4 gap-1 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] p-1"
                >
                  {MOBILE_COLUMN_OPTIONS.map((cols) => {
                    const active = mobileBooksPerRow === cols;
                    return (
                      <button
                        key={cols}
                        type="button"
                        onClick={() => onChangeMobileBooksPerRow(cols)}
                        aria-pressed={active}
                        aria-label={`${cols} ${cols === 1 ? 'book' : 'books'} per row`}
                        className={`min-h-[36px] rounded-full px-2 text-xs font-medium tabular-nums whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-semibold'
                            : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                        }`}
                      >
                        {cols}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Big Screen Primary Action Button (unchanged) */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isImporting}
          className="hidden sm:inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl bg-[var(--m3-primary)] px-6 py-3 text-sm font-semibold text-[var(--m3-on-primary)] shadow-sm transition-all hover:opacity-95 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)]"
        >
          <FilePlus2 className="h-5 w-5" aria-hidden="true" />
          {isImporting ? 'Opening book…' : 'Load Book'}
        </button>
      </section>

      {/* Expandable Compact Search Input on Small Screen */}
      {mobileSearchOpen && (
        <div className="mt-3 sm:hidden relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--m3-on-surface-variant)]"
            aria-hidden="true"
          />
          <input
            ref={mobileSearchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search titles or authors"
            aria-label="Search titles or authors"
            className="h-11 w-full rounded-full bg-[var(--m3-surface-container)] pl-10 pr-11 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)] focus:bg-[var(--m3-surface-high)] focus:outline-2 focus:outline-[var(--m3-primary)]"
          />
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setMobileSearchOpen(false);
            }}
            aria-label="Close search"
            className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-highest)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Big Screen Search & Material 3 Segmented Format Controls (unchanged) */}
      <section
        aria-label="Filter library"
        className="mt-6 hidden sm:flex sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--m3-on-surface-variant)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search titles or authors"
            aria-label="Search titles or authors"
            className="h-11 w-full rounded-full bg-[var(--m3-surface-container)] pl-11 pr-4 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)] transition-colors focus:bg-[var(--m3-surface-high)] focus:outline-2 focus:outline-[var(--m3-primary)]"
          />
        </div>

        {/* Material 3 Segmented Button Group */}
        <div
          role="group"
          aria-label="Filter by book format"
          className="inline-flex self-start rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] p-1"
        >
          {FORMAT_FILTERS.map((item) => {
            const active = formatFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFormatFilter(item.id)}
                aria-pressed={active}
                className={`min-h-[36px] rounded-full px-4 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                  active
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                    : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Drag-and-drop highlight feedback */}
      {isDragging && (
        <div className="mt-5 flex items-center justify-center rounded-3xl border-2 border-dashed border-[var(--m3-primary)] bg-[var(--m3-primary-container)]/35 px-6 py-10 text-center">
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--m3-on-surface)]">
              Drop EPUB, MOBI, or PDF files to add to your library
            </p>
            <p className="text-xs text-[var(--m3-on-surface-variant)]">
              Web mode stores only the file path reference without duplicating your file.
            </p>
          </div>
        </div>
      )}

      {/* Import Error Banner */}
      {importError && (
        <div
          role="alert"
          className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-red-300 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-900 dark:text-red-200"
        >
          <span>{importError}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full hover:bg-red-200/50 dark:hover:bg-red-900/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Book Shelf Grid */}
      {filteredBooks.length === 0 ? (
        <section className="mt-10 flex flex-col items-center justify-center rounded-[28px] bg-[var(--m3-surface-low)] px-6 py-14 text-center">
          <FolderOpen
            className="h-10 w-10 text-[var(--m3-on-surface-variant)]"
            aria-hidden="true"
          />
          <h2 className="mt-4 text-lg font-semibold text-[var(--m3-on-surface)]">
            {books.length === 0 ? 'Your library is empty' : 'No matching books'}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-[var(--m3-on-surface-variant)]">
            {books.length === 0
              ? 'Load an EPUB, MOBI, or PDF file from your device to start reading.'
              : 'Try clearing your search query or switching back to All formats.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {books.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFormatFilter('all');
                  setSearchQuery('');
                }}
                className="min-h-[44px] rounded-full border border-[var(--m3-outline-variant)] px-5 py-2 text-sm font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
              >
                Reset filters
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] rounded-full bg-[var(--m3-primary)] px-6 py-2 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-95"
            >
              Load Book
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-label="Books in library"
          data-testid="book-grid"
          data-mobile-cols={mobileBooksPerRow}
          className={`mt-4 sm:mt-7 grid ${MOBILE_GRID_CLASS_MAP[mobileBooksPerRow]}`}
        >
          {filteredBooks.map((book) => {
            const hasStarted = Boolean(book.lastReadAt) || book.currentPage > 0;
            const progress = calculateProgressPercent(
              book.currentPage,
              book.totalPages,
              hasStarted
            );
            const showFallbackCover = !book.coverUrl || failedCovers[book.id];
            const sizeLabel = formatFileSize(book.fileSizeBytes);

            const handleOpenOrRelink = () => {
              if (book.requiresRelink) {
                setRelinkingBookId(book.id);
                relinkInputRef.current?.click();
              } else {
                onOpenBook(book.id);
              }
            };

            return (
              <article
                key={book.id}
                className={`group isolate flex flex-col overflow-hidden bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 transition-transform duration-200 hover:-translate-y-0.5 ${
                  isDenseMobile
                    ? 'rounded-xl sm:rounded-[22px]'
                    : isTwoColMobile
                      ? 'rounded-2xl sm:rounded-[22px]'
                      : 'rounded-[22px]'
                }`}
              >
                {/* Book Cover Button — strictly clipped inside rounded cover frame */}
                <div
                  data-testid="book-cover-frame"
                  className={`relative overflow-hidden isolate ${
                    isDenseMobile
                      ? 'rounded-t-xl sm:rounded-t-[22px]'
                      : isTwoColMobile
                        ? 'rounded-t-2xl sm:rounded-t-[22px]'
                        : 'rounded-t-[22px]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={handleOpenOrRelink}
                    aria-label={
                      book.requiresRelink
                        ? `Re-link and open ${book.title}`
                        : `Open ${book.title}`
                    }
                    className="relative block aspect-[3/4] w-full overflow-hidden rounded-[inherit] bg-[var(--m3-surface-container)] text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--m3-primary)]"
                  >
                    {!showFallbackCover ? (
                      <img
                        src={book.coverUrl}
                        alt={`Cover of ${book.title}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedCovers((prev) => ({ ...prev, [book.id]: true }))
                        }
                        className={`block h-full w-full transition-transform duration-300 group-hover:scale-[1.03] ${
                          book.format === 'pdf'
                            ? 'bg-white object-cover object-top'
                            : 'object-cover'
                        }`}
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: book.coverAccent }}
                        className={`flex h-full w-full flex-col justify-between text-white ${
                          isDenseMobile ? 'p-2 sm:p-6' : 'p-4 sm:p-6'
                        }`}
                      >
                        <span className="text-[10px] sm:text-xs font-medium tracking-widest uppercase opacity-80">
                          {book.format}
                        </span>
                        <div>
                          <p
                            className={`font-book-lora font-semibold leading-snug line-clamp-3 ${
                              isDenseMobile ? 'text-xs sm:text-xl' : 'text-base sm:text-xl'
                            }`}
                          >
                            {book.title}
                          </p>
                          <p className="mt-1 sm:mt-2 text-[10px] sm:text-xs opacity-85 truncate">
                            {book.author}
                          </p>
                        </div>
                      </div>
                    )}

                    {book.requiresRelink && (
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent p-2 sm:p-4 text-white">
                        <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-medium">
                          <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">Re-link file</span>
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Thin progress bar pinned to bottom of cover on dense 3-4 col mobile mode */}
                  {isDenseMobile && (
                    <div
                      className="sm:hidden absolute inset-x-0 bottom-0 h-1 bg-black/25"
                      aria-hidden="true"
                    >
                      <div
                        style={{ width: `${progress}%` }}
                        className="h-full bg-[var(--m3-primary)]"
                      />
                    </div>
                  )}
                </div>

                {/* Book Card Content */}
                <div
                  className={`flex flex-1 flex-col justify-between ${
                    isDenseMobile
                      ? 'p-1.5 sm:p-4'
                      : isTwoColMobile
                        ? 'p-2.5 sm:p-4'
                        : 'p-4'
                  }`}
                >
                  <div>
                    <button
                      type="button"
                      onClick={handleOpenOrRelink}
                      className="block w-full text-left rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)]"
                    >
                      <h2
                        className={`line-clamp-2 font-semibold text-[var(--m3-on-surface)] group-hover:text-[var(--m3-primary)] transition-colors ${
                          mobileBooksPerRow === 4
                            ? 'text-[10px] leading-tight sm:text-base sm:leading-snug'
                            : mobileBooksPerRow === 3
                              ? 'text-[11px] leading-tight sm:text-base sm:leading-snug'
                              : isTwoColMobile
                                ? 'text-xs leading-snug sm:text-base'
                                : 'text-base leading-snug'
                        }`}
                      >
                        {book.title}
                      </h2>

                      <p
                        className={`text-[var(--m3-on-surface-variant)] truncate ${
                          isDenseMobile
                            ? 'hidden sm:block sm:mt-1 sm:text-sm'
                            : isTwoColMobile
                              ? 'mt-0.5 text-[11px] sm:mt-1 sm:text-sm'
                              : 'mt-1 text-sm'
                        }`}
                      >
                        {book.author}
                      </p>
                    </button>

                    {/* Clean unboxed metadata with typographic separators (no pills) */}
                    <p
                      className={`flex flex-wrap items-center gap-1 text-[var(--m3-on-surface-variant)] tabular-nums ${
                        isDenseMobile
                          ? 'mt-1 text-[9px] sm:mt-2.5 sm:gap-1.5 sm:text-xs'
                          : isTwoColMobile
                            ? 'mt-1.5 text-[10px] sm:mt-2.5 sm:gap-1.5 sm:text-xs'
                            : 'mt-2.5 gap-1.5 text-xs'
                      }`}
                    >
                      <span className="font-semibold uppercase text-[var(--m3-primary)]">
                        {book.format}
                      </span>
                      <span
                        aria-hidden="true"
                        className={isDenseMobile ? 'hidden sm:inline' : ''}
                      >
                        ·
                      </span>
                      <span className={isDenseMobile ? 'hidden sm:inline' : ''}>
                        {book.totalPages} {book.totalPages === 1 ? 'page' : 'pages'}
                      </span>
                      {sizeLabel && (
                        <>
                          <span
                            aria-hidden="true"
                            className={
                              mobileBooksPerRow >= 2 ? 'hidden sm:inline' : ''
                            }
                          >
                            ·
                          </span>
                          <span
                            className={
                              mobileBooksPerRow >= 2 ? 'hidden sm:inline' : ''
                            }
                          >
                            {sizeLabel}
                          </span>
                        </>
                      )}
                      {isDenseMobile && (
                        <>
                          <span aria-hidden="true" className="sm:hidden">
                            ·
                          </span>
                          <span className="sm:hidden">{progress}%</span>
                          <button
                            type="button"
                            onClick={() => onRemoveBook(book.id)}
                            aria-label={`Remove ${book.title}`}
                            title={`Remove ${book.title}`}
                            className="sm:hidden ml-auto flex h-6 w-6 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </p>

                    <p
                      title={book.filePath}
                      className={`truncate font-book-mono text-[11px] text-[var(--m3-outline)] ${
                        mobileBooksPerRow >= 2
                          ? 'hidden sm:block sm:mt-1.5'
                          : 'mt-1.5'
                      }`}
                    >
                      {book.filePath}
                    </p>
                  </div>

                  {/* Progress Bar & Card Actions */}
                  <div
                    className={`${
                      isDenseMobile
                        ? 'hidden sm:block sm:mt-4 sm:space-y-3'
                        : isTwoColMobile
                          ? 'mt-2.5 space-y-2 sm:mt-4 sm:space-y-3'
                          : 'mt-4 space-y-3'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] sm:text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
                        <span>Progress</span>
                        <span>{progress}%</span>
                      </div>
                      <div
                        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--m3-surface-highest)]"
                        role="progressbar"
                        aria-valuenow={progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Reading progress for ${book.title}`}
                      >
                        <div
                          style={{ width: `${progress}%` }}
                          className="h-full rounded-full bg-[var(--m3-primary)] transition-all duration-200"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-0.5 sm:pt-1">
                      <button
                        type="button"
                        onClick={handleOpenOrRelink}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--m3-secondary-container)] font-semibold text-[var(--m3-on-secondary-container)] transition-colors hover:opacity-90 whitespace-nowrap ${
                          isTwoColMobile
                            ? 'min-h-[34px] px-2.5 text-[11px] sm:min-h-[40px] sm:px-4 sm:text-xs'
                            : 'min-h-[40px] px-4 text-xs'
                        }`}
                      >
                        <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {book.requiresRelink
                          ? 'Re-link'
                          : book.currentPage > 0
                            ? 'Continue'
                            : 'Read'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveBook(book.id)}
                        aria-label={`Remove ${book.title}`}
                        title={`Remove ${book.title}`}
                        className={`flex items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                          isTwoColMobile
                            ? 'min-h-[34px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px]'
                            : 'min-h-[40px] min-w-[40px]'
                        }`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Material 3 Snackbar for Undo Remove */}
      {undoBook && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-4 rounded-2xl bg-[var(--m3-on-surface)] px-5 py-3.5 text-sm text-[var(--m3-surface)] shadow-lg"
        >
          <span className="truncate">Removed &ldquo;{undoBook.title}&rdquo;</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onUndoRemove}
              className="min-h-[36px] rounded-full px-3 text-xs font-semibold text-[var(--m3-primary-container)] hover:underline"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={onDismissUndo}
              aria-label="Dismiss notification"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full opacity-75 hover:opacity-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
