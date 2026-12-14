export type BookFormat = 'epub' | 'pdf' | 'mobi';

export type PlatformStorageTarget = 'web' | 'android' | 'linux';

export type ThemeMode = 'system' | 'light' | 'dark';

export type AccentTheme = 'sage' | 'indigo' | 'clay' | 'teal';

export type AccentId = 'system' | AccentTheme;

export type PaperTheme = 'alabaster' | 'sepia' | 'sage-paper' | 'night-slate' | 'oled-black';

export type ReadingFont = 'lora' | 'source' | 'sans' | 'atkinson' | 'mono';

export type PageAnimationStyle = 'curl' | 'slide' | 'fade';

export type PageMarginPreset = 'compact' | 'standard' | 'wide';

export type HighlightColor = 'amber' | 'mint' | 'sky' | 'rose';

export type TtsEngineId = 'system' | 'piper' | 'kokoro';

export interface BookPage {
  pageNumber: number;
  chapterTitle: string;
  heading?: string;
  subheading?: string;
  paragraphs: string[];
  pdfImageDataUrl?: string;
  figureCaption?: string;
}

export interface BookChapter {
  title: string;
  startPage: number; // 0-indexed page number
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  description: string;
  coverUrl?: string;
  coverAccent: string;
  totalPages: number;
  currentPage: number; // 0-indexed
  addedAt: string;
  lastReadAt?: string;
  /**
   * On Web: path reference ONLY — binary file is never copied into storage.
   * On Android/Linux (QML): target path inside app-specific or Documents subfolder.
   */
  filePath: string;
  storageMode: 'web-path-only' | 'bundled-sample' | 'android-app-dir' | 'linux-documents';
  fileSizeBytes?: number;
  chapters: BookChapter[];
  /**
   * True when a web-imported book metadata record was restored from storage
   * after reload and needs re-selection because the web version does not copy files.
   */
  requiresRelink?: boolean;
  isSample?: boolean;
}

export interface Highlight {
  id: string;
  bookId: string;
  pageNumber: number; // 0-indexed
  paragraphIndex: number;
  startOffset?: number;
  endOffset?: number;
  excerpt: string;
  color: HighlightColor;
  createdAt: string;
}

export interface Bookmark {
  id: string;
  bookId: string;
  pageNumber: number; // 0-indexed
  label: string;
  createdAt: string;
}

export interface NoteFile {
  id: string;
  bookId: string;
  bookTitle: string;
  pageNumber: number; // 0-indexed
  filename: string; // e.g. "the-architecture-of-quiet-light_p02_n1a2b.md"
  directory: string; // e.g. "notes/the-architecture-of-quiet-light"
  quote?: string;
  highlightId?: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type MobileBooksPerRow = 1 | 2 | 3 | 4;

export interface ReaderSettings {
  themeMode: ThemeMode;
  accentId: AccentId;
  paperTheme: PaperTheme;
  fontFamily: ReadingFont;
  fontSize: number; // 14 - 28
  lineHeight: number; // 1.3 - 2.2
  textAlign: 'left' | 'justify';
  pageAnimationEnabled: boolean;
  pageAnimationStyle: PageAnimationStyle;
  autoTwoPageByWindowShape: boolean;
  manualSpreadMode: 'single' | 'double';
  pageMargins: PageMarginPreset;
  brightness: number; // 25 - 100
  warmNightFilter: boolean;
  mobileBooksPerRow: MobileBooksPerRow;
  swipePageTurnEnabled: boolean;
  directPdfRendering: boolean;
  readerZoom: number; // 0.75 - 3.0
  pdfPositionLocked: boolean;
  pdfPanX: number; // Normalized pan offset relative to viewport width
  pdfPanY: number; // Normalized pan offset relative to viewport height
  ttsConfigured: boolean;
  ttsEngine: TtsEngineId;
  ttsVoiceId: string;
  ttsRate: number; // 0.75 - 2.0
  ttsAutoAdvance: boolean;
}

export interface StoragePolicyResult {
  platform: PlatformStorageTarget;
  shouldCopyFile: boolean;
  targetDirectory: string | null;
  storedPath: string;
  policySummary: string;
}

export type AppSection = 'library' | 'notes';
