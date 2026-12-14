import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  DEFAULT_THEME_PREFERENCE,
  sanitizeThemePreference,
  resolveEffectiveTheme,
  getNextToggledTheme,
  loadStoredThemePreference,
  saveThemePreference,
  applyThemeToDocument,
  type StorageLike,
  type DocumentRootLike,
} from './theme.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Record<string, string> } {
  const store: Record<string, string> = { ...initial };
  return {
    store,
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key: string, value: string) {
      store[key] = value;
    },
  };
}

function createFakeRoot(): DocumentRootLike & { classes: Set<string>; attrs: Record<string, string> } {
  const classes = new Set<string>();
  const attrs: Record<string, string> = {};
  return {
    classes,
    attrs,
    classList: {
      toggle(token: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(token)) {
            classes.delete(token);
            return false;
          }
          classes.add(token);
          return true;
        }
        if (force) {
          classes.add(token);
        } else {
          classes.delete(token);
        }
        return force;
      },
    },
    style: {
      colorScheme: '',
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value;
    },
  };
}

describe('theme utilities', () => {
  it('sanitizes valid preferences and falls back to default light', () => {
    assert.equal(sanitizeThemePreference('light'), 'light');
    assert.equal(sanitizeThemePreference('dark'), 'dark');
    assert.equal(sanitizeThemePreference('system'), 'system');
    assert.equal(sanitizeThemePreference('midnight'), DEFAULT_THEME_PREFERENCE);
    assert.equal(sanitizeThemePreference(null), DEFAULT_THEME_PREFERENCE);
    assert.equal(sanitizeThemePreference(undefined), DEFAULT_THEME_PREFERENCE);
  });

  it('resolves effective theme from preference and OS color scheme', () => {
    assert.equal(resolveEffectiveTheme('light', true), 'light');
    assert.equal(resolveEffectiveTheme('light', false), 'light');
    assert.equal(resolveEffectiveTheme('dark', false), 'dark');
    assert.equal(resolveEffectiveTheme('dark', true), 'dark');
    assert.equal(resolveEffectiveTheme('system', true), 'dark');
    assert.equal(resolveEffectiveTheme('system', false), 'light');
  });

  it('toggles between light and dark cleanly', () => {
    assert.equal(getNextToggledTheme('light'), 'dark');
    assert.equal(getNextToggledTheme('dark'), 'light');
  });

  it('persists and loads theme preferences safely', () => {
    const mem = createMemoryStorage();
    assert.equal(loadStoredThemePreference(mem), 'light');

    saveThemePreference('dark', mem);
    assert.equal(mem.store[THEME_STORAGE_KEY], 'dark');
    assert.equal(loadStoredThemePreference(mem), 'dark');

    saveThemePreference('system', mem);
    assert.equal(loadStoredThemePreference(mem), 'system');

    const badMem = createMemoryStorage({ [THEME_STORAGE_KEY]: 'invalid-value' });
    assert.equal(loadStoredThemePreference(badMem), 'light');
  });

  it('applies dark class, color-scheme, and data-theme to document root', () => {
    const root = createFakeRoot();
    applyThemeToDocument('dark', root);
    assert.equal(root.classes.has('dark'), true);
    assert.equal(root.style.colorScheme, 'dark');
    assert.equal(root.attrs['data-theme'], 'dark');

    applyThemeToDocument('light', root);
    assert.equal(root.classes.has('dark'), false);
    assert.equal(root.style.colorScheme, 'light');
    assert.equal(root.attrs['data-theme'], 'light');
  });
});
