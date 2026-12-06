import { paginateChapters } from './readerRules';
import type { BookChapter, BookPage } from '../types/ebook';

export interface ParsedMobiBook {
  title: string;
  author: string;
  pages: BookPage[];
  chapters: BookChapter[];
}

/**
 * Decompresses a PalmDOC LZ77-compressed byte slice.
 * Used by standard unencrypted .mobi / .prc ebooks (compression === 2).
 */
export function decompressPalmDocLZ77(input: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;

  while (i < input.length) {
    const byte = input[i++];
    if (byte === 0x00 || (byte >= 0x09 && byte <= 0x7f)) {
      out.push(byte);
    } else if (byte >= 0x01 && byte <= 0x08) {
      // Next `byte` bytes are literal characters
      for (let k = 0; k < byte && i < input.length; k++) {
        out.push(input[i++]);
      }
    } else if (byte >= 0x80 && byte <= 0xbf) {
      // Distance-length pair encoded across 2 bytes
      if (i >= input.length) break;
      const next = input[i++];
      const combined = ((byte << 8) | next) & 0x3fff;
      const distance = combined >> 3;
      const length = (combined & 0x07) + 3;
      if (distance > 0 && distance <= out.length) {
        for (let k = 0; k < length; k++) {
          const srcIdx = out.length - distance;
          out.push(srcIdx >= 0 ? out[srcIdx] : 0x20);
        }
      }
    } else {
      // 0xC0 - 0xFF: space followed by (byte ^ 0x80)
      out.push(0x20);
      out.push(byte ^ 0x80);
    }
  }

  return new Uint8Array(out);
}

