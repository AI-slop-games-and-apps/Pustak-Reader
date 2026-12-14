import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  FileText,
  Highlighter,
  List,
  Lock,
  Minus,
  Moon,
  Plus,
  Search,
  Square,
  StickyNote,
  Sun,
  SunMedium,
  Trash2,
  Unlock,
  Volume2,
  X,
  ZoomIn,
} from 'lucide-react';
import { BookmarksPopover } from './BookmarksPopover';
import { DirectPdfViewport } from './DirectPdfViewport';
import {
  HighlightSelectionOverlay,
  type SelectionHandleGeometry,
} from './HighlightSelectionOverlay';
import { TtsPlayerBar } from './TtsPlayerBar';
import { TtsSetupModal } from './TtsSetupModal';
import {
  startOfflineTtsSession,
  type OfflineTtsSession,
} from '../lib/offlineTtsEngine';
import {
  applyBottomBarTtsIconClick,
  applyStopTtsAction,
  extractReadableSpreadText,
  INITIAL_TTS_UI_STATE,
  isTtsAudioActive,
  nextTtsSpeedPreset,
  resolveAutoAdvanceTarget,
  type TtsUiState,
} from '../lib/ttsController';
import { searchBookPages } from '../lib/bookSearch';
import {
  buildParagraphHighlightSegments,
  resizeSelectionByHandle,
  resolveHighlightRange,
  tokenizeParagraph,
} from '../lib/highlightSelection';
import {
  downloadAllNotesAsSeparateFilesZip,
  downloadSeparateNoteFile,
} from '../lib/fileExports';
import {
  clampPdfPanRatio,
  clampPdfZoom,
  resolvePageChangePdfViewport,
} from '../lib/pdfViewport';
import {
  computeSwipeSettleDurationMs,
  resolveDoubleSpreadCurl,
  resolvePageTransition,
} from '../lib/pageTransitions';
import {
  computeVisiblePageIndices,
  detectSpreadMode,
  stepPageIndex,
} from '../lib/readerRules';
import {
  classifyGestureAxis,
  computePageTurnVisuals,
  computeSwipeProgress,
  shouldCommitSwipe,
  type GestureAxis,
  type SwipeDirection,
} from '../lib/swipePhysics';
import type {
  Bookmark,
  BookPage,
  BookRecord,
  Highlight,
  HighlightColor,
  NoteFile,
  PageAnimationStyle,
  PaperTheme,
  ReaderSettings,
  ReadingFont,
} from '../types/ebook';

interface BookReaderViewProps {
  book: BookRecord;
  pages: BookPage[];
  allBooks: BookRecord[];
  settings: ReaderSettings;
  effectiveDarkMode: boolean;
  highlights: Highlight[];
  bookmarks: Bookmark[];
  notes: NoteFile[];
  onBackToLibrary: () => void;
  onPageChange: (nextPage: number) => void;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  onAddHighlight: (
    pageNumber: number,
    paragraphIndex: number,
    excerpt: string,
    color: HighlightColor,
    startOffset?: number,
    endOffset?: number
  ) => string;
  onUpdateHighlight: (
    highlightId: string,
    patch: Partial<Pick<Highlight, 'startOffset' | 'endOffset' | 'excerpt' | 'color'>>
  ) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onToggleBookmark: (pageNumber: number) => void;
  onUpdateBookmarkLabel: (bookmarkId: string, label: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onCreateNote: (pageNumber: number, content: string, quote?: string) => void;
  onDeleteNote: (noteId: string) => void;
}

const PAPER_STYLES: Record<
  PaperTheme,
  { bg: string; fg: string; muted: string; border: string; gutter: string }
> = {
  alabaster: {
    bg: '#fcfaf6',
    fg: '#1e1c1a',
    muted: '#6b655d',
    border: '#e5dfd5',
    gutter: 'rgba(28, 25, 23, 0.08)',
  },
  sepia: {
    bg: '#f5ecd9',
    fg: '#33291e',
    muted: '#73614d',
    border: '#dfd0b6',
    gutter: 'rgba(51, 41, 30, 0.10)',
  },
  'sage-paper': {
    bg: '#eef3ee',
    fg: '#1c261f',
    muted: '#536257',
    border: '#d3dfd4',
    gutter: 'rgba(28, 38, 31, 0.09)',
  },
  'night-slate': {
    bg: '#191e23',
    fg: '#dce3ea',
    muted: '#94a0ad',
    border: '#2d353e',
    gutter: 'rgba(0, 0, 0, 0.42)',
  },
  'oled-black': {
    bg: '#090a0b',
    fg: '#d4d8dc',
    muted: '#878e96',
    border: '#22262b',
    gutter: 'rgba(255, 255, 255, 0.08)',
  },
};

const FONT_CLASS_MAP: Record<ReadingFont, string> = {
  lora: 'font-book-lora',
  source: 'font-book-source',
  sans: 'font-book-sans',
  atkinson: 'font-book-atkinson',
  mono: 'font-book-mono',
};

const HIGHLIGHT_SWATCHES: Array<{
  id: HighlightColor;
  label: string;
  bgClass: string;
  dotColor: string;
}> = [
  {
    id: 'amber',
    label: 'Amber',
    bgClass: 'bg-amber-300/45 dark:bg-amber-400/28',
    dotColor: '#f59e0b',
  },
  {
    id: 'mint',
    label: 'Mint',
    bgClass: 'bg-emerald-300/40 dark:bg-emerald-400/25',
    dotColor: '#10b981',
  },
  {
    id: 'sky',
    label: 'Sky',
    bgClass: 'bg-sky-300/40 dark:bg-sky-400/25',
    dotColor: '#0ea5e9',
  },
  {
    id: 'rose',
    label: 'Rose',
    bgClass: 'bg-rose-300/40 dark:bg-rose-400/25',
    dotColor: '#f43f5e',
  },
];

export function BookReaderView({
  book,
  pages,
  allBooks,
  settings,
  effectiveDarkMode,
  highlights,
  bookmarks,
  notes,
  onBackToLibrary,
  onPageChange,
  onUpdateSettings,
  onToggleDarkMode,
  onAddHighlight,
  onUpdateHighlight,
  onRemoveHighlight,
  onToggleBookmark,
  onUpdateBookmarkLabel,
  onDeleteBookmark,
  onCreateNote,
  onDeleteNote,
}: BookReaderViewProps) {
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [pageTransition, setPageTransition] = useState<{
    fromIndices: number[];
    direction: 'next' | 'prev';
    style: PageAnimationStyle;
    tick: number;
    lockedHeight: number | null;
  } | null>(null);
  const transitionTickRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const [highlightMode, setHighlightMode] = useState(false);
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('amber');
  const [showHighlightColorPopover, setShowHighlightColorPopover] = useState(false);
  const [activeTextSelection, setActiveTextSelection] = useState<{
    pageIndex: number;
    paragraphIndex: number;
    paragraphText: string;
    start: number;
    end: number;
    color: HighlightColor;
    highlightId: string;
    isNew: boolean;
    previousSnapshot?: {
      startOffset?: number;
      endOffset?: number;
      excerpt: string;
      color: HighlightColor;
    };
    handlesVisible: boolean;
  } | null>(null);
  const [selectionGeometry, setSelectionGeometry] =
    useState<SelectionHandleGeometry | null>(null);
  const [showToc, setShowToc] = useState(false);
  const [showNotesDrawer, setShowNotesDrawer] = useState(false);
  const [showBrightnessPopover, setShowBrightnessPopover] = useState(false);
  const [showZoomPopover, setShowZoomPopover] = useState(false);
  const [showSearchMenu, setShowSearchMenu] = useState(false);
  const [showBookmarksPopover, setShowBookmarksPopover] = useState(false);
  const [ttsState, setTtsState] = useState<TtsUiState>(INITIAL_TTS_UI_STATE);
  const ttsSessionRef = useRef<OfflineTtsSession | null>(null);
  const ttsAutoAdvancePendingRef = useRef(false);
  const ttsActivePageRef = useRef<number | null>(null);
  const ttsStateRef = useRef<TtsUiState>(ttsState);
  ttsStateRef.current = ttsState;
  const [searchInput, setSearchInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [pdfPan, setPdfPan] = useState<{ x: number; y: number }>(() =>
    settings.pdfPositionLocked
      ? { x: settings.pdfPanX ?? 0, y: settings.pdfPanY ?? 0 }
      : { x: 0, y: 0 }
  );
  const [draftNoteText, setDraftNoteText] = useState('');
  const [draftQuote, setDraftQuote] = useState('');
  const [noteFormError, setNoteFormError] = useState<string | null>(null);
  const [notePageTarget, setNotePageTarget] = useState(book.currentPage);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const searchMenuInputRef = useRef<HTMLInputElement | null>(null);
  const searchMenuRef = useRef<HTMLDivElement | null>(null);
  const searchHeaderRef = useRef<HTMLDivElement | null>(null);
  const bookmarksPopoverRef = useRef<HTMLDivElement | null>(null);
  const bookmarkButtonRef = useRef<HTMLButtonElement | null>(null);
  const highlightColorPopoverRef = useRef<HTMLDivElement | null>(null);
  const highlightButtonRef = useRef<HTMLButtonElement | null>(null);
  const selectionMenuRef = useRef<HTMLDivElement | null>(null);
  const wordLongPressTimerRef = useRef<number | null>(null);
  const wordLongPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const wordLongPressEngagedRef = useRef(false);
  const activeHandleDragRef = useRef<'start' | 'end' | null>(null);
  const activeTextSelectionRef = useRef(activeTextSelection);
  activeTextSelectionRef.current = activeTextSelection;
  const bookmarkLongPressTimerRef = useRef<number | null>(null);
  const bookmarkLongPressedRef = useRef(false);
  const navLongPressTimerRef = useRef<number | null>(null);
  const navLongPressedRef = useRef(false);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const pendingSwipeCommitRef = useRef<number | null>(null);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  // Interactive page-swipe state (for phone/touch physical page turn feel)
  const gestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    axis: GestureAxis;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    axis: 'pending',
  });

  const [swipeState, setSwipeState] = useState<{
    phase: 'idle' | 'dragging' | 'settling';
    direction: SwipeDirection;
    progress: number;
    targetPageIndex: number | null;
    atBoundary: boolean;
    settleDurationMs: number;
  }>({
    phase: 'idle',
    direction: null,
    progress: 0,
    targetPageIndex: null,
    atBoundary: false,
    settleDurationMs: 260,
  });

