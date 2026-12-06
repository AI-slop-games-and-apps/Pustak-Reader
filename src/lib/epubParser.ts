import JSZip from 'jszip';
import { paginateChapters } from './readerRules';
import type { BookChapter, BookPage } from '../types/ebook';

export interface ParsedEpubBook {
  title: string;
  author: string;
  description: string;
  coverUrl?: string;
  pages: BookPage[];
  chapters: BookChapter[];
}

function resolveRelativePath(baseDir: string, relativePath: string): string {
  const cleanRel = relativePath.split('#')[0].replace(/^\//, '');
  if (!baseDir) return cleanRel;
  const parts = `${baseDir}/${cleanRel}`.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function extractXmlTagText(xml: string, tagName: string): string {
  const regex = new RegExp(`<(?:[a-z0-9]+:)?${tagName}[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9]+:)?${tagName}>`, 'i');
  const match = xml.match(regex);
  if (!match) return '';
  return match[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractChapterTextFromXhtml(xhtml: string, fallbackTitle: string): {
  title: string;
  paragraphs: string[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xhtml, 'application/xhtml+xml');
  const parseError = doc.querySelector('parsererror');
  const workingDoc = parseError
    ? parser.parseFromString(xhtml, 'text/html')
    : doc;

  const headingEl = workingDoc.querySelector('h1, h2, h3, title');
  const title = headingEl?.textContent?.replace(/\s+/g, ' ').trim() || fallbackTitle;

  const blocks = Array.from(
    workingDoc.querySelectorAll('p, blockquote, li, h2, h3, h4')
  )
    .map((el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .filter((text) => text.length > 0 && text !== title);

  if (blocks.length > 0) {
    return { title, paragraphs: blocks };
  }

  const bodyText = workingDoc.body?.textContent ?? '';
  const fallbackParas = bodyText
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 2);

  return { title, paragraphs: fallbackParas };
}

/**
 * Parses a standard .epub ZIP archive completely client-side using JSZip.
 */
export async function parseEpubFile(file: File): Promise<ParsedEpubBook> {
  const zip = await JSZip.loadAsync(file);
  const fallbackTitle = file.name.replace(/\.epub$/i, '').replace(/[-_]+/g, ' ');

  // 1. Locate OPF path from META-INF/container.xml
  let opfPath = '';
  const containerFile = zip.file('META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('text');
    const match = containerXml.match(/full-path=["']([^"']+)["']/i);
    if (match) opfPath = match[1];
  }

  if (!opfPath) {
    const anyOpf = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith('.opf'));
    if (anyOpf) opfPath = anyOpf;
  }

  if (!opfPath || !zip.file(opfPath)) {
    throw new Error('Could not locate package OPF manifest inside this EPUB archive.');
  }

  const opfXml = await zip.file(opfPath)!.async('text');
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

  const title = extractXmlTagText(opfXml, 'title') || fallbackTitle;
  const author = extractXmlTagText(opfXml, 'creator') || 'Unknown Author';
  const description =
    extractXmlTagText(opfXml, 'description') ||
    'Loaded directly from local EPUB archive without duplicating the file.';

  // 2. Parse manifest items (id -> { href, mediaType, properties })
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemRegex = /<item\b([^>]+)\/?>/gi;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemRegex.exec(opfXml)) !== null) {
    const attrs = itemMatch[1];
    const id = attrs.match(/id=["']([^"']+)["']/i)?.[1];
    const href = attrs.match(/href=["']([^"']+)["']/i)?.[1];
    const mediaType = attrs.match(/media-type=["']([^"']+)["']/i)?.[1] ?? '';
    const properties = attrs.match(/properties=["']([^"']+)["']/i)?.[1] ?? '';
    if (id && href) {
      manifest.set(id, { href: decodeURIComponent(href), mediaType, properties });
    }
  }

  // 3. Attempt to extract cover image as transient in-memory data URL
  let coverUrl: string | undefined;
  const coverMetaId = opfXml.match(/<meta\b[^>]*name=["']cover["'][^>]*content=["']([^"']+)["']/i)?.[1];
  const coverEntry =
    (coverMetaId && manifest.get(coverMetaId)) ||
    Array.from(manifest.values()).find(
      (m) => m.properties.includes('cover-image') || (m.mediaType.startsWith('image/') && /cover/i.test(m.href))
    );

  if (coverEntry) {
    const resolvedCover = resolveRelativePath(opfDir, coverEntry.href);
    const coverFile = zip.file(resolvedCover);
    if (coverFile) {
      const base64 = await coverFile.async('base64');
      coverUrl = `data:${coverEntry.mediaType || 'image/jpeg'};base64,${base64}`;
    }
  }

  // 4. Parse spine order
  const spineIds: string[] = [];
  const spineRegex = /<itemref\b[^>]*idref=["']([^"']+)["']/gi;
  let spineMatch: RegExpExecArray | null;
  while ((spineMatch = spineRegex.exec(opfXml)) !== null) {
    spineIds.push(spineMatch[1]);
  }

  const chapterData: Array<{ title: string; paragraphs: string[] }> = [];
  for (let i = 0; i < spineIds.length; i++) {
    const entry = manifest.get(spineIds[i]);
    if (!entry) continue;
    const resolvedPath = resolveRelativePath(opfDir, entry.href);
    const chapterFile = zip.file(resolvedPath);
    if (!chapterFile) continue;

    const xhtml = await chapterFile.async('text');
    const extracted = extractChapterTextFromXhtml(xhtml, `Chapter ${chapterData.length + 1}`);
    if (extracted.paragraphs.length > 0) {
      chapterData.push(extracted);
    }
  }

  const { pages, toc } = paginateChapters(chapterData);

  return {
    title,
    author,
    description,
    coverUrl,
    pages,
    chapters: toc,
  };
}
