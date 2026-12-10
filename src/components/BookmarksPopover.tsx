import { useEffect, useRef, useState } from 'react';
import { Bookmark as BookmarkIcon, Check, Pencil, Trash2, X } from 'lucide-react';
import type { Bookmark } from '../types/ebook';

interface BookmarksPopoverProps {
  bookmarks: Bookmark[];
  currentPage: number;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  onJumpToPage: (pageIndex: number) => void;
  onToggleCurrentPage: () => void;
  onUpdateLabel: (bookmarkId: string, label: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onClose: () => void;
}

export function BookmarksPopover({
  bookmarks,
  currentPage,
  popoverRef,
  onJumpToPage,
  onToggleCurrentPage,
  onUpdateLabel,
  onDeleteBookmark,
  onClose,
}: BookmarksPopoverProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!editingId) return;
    const target = inputRefs.current[editingId];
    if (target) {
      target.focus();
      target.select();
    }
  }, [editingId]);

  const startEditing = (bm: Bookmark) => {
    setEditingId(bm.id);
    setDraftLabel(bm.label);
  };

  const commitEditing = (bookmarkId: string) => {
    onUpdateLabel(bookmarkId, draftLabel);
    setEditingId(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraftLabel('');
  };

  const isCurrentBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Bookmarks"
      data-testid="reader-bookmarks-popover"
      className="fixed top-[60px] left-3 right-3 sm:left-auto sm:right-6 sm:w-[368px] z-40 rounded-3xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] p-4 shadow-2xl space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BookmarkIcon
            className="h-4 w-4 shrink-0 text-[var(--m3-primary)]"
            aria-hidden="true"
          />
          <span className="text-xs font-semibold tracking-wide text-[var(--m3-on-surface)]">
            Bookmarks
          </span>
          <span className="text-[11px] text-[var(--m3-on-surface-variant)] tabular-nums">
            ({bookmarks.length})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close bookmarks"
          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {bookmarks.length === 0 ? (
        <div className="space-y-3 rounded-2xl bg-[var(--m3-surface-low)] px-3.5 py-4 text-center">
          <p className="text-xs text-[var(--m3-on-surface-variant)]">
            No bookmarks yet. Tap the bookmark icon to save any page.
          </p>
          <button
            type="button"
            onClick={onToggleCurrentPage}
            className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-3.5 text-xs font-semibold text-[var(--m3-on-primary)] hover:opacity-95"
          >
            <BookmarkIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Bookmark page {currentPage + 1}
          </button>
        </div>
      ) : (
        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
          {bookmarks.map((bm) => {
            const isEditing = editingId === bm.id;
            const isCurrent = bm.pageNumber === currentPage;
            return (
              <div
                key={bm.id}
                data-testid={`bookmark-row-${bm.pageNumber + 1}`}
                className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition-colors ${
                  isCurrent
                    ? 'border-[var(--m3-primary)]/60 bg-[var(--m3-secondary-container)]/40'
                    : 'border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-low)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onJumpToPage(bm.pageNumber);
                    onClose();
                  }}
                  aria-label={`Go to bookmarked page ${bm.pageNumber + 1}`}
                  className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold tabular-nums transition-colors ${
                    isCurrent
                      ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                      : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-secondary-container)] hover:text-[var(--m3-on-secondary-container)]'
                  }`}
                >
                  P. {bm.pageNumber + 1}
                </button>

                <input
                  ref={(el) => {
                    inputRefs.current[bm.id] = el;
                  }}
                  type="text"
                  value={isEditing ? draftLabel : bm.label}
                  readOnly={!isEditing}
                  maxLength={120}
                  placeholder="Add note…"
                  aria-label={`Bookmark label for page ${bm.pageNumber + 1}`}
                  onClick={() => {
                    if (!isEditing) startEditing(bm);
                  }}
                  onChange={(e) => {
                    if (isEditing) setDraftLabel(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && isEditing) {
                      e.preventDefault();
                      commitEditing(bm.id);
                    } else if (e.key === 'Escape' && isEditing) {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelEditing();
                    }
                  }}
                  className={`min-w-0 flex-1 h-7 rounded-lg border px-2 text-xs text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)]/65 transition-colors focus:outline-none ${
                    isEditing
                      ? 'border-[var(--m3-primary)] bg-[var(--m3-surface)] ring-1 ring-[var(--m3-primary)]'
                      : 'border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface)]/80 cursor-text hover:border-[var(--m3-outline-variant)]'
                  }`}
                />

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) {
                        commitEditing(bm.id);
                      } else {
                        startEditing(bm);
                      }
                    }}
                    aria-label={
                      isEditing
                        ? `Save bookmark on page ${bm.pageNumber + 1}`
                        : `Edit bookmark on page ${bm.pageNumber + 1}`
                    }
                    title={isEditing ? 'Save note' : 'Edit note'}
                    className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                      isEditing
                        ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                        : 'text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)]'
                    }`}
                  >
                    {isEditing ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) setEditingId(null);
                      onDeleteBookmark(bm.id);
                    }}
                    aria-label={`Delete bookmark on page ${bm.pageNumber + 1}`}
                    title="Delete bookmark"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {bookmarks.length > 0 && !isCurrentBookmarked && (
        <button
          type="button"
          onClick={onToggleCurrentPage}
          className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] px-3 text-xs font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)] transition-colors"
        >
          <BookmarkIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Bookmark current page ({currentPage + 1})
        </button>
      )}
    </div>
  );
}
