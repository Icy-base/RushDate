import type { OrbPlasmaPalette, PalettePreset, ThemeMode } from '../types/calendar';

export const DEFAULT_ORB_PLASMA: OrbPlasmaPalette = {
  rgb1: [125, 211, 252],
  rgb2: [59, 130, 246],
  rgb3: [192, 132, 252],
  rgbIce: [224, 252, 255],
  hueStart: 190,
  hueSpan: 85,
};

export const PALETTE_PRESETS: PalettePreset[] = [
  {
    id: 'nordic-sky',
    name: 'Nordic Sky',
    zhName: '北歐晴空',
    colors: ['#F7F9FB', '#2563EB', '#0EA5E9', '#8B5CF6', '#0F172A'],
  },
  {
    id: 'terracotta',
    name: 'Terracotta Editorial',
    zhName: '赤陶刊物',
    colors: ['#FDF8F6', '#C2410C', '#E11D48', '#D97706', '#291D1A'],
  },
  {
    id: 'matcha',
    name: 'Matcha Botanical',
    zhName: '抹茶植感',
    colors: ['#F5FAF7', '#059669', '#0D9488', '#65A30D', '#10241C'],
  },
  {
    id: 'lavender',
    name: 'Lavender Dusk',
    zhName: '暮色薰衣',
    colors: ['#FAF7FF', '#7C3AED', '#DB2777', '#6366F1', '#1E1633'],
  },
  {
    id: 'coastal',
    name: 'Coastal Coral',
    zhName: '海岸珊瑚',
    colors: ['#FFF9F5', '#0284C7', '#EA580C', '#DB2777', '#17202A'],
  },
  {
    id: 'bauhaus',
    name: 'Bauhaus Studio',
    zhName: '包浩斯工作室',
    colors: ['#F8F9FA', '#4F46E5', '#059669', '#D97706', '#111827'],
  },
  {
    id: 'kyoto',
    name: 'Kyoto Autumn',
    zhName: '京都秋楓',
    colors: ['#FCF8F2', '#B45309', '#991B1B', '#047857', '#241B14'],
  },
  {
    id: 'glacier',
    name: 'Glacier Prism',
    zhName: '冰川稜鏡',
    colors: ['#F4F7FB', '#0F766E', '#2563EB', '#9333EA', '#0D1B2A'],
  },
];

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

