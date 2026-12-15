import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cloud,
  FolderOpen,
  GitBranch,
  RotateCcw,
  Save,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import {
  chooseCloneDirectory,
  createDefaultPreferences,
  DEFAULT_CLONE_DIRECTORY,
  isTauriRuntime,
  sanitizePreferences,
  type CloneProtocolPreference,
  type DesktopPreferences,
  type PreferredCliTool,
} from '../utils/preferences';

interface PreferencesModalProps {
  isOpen: boolean;
  preferences: DesktopPreferences;
  onSave: (preferences: DesktopPreferences) => void;
  onClose: () => void;
}

export function PreferencesModal({
  isOpen,
  preferences,
  onSave,
  onClose,
}: PreferencesModalProps) {
  const [draft, setDraft] = useState<DesktopPreferences>(preferences);
  const [pathError, setPathError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const desktop = isTauriRuntime();

  useEffect(() => {
    if (!isOpen) return;
    setDraft(preferences);
    setPathError(null);
    setSaved(false);
  }, [isOpen, preferences]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const update = <K extends keyof DesktopPreferences>(
    key: K,
    value: DesktopPreferences[K],
  ) => {
    setSaved(false);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const handleBrowse = async () => {
    setPathError(null);
    try {
      const selected = await chooseCloneDirectory(draft.cloneDirectory);
      if (selected) {
        update('cloneDirectory', selected);
      }
    } catch {
      setPathError('The folder picker is unavailable. Enter an absolute path instead.');
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cloneDirectory = draft.cloneDirectory.trim();
    if (!cloneDirectory) {
      setPathError('Choose a clone directory before saving.');
      return;
    }
    if (!cloneDirectory.startsWith('/') && !cloneDirectory.startsWith('~')) {
      setPathError('Use an absolute path or a path beginning with ~.');
      return;
    }
    const sanitized = sanitizePreferences({ ...draft, cloneDirectory }, desktop);
    onSave(sanitized);
    setSaved(true);
    onClose();
  };

  const handleReset = () => {
    setDraft(createDefaultPreferences(desktop));
    setPathError(null);
    setSaved(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preferences-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 dark:bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-2xl max-h-[90vh] liquid-glass-overlay rounded-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="preferences-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Desktop Preferences
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Local clone behavior, command defaults, and offline controls. Tokens stay in memory only.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preferences"
            className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <section className="space-y-3" aria-labelledby="clone-directory-heading">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h3
                id="clone-directory-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Clone directory
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Native clones are created inside this folder. Each repository gets its own subdirectory.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={draft.cloneDirectory}
                onChange={(event) => update('cloneDirectory', event.target.value)}
                placeholder={DEFAULT_CLONE_DIRECTORY}
                spellCheck={false}
                className="flex-1 h-10 px-3 font-mono text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
              <button
                type="button"
                onClick={() => void handleBrowse()}
                disabled={!desktop}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 text-xs font-medium liquid-glass-btn text-slate-700 dark:text-slate-200 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                Browse
              </button>
            </div>
            {!desktop && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                Folder picking is available in the desktop build. The web build keeps the path as a preference only.
              </p>
            )}
            {pathError && (
              <p role="alert" className="text-[11px] text-red-700 dark:text-red-400">
                {pathError}
              </p>
            )}
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4" aria-labelledby="git-defaults-heading">
            <div className="sm:col-span-2 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h3
                id="git-defaults-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Git defaults
              </h3>
            </div>

            <label className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Clone protocol
              </span>
              <select
                value={draft.cloneProtocol}
                onChange={(event) =>
                  update('cloneProtocol', event.target.value as CloneProtocolPreference)
                }
                className="w-full h-10 px-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="https">HTTPS</option>
                <option value="ssh">SSH</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Preferred command tool
              </span>
              <select
                value={draft.preferredCliTool}
                onChange={(event) =>
                  update('preferredCliTool', event.target.value as PreferredCliTool)
                }
                className="w-full h-10 px-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="git">git</option>
                <option value="gh">gh (GitHub CLI)</option>
              </select>
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Default fork organization or namespace
              </span>
              <input
                type="text"
                value={draft.defaultForkOrg}
                onChange={(event) => update('defaultForkOrg', event.target.value)}
                placeholder="core-platform-engineering"
                spellCheck={false}
                className="w-full h-10 px-3 font-mono text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
          </section>

          <section className="space-y-3" aria-labelledby="safety-heading">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h3
                id="safety-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Safety and network
              </h3>
            </div>

            <label className="flex items-start gap-3 p-3 liquid-glass-sub rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={draft.confirmBeforeClone}
                onChange={(event) => update('confirmBeforeClone', event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>
                <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                  Confirm before every native clone
                </span>
                <span className="block text-[11px] text-slate-600 dark:text-slate-400">
                  Shows the repository, target directory, and protocol before Git runs.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 p-3 liquid-glass-sub rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={draft.offlineMode}
                onChange={(event) => {
                  const offlineMode = event.target.checked;
                  setDraft((current) => ({
                    ...current,
                    offlineMode,
                    cloudEnrichment: offlineMode ? false : current.cloudEnrichment,
                  }));
                  setSaved(false);
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                  Offline mode
                </span>
                <span className="block text-[11px] text-slate-600 dark:text-slate-400">
                  Keeps the curated catalog, policy, shortlist, SBOM, and native clone available without network access.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 p-3 liquid-glass-sub rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={draft.cloudEnrichment}
                disabled={draft.offlineMode}
                onChange={(event) => update('cloudEnrichment', event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:opacity-50"
              />
              <span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  Optional cloud enrichment
                </span>
                <span className="block text-[11px] text-slate-600 dark:text-slate-400">
                  Allows GitHub sync, live platform search, Sovereign AI Gateway policy audit, live Sovereign Maps enrichment, and webhooks when configured. Zero telemetry.
                </span>
              </span>
            </label>
          </section>

          {saved && (
            <p role="status" className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Preferences saved.
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium liquid-glass-btn text-slate-700 dark:text-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white liquid-glass-primary rounded-lg"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              Save preferences
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
