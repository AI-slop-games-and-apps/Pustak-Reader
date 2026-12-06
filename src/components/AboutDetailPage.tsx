import { ArrowLeft, X } from 'lucide-react';
import { QmlProjectView } from './QmlProjectView';

export type AboutSectionId = 'storage' | 'app' | 'license' | 'sources';

interface AboutDetailPageProps {
  section: AboutSectionId;
  onBack: () => void;
  onCloseAll: () => void;
}

const SECTION_TITLES: Record<AboutSectionId, string> = {
  storage: 'Storage Policy',
  app: 'About Pustak Reader',
  license: 'License (GPLv3)',
  sources: 'QML & C++ Sources',
};

export function AboutDetailPage({
  section,
  onBack,
  onCloseAll,
}: AboutDetailPageProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-detail-page-title"
      className="fixed inset-0 z-[60] flex flex-col bg-[var(--m3-surface)] text-[var(--m3-on-surface)]"
    >
      {/* Full-page Material 3 Top App Bar */}
      <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface)]/95 px-3 sm:px-6 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to About settings"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-sm font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)] transition-colors"
          >
            <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <h1
            id="about-detail-page-title"
            className="truncate text-lg sm:text-xl font-semibold tracking-tight text-[var(--m3-on-surface)]"
          >
            {SECTION_TITLES[section]}
          </h1>
        </div>

        <button
          type="button"
          onClick={onCloseAll}
          aria-label="Close settings"
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)] transition-colors"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {/* Scrollable full-page body */}
      <div className="flex-1 overflow-y-auto">
        {section === 'storage' && (
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10 space-y-8">
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                Cross-Platform File Storage Policy
              </h2>
              <p className="text-sm sm:text-base text-[var(--m3-on-surface-variant)] leading-relaxed">
                Pustak Reader adapts how books and notes are persisted to match the storage guarantees of each target platform without duplicating files unnecessarily.
              </p>
            </div>

            <dl className="divide-y divide-[var(--m3-outline-variant)]/50 rounded-3xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 px-5 sm:px-6">
              <div className="py-5 space-y-1.5">
                <dt className="text-base font-semibold text-[var(--m3-primary)]">
                  Web (Active Runtime) — Path Reference Only
                </dt>
                <dd className="text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  The browser version never writes duplicate copies of EPUB, MOBI, or PDF binaries into local storage. Only lightweight library metadata, reading position, and the original file path reference are kept locally.
                </dd>
              </div>

              <div className="py-5 space-y-1.5">
                <dt className="text-base font-semibold text-[var(--m3-on-surface)]">
                  Android (Qt 6 / QML Build) — App-Specific Directory
                </dt>
                <dd className="text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  When a user selects a PDF, EPUB, or MOBI file on Android, Pustak Reader copies it into the dedicated app-specific folder so offline reading stays reliable across restarts:
                </dd>
                <dd className="pt-1 font-book-mono text-xs sm:text-sm text-[var(--m3-on-surface)]">
                  /Android/data/io.pustakreader.app/files/Books/
                </dd>
              </div>

              <div className="py-5 space-y-1.5">
                <dt className="text-base font-semibold text-[var(--m3-on-surface)]">
                  Linux Desktop (Qt 6 / QML Build) — Documents Subfolder
                </dt>
                <dd className="text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  On Linux, selected ebooks are copied into a dedicated subfolder under the user&apos;s Documents directory for straightforward backup and file management:
                </dd>
                <dd className="pt-1 font-book-mono text-xs sm:text-sm text-[var(--m3-on-surface)]">
                  ~/Documents/PustakReader/Books/
                </dd>
              </div>

              <div className="py-5 space-y-1.5">
                <dt className="text-base font-semibold text-[var(--m3-on-surface)]">
                  Standalone Notes Files (.md)
                </dt>
                <dd className="text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  Every reading note is saved as an individual Markdown (.md) file linked to its book and page number, making notes easy to read, export, or archive outside the reader.
                </dd>
              </div>
            </dl>
          </div>
        )}

        {section === 'app' && (
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10 space-y-8">
            <div className="space-y-3">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                Pustak Reader
              </h2>
              <p className="text-sm sm:text-base text-[var(--m3-on-surface-variant)] leading-relaxed">
                Pustak Reader is a calm, distraction-free ebook reader crafted with Material Design 3 principles for reading across Web, Android, and Linux. It opens major ebook formats—EPUB, MOBI, and PDF—in an editorial reading canvas tailored to your screen size and lighting environment.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section className="rounded-3xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-5 space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Major Ebook Formats
                </h3>
                <p className="text-xs sm:text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  Load and organize EPUB, MOBI, and PDF volumes from your device, filter by format, search your catalog, and remove or restore books anytime.
                </p>
              </section>

              <section className="rounded-3xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-5 space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Adaptive 1-Page &amp; 2-Page Spread
                </h3>
                <p className="text-xs sm:text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  Automatically switches between a classic 2-page book spread on wide landscape screens and a focused 1-page layout on portrait windows—or lock your preferred mode in Layout settings.
                </p>
              </section>

              <section className="rounded-3xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-5 space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Tactile Page Turns &amp; Night Reading
                </h3>
                <p className="text-xs sm:text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  Includes optional 3D curl, slide, and crossfade transitions plus interactive touch page-swipe turning on phones, alongside dark mode, OLED paper themes, warm amber filtering, and in-book brightness controls.
                </p>
              </section>

              <section className="rounded-3xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-5 space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Highlights &amp; Separate Note Files
                </h3>
                <p className="text-xs sm:text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
                  Highlight passages directly on the page and record reading reflections stored as individual Markdown files so your annotations remain portable.
                </p>
              </section>
            </div>
          </div>
        )}

        {section === 'license' && (
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10 space-y-8">
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                GNU General Public License v3.0
              </h2>
              <p className="font-book-mono text-xs sm:text-sm text-[var(--m3-primary)]">
                SPDX-License-Identifier: GPL-3.0-or-later
              </p>
            </div>

            <div className="rounded-3xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-6 space-y-5 text-sm text-[var(--m3-on-surface-variant)] leading-relaxed">
              <p className="text-[var(--m3-on-surface)] font-medium">
                Pustak Reader is free and open-source software distributed under the terms of the GNU General Public License, version 3 (GPLv3), or any later version published by the Free Software Foundation.
              </p>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Core Freedoms
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>Run the application on Web, Android, Linux, or any other system for any purpose.</li>
                  <li>Inspect the complete source code (available in the Sources section) and adapt it to your reading workflow.</li>
                  <li>Share unmodified copies with others freely.</li>
                  <li>Distribute improved or modified versions to the community.</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  Copyleft Conditions
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>Any distributed derivative work must also be licensed under GPLv3 so downstream users retain the same freedoms.</li>
                  <li>Distributions must include copyright notices, change notices, and corresponding source code access.</li>
                  <li>The software is provided as-is without express or implied warranty.</li>
                </ul>
              </div>

              <div className="border-t border-[var(--m3-outline-variant)]/50 pt-4 text-xs sm:text-sm">
                <p>
                  Official license text reference:{' '}
                  <a
                    href="https://www.gnu.org/licenses/gpl-3.0.en.html"
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-[var(--m3-primary)] underline underline-offset-4 hover:opacity-85"
                  >
                    https://www.gnu.org/licenses/gpl-3.0.en.html
                  </a>
                </p>
              </div>
            </div>
          </div>
        )}

        {section === 'sources' && <QmlProjectView />}
      </div>
    </div>
  );
}