function decodeText(bytes: Uint8Array, encodingCode: number): string {
  try {
    const label = encodingCode === 1252 ? 'windows-1252' : 'utf-8';
    return new TextDecoder(label, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function readUint32(view: DataView, offset: number): number {
  if (offset + 4 > view.byteLength) return 0;
  return view.getUint32(offset, false);
}

function readUint16(view: DataView, offset: number): number {
  if (offset + 2 > view.byteLength) return 0;
  return view.getUint16(offset, false);
}

function stripHtmlToChapters(rawHtml: string, fallbackTitle: string) {
  const cleaned = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<mbp:pagebreak\s*\/?>/gi, '\n===CHAPTER_SPLIT===\n')
    .replace(/<(h1|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi, '\n===HEADING===$2===END_HEADING===\n')
    .replace(/<(p|div|br|li|blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const chapters: Array<{ title: string; paragraphs: string[] }> = [];
  let currentTitle = fallbackTitle;
  let currentParagraphs: string[] = [];

  for (const line of lines) {
    if (line === '===CHAPTER_SPLIT===') {
      if (currentParagraphs.length > 0) {
        chapters.push({ title: currentTitle, paragraphs: currentParagraphs });
        currentParagraphs = [];
        currentTitle = `Section ${chapters.length + 1}`;
      }
      continue;
    }

    const headingMatch = line.match(/^===HEADING===(.*?)===END_HEADING===$/);
    if (headingMatch) {
      const headingText = headingMatch[1].replace(/\s+/g, ' ').trim();
      if (currentParagraphs.length > 0) {
        chapters.push({ title: currentTitle, paragraphs: currentParagraphs });
        currentParagraphs = [];
      }
      if (headingText) currentTitle = headingText;
      continue;
    }

    if (line.length > 1) {
      currentParagraphs.push(line);
    }
  }

  if (currentParagraphs.length > 0) {
    chapters.push({ title: currentTitle, paragraphs: currentParagraphs });
  }

  return chapters;
}

/**
 * Parses an unencrypted MOBI / PRC binary ArrayBuffer into structured pages and chapters.
 */
export function parseMobiBuffer(buffer: ArrayBuffer, fallbackFileName: string): ParsedMobiBook {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const fallbackTitle = fallbackFileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');

  if (bytes.length < 86) {
    throw new Error('File is too small to be a valid MOBI archive.');
  }

  // PalmDB header: name (0..31), record count (76..77), record info list starts at 78
  const rawDbName = decodeText(bytes.slice(0, 32), 65001).replace(/\0.*$/, '').trim();
  const recordCount = readUint16(view, 76);

  if (recordCount < 2 || 78 + recordCount * 8 > bytes.length) {
    // Graceful fallback if user uploaded a plain-text test .mobi file
    const plain = decodeText(bytes, 65001).trim();
    if (plain.length > 0) {
      const chapters = stripHtmlToChapters(plain, fallbackTitle);
      const { pages, toc } = paginateChapters(chapters);
      return { title: fallbackTitle, author: 'Unknown Author', pages, chapters: toc };
    }
    throw new Error('Invalid PalmDB header in MOBI file.');
  }

  const recordOffsets: number[] = [];
  for (let i = 0; i < recordCount; i++) {
    recordOffsets.push(readUint32(view, 78 + i * 8));
  }

  const rec0Start = recordOffsets[0];
  const rec0End = recordOffsets[1] ?? bytes.length;
  if (rec0Start + 16 > bytes.length) {
    throw new Error('Corrupt MOBI record 0 header.');
  }

  const compression = readUint16(view, rec0Start);
  const textRecordCount = readUint16(view, rec0Start + 8);
  const encryptionType = readUint16(view, rec0Start + 12);

  if (encryptionType !== 0) {
    throw new Error('This MOBI file is DRM-encrypted and cannot be opened.');
  }

  // Parse MOBI header metadata if present
  let title = rawDbName || fallbackTitle;
  let author = 'Unknown Author';
  let textEncoding = 65001; // UTF-8 default
  let extraRecordFlags = 0;

  const magic = decodeText(bytes.slice(rec0Start + 16, rec0Start + 20), 65001);
  if (magic === 'MOBI' && rec0Start + 132 <= rec0End) {
    const mobiHeaderLen = readUint32(view, rec0Start + 20);
    textEncoding = readUint32(view, rec0Start + 28);
    const fullNameOffset = readUint32(view, rec0Start + 84);
    const fullNameLen = readUint32(view, rec0Start + 88);
    if (
      fullNameLen > 0 &&
      rec0Start + fullNameOffset + fullNameLen <= rec0End
    ) {
      const parsedName = decodeText(
        bytes.slice(rec0Start + fullNameOffset, rec0Start + fullNameOffset + fullNameLen),
        textEncoding
      ).trim();
      if (parsedName) title = parsedName;
    }

    if (mobiHeaderLen >= 228 && rec0Start + 244 <= rec0End) {
      extraRecordFlags = readUint16(view, rec0Start + 242);
    }

    // Check EXTH header for Author (record type 100)
    const exthFlags = readUint32(view, rec0Start + 128);
    if ((exthFlags & 0x40) !== 0) {
      const exthStart = rec0Start + 16 + mobiHeaderLen;
      if (exthStart + 12 <= rec0End) {
        const exthMagic = decodeText(bytes.slice(exthStart, exthStart + 4), 65001);
        if (exthMagic === 'EXTH') {
          const exthCount = readUint32(view, exthStart + 8);
          let cursor = exthStart + 12;
          for (let r = 0; r < exthCount && cursor + 8 <= rec0End; r++) {
            const recType = readUint32(view, cursor);
            const recLen = readUint32(view, cursor + 4);
            if (recLen < 8 || cursor + recLen > rec0End) break;
            if (recType === 100) {
              const authorStr = decodeText(
                bytes.slice(cursor + 8, cursor + recLen),
                textEncoding
              ).trim();
              if (authorStr) author = authorStr;
            }
            cursor += recLen;
          }
        }
      }
    }
  }

  const maxRecords = Math.min(textRecordCount, recordCount - 1);
  const chunks: Uint8Array[] = [];

  for (let i = 1; i <= maxRecords; i++) {
    const start = recordOffsets[i];
    const end = i + 1 < recordOffsets.length ? recordOffsets[i + 1] : bytes.length;
    if (start >= end || start >= bytes.length) continue;

    let slice = bytes.slice(start, Math.min(end, bytes.length));
    // Trim multibyte overlap trailing bytes when flagged
    if ((extraRecordFlags & 0x01) !== 0 && slice.length > 1) {
      const trailingSize = (slice[slice.length - 1] & 0x03) + 1;
      if (trailingSize < slice.length) {
        slice = slice.slice(0, slice.length - trailingSize);
      }
    }

    if (compression === 1) {
      chunks.push(slice);
    } else if (compression === 2) {
      chunks.push(decompressPalmDocLZ77(slice));
    } else {
      throw new Error(
        'Unsupported MOBI compression (HUFF/CDIC). Please convert to standard MOBI or EPUB.'
      );
    }
  }

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }

  const fullText = decodeText(combined, textEncoding);
  const chapters = stripHtmlToChapters(fullText, title);
  const { pages, toc } = paginateChapters(chapters);

  return {
    title,
    author,
    pages,
    chapters: toc,
  };
}
