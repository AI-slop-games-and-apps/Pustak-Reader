import { useRef, useState } from 'react';
import {
  clampPdfPanRatio,
  clampPdfZoom,
  computePinchFocalPan,
  computePinchZoom,
  resolvePdfDarkModePresentation,
} from '../lib/pdfViewport';
import type { PaperTheme } from '../types/ebook';

interface DirectPdfViewportProps {
  src: string;
  alt: string;
  zoom: number;
  panX: number;
  panY: number;
  locked: boolean;
  darkMode?: boolean;
  paperTheme?: PaperTheme;
  onViewportChange: (nextZoom: number, nextPanX: number, nextPanY: number) => void;
}

interface PointerPoint {
  x: number;
  y: number;
}

function getDistance(a: PointerPoint, b: PointerPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function getMidpoint(a: PointerPoint, b: PointerPoint): PointerPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function DirectPdfViewport({
  src,
  alt,
  zoom,
  panX,
  panY,
  locked,
  darkMode = false,
  paperTheme = 'alabaster',
  onViewportChange,
}: DirectPdfViewportProps) {
  const pdfPresentation = resolvePdfDarkModePresentation(darkMode, paperTheme);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef<Map<number, PointerPoint>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'drag' | 'pinch';
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startX: number;
    startY: number;
    startDist: number;
    startMidX: number;
    startMidY: number;
  }>({
    mode: 'none',
    startZoom: 1,
    startPanX: 0,
    startPanY: 0,
    startX: 0,
    startY: 0,
    startDist: 0,
    startMidX: 0,
    startMidY: 0,
  });
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (locked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Prevent BookReaderView horizontal swipe handler from competing while unlocked
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: 'drag',
        startZoom: zoom,
        startPanX: panX,
        startPanY: panY,
        startX: e.clientX,
        startY: e.clientY,
        startDist: 0,
        startMidX: e.clientX,
        startMidY: e.clientY,
      };
      setIsDragging(true);
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const mid = getMidpoint(p1, p2);
      gestureRef.current = {
        mode: 'pinch',
        startZoom: zoom,
        startPanX: panX,
        startPanY: panY,
        startX: mid.x,
        startY: mid.y,
        startDist: Math.max(1, getDistance(p1, p2)),
        startMidX: mid.x,
        startMidY: mid.y,
      };
      setIsDragging(false);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (locked || !pointersRef.current.has(e.pointerId)) return;
    e.stopPropagation();

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const g = gestureRef.current;

    if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = getDistance(p1, p2);
      const mid = getMidpoint(p1, p2);
      const nextZoom = computePinchZoom(g.startZoom, g.startDist, dist);
      const focalRelX = (g.startMidX - rect.left) / w - 0.5;
      const focalRelY = (g.startMidY - rect.top) / h - 0.5;
      const anchored = computePinchFocalPan(
        g.startPanX,
        g.startPanY,
        g.startZoom,
        nextZoom,
        focalRelX,
        focalRelY
      );
      const shifted = clampPdfPanRatio(
        anchored.panX + (mid.x - g.startMidX) / w,
        anchored.panY + (mid.y - g.startMidY) / h,
        nextZoom
      );
      onViewportChange(nextZoom, shifted.panX, shifted.panY);
      return;
    }

    if (g.mode === 'drag' && pointersRef.current.size === 1) {
      const dxRatio = (e.clientX - g.startX) / w;
      const dyRatio = (e.clientY - g.startY) / h;
      const nextPan = clampPdfPanRatio(
        g.startPanX + dxRatio,
        g.startPanY + dyRatio,
        zoom
      );
      onViewportChange(zoom, nextPan.panX, nextPan.panY);
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    pointersRef.current.delete(e.pointerId);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (pointersRef.current.size === 1) {
      const [remaining] = Array.from(pointersRef.current.values());
      gestureRef.current = {
        mode: 'drag',
        startZoom: zoom,
        startPanX: panX,
        startPanY: panY,
        startX: remaining.x,
        startY: remaining.y,
        startDist: 0,
        startMidX: remaining.x,
        startMidY: remaining.y,
      };
      setIsDragging(true);
    } else if (pointersRef.current.size === 0) {
      gestureRef.current.mode = 'none';
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (locked || (!e.ctrlKey && !e.metaKey)) return;
    e.preventDefault();
    const el = containerRef.current;
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    const nextZoom = clampPdfZoom(zoom + delta);
    if (!el) {
      const clamped = clampPdfPanRatio(panX, panY, nextZoom);
      onViewportChange(nextZoom, clamped.panX, clamped.panY);
      return;
    }
    const rect = el.getBoundingClientRect();
    const focalRelX = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const focalRelY = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    const nextPan = computePinchFocalPan(
      panX,
      panY,
      zoom,
      nextZoom,
      focalRelX,
      focalRelY
    );
    onViewportChange(nextZoom, nextPan.panX, nextPan.panY);
  };

  return (
    <div
      ref={containerRef}
      data-testid="direct-pdf-viewport"
      data-locked={String(locked)}
      data-pdf-dark-mode={String(pdfPresentation.inverted)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onWheel={handleWheel}
      style={{
        touchAction: locked ? 'pan-y' : 'none',
        contain: 'paint',
        backgroundColor: pdfPresentation.backdropColor,
      }}
      className={`relative isolate flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-xl border select-none transition-colors duration-200 ${
        pdfPresentation.inverted ? 'border-white/10' : 'border-black/10'
      } ${
        locked ? 'cursor-default' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        style={{
          transform: `translate3d(${panX * 100}%, ${panY * 100}%, 0) scale(${zoom})`,
          transformOrigin: 'center center',
          filter: pdfPresentation.cssFilter,
        }}
        className="max-h-full max-w-full object-contain pointer-events-none will-change-transform transition-[filter] duration-200"
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ${
          pdfPresentation.inverted ? 'ring-white/10' : 'ring-black/10'
        }`}
      />
    </div>
  );
}
