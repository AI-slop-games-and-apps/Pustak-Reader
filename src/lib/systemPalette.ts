import type { AccentId, AccentTheme, PaperTheme, ThemeMode } from '../types/ebook';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface AccentModeRamp {
  accent: string;
  accentHover: string;
  accentTonal: string;
  accentBorder: string;
  onAccent: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
}

export interface BuiltinAccentPalette {
  id: AccentTheme;
  label: string;
  swatch: string;
  light: AccentModeRamp;
  dark: AccentModeRamp;
}

export interface ResolvedThemeResult {
  ramp: AccentModeRamp;
  usedSystemAccent: boolean;
  systemAccentHex: string | null;
  resolvedPaletteId: AccentId;
}

/**
 * Pustak Reader's preserved built-in accent palettes (Forest Sage default, Deep Indigo,
 * Terracotta, and Ocean Teal) with WCAG-verified light and dark mode ramps.
 */
export const BUILTIN_ACCENT_PALETTES: Record<AccentTheme, BuiltinAccentPalette> = {
  sage: {
    id: 'sage',
    label: 'Forest Sage',
    swatch: '#2f5d46',
    light: {
      accent: '#2f5d46',
      accentHover: '#264d39',
      accentTonal: '#eff5f1',
      accentBorder: '#a8cbb8',
      onAccent: '#ffffff',
      primaryContainer: '#c8ebd4',
      onPrimaryContainer: '#0c3523',
      secondaryContainer: '#d8e5db',
      onSecondaryContainer: '#1b2d22',
    },
    dark: {
      accent: '#93d5b2',
      accentHover: '#ade0c5',
      accentTonal: 'rgba(47, 93, 70, 0.24)',
      accentBorder: 'rgba(147, 213, 178, 0.45)',
      onAccent: '#063823',
      primaryContainer: '#194f37',
      onPrimaryContainer: '#c8ebd4',
      secondaryContainer: '#2a3b31',
      onSecondaryContainer: '#d8e5db',
    },
  },
  indigo: {
    id: 'indigo',
    label: 'Deep Indigo',
    swatch: '#3b4f92',
    light: {
      accent: '#3b4f92',
      accentHover: '#304078',
      accentTonal: '#f0f2fb',
      accentBorder: '#b2bfe8',
      onAccent: '#ffffff',
      primaryContainer: '#dae1ff',
      onPrimaryContainer: '#13235d',
      secondaryContainer: '#dee2f4',
      onSecondaryContainer: '#1e2438',
    },
    dark: {
      accent: '#b2c5ff',
      accentHover: '#c7d5ff',
      accentTonal: 'rgba(59, 79, 146, 0.24)',
      accentBorder: 'rgba(178, 197, 255, 0.45)',
      onAccent: '#162964',
      primaryContainer: '#2b3e7c',
      onPrimaryContainer: '#dae1ff',
      secondaryContainer: '#2c3144',
      onSecondaryContainer: '#dee2f4',
    },
  },
  clay: {
    id: 'clay',
    label: 'Terracotta',
    swatch: '#8a432b',
    light: {
      accent: '#8a432b',
      accentHover: '#733722',
      accentTonal: '#faf1ee',
      accentBorder: '#deb3a4',
      onAccent: '#ffffff',
      primaryContainer: '#ffdbcf',
      onPrimaryContainer: '#381003',
      secondaryContainer: '#f0dfd8',
      onSecondaryContainer: '#2c1b15',
    },
    dark: {
      accent: '#ffb59c',
      accentHover: '#ffc8b5',
      accentTonal: 'rgba(138, 67, 43, 0.24)',
      accentBorder: 'rgba(255, 181, 156, 0.45)',
      onAccent: '#521d0b',
      primaryContainer: '#6d311c',
      onPrimaryContainer: '#ffdbcf',
      secondaryContainer: '#3f2f29',
      onSecondaryContainer: '#f0dfd8',
    },
  },
  teal: {
    id: 'teal',
    label: 'Ocean Teal',
    swatch: '#1a626a',
    light: {
      accent: '#1a626a',
      accentHover: '#134f56',
      accentTonal: '#edf6f7',
      accentBorder: '#9bcad0',
      onAccent: '#ffffff',
      primaryContainer: '#bcecf2',
      onPrimaryContainer: '#00353b',
      secondaryContainer: '#d3e6e8',
      onSecondaryContainer: '#132b2e',
    },
    dark: {
      accent: '#8bd3dc',
      accentHover: '#a6dfe6',
      accentTonal: 'rgba(26, 98, 106, 0.24)',
      accentBorder: 'rgba(139, 211, 220, 0.45)',
      onAccent: '#00363c',
      primaryContainer: '#074e56',
      onPrimaryContainer: '#bcecf2',
      secondaryContainer: '#25393b',
      onSecondaryContainer: '#d3e6e8',
    },
  },
};

