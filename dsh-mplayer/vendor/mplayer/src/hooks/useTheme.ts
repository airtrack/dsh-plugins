import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

const STORAGE_KEY = 'mplayer_theme_v1';

function readStoredPreference(): ThemePreference | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore private-mode storage errors
  }
  return null;
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/**
 * Resolves mplayer's theme preference against DSH's active scheme.
 *
 * The caller owns the rendered `data-theme` attribute: in the DSH panel the
 * plugin wrapper writes it, so documentElement and the host shell stay
 * untouched. `forcedScheme` is DSH's scheme and applies while the preference is
 * `system`; an explicit choice in the panel wins and is persisted.
 */
export function useTheme(forcedScheme?: ResolvedTheme) {
  const [preference, setPreference] = useState<ThemePreference>(
    () => readStoredPreference() ?? 'system',
  );
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  const resolved: ResolvedTheme =
    preference === 'system' ? (forcedScheme ?? systemTheme) : preference;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'light' : 'dark');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setPreference(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const cycleTheme = useCallback(() => {
    setPreference((prev) => {
      const next: ThemePreference =
        prev === 'dark' ? 'light' : prev === 'light' ? 'system' : 'dark';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  return { preference, resolved, setTheme, cycleTheme };
}

/** The theme controller `App` receives from its DSH wrapper. */
export type ThemeController = ReturnType<typeof useTheme>;
