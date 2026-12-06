import type { PaperTheme } from '../types/ebook';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const SYSTEM_PALETTE_CSS_VARS = [
  '--m3-surface',
  '--m3-surface-low',
  '--m3-surface-container',
  '--m3-surface-high',
  '--m3-surface-highest',
  '--m3-primary',
  '--m3-on-primary',
  '--m3-primary-container',
  '--m3-on-primary-container',
  '--m3-secondary-container',
  '--m3-on-secondary-container',
] as const;

/**
 * Determines the linked dark/light mode state whenever a reading paper surface is selected.
 * Night Slate and OLED Black switch to dark theme; light paper surfaces switch back to light theme.
 */
export function resolvePaperThemeSelection(paperTheme: PaperTheme): {
  paperTheme: PaperTheme;
  darkMode: boolean;
} {
  const isDarkPaper = paperTheme === 'night-slate' || paperTheme === 'oled-black';
  return {
    paperTheme,
    darkMode: isDarkPaper,
  };
}

/**
 * Parses computed CSS rgb()/rgba() or #rrggbb color strings into integer RGB channels.
 */
export function parseCssRgb(input: string): RgbColor | null {
  const trimmed = input.trim().toLowerCase();

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?%?))?\s*\)$/
  );
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
    const alphaRaw = rgbMatch[4];
    if (alphaRaw !== undefined) {
      const alpha = alphaRaw.endsWith('%')
        ? Number(alphaRaw.slice(0, -1)) / 100
        : Number(alphaRaw);
      if (alpha === 0) return null;
    }
    return { r, g, b };
  }

  const hexMatch = trimmed.match(/^#([0-9a-f]{6})$/);
  if (hexMatch) {
    const hex = hexMatch[1];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  }

  return null;
}

/**
 * Converts RGB (0-255) to HSL (h: 0-360, s: 0-100, l: 0-100).
 */
export function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  return {
    h,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/**
 * Converts HSL (h: 0-360, s: 0-100, l: 0-100) to #rrggbb hex string.
 */
export function hslToHex(h: number, s: number, l: number): string {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const hue = ((h % 360) + 360) % 360;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = ln - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Derives a subtle, high-contrast Material 3 tonal token palette from an OS/system
 * accent color (Android Material You / Linux desktop accent) for either light or dark mode.
 */
export function deriveSystemPaletteTokens(
  seedRgb: RgbColor,
  darkMode: boolean
): Record<(typeof SYSTEM_PALETTE_CSS_VARS)[number], string> {
  const { h, s } = rgbToHsl(seedRgb);
  const isAchromatic = s < 8;
  const surfaceSat = isAchromatic ? 3 : clamp(Math.round(s * 0.22), 8, 16);
  const primarySat = isAchromatic ? 8 : clamp(s, 34, 62);
  const secondarySat = isAchromatic ? 6 : clamp(Math.round(s * 0.45), 18, 36);

  if (darkMode) {
    return {
      '--m3-surface': hslToHex(h, surfaceSat, 7.5),
      '--m3-surface-low': hslToHex(h, surfaceSat, 10.5),
      '--m3-surface-container': hslToHex(h, surfaceSat, 13),
      '--m3-surface-high': hslToHex(h, surfaceSat, 16.5),
      '--m3-surface-highest': hslToHex(h, surfaceSat, 20.5),
      '--m3-primary': hslToHex(h, isAchromatic ? 10 : clamp(s, 42, 74), 76),
      '--m3-on-primary': hslToHex(h, primarySat, 15),
      '--m3-primary-container': hslToHex(h, primarySat, 26),
      '--m3-on-primary-container': hslToHex(h, isAchromatic ? 12 : clamp(s, 44, 76), 90),
      '--m3-secondary-container': hslToHex(h, secondarySat, 22),
      '--m3-on-secondary-container': hslToHex(h, secondarySat, 90),
    };
  }

  return {
    '--m3-surface': hslToHex(h, surfaceSat, 97.5),
    '--m3-surface-low': hslToHex(h, surfaceSat, 95),
    '--m3-surface-container': hslToHex(h, surfaceSat, 92.5),
    '--m3-surface-high': hslToHex(h, surfaceSat, 89.5),
    '--m3-surface-highest': hslToHex(h, surfaceSat, 86),
    '--m3-primary': hslToHex(h, primarySat, 36),
    '--m3-on-primary': '#ffffff',
    '--m3-primary-container': hslToHex(h, isAchromatic ? 10 : clamp(s, 36, 66), 88),
    '--m3-on-primary-container': hslToHex(h, primarySat, 16),
    '--m3-secondary-container': hslToHex(h, secondarySat, 89),
    '--m3-on-secondary-container': hslToHex(h, secondarySat, 18),
  };
}

/**
 * Probes the running browser/OS for its native system accent color
 * (Android Material You dynamic color, Linux GTK/KDE portal accent, etc.)
 * via CSS System Colors (`AccentColor` with `Highlight` fallback).
 */
export function detectSystemAccentRgb(): RgbColor | null {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
    return null;
  }

  const candidates = ['AccentColor', 'Highlight'];
  for (const keyword of candidates) {
    if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
      if (!CSS.supports('color', keyword)) continue;
    }

    const probe = document.createElement('span');
    probe.style.position = 'fixed';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.color = keyword;
    document.body.appendChild(probe);
    const computed = window.getComputedStyle(probe).color;
    document.body.removeChild(probe);

    const parsed = parseCssRgb(computed);
    if (parsed) {
      return parsed;
    }
  }

  return null;
}

/**
 * Applies or clears system-derived Material 3 CSS variables on the root element.
 * Returns the resolved hex swatch of the system accent when active, or null otherwise.
 */
export function syncSystemPaletteOnRoot(
  root: HTMLElement,
  enabled: boolean,
  darkMode: boolean
): string | null {
  if (!enabled) {
    for (const varName of SYSTEM_PALETTE_CSS_VARS) {
      root.style.removeProperty(varName);
    }
    root.removeAttribute('data-system-palette');
    return null;
  }

  const seed = detectSystemAccentRgb();
  if (!seed) {
    for (const varName of SYSTEM_PALETTE_CSS_VARS) {
      root.style.removeProperty(varName);
    }
    root.removeAttribute('data-system-palette');
    return null;
  }

  const tokens = deriveSystemPaletteTokens(seed, darkMode);
  for (const [varName, value] of Object.entries(tokens)) {
    root.style.setProperty(varName, value);
  }
  root.setAttribute('data-system-palette', 'active');
  return hslToHex(rgbToHsl(seed).h, rgbToHsl(seed).s, rgbToHsl(seed).l);
}