export const BUILTIN_ACCENT_LIST: BuiltinAccentPalette[] = [
  BUILTIN_ACCENT_PALETTES.sage,
  BUILTIN_ACCENT_PALETTES.indigo,
  BUILTIN_ACCENT_PALETTES.clay,
  BUILTIN_ACCENT_PALETTES.teal,
];

/**
 * Neutral surface bases & accent tint ratios matching src/index.css and qt/src/ThemeManager.cpp.
 * Used both for WCAG 4.5:1 contrast verification in deriveAccentRamp() and surface tint parity.
 */
export const SURFACE_TINT_SPEC = {
  light: {
    canvas: { base: { r: 249, g: 249, b: 249 }, ratio: 0.035 },
    surface: { base: { r: 243, g: 244, b: 243 }, ratio: 0.045 },
    surfaceSubtle: { base: { r: 236, g: 238, b: 237 }, ratio: 0.06 },
  },
  dark: {
    canvas: { base: { r: 14, g: 16, b: 18 }, ratio: 0.04 },
    surface: { base: { r: 21, g: 24, b: 27 }, ratio: 0.05 },
    surfaceSubtle: { base: { r: 27, g: 31, b: 35 }, ratio: 0.065 },
  },
} as const;

const ON_ACCENT_LIGHT: RgbColor = { r: 255, g: 255, b: 255 };
const ON_ACCENT_DARK: RgbColor = { r: 11, g: 15, b: 23 };
const PURE_WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const PURE_BLACK: RgbColor = { r: 0, g: 0, b: 0 };

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isValidBuiltinAccent(value: unknown): value is AccentTheme {
  return value === 'sage' || value === 'indigo' || value === 'clay' || value === 'teal';
}

export function isValidAccentId(value: unknown): value is AccentId {
  return value === 'system' || isValidBuiltinAccent(value);
}

export function isDarkPaperTheme(paperTheme: PaperTheme): boolean {
  return paperTheme === 'night-slate' || paperTheme === 'oled-black';
}

/**
 * Resolves effective light/dark mode strictly from themeMode and OS color scheme.
 */
export function resolveEffectiveDarkMode(
  themeMode: ThemeMode,
  systemPrefersDark: boolean
): boolean {
  if (themeMode === 'dark') return true;
  if (themeMode === 'light') return false;
  return systemPrefersDark;
}

/**
 * Aligns reading paper polarity when app light/dark mode changes.
 */
export function alignPaperToDarkMode(
  currentPaper: PaperTheme,
  effectiveDark: boolean
): PaperTheme {
  if (effectiveDark) {
    return currentPaper === 'oled-black' ? 'oled-black' : 'night-slate';
  }
  return isDarkPaperTheme(currentPaper) ? 'alabaster' : currentPaper;
}

/**
 * Determines the linked themeMode whenever a reading paper surface is selected.
 * Night Slate and OLED Black switch the app to dark mode; light paper surfaces switch to light mode.
 * Never alters accentId.
 */
export function resolvePaperThemeSelection(paperTheme: PaperTheme): {
  paperTheme: PaperTheme;
  themeMode: 'light' | 'dark';
} {
  return {
    paperTheme,
    themeMode: isDarkPaperTheme(paperTheme) ? 'dark' : 'light',
  };
}

