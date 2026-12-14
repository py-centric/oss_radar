import { invoke } from '@tauri-apps/api/core';

export type CloneProtocolPreference = 'https' | 'ssh';
export type PreferredCliTool = 'git' | 'gh';

export interface DesktopPreferences {
  cloneDirectory: string;
  cloneProtocol: CloneProtocolPreference;
  preferredCliTool: PreferredCliTool;
  defaultForkOrg: string;
  confirmBeforeClone: boolean;
  offlineMode: boolean;
  cloudEnrichment: boolean;
}

export interface CloneRequest {
  repoFullName: string;
  host: string;
  destinationRoot: string;
  protocol: CloneProtocolPreference;
}

export interface CloneResult {
  success: boolean;
  path: string;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export const PREFERENCES_STORAGE_KEY = 'oss_radar_desktop_preferences_v1';
export const DEFAULT_CLONE_DIRECTORY = '~/Projects/oss-radar';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const candidate = window as unknown as Record<string, unknown>;
  return Boolean(candidate.__TAURI_INTERNALS__ || candidate.__TAURI__);
}

export function createDefaultPreferences(isDesktop = false): DesktopPreferences {
  return {
    cloneDirectory: isDesktop ? DEFAULT_CLONE_DIRECTORY : '',
    cloneProtocol: 'https',
    preferredCliTool: 'git',
    defaultForkOrg: '',
    confirmBeforeClone: true,
    offlineMode: isDesktop,
    cloudEnrichment: !isDesktop,
  };
}

function sanitizeSlug(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 39);
}

function sanitizeCloneDirectory(value: unknown, fallback: string): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096 || trimmed.includes('\0')) {
    return fallback;
  }
  return trimmed;
}

export function sanitizePreferences(raw: unknown, isDesktop = false): DesktopPreferences {
  const defaults = createDefaultPreferences(isDesktop);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const value = raw as Record<string, unknown>;
  return {
    cloneDirectory: sanitizeCloneDirectory(value.cloneDirectory, defaults.cloneDirectory),
    cloneProtocol: value.cloneProtocol === 'ssh' ? 'ssh' : 'https',
    preferredCliTool: value.preferredCliTool === 'gh' ? 'gh' : 'git',
    defaultForkOrg: sanitizeSlug(value.defaultForkOrg),
    confirmBeforeClone:
      typeof value.confirmBeforeClone === 'boolean'
        ? value.confirmBeforeClone
        : defaults.confirmBeforeClone,
    offlineMode:
      typeof value.offlineMode === 'boolean' ? value.offlineMode : defaults.offlineMode,
    cloudEnrichment:
      typeof value.cloudEnrichment === 'boolean'
        ? value.cloudEnrichment
        : defaults.cloudEnrichment,
  };
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function loadStoredPreferences(
  storage?: StorageLike | null,
  isDesktop = false,
): DesktopPreferences {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) {
      return createDefaultPreferences(isDesktop);
    }
    const raw = target.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return createDefaultPreferences(isDesktop);
    }
    return sanitizePreferences(JSON.parse(raw), isDesktop);
  } catch {
    return createDefaultPreferences(isDesktop);
  }
}

export function saveStoredPreferences(
  preferences: DesktopPreferences,
  storage?: StorageLike | null,
  isDesktop = false,
): DesktopPreferences {
  const sanitized = sanitizePreferences(preferences, isDesktop);
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (target) {
      target.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(sanitized));
    }
  } catch {
    // Storage is best effort. The Rust preference file remains authoritative.
  }
  return sanitized;
}

export async function loadPreferences(): Promise<DesktopPreferences> {
  const isDesktop = isTauriRuntime();
  if (isDesktop) {
    try {
      const stored = await invoke<unknown>('load_preferences');
      const sanitized = sanitizePreferences(stored, true);
      saveStoredPreferences(sanitized, undefined, true);
      return sanitized;
    } catch {
      return loadStoredPreferences(undefined, true);
    }
  }
  return loadStoredPreferences(undefined, false);
}

export async function savePreferences(
  preferences: DesktopPreferences,
): Promise<DesktopPreferences> {
  const isDesktop = isTauriRuntime();
  const sanitized = sanitizePreferences(preferences, isDesktop);
  saveStoredPreferences(sanitized, undefined, isDesktop);
  if (isDesktop) {
    await invoke('save_preferences', { preferences: sanitized });
  }
  return sanitized;
}

export async function chooseCloneDirectory(
  currentDirectory: string,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({
    directory: true,
    multiple: false,
    title: 'Choose the OSS Radar clone directory',
    defaultPath: currentDirectory || undefined,
  });
  return typeof selected === 'string' ? selected : null;
}

export async function cloneRepository(request: CloneRequest): Promise<CloneResult> {
  if (!isTauriRuntime()) {
    throw new Error('Native clone is available only in the desktop application.');
  }
  return invoke<CloneResult>('clone_repository', { request });
}

export function buildCloneCommandWithDirectory(
  command: string,
  cloneDirectory: string,
): string {
  const directory = cloneDirectory.trim();
  if (!directory) {
    return command;
  }
  return `cd ${shellQuote(directory)} && ${command}`;
}

export function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_@%+=:,./~-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