export function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(100, s)) / 100;
  l = Math.max(0, Math.min(100, l)) / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function relLum(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastText(bgHex: string): string {
  return relLum(bgHex) > 0.34 ? '#15151E' : '#FFFFFF';
}

export function generateHarmoniousPalette(): [string, string, string, string, string] {
  const baseHue = Math.floor(Math.random() * 360);
  const scheme = Math.floor(Math.random() * 3); // 0: analogous, 1: split-comp, 2: triadic-soft
  const h1 = baseHue;
  const h2 =
    scheme === 0
      ? (baseHue + 34) % 360
      : scheme === 1
      ? (baseHue + 150) % 360
      : (baseHue + 110) % 360;
  const h3 =
    scheme === 0
      ? (baseHue + 68) % 360
      : scheme === 1
      ? (baseHue + 205) % 360
      : (baseHue + 230) % 360;

  const surface = hslToHex(h1, 28, 97);
  const primary = hslToHex(h1, 72, 38);
  const secondary = hslToHex(h2, 74, 42);
  const tertiary = hslToHex(h3, 68, 44);
  const onSurface = hslToHex(h1, 28, 13);
  return [surface, primary, secondary, tertiary, onSurface];
}

const CM_VAR_KEYS = [
  '--cm-surface',
  '--cm-surface-90',
  '--cm-surface-lowest',
  '--cm-surface-low',
  '--cm-surface-low-40',
  '--cm-surface-mid',
  '--cm-surface-high',
  '--cm-surface-highest',
  '--cm-surface-variant',
  '--cm-on-surface',
  '--cm-on-surface-variant',
  '--cm-outline',
  '--cm-outline-variant',
  '--cm-primary',
  '--cm-on-primary',
  '--cm-primary-container',
  '--cm-on-primary-container',
  '--cm-secondary',
  '--cm-secondary-container',
  '--cm-on-secondary-container',
  '--cm-tertiary',
  '--cm-on-tertiary',
];

export function clearCustomPaletteVars(): void {
  const root = document.documentElement;
  root.removeAttribute('data-custom-palette');
  CM_VAR_KEYS.forEach((k) => root.style.removeProperty(k));
}

export function deriveOrbPlasmaPalette(
  fiveColors: [string, string, string, string, string] | null
): OrbPlasmaPalette {
  if (!fiveColors) return DEFAULT_ORB_PLASMA;
  const [, primary, secondary, tertiary] = fiveColors;
  const [h1, s1] = rgbToHsl(...hexToRgb(primary));
  const [h2, s2] = rgbToHsl(...hexToRgb(secondary));
  const [h3, s3] = rgbToHsl(...hexToRgb(tertiary));

  const lum1 = hslToHex(h1, Math.min(94, Math.max(70, s1)), 66);
  const lum2 = hslToHex(h2, Math.min(94, Math.max(70, s2)), 62);
  const lum3 = hslToHex(h3, Math.min(94, Math.max(70, s3)), 68);
  const ice = hslToHex(h1, Math.min(90, Math.max(60, s1)), 88);

  const hueDelta = ((h3 - h1 + 540) % 360) - 180;
  return {
    rgb1: hexToRgb(lum1),
    rgb2: hexToRgb(lum2),
    rgb3: hexToRgb(lum3),
    rgbIce: hexToRgb(ice),
    hueStart: h1,
    hueSpan: Math.max(-110, Math.min(110, hueDelta || 65)),
  };
}

export function applyPaletteToDocument(
  fiveColors: [string, string, string, string, string] | null,
  themeMode: ThemeMode
): OrbPlasmaPalette {
  const root = document.documentElement;
  if (themeMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  if (!fiveColors) {
    clearCustomPaletteVars();
    return DEFAULT_ORB_PLASMA;
  }

  const [baseSurface, basePrimary, baseSecondary, baseTertiary, baseOnSurface] = fiveColors;
  const [h1] = rgbToHsl(...hexToRgb(basePrimary));
  const [h2, s2] = rgbToHsl(...hexToRgb(baseSecondary));
  const [h3, s3] = rgbToHsl(...hexToRgb(baseTertiary));

  root.setAttribute('data-custom-palette', 'true');

  if (themeMode === 'light') {
    const [sr, sg, sb] = hexToRgb(baseSurface);
    const surfaceLowest = mixHex(baseSurface, '#FFFFFF', 0.8);
    const surfaceLow = mixHex(baseSurface, basePrimary, 0.055);
    const [lr, lg, lb] = hexToRgb(surfaceLow);
    const surfaceMid = mixHex(baseSurface, basePrimary, 0.095);
    const surfaceHigh = mixHex(baseSurface, basePrimary, 0.145);
    const surfaceHighest = mixHex(baseSurface, basePrimary, 0.19);
    const surfaceVariant = mixHex(baseSurface, baseSecondary, 0.12);
    const onSurfaceVariant = mixHex(baseOnSurface, baseSurface, 0.34);
    const outline = mixHex(baseOnSurface, baseSurface, 0.54);
    const outlineVariant = mixHex(baseOnSurface, baseSurface, 0.78);
    const primaryContainer = mixHex(basePrimary, '#FFFFFF', 0.76);

    root.style.setProperty('--cm-surface', baseSurface);
    root.style.setProperty('--cm-surface-90', `rgba(${sr}, ${sg}, ${sb}, 0.90)`);
    root.style.setProperty('--cm-surface-lowest', surfaceLowest);
    root.style.setProperty('--cm-surface-low', surfaceLow);
    root.style.setProperty('--cm-surface-low-40', `rgba(${lr}, ${lg}, ${lb}, 0.42)`);
    root.style.setProperty('--cm-surface-mid', surfaceMid);
    root.style.setProperty('--cm-surface-high', surfaceHigh);
    root.style.setProperty('--cm-surface-highest', surfaceHighest);
    root.style.setProperty('--cm-surface-variant', surfaceVariant);
    root.style.setProperty('--cm-on-surface', baseOnSurface);
    root.style.setProperty('--cm-on-surface-variant', onSurfaceVariant);
    root.style.setProperty('--cm-outline', outline);
    root.style.setProperty('--cm-outline-variant', outlineVariant);
    root.style.setProperty('--cm-primary', basePrimary);
    root.style.setProperty('--cm-on-primary', contrastText(basePrimary));
    root.style.setProperty('--cm-primary-container', primaryContainer);
    root.style.setProperty('--cm-on-primary-container', contrastText(primaryContainer));
    root.style.setProperty('--cm-secondary', baseSecondary);
    root.style.setProperty('--cm-secondary-container', baseSecondary);
    root.style.setProperty('--cm-on-secondary-container', contrastText(baseSecondary));
    root.style.setProperty('--cm-tertiary', baseTertiary);
    root.style.setProperty('--cm-on-tertiary', contrastText(baseTertiary));
  } else {
    // Dark mode adaptation for any custom 5-color palette (prevents split-brain contrast)
    const darkSurface = hslToHex(h1, 20, 9);
    const [sr, sg, sb] = hexToRgb(darkSurface);
    const darkLowest = hslToHex(h1, 22, 6);
    const darkLow = hslToHex(h1, 18, 13);
    const [lr, lg, lb] = hexToRgb(darkLow);
    const darkMid = hslToHex(h1, 16, 16);
    const darkHigh = hslToHex(h1, 15, 20);
    const darkHighest = hslToHex(h1, 14, 24);
    const darkVariant = hslToHex(h2, 16, 22);
    const darkOnSurface = hslToHex(h1, 24, 92);
    const darkOnSurfaceVariant = hslToHex(h1, 14, 72);
    const darkOutline = hslToHex(h1, 10, 56);
    const darkOutlineVariant = hslToHex(h1, 14, 28);
    const darkPrimary = hslToHex(h1, Math.min(90, Math.max(62, s2)), 72);
    const darkSecondary = hslToHex(h2, Math.min(88, Math.max(58, s2)), 70);
    const darkSecondaryContainer = hslToHex(h2, Math.min(76, Math.max(48, s2)), 32);
    const darkTertiary = hslToHex(h3, Math.min(88, Math.max(58, s3)), 72);

    root.style.setProperty('--cm-surface', darkSurface);
    root.style.setProperty('--cm-surface-90', `rgba(${sr}, ${sg}, ${sb}, 0.90)`);
    root.style.setProperty('--cm-surface-lowest', darkLowest);
    root.style.setProperty('--cm-surface-low', darkLow);
    root.style.setProperty('--cm-surface-low-40', `rgba(${lr}, ${lg}, ${lb}, 0.45)`);
    root.style.setProperty('--cm-surface-mid', darkMid);
    root.style.setProperty('--cm-surface-high', darkHigh);
    root.style.setProperty('--cm-surface-highest', darkHighest);
    root.style.setProperty('--cm-surface-variant', darkVariant);
    root.style.setProperty('--cm-on-surface', darkOnSurface);
    root.style.setProperty('--cm-on-surface-variant', darkOnSurfaceVariant);
    root.style.setProperty('--cm-outline', darkOutline);
    root.style.setProperty('--cm-outline-variant', darkOutlineVariant);
    root.style.setProperty('--cm-primary', darkPrimary);
    root.style.setProperty('--cm-on-primary', contrastText(darkPrimary));
    root.style.setProperty('--cm-primary-container', hslToHex(h1, 60, 24));
    root.style.setProperty('--cm-on-primary-container', hslToHex(h1, 80, 90));
    root.style.setProperty('--cm-secondary', darkSecondary);
    root.style.setProperty('--cm-secondary-container', darkSecondaryContainer);
    root.style.setProperty('--cm-on-secondary-container', contrastText(darkSecondaryContainer));
    root.style.setProperty('--cm-tertiary', darkTertiary);
    root.style.setProperty('--cm-on-tertiary', contrastText(darkTertiary));
  }

  return deriveOrbPlasmaPalette(fiveColors);
}
