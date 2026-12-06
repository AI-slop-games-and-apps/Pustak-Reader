import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { QML_PROJECT_FILES } from '../data/qmlProjectFiles';

export function QmlProjectView() {
  const [selectedPath, setSelectedPath] = useState(QML_PROJECT_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const activeFile =
    QML_PROJECT_FILES.find((f) => f.path === selectedPath) ?? QML_PROJECT_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in some sandbox contexts
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 pb-20">
      <section className="space-y-1.5">
        <h1 className="text-3xl font-semibold tracking-tight text-[var(--m3-on-surface)]">
          Qt 6 / QML Multi-Platform Source
        </h1>
        <p className="text-sm text-[var(--m3-on-surface-variant)] max-w-2xl">
          Companion Qt 6.7+ Material 3 QML and C++ project targeting WebAssembly, Android, and Linux — implementing Documents/AppData copying on native builds and path-only storage on Web.
        </p>
      </section>

      {/* Platform Storage Architecture Summary */}
      <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-4">
          <h2 className="text-sm font-semibold text-[var(--m3-on-surface)]">Web / WebAssembly</h2>
          <p className="mt-1 text-xs text-[var(--m3-on-surface-variant)] leading-relaxed">
            Stores only the file path reference (<span className="font-book-mono">Q_OS_WASM</span>). Never duplicates EPUB, MOBI, or PDF binaries.
          </p>
        </div>
        <div className="rounded-2xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-4">
          <h2 className="text-sm font-semibold text-[var(--m3-on-surface)]">Android (Material 3)</h2>
          <p className="mt-1 text-xs text-[var(--m3-on-surface-variant)] leading-relaxed">
            Copies selected books into <span className="font-book-mono">AppDataLocation/Books</span> and writes each note as a separate <span className="font-book-mono">.md</span> file.
          </p>
        </div>
        <div className="rounded-2xl bg-[var(--m3-surface-low)] border border-[var(--m3-outline-variant)]/50 p-4">
          <h2 className="text-sm font-semibold text-[var(--m3-on-surface)]">Linux Desktop</h2>
          <p className="mt-1 text-xs text-[var(--m3-on-surface-variant)] leading-relaxed">
            Copies selected books into <span className="font-book-mono">~/Documents/PustakReader/Books</span> with adaptive 2-page spread on wide windows.
          </p>
        </div>
      </section>

      {/* File Selector & Code Viewer */}
      <section className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside
          aria-label="QML project files"
          className="lg:col-span-4 space-y-1.5"
        >
          {QML_PROJECT_FILES.map((file) => {
            const active = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full rounded-2xl border px-4 py-3 text-left transition-colors ${
                  active
                    ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                    : 'border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]'
                }`}
              >
                <p className="font-book-mono text-xs font-semibold">{file.path}</p>
                <p className="mt-1 text-xs opacity-80 line-clamp-2">{file.summary}</p>
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-8 flex flex-col overflow-hidden rounded-[22px] border border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-low)]">
          <div className="flex items-center justify-between border-b border-[var(--m3-outline-variant)]/50 px-5 py-3">
            <span className="font-book-mono text-xs font-semibold text-[var(--m3-on-surface)]">
              {activeFile.path}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--m3-surface-container)] px-3.5 text-xs font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-high)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy source
                </>
              )}
            </button>
          </div>
          <pre className="max-h-[560px] overflow-auto p-5 font-book-mono text-xs leading-relaxed text-[var(--m3-on-surface)]">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </section>
    </main>
  );
}
