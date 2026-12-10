import { Check, StickyNote, Trash2, X } from 'lucide-react';
import type { HighlightColor } from '../types/ebook';

export interface SelectionHandleGeometry {
  startX: number;
  startTop: number;
  startBottom: number;
  endX: number;
  endTop: number;
  endBottom: number;
  minLeft: number;
  maxRight: number;
  minTop: number;
  maxBottom: number;
}

interface HighlightSwatchOption {
  id: HighlightColor;
  label: string;
  dotColor: string;
}

interface HighlightSelectionOverlayProps {
  geometry: SelectionHandleGeometry;
  activeColor: HighlightColor;
  swatches: HighlightSwatchOption[];
  menuRef: React.RefObject<HTMLDivElement | null>;
  onDragHandleStart: (
    handle: 'start' | 'end',
    e: React.PointerEvent<HTMLDivElement>
  ) => void;
  onDragHandleMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDragHandleEnd: (e: React.PointerEvent<HTMLDivElement>) => void;
  onChangeColor: (color: HighlightColor) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRemoveHighlight: () => void;
  onAddNote: () => void;
}

export function HighlightSelectionOverlay({
  geometry,
  activeColor,
  swatches,
  menuRef,
  onDragHandleStart,
  onDragHandleMove,
  onDragHandleEnd,
  onChangeColor,
  onConfirm,
  onCancel,
  onRemoveHighlight,
  onAddNote,
}: HighlightSelectionOverlayProps) {
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

  const activeSwatch = swatches.find((s) => s.id === activeColor) ?? swatches[0];
  const handleColor = activeSwatch?.dotColor ?? '#eab308';

  const menuApproxW = Math.min(356, viewportW - 24);
  const centerX = (geometry.minLeft + geometry.maxRight) / 2;
  const menuLeft = Math.max(
    12,
    Math.min(viewportW - menuApproxW - 12, centerX - menuApproxW / 2)
  );

  // Place cleanly below the teardrop selection handles; flip above only if it would overlap the bottom bar
  const preferredTop = geometry.maxBottom + 34;
  const bottomToolbarReserved = 82;
  const estimatedMenuH = 92;
  const menuTop =
    preferredTop + estimatedMenuH <= viewportH - bottomToolbarReserved
      ? preferredTop
      : Math.max(66, geometry.minTop - estimatedMenuH - 12);

  return (
    <div
      data-testid="highlight-selection-overlay"
      className="pointer-events-none fixed inset-0 z-40"
    >
      {/* Start vertical selection caret */}
      <div
        aria-hidden="true"
        style={{
          left: `${geometry.startX - 1}px`,
          top: `${geometry.startTop}px`,
          height: `${Math.max(14, geometry.startBottom - geometry.startTop)}px`,
          backgroundColor: handleColor,
        }}
        className="pointer-events-none fixed w-[2px] rounded-full"
      />

      {/* End vertical selection caret */}
      <div
        aria-hidden="true"
        style={{
          left: `${geometry.endX - 1}px`,
          top: `${geometry.endTop}px`,
          height: `${Math.max(14, geometry.endBottom - geometry.endTop)}px`,
          backgroundColor: handleColor,
        }}
        className="pointer-events-none fixed w-[2px] rounded-full"
      />

      {/* Draggable Start Teardrop Handle (beginning of word/selection) */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Selection start handle"
        data-testid="selection-handle-start"
        onPointerDown={(e) => onDragHandleStart('start', e)}
        onPointerMove={onDragHandleMove}
        onPointerUp={onDragHandleEnd}
        onPointerCancel={onDragHandleEnd}
        style={{
          left: `${geometry.startX - 24}px`,
          top: `${geometry.startBottom - 4}px`,
          touchAction: 'none',
        }}
        className="pointer-events-auto fixed flex h-10 w-10 cursor-ew-resize select-none items-start justify-end pr-2 pt-1"
      >
        <span
          style={{ backgroundColor: handleColor }}
          className="block h-5 w-5 rounded-full rounded-tr-none border-2 border-white shadow-md dark:border-stone-900"
        />
      </div>

      {/* Draggable End Teardrop Handle (end of word/selection) */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Selection end handle"
        data-testid="selection-handle-end"
        onPointerDown={(e) => onDragHandleStart('end', e)}
        onPointerMove={onDragHandleMove}
        onPointerUp={onDragHandleEnd}
        onPointerCancel={onDragHandleEnd}
        style={{
          left: `${geometry.endX - 16}px`,
          top: `${geometry.endBottom - 4}px`,
          touchAction: 'none',
        }}
        className="pointer-events-auto fixed flex h-10 w-10 cursor-ew-resize select-none items-start justify-start pl-2 pt-1"
      >
        <span
          style={{ backgroundColor: handleColor }}
          className="block h-5 w-5 rounded-full rounded-tl-none border-2 border-white shadow-md dark:border-stone-900"
        />
      </div>

      {/* Floating Action Menu below the selection: Color switcher + Cancel / Remove highlight / Add a note */}
      <div
        ref={menuRef}
        role="toolbar"
        aria-label="Highlight selection actions"
        data-testid="highlight-selection-menu"
        style={{
          left: `${menuLeft}px`,
          top: `${menuTop}px`,
          width: `${menuApproxW}px`,
        }}
        className="pointer-events-auto fixed rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface)] p-2 shadow-2xl space-y-2"
      >
        {/* Top strip: live color dots + Done check */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5" role="group" aria-label="Highlight color">
            {swatches.map((sw) => {
              const selected = sw.id === activeColor;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => onChangeColor(sw.id)}
                  aria-label={`Highlight color ${sw.label}`}
                  aria-pressed={selected}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform ${
                    selected
                      ? 'ring-2 ring-[var(--m3-on-surface)] ring-offset-1 ring-offset-[var(--m3-surface)] scale-105'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <span
                    style={{ backgroundColor: sw.dotColor }}
                    className="h-4 w-4 rounded-full"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onConfirm}
            aria-label="Done highlighting"
            title="Keep highlight"
            className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--m3-primary)] px-2.5 text-[11px] font-semibold text-[var(--m3-on-primary)] hover:opacity-95"
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            Done
          </button>
        </div>

        {/* Main action buttons below: Cancel / Remove highlight / Add a note */}
        <div className="flex items-center justify-between gap-1 border-t border-[var(--m3-outline-variant)]/50 pt-1.5">
          <button
            type="button"
            data-testid="highlight-menu-cancel"
            onClick={onCancel}
            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-xl px-2 text-xs font-medium text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-high)] hover:text-[var(--m3-on-surface)] transition-colors whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Cancel
          </button>

          <button
            type="button"
            data-testid="highlight-menu-remove"
            onClick={onRemoveHighlight}
            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-xl px-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/12 transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Remove highlight
          </button>

          <button
            type="button"
            data-testid="highlight-menu-add-note"
            onClick={onAddNote}
            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--m3-secondary-container)] px-2 text-xs font-semibold text-[var(--m3-on-secondary-container)] hover:opacity-95 transition-opacity whitespace-nowrap"
          >
            <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Add a note
          </button>
        </div>
      </div>
    </div>
  );
}
