"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  computeBrandPalette,
  DEFAULT_ACCENT_HEX,
  DEFAULT_BRAND_NAME,
  DEFAULT_THEME_MODE,
  normalizeHex,
  type ComputedBrandPalette,
  type ThemeMode,
} from "@/lib/theme/color-engine";

const STORAGE_MODE_KEY = "df_theme_mode";
const STORAGE_ACCENT_KEY = "df_brand_accent";
const THEME_STORAGE_EVENT = "df-theme-storage-change";

export interface BrandIdentity {
  brandName: string;
  logoUrl?: string | null;
  accentHex: string;
}

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  brand: BrandIdentity;
  palette: ComputedBrandPalette;
  setAccentHex: (hex: string) => void;
  setBrandIdentity: (brand: Partial<BrandIdentity>) => void;
  resetBrandTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function subscribeToThemeStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_STORAGE_EVENT, callback);
  };
}

function getStoredModeSnapshot(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_THEME_MODE;
}

function getStoredAccentSnapshot(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_ACCENT_KEY);
    if (saved) return normalizeHex(saved);
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_ACCENT_HEX;
}

function notifyThemeStorage() {
  window.dispatchEvent(new Event(THEME_STORAGE_EVENT));
}

function applyThemeToDocument(mode: ThemeMode, palette: ComputedBrandPalette) {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.classList.toggle("light", mode === "light");
  root.style.colorScheme = mode;

  root.style.setProperty("--brand-accent", palette.accent);
  root.style.setProperty("--brand-accent-fg", palette.accentForeground);
  root.style.setProperty("--brand-accent-soft", palette.accentSoft);
  root.style.setProperty("--brand-accent-border", palette.accentBorder);
  root.style.setProperty("--brand-complementary", palette.complementary);
  root.style.setProperty("--brand-complementary-soft", palette.complementarySoft);

  // Sync shadcn/ui primary & focus ring tokens with calibrated brand accent
  root.style.setProperty("--primary", palette.accent);
  root.style.setProperty("--primary-foreground", palette.accentForeground);
  root.style.setProperty("--ring", palette.accent);
  root.style.setProperty("--sidebar-primary", palette.accent);
  root.style.setProperty("--sidebar-primary-foreground", palette.accentForeground);
  root.style.setProperty("--chart-1", palette.accent);
  root.style.setProperty("--chart-2", palette.complementary);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const mode = useSyncExternalStore(
    subscribeToThemeStorage,
    getStoredModeSnapshot,
    () => DEFAULT_THEME_MODE
  );

  const storedAccentHex = useSyncExternalStore(
    subscribeToThemeStorage,
    getStoredAccentSnapshot,
    () => DEFAULT_ACCENT_HEX
  );

  const [brandMeta, setBrandMeta] = useState<{
    brandName: string;
    logoUrl?: string | null;
  }>({
    brandName: DEFAULT_BRAND_NAME,
    logoUrl: null,
  });

  const brand = useMemo<BrandIdentity>(
    () => ({
      brandName: brandMeta.brandName,
      logoUrl: brandMeta.logoUrl,
      accentHex: storedAccentHex,
    }),
    [brandMeta.brandName, brandMeta.logoUrl, storedAccentHex]
  );

  const palette = useMemo(
    () => computeBrandPalette(brand.accentHex, mode),
    [brand.accentHex, mode]
  );

  useEffect(() => {
    applyThemeToDocument(mode, palette);
  }, [mode, palette]);

  const setMode = useCallback((nextMode: ThemeMode) => {
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, nextMode);
      notifyThemeStorage();
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleMode = useCallback(() => {
    const next: ThemeMode = getStoredModeSnapshot() === "dark" ? "light" : "dark";
    setMode(next);
  }, [setMode]);

  const setAccentHex = useCallback((hex: string) => {
    const normalized = normalizeHex(hex);
    try {
      window.localStorage.setItem(STORAGE_ACCENT_KEY, normalized);
      notifyThemeStorage();
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setBrandIdentity = useCallback(
    (partial: Partial<BrandIdentity>) => {
      if (partial.brandName !== undefined || partial.logoUrl !== undefined) {
        setBrandMeta((prev) => ({
          brandName: partial.brandName ?? prev.brandName,
          logoUrl: partial.logoUrl !== undefined ? partial.logoUrl : prev.logoUrl,
        }));
      }
      if (partial.accentHex) {
        setAccentHex(partial.accentHex);
      }
    },
    [setAccentHex]
  );

  const resetBrandTheme = useCallback(() => {
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, DEFAULT_THEME_MODE);
      window.localStorage.setItem(STORAGE_ACCENT_KEY, DEFAULT_ACCENT_HEX);
      notifyThemeStorage();
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode,
      toggleMode,
      brand,
      palette,
      setAccentHex,
      setBrandIdentity,
      resetBrandTheme,
    }),
    [mode, setMode, toggleMode, brand, palette, setAccentHex, setBrandIdentity, resetBrandTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