/**
 * Quick Light/Dark toggle used by the Top App Bar and in-reader toggle button.
 * Sets explicit light/dark themeMode and aligns paper without touching accentId.
 */
export function resolveToggleDarkMode(
  effectiveDarkMode: boolean,
  currentPaper: PaperTheme
): {
  themeMode: 'light' | 'dark';
  paperTheme: PaperTheme;
} {
  const nextDark = !effectiveDarkMode;
  return {
    themeMode: nextDark ? 'dark' : 'light',
    paperTheme: alignPaperToDarkMode(currentPaper, nextDark),
  };
}

/**
 * Handles explicit changes to the three-way Theme Mode control (System / Light / Dark),
 * synchronizing paper polarity when effective dark mode changes, without touching accentId.
 */
export function resolveThemeModeSelection(
  themeMode: ThemeMode,
  systemPrefersDark: boolean,
  currentPaper: PaperTheme
): {
  themeMode: ThemeMode;
  paperTheme: PaperTheme;
} {
  const effectiveDark = resolveEffectiveDarkMode(themeMode, systemPrefersDark);
  return {
    themeMode,
    paperTheme: alignPaperToDarkMode(currentPaper, effectiveDark),
  };
}

/**
 * One-time migration from legacy settings (darkMode, followSystemColorPalette, accentTheme)
 * to independent themeMode + accentId preferences.
 */
