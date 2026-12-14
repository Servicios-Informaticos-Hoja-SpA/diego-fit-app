export type ThemeMode = "dark" | "light";

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export interface ComputedBrandPalette {
  rawAccentHex: string;
  accent: string;
  accentForeground: string;
  accentSoft: string;
  accentBorder: string;
  complementary: string;
  complementarySoft: string;
  contrastRatio: number;
}

export const DEFAULT_ACCENT_HEX = "#D4FF00";
export const DEFAULT_THEME_MODE: ThemeMode = "dark";
export const DEFAULT_BRAND_NAME = "Diego Fit";

const HEX_PATTERN = /^#([0-9a-fA-F]{6})$/;

export function normalizeHex(input: string | undefined | null): string {
  if (!input) return DEFAULT_ACCENT_HEX;
  const trimmed = input.trim();
  const prefixed = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return HEX_PATTERN.test(prefixed) ? prefixed.toUpperCase() : DEFAULT_ACCENT_HEX;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const valid = normalizeHex(hex);
  return {
    r: parseInt(valid.slice(1, 3), 16),
    g: parseInt(valid.slice(3, 5), 16),
    b: parseInt(valid.slice(5, 7), 16),
  };
}

export function hexToHsl(hex: string): HslColor {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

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
    h *= 60;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const k = (n: number) => (n + hue / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) =>
    light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));

  const toHex = (value: number) =>
    Math.round(255 * value)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Generates a WCAG-calibrated brand palette and a harmonious split-complementary
 * secondary accent from any primary hex color.
 */
export function computeBrandPalette(
  rawAccentHex: string,
  mode: ThemeMode
): ComputedBrandPalette {
  const validHex = normalizeHex(rawAccentHex);
  const hsl = hexToHsl(validHex);

  let calibratedAccent = validHex;

  if (mode === "light") {
    // Ensure strong contrast against white surfaces (#FFFFFF) for accessibility
    let candidateL = Math.min(hsl.l, 42);
    calibratedAccent = hslToHex(hsl.h, Math.min(hsl.s, 88), candidateL);
    while (getContrastRatio(calibratedAccent, "#FFFFFF") < 4.5 && candidateL > 18) {
      candidateL -= 3;
      calibratedAccent = hslToHex(hsl.h, Math.min(hsl.s, 88), candidateL);
    }
  } else if (hsl.l < 42) {
    // Lift very dark brand colors slightly so they remain legible on carbon dark surfaces
    calibratedAccent = hslToHex(hsl.h, Math.max(hsl.s, 55), 58);
  }

  const darkContrast = getContrastRatio(calibratedAccent, "#09090B");
  const lightContrast = getContrastRatio(calibratedAccent, "#FAFAFA");
  const accentForeground = darkContrast >= lightContrast ? "#09090B" : "#FAFAFA";
  const contrastRatio = Math.max(darkContrast, lightContrast);

  // Split-complementary harmony (+165 deg) for secondary telemetry & tactical board team B
  const compHue = (hsl.h + 165) % 360;
  const compSat = Math.min(Math.max(hsl.s, 55), 78);
  const compLight = mode === "dark" ? 64 : 42;
  const complementary = hslToHex(compHue, compSat, compLight);

  return {
    rawAccentHex: validHex,
    accent: calibratedAccent,
    accentForeground,
    accentSoft: withAlpha(calibratedAccent, mode === "dark" ? 0.14 : 0.12),
    accentBorder: withAlpha(calibratedAccent, mode === "dark" ? 0.38 : 0.32),
    complementary,
    complementarySoft: withAlpha(complementary, mode === "dark" ? 0.15 : 0.12),
    contrastRatio,
  };
}
