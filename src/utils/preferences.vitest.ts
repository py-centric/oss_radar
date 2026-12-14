import { describe, expect, it } from 'vitest';
import {
  buildCloneCommandWithDirectory,
  createDefaultPreferences,
  DEFAULT_CLONE_DIRECTORY,
  loadStoredPreferences,
  PREFERENCES_STORAGE_KEY,
  sanitizePreferences,
  saveStoredPreferences,
  shellQuote,
  type StorageLike,
} from './preferences';

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('desktop preferences', () => {
  it('defaults desktop builds to offline mode and a local clone directory', () => {
    const defaults = createDefaultPreferences(true);
    expect(defaults.cloneDirectory).toBe(DEFAULT_CLONE_DIRECTORY);
    expect(defaults.offlineMode).toBe(true);
    expect(defaults.cloudEnrichment).toBe(false);
    expect(defaults.confirmBeforeClone).toBe(true);
  });

  it('sanitizes unknown and unsafe values without dropping valid preferences', () => {
    const sanitized = sanitizePreferences(
      {
        cloneDirectory: '  /home/developer/clones  ',
        cloneProtocol: 'ssh',
        preferredCliTool: 'gh',
        defaultForkOrg: 'Core Platform Engineering!',
        confirmBeforeClone: false,
        offlineMode: false,
        cloudEnrichment: true,
        token: 'ghp_must_not_be_retained',
      },
      true,
    );

    expect(sanitized.cloneDirectory).toBe('/home/developer/clones');
    expect(sanitized.cloneProtocol).toBe('ssh');
    expect(sanitized.preferredCliTool).toBe('gh');
    expect(sanitized.defaultForkOrg).toBe('core-platform-engineering');
    expect(sanitized.confirmBeforeClone).toBe(false);
    expect(sanitized.offlineMode).toBe(false);
    expect(sanitized.cloudEnrichment).toBe(true);
    expect('token' in sanitized).toBe(false);
  });

  it('falls back when the clone directory is empty or contains a null byte', () => {
    const empty = sanitizePreferences({ cloneDirectory: '   ' }, true);
    expect(empty.cloneDirectory).toBe(DEFAULT_CLONE_DIRECTORY);

    const injected = sanitizePreferences({ cloneDirectory: '/tmp/\0bad' }, true);
    expect(injected.cloneDirectory).toBe(DEFAULT_CLONE_DIRECTORY);
  });

  it('round-trips through storage and ignores malformed JSON', () => {
    const storage = memoryStorage();
    const preferences = {
      ...createDefaultPreferences(true),
      cloneDirectory: '/srv/repos',
      defaultForkOrg: 'platform',
    };
    saveStoredPreferences(preferences, storage, true);
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toContain('/srv/repos');
    expect(loadStoredPreferences(storage, true)).toEqual(preferences);

    const malformed = memoryStorage({ [PREFERENCES_STORAGE_KEY]: '{not-json' });
    expect(loadStoredPreferences(malformed, true)).toEqual(createDefaultPreferences(true));
  });

  it('builds a safe command with the configured directory', () => {
    expect(buildCloneCommandWithDirectory('git clone https://github.com/a/b.git', '/srv/repos')).toBe(
      'cd /srv/repos && git clone https://github.com/a/b.git',
    );
    expect(buildCloneCommandWithDirectory('git clone x', "/srv/team's repos")).toBe(
      "cd '/srv/team'\\''s repos' && git clone x",
    );
    expect(buildCloneCommandWithDirectory('git clone x', '  ')).toBe('git clone x');
  });

  it('quotes shell values only when required', () => {
    expect(shellQuote('/home/user/Projects')).toBe('/home/user/Projects');
    expect(shellQuote('/home/user/My Projects')).toBe("'/home/user/My Projects'");
  });
});