export function migrateLegacyAppearanceSettings(
  saved: Record<string, unknown>,
  defaultAccentId: AccentId = 'system'
): {
  themeMode: ThemeMode;
  accentId: AccentId;
  migrated: boolean;
} {
  if (isValidThemeMode(saved.themeMode)) {
    return {
      themeMode: saved.themeMode,
      accentId: isValidAccentId(saved.accentId) ? saved.accentId : defaultAccentId,
      migrated: false,
    };
  }

  const hasLegacyKeys =
    'darkMode' in saved ||
    'followSystemColorPalette' in saved ||
    'accentTheme' in saved;

  if (!hasLegacyKeys) {
    return {
      themeMode: 'system',
      accentId: isValidAccentId(saved.accentId) ? saved.accentId : defaultAccentId,
      migrated: false,
    };
  }

  if (saved.followSystemColorPalette === true) {
    return {
      themeMode: 'system',
      accentId: 'system',
      migrated: true,
    };
  }

  const legacyDark = saved.darkMode === true;
  const legacyAccent = isValidBuiltinAccent(saved.accentTheme)
    ? saved.accentTheme
    : 'sage';

  return {
    themeMode: legacyDark ? 'dark' : 'light',
    accentId: legacyAccent,
    migrated: true,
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

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function mixRgb(base: RgbColor, tint: RgbColor, ratio: number): RgbColor {
  const t = Math.max(0, Math.min(1, ratio));
  return {
    r: Math.round(base.r * (1 - t) + tint.r * t),
    g: Math.round(base.g * (1 - t) + tint.g * t),
    b: Math.round(base.b * (1 - t) + tint.b * t),
  };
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
    h = h * 60;
    if (h < 0) h += 360;
  }

  return {
    h,
    s: s * 100,
    l: l * 100,
  };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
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

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

/**
 * Converts HSL (h: 0-360, s: 0-100, l: 0-100) to #rrggbb hex string.
 */
export function hslToHex(h: number, s: number, l: number): string {
  return rgbToHex(hslToRgb(h, s, l));
}

/**
 * Computes WCAG 2.1 relative luminance for an sRGB color.
 */
export function relativeLuminance({ r, g, b }: RgbColor): number {
  const linearize = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * Computes WCAG 2.1 contrast ratio between two sRGB colors (range 1.0 - 21.0).
 */
export function contrastRatio(a: RgbColor, b: RgbColor): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Validates whether an OS-reported accent color has enough saturation and mid-range lightness
 * (saturation >= 20/255 and lightness between 35/255 and 220/255).
 */
export function isUsableSystemAccent(color: RgbColor): boolean {
  const { s, l } = rgbToHsl(color);
  const s255 = (s / 100) * 255;
  const l255 = (l / 100) * 255;
  return s255 >= 20 && l255 >= 35 && l255 <= 220;
}

/**
 * Pure WCAG 4.5:1 System Accent Ramp algorithm (shared parity with Qt C++ ThemeManager).
 * Preserves hue and saturation while stepping lightness in 2-point increments until the
 * candidate achieves >= 4.5:1 against Canvas, Surface, and Surface Subtle (each tinted with
 * the candidate color). Returns null if the color is unusable or exits [10%, 90%] lightness.
 */
export function deriveAccentRamp(
  base: RgbColor,
  isDark: boolean
): AccentModeRamp | null {
  if (!isUsableSystemAccent(base)) {
    return null;
  }

  const { h, s, l: initialL } = rgbToHsl(base);
  const spec = isDark ? SURFACE_TINT_SPEC.dark : SURFACE_TINT_SPEC.light;
  const step = isDark ? 2 : -2;

  let candidateL = initialL;
  let passedRgb: RgbColor | null = null;

  for (let i = 0; i <= 45; i++) {
    if (candidateL < 10 || candidateL > 90) {
      break;
    }
    const candidateRgb = i === 0 ? base : hslToRgb(h, s, candidateL);
    const tintedCanvas = mixRgb(spec.canvas.base, candidateRgb, spec.canvas.ratio);
    const tintedSurface = mixRgb(spec.surface.base, candidateRgb, spec.surface.ratio);
    const tintedSubtle = mixRgb(
      spec.surfaceSubtle.base,
      candidateRgb,
      spec.surfaceSubtle.ratio
    );

    if (
      contrastRatio(candidateRgb, tintedCanvas) >= 4.5 &&
      contrastRatio(candidateRgb, tintedSurface) >= 4.5 &&
      contrastRatio(candidateRgb, tintedSubtle) >= 4.5
    ) {
      passedRgb = candidateRgb;
      break;
    }
    candidateL += step;
  }

  if (!passedRgb) {
    return null;
  }

  const accentHex = rgbToHex(passedRgb);
  const hoverRgb = isDark
    ? mixRgb(passedRgb, PURE_WHITE, 0.2)
    : mixRgb(passedRgb, PURE_BLACK, 0.15);

  const onAccentHex =
    contrastRatio(passedRgb, ON_ACCENT_LIGHT) >= contrastRatio(passedRgb, ON_ACCENT_DARK)
      ? '#ffffff'
      : '#0b0f17';

  if (isDark) {
    const primaryContainerRgb = mixRgb({ r: 16, g: 20, b: 24 }, passedRgb, 0.3);
    const onPrimaryContainerRgb = hslToRgb(h, Math.min(82, Math.max(s, 36)), 90);
    const secondaryContainerRgb = mixRgb({ r: 24, g: 29, b: 34 }, passedRgb, 0.18);
    const onSecondaryContainerRgb = mixRgb({ r: 230, g: 234, b: 232 }, passedRgb, 0.15);

    return {
      accent: accentHex,
      accentHover: rgbToHex(hoverRgb),
      accentTonal: `rgba(${passedRgb.r}, ${passedRgb.g}, ${passedRgb.b}, 0.22)`,
      accentBorder: `rgba(${passedRgb.r}, ${passedRgb.g}, ${passedRgb.b}, 0.45)`,
      onAccent: onAccentHex,
      primaryContainer: rgbToHex(primaryContainerRgb),
      onPrimaryContainer: rgbToHex(onPrimaryContainerRgb),
      secondaryContainer: rgbToHex(secondaryContainerRgb),
      onSecondaryContainer: rgbToHex(onSecondaryContainerRgb),
    };
  }

  const tonalRgb = mixRgb(PURE_WHITE, passedRgb, 0.07);
  const borderRgb = mixRgb(PURE_WHITE, passedRgb, 0.25);
  const primaryContainerRgb = mixRgb(PURE_WHITE, passedRgb, 0.2);
  const onPrimaryContainerRgb = hslToRgb(h, Math.min(80, Math.max(s, 32)), 16);
  const secondaryContainerRgb = mixRgb({ r: 240, g: 242, b: 241 }, passedRgb, 0.14);
  const onSecondaryContainerRgb = hslToRgb(h, Math.min(55, s * 0.65), 18);

  return {
    accent: accentHex,
    accentHover: rgbToHex(hoverRgb),
    accentTonal: rgbToHex(tonalRgb),
    accentBorder: rgbToHex(borderRgb),
    onAccent: onAccentHex,
    primaryContainer: rgbToHex(primaryContainerRgb),
    onPrimaryContainer: rgbToHex(onPrimaryContainerRgb),
    secondaryContainer: rgbToHex(secondaryContainerRgb),
    onSecondaryContainer: rgbToHex(onSecondaryContainerRgb),
  };
}

/**
 * Resolves the active accent ramp for a given accentId, effectiveDarkMode, and optional OS seed color.
 * Falls back cleanly to Pustak Reader's default Forest Sage palette when system accent is unavailable.
 */
export function resolveThemeTokens(
  accentId: AccentId,
  effectiveDarkMode: boolean,
  systemSeedRgb: RgbColor | null
): ResolvedThemeResult {
  if (accentId === 'system' && systemSeedRgb) {
    const derived = deriveAccentRamp(systemSeedRgb, effectiveDarkMode);
    if (derived) {
      return {
        ramp: derived,
        usedSystemAccent: true,
        systemAccentHex: rgbToHex(systemSeedRgb),
        resolvedPaletteId: 'system',
      };
    }
  }

  const fallbackId: AccentTheme = isValidBuiltinAccent(accentId) ? accentId : 'sage';
  const palette = BUILTIN_ACCENT_PALETTES[fallbackId];
  return {
    ramp: effectiveDarkMode ? palette.dark : palette.light,
    usedSystemAccent: false,
    systemAccentHex:
      systemSeedRgb && isUsableSystemAccent(systemSeedRgb) ? rgbToHex(systemSeedRgb) : null,
    resolvedPaletteId: fallbackId,
  };
}

/**
 * Probes the running browser/OS for its native system accent color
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
    if (parsed && isUsableSystemAccent(parsed)) {
      return parsed;
    }
  }

  return null;
}

/**
 * Applies unified light/dark theme attributes and dynamic accent CSS custom properties onto <html>.
 * Surface and border variables in src/index.css automatically recompute their subtle accent tints
 * from --m3-primary via color-mix(in srgb, ...).
 */
export function applyThemeToRoot(
  root: HTMLElement,
  accentId: AccentId,
  effectiveDarkMode: boolean
): ResolvedThemeResult {
  const systemSeed = detectSystemAccentRgb();
  const resolved = resolveThemeTokens(accentId, effectiveDarkMode, systemSeed);
  const { ramp } = resolved;

  root.setAttribute('data-theme', effectiveDarkMode ? 'dark' : 'light');
  root.classList.toggle('dark', effectiveDarkMode);
  root.setAttribute('data-accent', resolved.resolvedPaletteId);
  if (resolved.usedSystemAccent) {
    root.setAttribute('data-system-palette', 'active');
  } else {
    root.removeAttribute('data-system-palette');
  }

  root.style.setProperty('--m3-primary', ramp.accent);
  root.style.setProperty('--m3-primary-hover', ramp.accentHover);
  root.style.setProperty('--m3-primary-tonal', ramp.accentTonal);
  root.style.setProperty('--m3-primary-border', ramp.accentBorder);
  root.style.setProperty('--m3-on-primary', ramp.onAccent);
  root.style.setProperty('--m3-primary-container', ramp.primaryContainer);
  root.style.setProperty('--m3-on-primary-container', ramp.onPrimaryContainer);
  root.style.setProperty('--m3-secondary-container', ramp.secondaryContainer);
  root.style.setProperty('--m3-on-secondary-container', ramp.onSecondaryContainer);

  return resolved;
}
