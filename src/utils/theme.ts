export type ThemePreference = 'light' | 'dark' | 'system';
export type EffectiveTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'oss_radar_theme_v1';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light';

export function sanitizeThemePreference(value: unknown): ThemePreference {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return DEFAULT_THEME_PREFERENCE;
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): EffectiveTheme {
  if (preference === 'dark') {
    return 'dark';
  }
  if (preference === 'light') {
    return 'light';
  }
  return systemPrefersDark ? 'dark' : 'light';
}

export function getNextToggledTheme(currentEffective: EffectiveTheme): EffectiveTheme {
  return currentEffective === 'dark' ? 'light' : 'dark';
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function loadStoredThemePreference(storage?: StorageLike | null): ThemePreference {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) {
      return DEFAULT_THEME_PREFERENCE;
    }
    return sanitizeThemePreference(target.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function saveThemePreference(
  preference: ThemePreference,
  storage?: StorageLike | null,
): ThemePreference {
  const sanitized = sanitizeThemePreference(preference);
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (target) {
      target.setItem(THEME_STORAGE_KEY, sanitized);
    }
  } catch {
    // Ignore storage quota or private-browsing errors
  }
  return sanitized;
}

export interface DocumentRootLike {
  classList: {
    toggle: (token: string, force?: boolean) => boolean | void;
  };
  style: {
    colorScheme: string;
  };
  setAttribute: (name: string, value: string) => void;
}

export function applyThemeToDocument(
  effectiveTheme: EffectiveTheme,
  root?: DocumentRootLike | null,
): EffectiveTheme {
  const target =
    root !== undefined
      ? root
      : typeof document !== 'undefined'
        ? document.documentElement
        : null;
  if (target) {
    target.classList.toggle('dark', effectiveTheme === 'dark');
    target.style.colorScheme = effectiveTheme;
    target.setAttribute('data-theme', effectiveTheme);
  }
  return effectiveTheme;
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