  const clearPageTransition = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    setPageTransition(null);
  }, []);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        if (pendingSwipeCommitRef.current !== null) {
          const pendingPage = pendingSwipeCommitRef.current;
          pendingSwipeCommitRef.current = null;
          onPageChangeRef.current(pendingPage);
        }
      }
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!settings.pageAnimationEnabled) {
      clearPageTransition();
    }
  }, [settings.pageAnimationEnabled, clearPageTransition]);

  // Track window dimensions for automatic 2-page vs 1-page spread
  useEffect(() => {
    const handleResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const spreadMode = useMemo(
    () =>
      detectSpreadMode(
        viewport.width,
        viewport.height,
        settings.autoTwoPageByWindowShape,
        settings.manualSpreadMode
      ),
    [
      viewport.width,
      viewport.height,
      settings.autoTwoPageByWindowShape,
      settings.manualSpreadMode,
    ]
  );

  const visibleIndices = useMemo(
    () => computeVisiblePageIndices(book.currentPage, pages.length, spreadMode),
    [book.currentPage, pages.length, spreadMode]
  );

  useEffect(() => {
    setNotePageTarget(visibleIndices[0] ?? book.currentPage);
  }, [book.currentPage, visibleIndices]);

  // Apply locked PDF position across ALL pages when turning pages, or reset temporary pan if unlocked
  const prevPageRef = useRef(book.currentPage);
  useEffect(() => {
    if (prevPageRef.current === book.currentPage) return;
    prevPageRef.current = book.currentPage;
    const resolved = resolvePageChangePdfViewport({
      zoom: settings.readerZoom ?? 1,
      panX: settings.pdfPositionLocked ? (settings.pdfPanX ?? 0) : 0,
      panY: settings.pdfPositionLocked ? (settings.pdfPanY ?? 0) : 0,
      locked: Boolean(settings.pdfPositionLocked),
    });
    setPdfPan({ x: resolved.panX, y: resolved.panY });
  }, [book.currentPage, settings.pdfPositionLocked, settings.pdfPanX, settings.pdfPanY, settings.readerZoom]);

  const triggerPageChange = useCallback(
    (targetPage: number, direction: 'next' | 'prev') => {
      if (targetPage === book.currentPage) return;
      if (settings.pageAnimationEnabled) {
        const style = settings.pageAnimationStyle;
        const desc = resolvePageTransition(style, direction, spreadMode);
        transitionTickRef.current += 1;
        const tick = transitionTickRef.current;
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
        }
        const currentHeight =
          stageContainerRef.current?.getBoundingClientRect().height ?? 0;
        setPageTransition({
          fromIndices: [...visibleIndices],
          direction,
          style,
          tick,
          lockedHeight: currentHeight > 0 ? Math.round(currentHeight) : null,
        });
        transitionTimerRef.current = window.setTimeout(() => {
          transitionTimerRef.current = null;
          setPageTransition((curr) => (curr && curr.tick === tick ? null : curr));
        }, desc.durationMs + 40);
      } else {
        clearPageTransition();
      }
      onPageChange(targetPage);
    },
    [
      book.currentPage,
      clearPageTransition,
      onPageChange,
      settings.pageAnimationEnabled,
      settings.pageAnimationStyle,
      spreadMode,
      visibleIndices,
    ]
  );

  const navigatePage = useCallback(
    (direction: 'next' | 'prev') => {
      const target = stepPageIndex(
        book.currentPage,
        pages.length,
        spreadMode,
        direction
      );
      if (target !== book.currentPage) {
        triggerPageChange(target, direction);
      }
    },
    [book.currentPage, pages.length, spreadMode, triggerPageChange]
  );

  const stopTtsSession = useCallback(() => {
    ttsAutoAdvancePendingRef.current = false;
    ttsActivePageRef.current = null;
    if (ttsSessionRef.current) {
      ttsSessionRef.current.stop();
      ttsSessionRef.current = null;
    }
  }, []);

  const startTtsForIndices = useCallback(
    (
      pageIndices: number[],
      anchorPage: number,
      overrideSettings?: Partial<ReaderSettings>,
      preserveHiddenBar = false
    ) => {
      stopTtsSession();

      const engine = overrideSettings?.ttsEngine ?? settings.ttsEngine;
      const voiceId = overrideSettings?.ttsVoiceId ?? settings.ttsVoiceId;
      const rate = overrideSettings?.ttsRate ?? settings.ttsRate;
      const autoAdvance = overrideSettings?.ttsAutoAdvance ?? settings.ttsAutoAdvance;

      setTtsState((prev) => ({
        ...prev,
        setupOpen: false,
        barVisible: preserveHiddenBar ? prev.barVisible : true,
        phase: 'extracting',
        progress: 0.05,
        statusText: book.format === 'pdf' ? 'Detecting PDF text…' : 'Generating audio…',
        warningMessage: null,
      }));

      const extracted = extractReadableSpreadText(pages, pageIndices, book.format);
      if (extracted.isImageOnlyPdf || extracted.chunks.length === 0) {
        setTtsState((prev) => ({
          ...prev,
          setupOpen: false,
          barVisible: true,
          phase: 'warning',
          progress: 0,
          statusText:
            book.format === 'pdf'
              ? 'No selectable text on this PDF page'
              : 'No readable text on this page',
          warningMessage:
            book.format === 'pdf'
              ? 'This PDF page appears to be an image-only scan with no selectable text.'
              : 'This page does not contain readable text.',
        }));
        return;
      }

      ttsActivePageRef.current = anchorPage;
      const pageDesc =
        pageIndices.length === 2
          ? `Pages ${pageIndices[0] + 1}–${pageIndices[1] + 1} of ${pages.length}`
          : `Page ${(pageIndices[0] ?? anchorPage) + 1} of ${pages.length}`;

      setTtsState((prev) => ({
        ...prev,
        setupOpen: false,
        barVisible: preserveHiddenBar ? prev.barVisible : true,
        phase: 'generating',
        progress: 0.08,
        statusText: 'Generating audio…',
        warningMessage: null,
      }));

      ttsSessionRef.current = startOfflineTtsSession({
        chunks: extracted.chunks,
        engine,
        voiceId,
        rate,
        onGeneratingProgress: (ratio) => {
          setTtsState((prev) =>
            prev.phase === 'generating'
              ? {
                  ...prev,
                  progress: ratio,
                  statusText: 'Generating audio…',
                }
              : prev
          );
        },
        onPlaybackStart: () => {
          setTtsState((prev) => ({
            ...prev,
            phase: 'playing',
            progress: 0,
            statusText: `Reading ${pageDesc}`,
            warningMessage: null,
          }));
        },
        onPlaybackProgress: (ratio) => {
          setTtsState((prev) =>
            prev.phase === 'playing'
              ? {
                  ...prev,
                  progress: ratio,
                  statusText: `Reading ${pageDesc}`,
                }
              : prev
          );
        },
        onComplete: () => {
          ttsSessionRef.current = null;
          const nextPage = resolveAutoAdvanceTarget(
            anchorPage,
            pages.length,
            spreadMode,
            autoAdvance
          );
          if (nextPage !== null) {
            ttsAutoAdvancePendingRef.current = true;
            triggerPageChange(nextPage, 'next');
          } else {
            ttsActivePageRef.current = null;
            setTtsState({
              ...INITIAL_TTS_UI_STATE,
            });
          }
        },
        onError: (message) => {
          ttsSessionRef.current = null;
          ttsActivePageRef.current = null;
          setTtsState((prev) => ({
            ...prev,
            barVisible: true,
            phase: 'error',
            progress: 0,
            statusText: 'Offline TTS unavailable',
            warningMessage: message,
          }));
        },
      });
    },
    [
      book.format,
      pages,
      settings.ttsAutoAdvance,
      settings.ttsEngine,
      settings.ttsRate,
      settings.ttsVoiceId,
      spreadMode,
      stopTtsSession,
      triggerPageChange,
    ]
  );

  // Stop offline TTS cleanly when switching books or leaving the reader
  useEffect(() => {
    return () => {
      stopTtsSession();
    };
  }, [book.id, stopTtsSession]);

  // Apply live speed updates to the active TTS session
  useEffect(() => {
    ttsSessionRef.current?.updateRate(settings.ttsRate);
  }, [settings.ttsRate]);

  // Continue reading seamlessly on page change (continuous auto-advance or manual page turn while playing)
  useEffect(() => {
    if (ttsAutoAdvancePendingRef.current) {
      ttsAutoAdvancePendingRef.current = false;
      startTtsForIndices(visibleIndices, book.currentPage, undefined, true);
      return;
    }
    if (
      isTtsAudioActive(ttsStateRef.current.phase) &&
      ttsActivePageRef.current !== null &&
      ttsActivePageRef.current !== book.currentPage
    ) {
      startTtsForIndices(visibleIndices, book.currentPage, undefined, true);
    }
  }, [book.currentPage, startTtsForIndices, visibleIndices]);

  const handleBottomBarTtsClick = () => {
    setShowBrightnessPopover(false);
    setShowZoomPopover(false);
    setShowHighlightColorPopover(false);
    setShowSearchMenu(false);
    setShowBookmarksPopover(false);

    const { nextState, shouldAutoStart } = applyBottomBarTtsIconClick(
      ttsState,
      settings.ttsConfigured
    );
    setTtsState(nextState);
    if (shouldAutoStart) {
      startTtsForIndices(visibleIndices, book.currentPage);
    }
  };

  const handleTtsStartOrStop = () => {
    if (isTtsAudioActive(ttsState.phase)) {
      stopTtsSession();
      setTtsState((prev) => applyStopTtsAction(prev));
      return;
    }
    startTtsForIndices(visibleIndices, book.currentPage);
  };

  const handleTtsSetupComplete = (patch: Partial<ReaderSettings>) => {
    onUpdateSettings(patch);
    startTtsForIndices(visibleIndices, book.currentPage, patch);
  };

  const handleTtsCycleSpeed = () => {
    const nextRate = nextTtsSpeedPreset(settings.ttsRate);
    onUpdateSettings({ ttsRate: nextRate });
  };

  const handleTtsSkipNextPage = () => {
    const nextTarget = resolveAutoAdvanceTarget(
      book.currentPage,
      pages.length,
      spreadMode,
      true
    );
    if (nextTarget !== null) {
      ttsAutoAdvancePendingRef.current = true;
      triggerPageChange(nextTarget, 'next');
    }
  };

  // Keyboard navigation (Left/Right arrows, PageUp/PageDown, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowToc(false);
        setShowNotesDrawer(false);
        setShowBrightnessPopover(false);
        setShowZoomPopover(false);
        setShowSearchMenu(false);
        setShowBookmarksPopover(false);
        setShowHighlightColorPopover(false);
        setActiveTextSelection(null);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        navigatePage('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        navigatePage('prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigatePage]);

  // Close search submenu when clicking outside of it and the header search control
  useEffect(() => {
    if (!showSearchMenu) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (searchMenuRef.current?.contains(target)) return;
      if (searchHeaderRef.current?.contains(target)) return;
      setShowSearchMenu(false);
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [showSearchMenu]);

  // Close bookmarks popover when clicking outside of it and the header bookmark button
  useEffect(() => {
    if (!showBookmarksPopover) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (bookmarksPopoverRef.current?.contains(target)) return;
      if (bookmarkButtonRef.current?.contains(target)) return;
      setShowBookmarksPopover(false);
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [showBookmarksPopover]);

  // Close highlight color picker when clicking outside of it and the Highlight button
  useEffect(() => {
    if (!showHighlightColorPopover) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (highlightColorPopoverRef.current?.contains(target)) return;
      if (highlightButtonRef.current?.contains(target)) return;
      setShowHighlightColorPopover(false);
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [showHighlightColorPopover]);

  // Dismiss selection handles when clicking outside handles and menu (keeps the highlight)
  useEffect(() => {
    if (!activeTextSelection?.handlesVisible) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (selectionMenuRef.current?.contains(target)) return;
      if (target.closest('[data-testid="selection-handle-start"], [data-testid="selection-handle-end"]')) {
        return;
      }
      if (target.closest('[data-hl-token="1"]')) return;
      setActiveTextSelection(null);
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    return () => document.removeEventListener('pointerdown', onPointerDownOutside);
  }, [activeTextSelection?.handlesVisible]);

  // Dismiss selection handles on page change
  useEffect(() => {
    setActiveTextSelection(null);
  }, [book.currentPage, book.id]);

  // Clear pending long-press timers on unmount
  useEffect(() => {
    return () => {
      if (navLongPressTimerRef.current !== null) {
        window.clearTimeout(navLongPressTimerRef.current);
      }
      if (bookmarkLongPressTimerRef.current !== null) {
        window.clearTimeout(bookmarkLongPressTimerRef.current);
      }
      if (wordLongPressTimerRef.current !== null) {
        window.clearTimeout(wordLongPressTimerRef.current);
      }
    };
  }, []);

  const searchResults = useMemo(
    () => searchBookPages(pages, submittedQuery),
    [pages, submittedQuery]
  );

  const isCurrentPageBookmarked = useMemo(
    () => bookmarks.some((b) => b.pageNumber === book.currentPage),
    [bookmarks, book.currentPage]
  );

  const openSearchMenu = useCallback((focusInput = true) => {
    setShowToc(false);
    setShowNotesDrawer(false);
    setShowBrightnessPopover(false);
    setShowZoomPopover(false);
    setShowBookmarksPopover(false);
    setShowSearchMenu(true);
    if (focusInput) {
      window.setTimeout(() => {
        searchMenuInputRef.current?.focus();
      }, 40);
    }
  }, []);

  const openBookmarksPopover = useCallback(() => {
    setShowToc(false);
    setShowNotesDrawer(false);
    setShowBrightnessPopover(false);
    setShowZoomPopover(false);
    setShowSearchMenu(false);
    setShowBookmarksPopover(true);
  }, []);

  const startBookmarkLongPress = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    bookmarkLongPressedRef.current = false;
    if (bookmarkLongPressTimerRef.current !== null) {
      window.clearTimeout(bookmarkLongPressTimerRef.current);
    }
    bookmarkLongPressTimerRef.current = window.setTimeout(() => {
      bookmarkLongPressTimerRef.current = null;
      bookmarkLongPressedRef.current = true;
      openBookmarksPopover();
    }, 420);
  };

  const cancelBookmarkLongPress = () => {
    if (bookmarkLongPressTimerRef.current !== null) {
      window.clearTimeout(bookmarkLongPressTimerRef.current);
      bookmarkLongPressTimerRef.current = null;
    }
  };

  const handleBookmarkButtonClick = () => {
    if (bookmarkLongPressedRef.current) {
      bookmarkLongPressedRef.current = false;
      return;
    }
    onToggleBookmark(book.currentPage);
  };

  const jumpToSearchMatch = useCallback(
    (matchIdx: number, matchesList = searchResults.matches) => {
      if (matchesList.length === 0) return;
      const wrapped =
        ((matchIdx % matchesList.length) + matchesList.length) % matchesList.length;
      setActiveMatchIdx(wrapped);
      const targetPage = matchesList[wrapped].pageIndex;
      if (targetPage !== book.currentPage) {
        triggerPageChange(targetPage, targetPage >= book.currentPage ? 'next' : 'prev');
      }
    },
    [book.currentPage, searchResults.matches, triggerPageChange]
  );

  const runWordSearch = useCallback(
    (rawValue: string) => {
      const trimmed = rawValue.trim();
      setSearchInput(rawValue);
      setShowSearchMenu(true);
      if (!trimmed) {
        setSubmittedQuery('');
        setActiveMatchIdx(0);
        return;
      }

      const nextRes = searchBookPages(pages, trimmed);
      const isSameQuery = trimmed.toLowerCase() === submittedQuery.toLowerCase();
      setSubmittedQuery(trimmed);

      if (nextRes.matches.length > 0) {
        const nextIdx = isSameQuery
          ? (activeMatchIdx + 1) % nextRes.matches.length
          : 0;
        jumpToSearchMatch(nextIdx, nextRes.matches);
      } else {
        setActiveMatchIdx(0);
      }
    },
    [activeMatchIdx, jumpToSearchMatch, pages, submittedQuery]
  );

  const startNavLongPress = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    navLongPressedRef.current = false;
    if (navLongPressTimerRef.current !== null) {
      window.clearTimeout(navLongPressTimerRef.current);
    }
    navLongPressTimerRef.current = window.setTimeout(() => {
      navLongPressTimerRef.current = null;
      navLongPressedRef.current = true;
      openSearchMenu(true);
    }, 420);
  };

  const cancelNavLongPress = () => {
    if (navLongPressTimerRef.current !== null) {
      window.clearTimeout(navLongPressTimerRef.current);
      navLongPressTimerRef.current = null;
    }
  };

  const handleNavButtonClick = (direction: 'prev' | 'next') => {
    cancelNavLongPress();
    if (navLongPressedRef.current) {
      navLongPressedRef.current = false;
      return;
    }
    if (direction === 'prev' && canGoPrev) {
      navigatePage('prev');
    } else if (direction === 'next' && canGoNext) {
      navigatePage('next');
    }
  };

  const paper = PAPER_STYLES[settings.paperTheme] ?? PAPER_STYLES.alabaster;
  const fontClass = FONT_CLASS_MAP[settings.fontFamily] ?? 'font-book-lora';
  const marginClass =
    settings.pageMargins === 'compact'
      ? 'px-5 py-6 sm:px-7 sm:py-7'
      : settings.pageMargins === 'wide'
        ? 'px-8 py-9 sm:px-14 sm:py-11'
        : 'px-6 py-7 sm:px-10 sm:py-9';

  const canGoPrev = visibleIndices[0] > 0;
  const canGoNext =
    visibleIndices[visibleIndices.length - 1] < Math.max(0, pages.length - 1);

  const pageLabel =
    visibleIndices.length === 2
      ? `Pages ${visibleIndices[0] + 1}–${visibleIndices[1] + 1} of ${pages.length}`
      : `Page ${(visibleIndices[0] ?? 0) + 1} of ${pages.length}`;

  const currentChapterTitle =
    pages[visibleIndices[0] ?? 0]?.chapterTitle ?? book.title;

  const zoomFactor = clampPdfZoom(settings.readerZoom ?? 1);
  const zoomPercent = Math.round(zoomFactor * 100);
  const pdfPositionLocked = Boolean(settings.pdfPositionLocked);
  const currentFirstPage = pages[visibleIndices[0] ?? 0];
  const isShowingDirectPdf = Boolean(
    settings.directPdfRendering && currentFirstPage?.pdfImageDataUrl
  );
  const hasCustomZoomOrPan =
    Math.abs(zoomFactor - 1) > 0.01 ||
    Math.abs(pdfPan.x) > 0.005 ||
    Math.abs(pdfPan.y) > 0.005 ||
    pdfPositionLocked;

  const updatePdfViewport = useCallback(
    (nextZoom: number, nextPanX: number, nextPanY: number) => {
      const safeZoom = clampPdfZoom(nextZoom);
      const clampedPan = clampPdfPanRatio(nextPanX, nextPanY, safeZoom);
      setPdfPan({ x: clampedPan.panX, y: clampedPan.panY });
      const patch: Partial<ReaderSettings> = { readerZoom: safeZoom };
      if (pdfPositionLocked) {
        patch.pdfPanX = clampedPan.panX;
        patch.pdfPanY = clampedPan.panY;
      }
      onUpdateSettings(patch);
    },
    [onUpdateSettings, pdfPositionLocked]
  );

  const adjustZoom = (nextZoom: number) => {
    updatePdfViewport(nextZoom, pdfPan.x, pdfPan.y);
  };

  const togglePdfPositionLock = () => {
    if (pdfPositionLocked) {
      onUpdateSettings({ pdfPositionLocked: false });
    } else {
      const clamped = clampPdfPanRatio(pdfPan.x, pdfPan.y, zoomFactor);
      setPdfPan({ x: clamped.panX, y: clamped.panY });
      onUpdateSettings({
        readerZoom: zoomFactor,
        pdfPanX: clamped.panX,
        pdfPanY: clamped.panY,
        pdfPositionLocked: true,
      });
    }
  };

  const resetZoomAndPosition = () => {
    setPdfPan({ x: 0, y: 0 });
    onUpdateSettings({
      readerZoom: 1,
      pdfPanX: 0,
      pdfPanY: 0,
      pdfPositionLocked: false,
    });
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!settings.swipePageTurnEnabled) return;
    // In Direct PDF mode: unlocked = drag to position page; locked = swipe to turn pages with saved framing!
    if (isShowingDirectPdf && !pdfPositionLocked) return;
    if (
      showToc ||
      showNotesDrawer ||
      showBrightnessPopover ||
      showZoomPopover ||
      showSearchMenu ||
      showBookmarksPopover ||
      showHighlightColorPopover ||
      highlightMode ||
      activeTextSelection
    ) {
      return;
    }
    if (swipeState.phase === 'settling') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, textarea, select')) return;

    const now = performance.now();
    gestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      velocity: 0,
      axis: 'pending',
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.axis === 'pending') {
      const nextAxis = classifyGestureAxis(dx, dy, 12);
      if (nextAxis === 'vertical') {
        g.active = false;
        return;
      }
      if (nextAxis === 'pending') return;
      g.axis = 'horizontal';
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
    }

    const now = performance.now();
    const dt = Math.max(now - g.lastTime, 1);
    g.velocity = (e.clientX - g.lastX) / dt;
    g.lastX = e.clientX;
    g.lastTime = now;

    const width = stageContainerRef.current?.clientWidth || viewport.width;
    const { direction, progress, atBoundary } = computeSwipeProgress(
      dx,
      width,
      canGoNext,
      canGoPrev
    );

    const currentIndex = visibleIndices[0] ?? 0;
    const step = spreadMode === 'double' ? 2 : 1;
    const targetPageIndex =
      direction === 'next' && canGoNext
        ? Math.min(pages.length - 1, currentIndex + step)
        : direction === 'prev' && canGoPrev
          ? Math.max(0, currentIndex - step)
          : null;

    setSwipeState({
      phase: 'dragging',
      direction,
      progress,
      targetPageIndex,
      atBoundary,
      settleDurationMs: 260,
    });
  };

  const finishSwipeGesture = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    g.active = false;
    g.pointerId = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (g.axis !== 'horizontal' || swipeState.phase !== 'dragging') {
      return;
    }

    const willCommit =
      !cancelled &&
      shouldCommitSwipe(
        swipeState.progress,
        g.velocity,
        swipeState.direction,
        canGoNext,
        canGoPrev
      );

    if (spreadMode === 'double') {
      setSwipeState({
        phase: 'idle',
        direction: null,
        progress: 0,
        targetPageIndex: null,
        atBoundary: false,
        settleDurationMs: 260,
      });
      if (willCommit && swipeState.direction) {
        navigatePage(swipeState.direction);
      }
      return;
    }

    const targetPage = swipeState.targetPageIndex;
    if (!settings.pageAnimationEnabled) {
      if (willCommit && targetPage !== null) {
        clearPageTransition();
        onPageChange(targetPage);
      }
      setSwipeState({
        phase: 'idle',
        direction: null,
        progress: 0,
        targetPageIndex: null,
        atBoundary: false,
        settleDurationMs: 260,
      });
      return;
    }

    const durationMs = computeSwipeSettleDurationMs(
      swipeState.progress,
      willCommit,
      settings.pageAnimationStyle
    );

    setSwipeState((prev) => ({
      ...prev,
      phase: 'settling',
      progress: willCommit ? 1 : 0,
      settleDurationMs: durationMs,
    }));

    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }

    pendingSwipeCommitRef.current = willCommit && targetPage !== null ? targetPage : null;

    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      pendingSwipeCommitRef.current = null;
      if (willCommit && targetPage !== null) {
        // Commit page silently so keyframe animation does not double-play
        clearPageTransition();
        onPageChange(targetPage);
      }
      setSwipeState({
        phase: 'idle',
        direction: null,
        progress: 0,
        targetPageIndex: null,
        atBoundary: false,
        settleDurationMs: 260,
      });
    }, durationMs + 15);
  };

  // Measure DOM bounding rects of the active selected word/phrase so handles & menu track it accurately
  const measureActiveSelection = useCallback(() => {
    const sel = activeTextSelectionRef.current;
    if (!sel || !sel.handlesVisible) {
      setSelectionGeometry(null);
      return;
    }
    const selector = `[data-hl-token="1"][data-hl-page="${sel.pageIndex}"][data-hl-para="${sel.paragraphIndex}"]`;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const selectedNodes = nodes.filter((el) => {
      const s = Number(el.dataset.hlStart);
      const e = Number(el.dataset.hlEnd);
      return !Number.isNaN(s) && !Number.isNaN(e) && e > sel.start && s < sel.end;
    });

    if (selectedNodes.length === 0) {
      setSelectionGeometry(null);
      return;
    }

    const firstRect = selectedNodes[0].getBoundingClientRect();
    const lastRect = selectedNodes[selectedNodes.length - 1].getBoundingClientRect();
    let minLeft = firstRect.left;
    let maxRight = lastRect.right;
    let minTop = firstRect.top;
    let maxBottom = lastRect.bottom;
    for (const node of selectedNodes) {
      const r = node.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.left < minLeft) minLeft = r.left;
      if (r.right > maxRight) maxRight = r.right;
      if (r.top < minTop) minTop = r.top;
      if (r.bottom > maxBottom) maxBottom = r.bottom;
    }

    setSelectionGeometry({
      startX: firstRect.left,
      startTop: firstRect.top,
      startBottom: firstRect.bottom,
      endX: lastRect.right,
      endTop: lastRect.top,
      endBottom: lastRect.bottom,
      minLeft,
      maxRight,
      minTop,
      maxBottom,
    });
  }, []);

  useEffect(() => {
    if (!activeTextSelection?.handlesVisible) {
      setSelectionGeometry(null);
      return;
    }
    let resizeRaf = 0;
    const scheduleMeasure = () => {
      window.cancelAnimationFrame(resizeRaf);
      resizeRaf = window.requestAnimationFrame(() => {
        measureActiveSelection();
      });
    };
    const raf = window.requestAnimationFrame(measureActiveSelection);
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', measureActiveSelection, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.cancelAnimationFrame(resizeRaf);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', measureActiveSelection, true);
    };
  }, [activeTextSelection, measureActiveSelection, spreadMode, zoomFactor, settings.fontSize, settings.lineHeight]);

  // On pointer release after a long-press on a word, reveal the start/end handles and floating menu
  useEffect(() => {
    const handleGlobalRelease = () => {
      if (wordLongPressTimerRef.current !== null) {
        window.clearTimeout(wordLongPressTimerRef.current);
        wordLongPressTimerRef.current = null;
      }
      wordLongPressStartRef.current = null;
      if (wordLongPressEngagedRef.current) {
        wordLongPressEngagedRef.current = false;
        setActiveTextSelection((prev) =>
          prev ? { ...prev, handlesVisible: true } : null
        );
      }
    };
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    return () => {
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
    };
  }, []);

  const cancelWordLongPress = () => {
    if (wordLongPressTimerRef.current !== null) {
      window.clearTimeout(wordLongPressTimerRef.current);
      wordLongPressTimerRef.current = null;
    }
    wordLongPressStartRef.current = null;
  };

  const handleTokenPointerDown = (
    e: React.PointerEvent<HTMLSpanElement>,
    pageNumber: number,
    paragraphIndex: number,
    paragraphText: string,
    tokenStart: number,
    tokenEnd: number,
    existingHighlight: Highlight | null
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!highlightMode && !existingHighlight) return;

    cancelWordLongPress();
    wordLongPressEngagedRef.current = false;
    wordLongPressStartRef.current = { x: e.clientX, y: e.clientY };

    wordLongPressTimerRef.current = window.setTimeout(() => {
      wordLongPressTimerRef.current = null;
      wordLongPressEngagedRef.current = true;

      if (existingHighlight) {
        const range = resolveHighlightRange(paragraphText, existingHighlight);
        setHighlightColor(existingHighlight.color);
        setActiveTextSelection({
          pageIndex: pageNumber,
          paragraphIndex,
          paragraphText,
          start: range.start,
          end: range.end,
          color: existingHighlight.color,
          highlightId: existingHighlight.id,
          isNew: false,
          previousSnapshot: {
            startOffset: existingHighlight.startOffset,
            endOffset: existingHighlight.endOffset,
            excerpt: existingHighlight.excerpt,
            color: existingHighlight.color,
          },
          handlesVisible: false,
        });
      } else {
        const excerpt = paragraphText.slice(tokenStart, tokenEnd).trim();
        if (!excerpt) return;
        const createdId = onAddHighlight(
          pageNumber,
          paragraphIndex,
          excerpt,
          highlightColor,
          tokenStart,
          tokenEnd
        );
        setActiveTextSelection({
          pageIndex: pageNumber,
          paragraphIndex,
          paragraphText,
          start: tokenStart,
          end: tokenEnd,
          color: highlightColor,
          highlightId: createdId,
          isNew: true,
          handlesVisible: false,
        });
      }
    }, 380);
  };

  const handleTokenPointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!wordLongPressStartRef.current || wordLongPressTimerRef.current === null) return;
    const dx = e.clientX - wordLongPressStartRef.current.x;
    const dy = e.clientY - wordLongPressStartRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      cancelWordLongPress();
    }
  };

  const handleExistingHighlightClick = (
    pageNumber: number,
    paragraphIndex: number,
    paragraphText: string,
    hl: Highlight
  ) => {
    if (wordLongPressEngagedRef.current) return;
    const range = resolveHighlightRange(paragraphText, hl);
    setHighlightColor(hl.color);
    setActiveTextSelection({
      pageIndex: pageNumber,
      paragraphIndex,
      paragraphText,
      start: range.start,
      end: range.end,
      color: hl.color,
      highlightId: hl.id,
      isNew: false,
      previousSnapshot: {
        startOffset: hl.startOffset,
        endOffset: hl.endOffset,
        excerpt: hl.excerpt,
        color: hl.color,
      },
      handlesVisible: true,
    });
  };

  const findTokenRangeAtPoint = (
    pageIndex: number,
    paragraphIndex: number,
    clientX: number,
    clientY: number
  ): { start: number; end: number } | null => {
    const selector = `[data-hl-token="1"][data-hl-page="${pageIndex}"][data-hl-para="${paragraphIndex}"]`;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
    if (nodes.length === 0) return null;

    // Slight upward offset so sliding a finger below the teardrop handle hits the text line naturally
    const probeY = clientY - 14;
    let bestNode: HTMLElement | null = null;
    let bestScore = Infinity;

    for (const node of nodes) {
      const r = node.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (clientX >= r.left && clientX <= r.right && probeY >= r.top - 4 && probeY <= r.bottom + 4) {
        bestNode = node;
        break;
      }
      const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      const dy = probeY < r.top ? r.top - probeY : probeY > r.bottom ? probeY - r.bottom : 0;
      // Weight vertical line proximity strongly so horizontal drag stays on the intended line
      const score = dy * 4 + dx;
      if (score < bestScore) {
        bestScore = score;
        bestNode = node;
      }
    }

    if (!bestNode) return null;
    const start = Number(bestNode.dataset.hlStart);
    const end = Number(bestNode.dataset.hlEnd);
    if (Number.isNaN(start) || Number.isNaN(end)) return null;
    return { start, end };
  };

  const handleSelectionHandleDragStart = (
    handle: 'start' | 'end',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    activeHandleDragRef.current = handle;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
  };

  const handleSelectionHandleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const handle = activeHandleDragRef.current;
    const sel = activeTextSelectionRef.current;
    if (!handle || !sel) return;
    e.stopPropagation();

    const targetToken = findTokenRangeAtPoint(
      sel.pageIndex,
      sel.paragraphIndex,
      e.clientX,
      e.clientY
    );
    if (!targetToken) return;

    const resized = resizeSelectionByHandle(
      { start: sel.start, end: sel.end },
      handle,
      targetToken
    );
    activeHandleDragRef.current = resized.activeHandle;

    if (resized.range.start === sel.start && resized.range.end === sel.end) {
      return;
    }

    const nextExcerpt = sel.paragraphText
      .slice(resized.range.start, resized.range.end)
      .trim();
    if (!nextExcerpt) return;

    setActiveTextSelection((prev) =>
      prev
        ? {
            ...prev,
            start: resized.range.start,
            end: resized.range.end,
          }
        : null
    );
    onUpdateHighlight(sel.highlightId, {
      startOffset: resized.range.start,
      endOffset: resized.range.end,
      excerpt: nextExcerpt,
    });
  };

  const handleSelectionHandleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    activeHandleDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleSelectionChangeColor = (nextColor: HighlightColor) => {
    setHighlightColor(nextColor);
    if (!activeTextSelection) return;
    setActiveTextSelection((prev) => (prev ? { ...prev, color: nextColor } : null));
    onUpdateHighlight(activeTextSelection.highlightId, { color: nextColor });
  };

  const handleSelectionCancel = () => {
    if (!activeTextSelection) return;
    if (activeTextSelection.isNew) {
      onRemoveHighlight(activeTextSelection.highlightId);
    } else if (activeTextSelection.previousSnapshot) {
      onUpdateHighlight(
        activeTextSelection.highlightId,
        activeTextSelection.previousSnapshot
      );
    }
    setActiveTextSelection(null);
  };

  const handleSelectionRemove = () => {
    if (!activeTextSelection) return;
    onRemoveHighlight(activeTextSelection.highlightId);
    setActiveTextSelection(null);
  };

  const handleSelectionAddNote = () => {
    if (!activeTextSelection) return;
    const excerpt = activeTextSelection.paragraphText
      .slice(activeTextSelection.start, activeTextSelection.end)
      .trim();
    setNotePageTarget(activeTextSelection.pageIndex);
    setDraftQuote(excerpt);
    setActiveTextSelection(null);
    setShowNotesDrawer(true);
    window.setTimeout(() => noteInputRef.current?.focus(), 60);
  };

  const renderInteractiveParagraphContent = (
    pageIndex: number,
    paragraphIndex: number,
    paragraphText: string,
    paragraphHighlights: Highlight[]
  ) => {
    const activeForThisPara =
      activeTextSelection &&
      activeTextSelection.pageIndex === pageIndex &&
      activeTextSelection.paragraphIndex === paragraphIndex
        ? {
            start: activeTextSelection.start,
            end: activeTextSelection.end,
            color: activeTextSelection.color,
            highlightId: activeTextSelection.highlightId,
          }
        : null;

    const segments = buildParagraphHighlightSegments(
      paragraphText,
      paragraphHighlights,
      activeForThisPara
    );

    return segments.map((seg, segIdx) => {
      const swatch = seg.color
        ? HIGHLIGHT_SWATCHES.find((s) => s.id === seg.color)
        : null;
      const segHighlight = seg.highlightId
        ? paragraphHighlights.find((h) => h.id === seg.highlightId) ?? null
        : null;
      const subTokens = tokenizeParagraph(seg.text);

      return subTokens.map((tok) => {
        const absStart = seg.start + tok.start;
        const absEnd = seg.start + tok.end;
        const isWhitespaceOnly = !tok.isWord && /^\s+$/.test(tok.text);

        if (isWhitespaceOnly) {
          return (
            <span
              key={`${segIdx}-${absStart}`}
              className={swatch ? `${swatch.bgClass} py-0.5` : undefined}
            >
              {tok.text}
            </span>
          );
        }

        return (
          <span
            key={`${segIdx}-${absStart}`}
            data-hl-token="1"
            data-hl-page={pageIndex}
            data-hl-para={paragraphIndex}
            data-hl-start={absStart}
            data-hl-end={absEnd}
            onPointerDown={(e) =>
              handleTokenPointerDown(
                e,
                pageIndex,
                paragraphIndex,
                paragraphText,
                absStart,
                absEnd,
                segHighlight
              )
            }
            onPointerMove={handleTokenPointerMove}
            onPointerLeave={cancelWordLongPress}
            onContextMenu={(e) => {
              if (highlightMode || segHighlight) e.preventDefault();
            }}
            onClick={(e) => {
              if (segHighlight && !wordLongPressEngagedRef.current) {
                e.stopPropagation();
                handleExistingHighlightClick(
                  pageIndex,
                  paragraphIndex,
                  paragraphText,
                  segHighlight
                );
              }
            }}
            className={`${
              swatch
                ? `${swatch.bgClass} py-0.5 cursor-pointer`
                : highlightMode
                  ? 'cursor-text'
                  : ''
            }`}
          >
            {tok.text}
          </span>
        );
      });
    });
  };

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftNoteText.trim();
    if (!trimmed) {
      setNoteFormError('Write a note before saving the separate file.');
      return;
    }
    setNoteFormError(null);
    onCreateNote(notePageTarget, trimmed, draftQuote.trim() || undefined);
    setDraftNoteText('');
    setDraftQuote('');
  };

  const brightnessDimOpacity = Math.max(0, (100 - settings.brightness) / 100) * 0.72;

  const renderPageColumn = (pageIndex: number, side: 'left' | 'right' | 'single') => {
    const page = pages[pageIndex];
    if (!page) return null;

    const pageHighlights = highlights.filter((h) => h.pageNumber === pageIndex);
    const pageNotesCount = notes.filter((n) => n.pageNumber === pageIndex).length;

    return (
      <article
        key={`${pageIndex}`}
        aria-label={`Page ${pageIndex + 1}`}
        style={{
          backgroundColor: paper.bg,
          color: paper.fg,
          borderColor: paper.border,
          contain: 'paint',
        }}
        className={`relative isolate flex h-[min(calc(100dvh-176px),700px)] min-h-[420px] min-w-0 flex-1 flex-col justify-between overflow-hidden ${marginClass} ${
          side === 'left'
            ? 'rounded-l-[22px] border-y border-l'
            : side === 'right'
              ? 'rounded-r-[22px] border-y border-r'
              : 'rounded-[22px] border shadow-sm'
        }`}
      >
        {/* Subtle book spine shadow for 2-page spread */}
        {side === 'left' && (
          <div
            aria-hidden="true"
            style={{
              background: `linear-gradient(to left, ${paper.gutter}, transparent)`,
            }}
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8"
          />
        )}
        {side === 'right' && (
          <div
            aria-hidden="true"
            style={{
              background: `linear-gradient(to right, ${paper.gutter}, transparent)`,
            }}
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8"
          />
        )}

        {/* Running Header */}
        <div
          style={{ color: paper.muted }}
          className="mb-4 flex shrink-0 items-center justify-between text-[11px] tracking-wider uppercase"
        >
          <span className="truncate max-w-[75%]">
            {side === 'left' ? book.title : page.chapterTitle}
          </span>
          {pageNotesCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setNotePageTarget(pageIndex);
                setShowNotesDrawer(true);
              }}
              className="inline-flex items-center gap-1 font-medium text-[var(--m3-primary)] hover:underline shrink-0"
            >
              <StickyNote className="h-3 w-3" aria-hidden="true" />
              {pageNotesCount} {pageNotesCount === 1 ? 'note' : 'notes'}
            </button>
          )}
        </div>

        {/* Page Body: Rendered PDF image OR Reflowable Book Prose (strictly clipped inside page border) */}
        <div
          data-testid="page-body-viewport"
          className={`min-h-0 min-w-0 flex-1 ${
            settings.directPdfRendering && page.pdfImageDataUrl
              ? 'flex flex-col overflow-hidden'
              : 'overflow-y-auto overflow-x-hidden pr-1'
          }`}
        >
          {settings.directPdfRendering && page.pdfImageDataUrl ? (
            <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden">
              <DirectPdfViewport
                src={page.pdfImageDataUrl}
                alt={`PDF page ${pageIndex + 1} of ${book.title}`}
                zoom={zoomFactor}
                panX={pdfPan.x}
                panY={pdfPan.y}
                locked={pdfPositionLocked}
                darkMode={effectiveDarkMode}
                paperTheme={settings.paperTheme}
                onViewportChange={updatePdfViewport}
              />
              {highlightMode && page.paragraphs.length > 0 && (
                <div className="rounded-xl border border-dashed border-[var(--m3-outline-variant)] p-3 text-xs space-y-1.5 select-none">
                  <p style={{ color: paper.muted }} className="font-semibold">
                    Extracted PDF text (long-press any word to highlight):
                  </p>
                  {page.paragraphs.slice(0, 4).map((para, pIdx) => {
                    const paraHls = pageHighlights.filter(
                      (h) => h.paragraphIndex === pIdx
                    );
                    return (
                      <p
                        key={pIdx}
                        className="rounded px-2 py-1 text-left leading-relaxed"
                      >
                        {renderInteractiveParagraphContent(
                          pageIndex,
                          pIdx,
                          para,
                          paraHls
                        )}
                      </p>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className={fontClass}>
              {page.heading && (
                <header className="mb-6 border-b pb-4" style={{ borderColor: paper.border }}>
                  <h2 className="text-2xl sm:text-[26px] font-semibold leading-tight tracking-tight [text-wrap:balance]">
                    {page.heading}
                  </h2>
                  {page.subheading && (
                    <p
                      style={{ color: paper.muted }}
                      className="mt-2 font-ui text-[11px] font-medium tracking-widest uppercase"
                    >
                      {page.subheading}
                    </p>
                  )}
                </header>
              )}

              <div className="space-y-4">
                {page.paragraphs.map((para, pIdx) => {
                  const paraHls = pageHighlights.filter(
                    (h) => h.paragraphIndex === pIdx
                  );

                  return (
                    <div key={pIdx} className="group/para relative">
                      <p
                        style={{
                          fontSize: `${Math.max(11, Math.round(settings.fontSize * zoomFactor))}px`,
                          lineHeight: settings.lineHeight,
                          textAlign: settings.textAlign,
                        }}
                        className={`rounded-lg px-1.5 py-0.5 -mx-1.5 transition-colors ${
                          highlightMode ? 'select-none' : ''
                        }`}
                      >
                        {renderInteractiveParagraphContent(
                          pageIndex,
                          pIdx,
                          para,
                          paraHls
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Page Footer */}
        <footer
          style={{ color: paper.muted }}
          className="mt-4 flex shrink-0 items-center justify-between pt-3 text-xs tabular-nums"
        >
          <span>{book.format.toUpperCase()}</span>
          <span>{pageIndex + 1}</span>
        </footer>
      </article>
    );
  };

  const renderEndOfBookColumn = () => (
    <div
      style={{
        backgroundColor: paper.bg,
        borderColor: paper.border,
        color: paper.muted,
      }}
      className="flex h-[min(calc(100dvh-176px),700px)] min-h-[420px] flex-col items-center justify-center overflow-hidden rounded-r-[22px] border-y border-r p-10 text-center"
    >
      <BookOpen className="h-7 w-7 opacity-40" aria-hidden="true" />
      <p className="mt-3 text-sm font-medium">End of book</p>
      <button
        type="button"
        onClick={onBackToLibrary}
        className="mt-4 min-h-[40px] rounded-full bg-[var(--m3-secondary-container)] px-5 text-xs font-semibold text-[var(--m3-on-secondary-container)]"
      >
        Return to Library
      </button>
    </div>
  );

  const renderSpreadBody = (indices: number[]) => {
    if (spreadMode === 'double') {
      return (
        <div className="w-full grid grid-cols-2 shadow-md rounded-[22px]">
          {renderPageColumn(indices[0], 'left')}
          {indices[1] !== undefined
            ? renderPageColumn(indices[1], 'right')
            : renderEndOfBookColumn()}
        </div>
      );
    }
    return renderPageColumn(indices[0] ?? 0, 'single');
  };

  return (
    <div
      data-testid="book-reader-view"
      data-spread-mode={spreadMode}
      data-animation-enabled={String(settings.pageAnimationEnabled)}
      data-swipe-enabled={String(settings.swipePageTurnEnabled)}
      className="relative flex min-h-screen flex-col overflow-x-clip bg-[var(--m3-surface)] text-[var(--m3-on-surface)]"
    >
      {/* Brightness & Warm Night Filter Overlay (pointer-events-none so all controls remain clickable) */}
      <div
        data-testid="brightness-overlay"
        aria-hidden="true"
        style={{
          opacity: brightnessDimOpacity,
          backgroundColor: '#000000',
        }}
        className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-150"
      />
      {settings.warmNightFilter && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 bg-amber-500/12 mix-blend-multiply"
        />
      )}

      {/* Material 3 Reader Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBackToLibrary}
              aria-label="Back to library"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm sm:text-base font-semibold text-[var(--m3-on-surface)]">
                {book.title}
              </h1>
              <p className="truncate text-xs text-[var(--m3-on-surface-variant)]">
                {currentChapterTitle} · {pageLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowToc((prev) => !prev)}
              aria-label="Table of contents"
              aria-expanded={showToc}
              title="Chapters"
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${
                showToc
                  ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                  : 'text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]'
              }`}
            >
              <List className="h-5 w-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                // Toggle manual override between 1-page and 2-page spread
                const nextMode = spreadMode === 'double' ? 'single' : 'double';
                onUpdateSettings({
                  autoTwoPageByWindowShape: false,
                  manualSpreadMode: nextMode,
                });
              }}
              aria-label={
                spreadMode === 'double'
                  ? 'Switch to 1-page view'
                  : 'Switch to 2-page spread'
              }
              title={
                spreadMode === 'double'
                  ? 'Currently 2-page spread (click for 1-page)'
                  : 'Currently 1-page view (click for 2-page)'
              }
              className="hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
            >
              {spreadMode === 'double' ? (
                <Columns2 className="h-5 w-5 text-[var(--m3-primary)]" aria-hidden="true" />
              ) : (
                <Square className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={effectiveDarkMode ? 'Switch to light mode' : 'Switch to dark night mode'}
              title="Toggle night reading mode"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
            >
              {effectiveDarkMode ? (
                <Sun className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            {/* Search Control: small inline box on large screens, icon-only on phone */}
            <div ref={searchHeaderRef} className="relative flex items-center">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runWordSearch(searchInput);
                }}
                className="hidden md:flex items-center h-9 w-48 lg:w-56 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] pl-1 pr-2 focus-within:border-[var(--m3-primary)] focus-within:ring-1 focus-within:ring-[var(--m3-primary)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (showSearchMenu) {
                      setShowSearchMenu(false);
                    } else {
                      openSearchMenu(false);
                    }
                  }}
                  aria-label="Toggle search and page jump menu"
                  aria-expanded={showSearchMenu}
                  title="Search word or jump to page"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                  type="text"
                  role="searchbox"
                  inputMode="search"
                  enterKeyHint="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setShowSearchMenu(false);
                  }}
                  placeholder="Search word…"
                  aria-label="Search word in book"
                  className="min-w-0 flex-1 bg-transparent px-1.5 text-xs text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)]/75 focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSubmittedQuery('');
                      setActiveMatchIdx(0);
                    }}
                    aria-label="Clear search"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </form>

              <button
                type="button"
                onClick={() => {
                  if (showSearchMenu) {
                    setShowSearchMenu(false);
                  } else {
                    openSearchMenu(true);
                  }
                }}
                aria-label="Search book and jump to page"
                aria-expanded={showSearchMenu}
                title="Search & Page Slider"
                className={`flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors ${
                  showSearchMenu
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]'
                }`}
              >
                <Search className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Bookmark Control right next to Search: click toggles page bookmark, long-press opens floating bookmarks list */}
            <button
              ref={bookmarkButtonRef}
              type="button"
              data-testid="reader-bookmark-button"
              onPointerDown={startBookmarkLongPress}
              onPointerUp={cancelBookmarkLongPress}
              onPointerLeave={cancelBookmarkLongPress}
              onPointerCancel={cancelBookmarkLongPress}
              onContextMenu={(e) => e.preventDefault()}
              onClick={handleBookmarkButtonClick}
              aria-pressed={isCurrentPageBookmarked}
              aria-expanded={showBookmarksPopover}
              aria-label={
                isCurrentPageBookmarked
                  ? 'Remove bookmark on current page (long press for bookmarks list)'
                  : 'Bookmark current page (long press for bookmarks list)'
              }
              title={
                isCurrentPageBookmarked
                  ? 'Bookmarked · Click to remove · Long-press for bookmarks'
                  : 'Click to bookmark page · Long-press for bookmarks'
              }
              className={`relative flex min-h-[44px] min-w-[44px] select-none items-center justify-center rounded-full transition-colors ${
                showBookmarksPopover
                  ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                  : isCurrentPageBookmarked
                    ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                    : 'text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]'
              }`}
            >
              <BookmarkIcon
                className={`h-5 w-5 ${isCurrentPageBookmarked ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </header>

      {/* Floating Bookmarks Window (opened by long-pressing the bookmark icon) */}
      {showBookmarksPopover && (
        <BookmarksPopover
          bookmarks={bookmarks}
          currentPage={book.currentPage}
          popoverRef={bookmarksPopoverRef}
          onJumpToPage={(pageIndex) => {
            if (pageIndex !== book.currentPage) {
              triggerPageChange(
                pageIndex,
                pageIndex >= book.currentPage ? 'next' : 'prev'
              );
            }
          }}
          onToggleCurrentPage={() => onToggleBookmark(book.currentPage)}
          onUpdateLabel={onUpdateBookmarkLabel}
          onDeleteBookmark={onDeleteBookmark}
          onClose={() => setShowBookmarksPopover(false)}
        />
      )}

      {/* Search & Page Slider Submenu (opened via top Search control or long-pressing Prev/Next) */}
      {showSearchMenu && (
        <div
          ref={searchMenuRef}
          role="dialog"
          aria-label="Search book and page slider"
          data-testid="reader-search-submenu"
          className="fixed top-[60px] left-3 right-3 sm:left-auto sm:right-6 sm:w-[360px] z-40 rounded-3xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] p-4 shadow-2xl space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-[var(--m3-on-surface)]">
              Search &amp; Go to Page
            </span>
            <button
              type="button"
              onClick={() => setShowSearchMenu(false)}
              aria-label="Close search menu"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Word Search Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runWordSearch(searchInput);
            }}
            className="flex items-center gap-1.5 rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] pl-3 pr-1.5 py-1 focus-within:border-[var(--m3-primary)] focus-within:ring-1 focus-within:ring-[var(--m3-primary)]"
          >
            <Search
              className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]"
              aria-hidden="true"
            />
            <input
              ref={searchMenuInputRef}
              type="text"
              role="searchbox"
              inputMode="search"
              enterKeyHint="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowSearchMenu(false);
              }}
              placeholder="Search for a word…"
              aria-label="Search word inside menu"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)]/75 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSubmittedQuery('');
                  setActiveMatchIdx(0);
                  searchMenuInputRef.current?.focus();
                }}
                aria-label="Clear search text"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              className="rounded-xl bg-[var(--m3-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--m3-on-primary)] hover:opacity-95 shrink-0"
            >
              Find
            </button>
          </form>

          {/* Word Search Matches */}
          {submittedQuery && (
            <div className="space-y-2 border-t border-[var(--m3-outline-variant)]/40 pt-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--m3-on-surface-variant)]">
                  {searchResults.matches.length > 0
                    ? `${searchResults.totalOccurrences} ${
                        searchResults.totalOccurrences === 1 ? 'match' : 'matches'
                      } on ${searchResults.matches.length} ${
                        searchResults.matches.length === 1 ? 'page' : 'pages'
                      }`
                    : `No matches for "${submittedQuery}"`}
                </span>
                {searchResults.matches.length > 1 && (
                  <div className="flex items-center gap-1">
                    <span className="tabular-nums text-[11px] font-medium text-[var(--m3-on-surface-variant)] mr-0.5">
                      {activeMatchIdx + 1}/{searchResults.matches.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => jumpToSearchMatch(activeMatchIdx - 1)}
                      aria-label="Previous search match"
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToSearchMatch(activeMatchIdx + 1)}
                      aria-label="Next search match"
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {searchResults.matches.length > 0 && (
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                  {searchResults.matches.map((match, idx) => {
                    const isActive = idx === activeMatchIdx;
                    return (
                      <button
                        key={`${match.pageIndex}-${idx}`}
                        type="button"
                        onClick={() => jumpToSearchMatch(idx)}
                        className={`w-full rounded-2xl border px-3 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)]/50'
                            : 'border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-low)] hover:bg-[var(--m3-surface-high)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--m3-on-surface)]">
                          <span className="truncate">
                            Page {match.pageNumber} · {match.chapterTitle}
                          </span>
                          <span className="shrink-0 tabular-nums text-[var(--m3-primary)]">
                            ×{match.occurrences}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--m3-on-surface-variant)]">
                          {match.snippetBefore}
                          <mark className="rounded bg-[var(--m3-primary-container)] px-0.5 font-semibold text-[var(--m3-on-primary-container)]">
                            {match.snippetMatch}
                          </mark>
                          {match.snippetAfter}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Page Slider Directly Below Search Box */}
          <div className="space-y-2 border-t border-[var(--m3-outline-variant)]/50 pt-3">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--m3-on-surface)]">
              <label htmlFor="submenu-page-slider">Page Slider</label>
              <span className="tabular-nums text-[var(--m3-primary)]">{pageLabel}</span>
            </div>
            <input
              id="submenu-page-slider"
              type="range"
              min={1}
              max={Math.max(1, pages.length)}
              value={Math.min(Math.max(1, pages.length), (visibleIndices[0] ?? 0) + 1)}
              onChange={(e) => {
                const nextIdx = Math.max(
                  0,
                  Math.min(pages.length - 1, Number(e.target.value) - 1)
                );
                if (nextIdx !== book.currentPage) {
                  triggerPageChange(nextIdx, nextIdx >= book.currentPage ? 'next' : 'prev');
                }
              }}
              aria-label="Page slider"
              className="m3-slider w-full"
            />
            <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--m3-on-surface-variant)]">
              <span>Page 1</span>
              <span>Page {pages.length}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Reading Stage */}
      <main className="relative flex flex-1 items-center justify-center overflow-x-clip px-3 py-5 sm:px-6 sm:py-8 pb-28">
        <div className="book-stage relative w-full max-w-6xl">
          {/* Book Spread Canvas */}
          <div
            ref={stageContainerRef}
            data-testid="reader-swipe-stage"
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={(e) => finishSwipeGesture(e, false)}
            onPointerCancel={(e) => finishSwipeGesture(e, true)}
            style={{
              touchAction: settings.swipePageTurnEnabled ? 'pan-y' : 'auto',
            }}
            className={`relative flex items-stretch justify-center ${
              swipeState.phase === 'dragging' ? 'select-none' : ''
            }`}
          >
            {spreadMode === 'single' &&
            swipeState.phase !== 'idle' &&
            swipeState.direction ? (
              (() => {
                const visuals = computePageTurnVisuals(
                  swipeState.progress,
                  swipeState.direction
                );
                const isSettling = swipeState.phase === 'settling';
                const settleMs = swipeState.settleDurationMs;
                const transitionStyle = isSettling
                  ? `transform ${settleMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.max(110, settleMs - 15)}ms ease-out`
                  : 'none';
                const currentIdx = visibleIndices[0] ?? 0;
                const isNext = swipeState.direction === 'next';
                const hasTarget = swipeState.targetPageIndex !== null;

                // Boundary rubber-band feel when swiping past first or last page
                if (!hasTarget) {
                  const rubberShift = isNext
                    ? -swipeState.progress * 32
                    : swipeState.progress * 32;
                  return (
                    <div className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-[22px]">
                      <div
                        style={{
                          transform: `translate3d(${rubberShift}%, 0, 0)`,
                          transition: transitionStyle,
                        }}
                      >
                        {renderPageColumn(currentIdx, 'single')}
                      </div>
                    </div>
                  );
                }

                // Respect selected pageAnimationStyle while continuing smoothly from current finger position
                if (settings.pageAnimationStyle === 'slide') {
                  const currentShift = isNext
                    ? -swipeState.progress * 100
                    : swipeState.progress * 100;
                  const targetShift = isNext
                    ? (1 - swipeState.progress) * 100
                    : -(1 - swipeState.progress) * 100;
                  return (
                    <div
                      data-testid="swipe-peel-container"
                      className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-[22px]"
                    >
                      <div
                        style={{
                          transform: `translate3d(${currentShift}%, 0, 0)`,
                          transition: transitionStyle,
                        }}
                        className="relative z-0 will-change-transform"
                      >
                        {renderPageColumn(currentIdx, 'single')}
                      </div>
                      <div
                        style={{
                          transform: `translate3d(${targetShift}%, 0, 0)`,
                          transition: transitionStyle,
                        }}
                        className="absolute inset-0 z-10 will-change-transform"
                      >
                        {renderPageColumn(swipeState.targetPageIndex!, 'single')}
                      </div>
                    </div>
                  );
                }

                if (settings.pageAnimationStyle === 'fade') {
                  const currentShift = isNext
                    ? -swipeState.progress * 16
                    : swipeState.progress * 16;
                  const targetShift = isNext
                    ? (1 - swipeState.progress) * 4
                    : -(1 - swipeState.progress) * 4;
                  return (
                    <div
                      data-testid="swipe-peel-container"
                      className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-[22px]"
                    >
                      <div
                        style={{
                          transform: `translate3d(${targetShift}%, 0, 0) scale(${1.015 - swipeState.progress * 0.015})`,
                          opacity: swipeState.progress,
                          transition: transitionStyle,
                        }}
                        className="relative z-0 will-change-transform"
                      >
                        {renderPageColumn(swipeState.targetPageIndex!, 'single')}
                      </div>
                      <div
                        style={{
                          transform: `translate3d(${currentShift}%, 0, 0) scale(${1 - swipeState.progress * 0.015})`,
                          opacity: 1 - swipeState.progress,
                          transition: transitionStyle,
                        }}
                        className="absolute inset-0 z-10 will-change-transform"
                      >
                        {renderPageColumn(currentIdx, 'single')}
                      </div>
                    </div>
                  );
                }

                // Physical two-layer 3D page peel (default "curl"):
                // - Swiping Next: current page peels left on top, revealing next page beneath
                // - Swiping Prev: previous page sweeps in from left over current page
                const underIdx = isNext ? swipeState.targetPageIndex! : currentIdx;
                const topIdx = isNext ? currentIdx : swipeState.targetPageIndex!;

                return (
                  <div
                    data-testid="swipe-peel-container"
                    className="book-stage relative mx-auto w-full max-w-2xl overflow-hidden rounded-[22px]"
                  >
                    {/* Underneath Revealed Page */}
                    <div
                      style={{
                        transform: `scale(${visuals.underScale})`,
                        opacity: visuals.underOpacity,
                        transition: transitionStyle,
                      }}
                      className="relative z-0"
                    >
                      {renderPageColumn(underIdx, 'single')}
                      <div
                        aria-hidden="true"
                        style={{
                          opacity: visuals.underDimOpacity,
                          backgroundColor: '#000000',
                          transition: transitionStyle,
                        }}
                        className="pointer-events-none absolute inset-0 rounded-[22px]"
                      />
                    </div>

                    {/* Top Turning Page with 3D Peel & Paper Edge Shadow */}
                    <div
                      style={{
                        transform: `translate3d(${visuals.topTranslateXPercent}%, 0, 0) rotateY(${visuals.topRotateYDeg}deg)`,
                        transformOrigin: 'left center',
                        transition: transitionStyle,
                      }}
                      className="absolute inset-0 z-10 will-change-transform"
                    >
                      {renderPageColumn(topIdx, 'single')}
                      {/* Realistic trailing paper curl shadow */}
                      <div
                        aria-hidden="true"
                        style={{
                          opacity: visuals.edgeShadowOpacity,
                          background:
                            'linear-gradient(to right, rgba(0,0,0,0.45), rgba(0,0,0,0.12) 45%, transparent)',
                        }}
                        className="pointer-events-none absolute top-0 bottom-0 -right-8 w-8"
                      />
                    </div>
                  </div>
                );
              })()
            ) : pageTransition && settings.pageAnimationEnabled ? (
              (() => {
                const desc = resolvePageTransition(
                  pageTransition.style,
                  pageTransition.direction,
                  spreadMode
                );

                // 2-Page Spread Physical Half-Page Book Curl:
                // Forward: right page lifts & turns across center spine to land on top of left page.
                // Backward: left page lifts & turns across center spine to land on top of right page.
                if (desc.useHalfPageBookFlip) {
                  const plan = resolveDoubleSpreadCurl(
                    pageTransition.fromIndices,
                    visibleIndices,
                    pageTransition.direction
                  );
                  const isNext = plan.direction === 'next';
                  const frontSide = plan.leafStartSide;
                  const backSide = frontSide === 'right' ? 'left' : 'right';

                  return (
                    <div className="relative w-full py-10 -my-10 overflow-clip">
                      <div
                        data-testid="page-transition-stage"
                        data-transition-style="curl"
                        data-transition-mode="half-page-book"
                        data-transition-direction={plan.direction}
                        style={{
                          height: pageTransition.lockedHeight
                            ? `${pageTransition.lockedHeight}px`
                            : undefined,
                        }}
                        className="book-stage-3d relative w-full"
                      >
                        {/* Static Open-Book Base Spread Underneath */}
                        <div className="h-full w-full grid grid-cols-2 shadow-md rounded-[22px]">
                          <div className="relative h-full overflow-hidden rounded-l-[22px]">
                            {plan.staticLeftIndex !== undefined
                              ? renderPageColumn(plan.staticLeftIndex, 'left')
                              : renderEndOfBookColumn()}
                            <div
                              key={`lsh-${pageTransition.tick}`}
                              aria-hidden="true"
                              style={{
                                background:
                                  'linear-gradient(to left, rgba(0,0,0,0.28), rgba(0,0,0,0.08) 45%, transparent)',
                              }}
                              className={`pointer-events-none absolute inset-0 ${
                                isNext
                                  ? 'animate-book-landing-shadow'
                                  : 'animate-book-reveal-shadow'
                              }`}
                            />
                          </div>

                          <div className="relative h-full overflow-hidden rounded-r-[22px]">
                            {plan.staticRightIndex !== undefined
                              ? renderPageColumn(plan.staticRightIndex, 'right')
                              : renderEndOfBookColumn()}
                            <div
                              key={`rsh-${pageTransition.tick}`}
                              aria-hidden="true"
                              style={{
                                background:
                                  'linear-gradient(to right, rgba(0,0,0,0.28), rgba(0,0,0,0.08) 45%, transparent)',
                              }}
                              className={`pointer-events-none absolute inset-0 ${
                                isNext
                                  ? 'animate-book-reveal-shadow'
                                  : 'animate-book-landing-shadow'
                              }`}
                            />
                          </div>
                        </div>

                        {/* 3D Half-Page Flipping Book Leaf Hinged Along Center Spine */}
                        <div
                          key={`leaf-${pageTransition.tick}`}
                          data-testid="book-flip-leaf"
                          aria-hidden="true"
                          className={`book-leaf-3d pointer-events-none absolute top-0 bottom-0 z-20 w-1/2 will-change-transform ${
                            plan.leafStartSide === 'right' ? 'left-1/2' : 'left-0'
                          } ${plan.leafClass}`}
                        >
                          {/* Front Face (Outgoing half page lifting up) */}
                          <div
                            data-testid="book-flip-front"
                            className="book-leaf-face absolute inset-0 overflow-hidden shadow-xl"
                          >
                            {plan.leafFrontIndex !== undefined
                              ? renderPageColumn(plan.leafFrontIndex, frontSide)
                              : renderEndOfBookColumn()}
                            <div
                              aria-hidden="true"
                              style={{
                                background:
                                  frontSide === 'right'
                                    ? 'linear-gradient(to right, rgba(0,0,0,0.12), transparent 28%, rgba(0,0,0,0.06))'
                                    : 'linear-gradient(to left, rgba(0,0,0,0.12), transparent 28%, rgba(0,0,0,0.06))',
                              }}
                              className="pointer-events-none absolute inset-0"
                            />
                          </div>

                          {/* Back Face (Incoming half page landing face-up on opposite side) */}
                          <div
                            data-testid="book-flip-back"
                            className="book-leaf-face book-leaf-back absolute inset-0 overflow-hidden shadow-xl"
                          >
                            {plan.leafBackIndex !== undefined
                              ? renderPageColumn(plan.leafBackIndex, backSide)
                              : renderEndOfBookColumn()}
                            <div
                              aria-hidden="true"
                              style={{
                                background:
                                  backSide === 'left'
                                    ? 'linear-gradient(to left, rgba(0,0,0,0.14), transparent 30%, rgba(255,255,255,0.06))'
                                    : 'linear-gradient(to right, rgba(0,0,0,0.14), transparent 30%, rgba(255,255,255,0.06))',
                              }}
                              className="pointer-events-none absolute inset-0"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const wrapperWidthClass =
                  spreadMode === 'double' ? 'w-full' : 'mx-auto w-full max-w-2xl';
                return (
                  <div
                    data-testid="page-transition-stage"
                    data-transition-style={desc.style}
                    data-transition-direction={desc.direction}
                    style={{
                      height: pageTransition.lockedHeight
                        ? `${pageTransition.lockedHeight}px`
                        : undefined,
                    }}
                    className={`book-stage relative overflow-clip rounded-[22px] ${wrapperWidthClass}`}
                  >
                    {/* Incoming Target Page / Spread */}
                    <div
                      key={`in-${pageTransition.tick}`}
                      data-testid="page-transition-incoming"
                      className={`relative will-change-transform ${
                        desc.outgoingOnTop ? 'z-0' : 'z-10'
                      } ${desc.incomingClass}`}
                    >
                      {renderSpreadBody(visibleIndices)}
                      {desc.showCurlShadow && !desc.outgoingOnTop && (
                        <div
                          aria-hidden="true"
                          style={{
                            background:
                              'linear-gradient(to right, rgba(0,0,0,0.34), rgba(0,0,0,0.10) 45%, transparent)',
                          }}
                          className="pointer-events-none absolute top-0 bottom-0 -right-8 w-8"
                        />
                      )}
                    </div>

                    {/* Outgoing Previous Page / Spread */}
                    <div
                      key={`out-${pageTransition.tick}`}
                      data-testid="page-transition-outgoing"
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 will-change-transform ${
                        desc.outgoingOnTop ? 'z-10' : 'z-0'
                      } ${desc.outgoingClass}`}
                    >
                      {renderSpreadBody(pageTransition.fromIndices)}
                      {desc.showCurlShadow && desc.outgoingOnTop && (
                        <div
                          aria-hidden="true"
                          style={{
                            background:
                              'linear-gradient(to right, rgba(0,0,0,0.38), rgba(0,0,0,0.12) 45%, transparent)',
                          }}
                          className="pointer-events-none absolute top-0 bottom-0 -right-8 w-8"
                        />
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div
                className={
                  spreadMode === 'double' ? 'w-full' : 'mx-auto w-full max-w-2xl'
                }
              >
                {renderSpreadBody(visibleIndices)}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Floating Offline TTS Progress Bar (anchored cleanly above the bottom reader bar) */}
      {ttsState.barVisible && (
        <div className="fixed inset-x-0 bottom-[60px] sm:bottom-[68px] z-35 pointer-events-auto">
          <TtsPlayerBar
            state={ttsState}
            engineId={settings.ttsEngine}
            rate={settings.ttsRate}
            canSkipNextPage={canGoNext}
            onStartOrStop={handleTtsStartOrStop}
            onCycleSpeed={handleTtsCycleSpeed}
            onSkipNextPage={handleTtsSkipNextPage}
          />
        </div>
      )}

      {/* Material 3 Bottom Reader Toolbar (Highlighting, Notes, Brightness, Zoom, TTS, Pagination) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-low)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 sm:h-16 max-w-5xl flex-nowrap items-center justify-between gap-1 sm:gap-2 px-1.5 sm:px-6">
          {/* Left Tools: Highlight, Notes, Brightness, Zoom, TTS */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <div className="relative">
              <button
                ref={highlightButtonRef}
                type="button"
                data-testid="reader-highlight-button"
                onClick={() => {
                  setShowBrightnessPopover(false);
                  setShowZoomPopover(false);
                  setShowSearchMenu(false);
                  setShowBookmarksPopover(false);
                  setShowHighlightColorPopover((v) => !v);
                }}
                aria-expanded={showHighlightColorPopover}
                aria-pressed={highlightMode}
                aria-label="Highlight"
                className={`relative inline-flex h-[36px] w-[36px] sm:h-auto sm:w-auto sm:min-h-[44px] sm:min-w-[44px] items-center justify-center gap-2 rounded-full sm:px-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  highlightMode || showHighlightColorPopover
                    ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-semibold'
                    : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
                }`}
              >
                <Highlighter className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Highlight</span>
                {highlightMode && (
                  <span
                    style={{
                      backgroundColor:
                        HIGHLIGHT_SWATCHES.find((s) => s.id === highlightColor)?.dotColor ??
                        '#eab308',
                    }}
                    className="absolute bottom-1 right-1 sm:static h-2.5 w-2.5 rounded-full ring-1 ring-white/95"
                    aria-hidden="true"
                  />
                )}
              </button>

              {showHighlightColorPopover && (
                <div
                  ref={highlightColorPopoverRef}
                  role="dialog"
                  aria-label="Highlight color selector"
                  data-testid="highlight-color-popover"
                  className="absolute bottom-14 left-0 z-40 w-[268px] rounded-3xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] p-4 shadow-2xl space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--m3-on-surface)]">
                      Highlight Color
                    </span>
                    {highlightMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setHighlightMode(false);
                          setActiveTextSelection(null);
                          setShowHighlightColorPopover(false);
                        }}
                        className="rounded-full bg-[var(--m3-surface-container)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)]"
                      >
                        Turn off
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {HIGHLIGHT_SWATCHES.map((sw) => {
                      const active = highlightMode && highlightColor === sw.id;
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          data-testid={`highlight-color-${sw.id}`}
                          onClick={() => {
                            setHighlightColor(sw.id);
                            setHighlightMode(true);
                            if (activeTextSelection) {
                              handleSelectionChangeColor(sw.id);
                            }
                            setShowHighlightColorPopover(false);
                          }}
                          aria-label={`Select ${sw.label} highlight color`}
                          aria-pressed={active}
                          className={`flex flex-col items-center gap-1.5 rounded-2xl p-2 transition-colors ${
                            active
                              ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                              : 'hover:bg-[var(--m3-surface-high)] text-[var(--m3-on-surface-variant)]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: sw.dotColor }}
                            className={`h-7 w-7 rounded-full border-2 shadow-xs ${
                              active
                                ? 'border-[var(--m3-on-surface)] scale-105'
                                : 'border-black/10 dark:border-white/20'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="text-[11px] font-medium">{sw.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[11px] leading-snug text-[var(--m3-on-surface-variant)]">
                    Pick a color, then long-press any word to highlight and drag the handles.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowNotesDrawer((v) => !v);
                setShowBrightnessPopover(false);
                setShowZoomPopover(false);
                setShowHighlightColorPopover(false);
              }}
              aria-expanded={showNotesDrawer}
              aria-label={notes.length > 0 ? `Notes (${notes.length})` : 'Notes'}
              className={`inline-flex h-[36px] sm:h-auto sm:min-h-[44px] min-w-[36px] sm:min-w-[44px] items-center justify-center gap-1 sm:gap-2 rounded-full px-2 sm:px-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                showNotesDrawer
                  ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-semibold'
                  : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
              }`}
            >
              <StickyNote className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                Notes{notes.length > 0 ? ` (${notes.length})` : ''}
              </span>
              {notes.length > 0 && (
                <span className="sm:hidden text-xs font-semibold tabular-nums">
                  {notes.length}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowZoomPopover(false);
                  setShowHighlightColorPopover(false);
                  setShowBrightnessPopover((v) => !v);
                }}
                aria-expanded={showBrightnessPopover}
                aria-label="Adjust reading brightness"
                className={`inline-flex h-[36px] w-[36px] sm:h-auto sm:w-auto sm:min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-full sm:px-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  showBrightnessPopover
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                    : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
                }`}
              >
                <SunMedium className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline tabular-nums">{settings.brightness}%</span>
              </button>

              {showBrightnessPopover && (
                <div
                  role="region"
                  aria-label="Brightness controls"
                  className="absolute bottom-14 left-1/2 z-40 w-60 -translate-x-1/2 sm:left-0 sm:translate-x-0 rounded-3xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] text-[var(--m3-on-surface)] p-4 shadow-xl space-y-3"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--m3-on-surface)]">
                    <label htmlFor="reader-brightness-slider">Reading Brightness</label>
                    <span className="tabular-nums">{settings.brightness}%</span>
                  </div>
                  <input
                    id="reader-brightness-slider"
                    type="range"
                    min={25}
                    max={100}
                    step={5}
                    value={settings.brightness}
                    onChange={(e) =>
                      onUpdateSettings({ brightness: Number(e.target.value) })
                    }
                    className="m3-slider w-full"
                  />
                  <div className="flex items-center justify-between gap-3 border-t border-[var(--m3-outline-variant)]/70 pt-3">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--m3-on-surface)]">
                      {effectiveDarkMode ? (
                        <Moon className="h-3.5 w-3.5 text-[var(--m3-primary)]" aria-hidden="true" />
                      ) : (
                        <Sun className="h-3.5 w-3.5 text-[var(--m3-on-surface-variant)]" aria-hidden="true" />
                      )}
                      Night mode
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={effectiveDarkMode}
                      aria-label="Toggle night mode"
                      data-testid="brightness-night-mode-toggle"
                      onClick={onToggleDarkMode}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] ${
                        effectiveDarkMode
                          ? 'border-[var(--m3-primary)] bg-[var(--m3-primary)]'
                          : 'border-[var(--m3-outline)] bg-[var(--m3-surface-highest)]'
                      }`}
                    >
                      <span
                        className={`inline-block rounded-full transition-transform ${
                          effectiveDarkMode
                            ? 'h-4 w-4 translate-x-5 bg-[var(--m3-on-primary)] shadow-xs'
                            : 'h-3 w-3 translate-x-1 bg-[var(--m3-outline)]'
                        }`}
                      />
                    </button>
                  </div>
                  <label className="flex items-center justify-between pt-0.5 text-xs text-[var(--m3-on-surface-variant)] cursor-pointer">
                    <span>Warm night filter</span>
                    <input
                      type="checkbox"
                      checked={settings.warmNightFilter}
                      onChange={(e) =>
                        onUpdateSettings({ warmNightFilter: e.target.checked })
                      }
                      className="h-4 w-4 accent-[var(--m3-primary)]"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowBrightnessPopover(false);
                  setShowHighlightColorPopover(false);
                  setShowZoomPopover((v) => !v);
                }}
                aria-expanded={showZoomPopover}
                aria-label={`Adjust page zoom (${zoomPercent}%)`}
                className={`inline-flex h-[36px] w-[36px] sm:h-auto sm:w-auto sm:min-h-[44px] items-center justify-center gap-1 sm:gap-2 rounded-full sm:px-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  showZoomPopover || Math.abs(zoomFactor - 1) > 0.01
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                    : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
                }`}
              >
                <ZoomIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline tabular-nums">{zoomPercent}%</span>
              </button>

              {showZoomPopover && (
                <div
                  role="region"
                  aria-label="Zoom controls"
                  className="absolute bottom-14 left-1/2 z-40 w-72 -translate-x-1/2 sm:left-0 sm:translate-x-0 rounded-3xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] text-[var(--m3-on-surface)] p-4 shadow-xl space-y-3"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--m3-on-surface)]">
                    <label htmlFor="reader-zoom-slider">Page Zoom</label>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums">{zoomPercent}%</span>
                      <button
                        type="button"
                        onClick={resetZoomAndPosition}
                        disabled={!hasCustomZoomOrPan}
                        className="rounded-full bg-[var(--m3-surface-container)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)] disabled:opacity-40"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustZoom(zoomFactor - 0.1)}
                      disabled={zoomFactor <= 0.75}
                      aria-label="Zoom out"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)] disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <input
                      id="reader-zoom-slider"
                      type="range"
                      min={75}
                      max={300}
                      step={5}
                      value={zoomPercent}
                      onChange={(e) => adjustZoom(Number(e.target.value) / 100)}
                      className="m3-slider w-full"
                    />
                    <button
                      type="button"
                      onClick={() => adjustZoom(zoomFactor + 0.1)}
                      disabled={zoomFactor >= 3.0}
                      aria-label="Zoom in"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)] disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  {isShowingDirectPdf && (
                    <div className="space-y-2 border-t border-[var(--m3-outline-variant)]/50 pt-2.5">
                      <button
                        type="button"
                        onClick={togglePdfPositionLock}
                        aria-pressed={pdfPositionLocked}
                        className={`flex min-h-[36px] w-full items-center justify-center gap-2 rounded-full border px-3 text-xs font-medium transition-colors ${
                          pdfPositionLocked
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-semibold'
                            : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
                        }`}
                      >
                        {pdfPositionLocked ? (
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {pdfPositionLocked
                          ? 'Position locked for all pages'
                          : 'Lock zoom & position for all pages'}
                      </button>
                      <p className="text-center text-[11px] text-[var(--m3-on-surface-variant)]">
                        {pdfPositionLocked
                          ? 'Swipe left or right to turn pages with this saved framing.'
                          : 'Pinch to zoom · Drag to adjust position · Lock to save for all pages.'}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {isShowingDirectPdf && (
              <button
                type="button"
                onClick={togglePdfPositionLock}
                aria-pressed={pdfPositionLocked}
                aria-label={
                  pdfPositionLocked
                    ? 'Unlock PDF page position'
                    : 'Lock PDF page position for all pages'
                }
                title={
                  pdfPositionLocked
                    ? 'Position locked for all pages (click to unlock)'
                    : 'Lock current zoom & page position for all pages'
                }
                className={`inline-flex h-[36px] w-[36px] sm:h-auto sm:w-auto sm:min-h-[44px] sm:min-w-[44px] items-center justify-center gap-1.5 rounded-full sm:px-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  pdfPositionLocked
                    ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] ring-1 ring-[var(--m3-primary)] font-semibold'
                    : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
                }`}
              >
                {pdfPositionLocked ? (
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Unlock className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {pdfPositionLocked ? 'Locked' : 'Lock'}
                </span>
              </button>
            )}

            {/* Offline Text-to-Speech (Read Aloud) Button */}
            <button
              type="button"
              onClick={handleBottomBarTtsClick}
              data-testid="reader-tts-button"
              aria-expanded={ttsState.barVisible || ttsState.setupOpen}
              aria-pressed={isTtsAudioActive(ttsState.phase)}
              aria-label={
                isTtsAudioActive(ttsState.phase)
                  ? ttsState.barVisible
                    ? 'Hide Read Aloud bar (audio continues)'
                    : 'Show Read Aloud bar (audio playing)'
                  : 'Read Aloud (Offline Text-to-Speech)'
              }
              title={
                isTtsAudioActive(ttsState.phase)
                  ? ttsState.barVisible
                    ? 'Hide TTS bar while audio keeps playing'
                    : 'Show TTS playback bar'
                  : 'Offline Text-to-Speech (Read Aloud)'
              }
              className={`relative inline-flex h-[36px] w-[36px] sm:h-auto sm:w-auto sm:min-h-[44px] sm:min-w-[44px] items-center justify-center gap-1.5 rounded-full sm:px-3.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                ttsState.barVisible || ttsState.setupOpen || isTtsAudioActive(ttsState.phase)
                  ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-semibold'
                  : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]'
              }`}
            >
              <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Read Aloud</span>
              {isTtsAudioActive(ttsState.phase) && !ttsState.barVisible && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--m3-on-primary)] ring-2 ring-[var(--m3-primary)] animate-pulse"
                />
              )}
            </button>
          </div>

          {/* Right Controls: Page Scrubber & Prev/Next Buttons */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <input
              type="range"
              min={0}
              max={Math.max(0, pages.length - 1)}
              value={book.currentPage}
              onChange={(e) => {
                const next = Number(e.target.value);
                triggerPageChange(next, next >= book.currentPage ? 'next' : 'prev');
              }}
              aria-label="Jump to page"
              className="m3-slider hidden md:block w-32 lg:w-44"
            />
            <span className="hidden sm:inline text-xs text-[var(--m3-on-surface-variant)] tabular-nums min-w-[92px] text-right">
              {pageLabel}
            </span>
            <span className="sm:hidden text-[11px] text-[var(--m3-on-surface-variant)] tabular-nums px-0.5">
              {(visibleIndices[0] ?? 0) + 1}/{pages.length}
            </span>

            <button
              type="button"
              onPointerDown={startNavLongPress}
              onPointerUp={cancelNavLongPress}
              onPointerLeave={cancelNavLongPress}
              onPointerCancel={cancelNavLongPress}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => handleNavButtonClick('prev')}
              aria-disabled={!canGoPrev}
              aria-label="Previous page (long press for search and page slider)"
              title="Previous page · Long-press for search & page slider"
              className={`flex h-[36px] w-[36px] sm:h-[44px] sm:w-[44px] select-none items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] transition-colors hover:bg-[var(--m3-surface-high)] ${
                !canGoPrev ? 'opacity-40' : ''
              }`}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onPointerDown={startNavLongPress}
              onPointerUp={cancelNavLongPress}
              onPointerLeave={cancelNavLongPress}
              onPointerCancel={cancelNavLongPress}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => handleNavButtonClick('next')}
              aria-disabled={!canGoNext}
              aria-label="Next page (long press for search and page slider)"
              title="Next page · Long-press for search & page slider"
              className={`flex h-[36px] w-[36px] sm:h-[44px] sm:w-[44px] select-none items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)] transition-opacity hover:opacity-95 ${
                !canGoNext ? 'opacity-40' : ''
              }`}
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Table of Contents Slide-over Drawer */}
      {showToc && (
        <div
          className="fixed inset-0 z-50 flex justify-start bg-black/45 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowToc(false);
          }}
        >
          <aside
            aria-label="Table of contents"
            className="flex h-full w-full max-w-sm flex-col bg-[var(--m3-surface)] text-[var(--m3-on-surface)] p-6 shadow-2xl border-r border-[var(--m3-outline-variant)]/60"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--m3-outline-variant)]/50">
              <div>
                <h2 className="text-lg font-semibold text-[var(--m3-on-surface)]">Contents</h2>
                <p className="text-xs text-[var(--m3-on-surface-variant)] truncate">
                  {book.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowToc(false)}
                aria-label="Close table of contents"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="mt-4 flex-1 overflow-y-auto space-y-1">
              {book.chapters.map((chapter, idx) => {
                const isActive =
                  chapter.startPage === visibleIndices[0] ||
                  (visibleIndices[1] !== undefined &&
                    chapter.startPage === visibleIndices[1]);
                return (
                  <button
                    key={`${chapter.title}-${idx}`}
                    type="button"
                    onClick={() => {
                      onPageChange(chapter.startPage);
                      setShowToc(false);
                    }}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-left text-sm transition-colors ${
                      isActive
                        ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                        : 'text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-low)]'
                    }`}
                  >
                    <span className="truncate">{chapter.title}</span>
                    <span className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums shrink-0">
                      p. {chapter.startPage + 1}
                    </span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Separate-File Notes Side Drawer */}
      {showNotesDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNotesDrawer(false);
          }}
        >
          <aside
            aria-label="Book notes"
            className="flex h-full w-full max-w-md flex-col bg-[var(--m3-surface)] text-[var(--m3-on-surface)] shadow-2xl border-l border-[var(--m3-outline-variant)]/60"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--m3-outline-variant)]/50">
              <div>
                <h2 className="text-lg font-semibold text-[var(--m3-on-surface)]">Notes (Separate Files)</h2>
                <p className="text-xs text-[var(--m3-on-surface-variant)]">
                  Each note is kept as its own standalone Markdown (.md) file
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNotesDrawer(false)}
                aria-label="Close notes panel"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* New Note Composer */}
            <form
              onSubmit={handleNoteSubmit}
              className="border-b border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-low)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--m3-on-surface)]">
                  New note for Page {notePageTarget + 1}
                </span>
                {visibleIndices.length === 2 && (
                  <div className="inline-flex gap-1">
                    {visibleIndices.map((idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setNotePageTarget(idx)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                          notePageTarget === idx
                            ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                            : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)]'
                        }`}
                      >
                        p. {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {draftQuote && (
                <div className="flex items-start justify-between gap-2 rounded-xl bg-[var(--m3-surface-container)] p-2.5 text-xs italic text-[var(--m3-on-surface-variant)]">
                  <span className="line-clamp-2">&ldquo;{draftQuote}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => setDraftQuote('')}
                    aria-label="Remove quoted passage"
                    className="shrink-0 hover:text-[var(--m3-on-surface)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <textarea
                ref={noteInputRef}
                rows={3}
                value={draftNoteText}
                onChange={(e) => {
                  setDraftNoteText(e.target.value);
                  if (noteFormError) setNoteFormError(null);
                }}
                placeholder="Write a reflection or annotation…"
                aria-label="Note content"
                className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] p-3 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)] focus:border-[var(--m3-primary)] focus:outline-none"
              />

              {noteFormError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {noteFormError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-5 text-xs font-semibold text-[var(--m3-on-primary)] hover:opacity-95"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Save Note File
                </button>

                {notes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadAllNotesAsSeparateFilesZip(notes, allBooks)
                    }
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--m3-outline-variant)] px-4 text-xs font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export ZIP
                  </button>
                )}
              </div>
            </form>

            {/* Saved Separate Note Files List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {notes.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--m3-on-surface-variant)]">
                  No note files for this book yet. Write one above to generate a standalone
                  Markdown note file.
                </div>
              ) : (
                notes.map((note) => (
                  <article
                    key={note.id}
                    className="rounded-2xl border border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-low)] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--m3-on-surface-variant)]">
                      <button
                        type="button"
                        onClick={() => {
                          onPageChange(note.pageNumber);
                          setShowNotesDrawer(false);
                        }}
                        className="font-semibold text-[var(--m3-primary)] hover:underline tabular-nums"
                      >
                        Page {note.pageNumber + 1}
                      </button>
                      <span
                        title={`${note.directory}/${note.filename}`}
                        className="truncate font-book-mono text-[11px]"
                      >
                        {note.filename}
                      </span>
                    </div>

                    {note.quote && (
                      <p className="rounded-lg bg-[var(--m3-surface-container)] px-3 py-2 text-xs italic text-[var(--m3-on-surface-variant)]">
                        &ldquo;{note.quote}&rdquo;
                      </p>
                    )}

                    <p className="text-sm leading-relaxed text-[var(--m3-on-surface)]">
                      {note.content}
                    </p>

                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={() => downloadSeparateNoteFile(note, book.author)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--m3-secondary-container)] px-3.5 text-xs font-semibold text-[var(--m3-on-secondary-container)] hover:opacity-90"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        Download .md
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteNote(note.id)}
                        aria-label={`Delete note ${note.filename}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Text Selection Handles + Floating Action Menu (Cancel / Remove highlight / Add a note) */}
      {activeTextSelection && activeTextSelection.handlesVisible && selectionGeometry && (
        <HighlightSelectionOverlay
          geometry={selectionGeometry}
          activeColor={activeTextSelection.color}
          swatches={HIGHLIGHT_SWATCHES}
          menuRef={selectionMenuRef}
          onDragHandleStart={handleSelectionHandleDragStart}
          onDragHandleMove={handleSelectionHandleDragMove}
          onDragHandleEnd={handleSelectionHandleDragEnd}
          onChangeColor={handleSelectionChangeColor}
          onConfirm={() => setActiveTextSelection(null)}
          onCancel={handleSelectionCancel}
          onRemoveHighlight={handleSelectionRemove}
          onAddNote={handleSelectionAddNote}
        />
      )}
      {/* Offline TTS Setup Modal (shown on first tap before TTS is configured) */}
      <TtsSetupModal
        isOpen={ttsState.setupOpen}
        settings={settings}
        onClose={() => setTtsState((prev) => ({ ...prev, setupOpen: false }))}
        onCompleteSetup={handleTtsSetupComplete}
      />
    </div>
  );
}
