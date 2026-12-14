import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  GitBranch,
  GitCompareArrows,
  Loader2,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CompatibilityStatus,
  EcosystemPolicy,
  GitPlatform,
  Repository,
} from '../types/repo';
import {
  evaluateRepoCompatibility,
  formatCompactNumber,
  getCommitVelocity,
  type EvaluatedRepository,
} from '../utils/ecosystem';
import {
  buildConfiguredForkWorkflow,
  resolvePreferredCloneProtocol,
  type GitHubConfig,
} from '../utils/githubConfig';
import {
  getRepoPlatform,
  GIT_PLATFORMS,
  PLATFORM_META,
} from '../utils/platforms';
import {
  buildGitCloneCommands,
  sanitizeGitHubSlug,
  searchEvaluatedCatalog,
  type CloneProtocol,
  type RepoWorkflowState,
} from '../utils/repoWorkflow';
import {
  buildCloneCommandWithDirectory,
  cloneRepository,
  isTauriRuntime,
  type DesktopPreferences,
} from '../utils/preferences';
import { apiFetch } from '../utils/apiBridge';

interface GitSearchModalProps {
  isOpen: boolean;
  initialRepo: Repository | null;
  initialMode: 'search' | 'clone' | 'fork';
  allEvaluatedRepos: EvaluatedRepository[];
  policy: EcosystemPolicy;
  githubConfig: GitHubConfig;
  preferences: DesktopPreferences;
  sessionGitHubToken: string;
  workflowState: RepoWorkflowState;
  trackedRepoIds: Set<string>;
  onClose: () => void;
  onOpenGitHubConfig: () => void;
  onOpenPreferences: () => void;
  onTrackRepo: (repo: Repository) => void;
  onRecordClone: (repoId: string) => void;
  onRecordFork: (repo: Repository, targetOrg: string) => void;
  onRemoveFork: (repoId: string) => void;
  onCompareWithRepo: (repo: Repository) => void;
}

const VERDICT_ICON_META: Record<
  CompatibilityStatus,
  { label: string; textClass: string; Icon: typeof CheckCircle2 }
> = {
  adopt: { label: 'Adopt', textClass: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
  review: { label: 'Review', textClass: 'text-amber-700 dark:text-amber-400', Icon: AlertTriangle },
  restricted: { label: 'Restricted', textClass: 'text-red-700 dark:text-red-400', Icon: ShieldAlert },
};

const QUICK_SEARCH_QUERIES = ['linux', 'gitlab', 'bitbucket', 'fastapi', 'rust'];

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function GitSearchModal({
  isOpen,
  initialRepo,
  initialMode,
  allEvaluatedRepos,
  policy,
  githubConfig,
  preferences,
  sessionGitHubToken,
  workflowState,
  trackedRepoIds,
  onClose,
  onOpenGitHubConfig,
  onOpenPreferences,
  onTrackRepo,
  onRecordClone,
  onRecordFork,
  onRemoveFork,
  onCompareWithRepo,
}: GitSearchModalProps) {
  const defaultOrgSlug = useMemo(
    () =>
      githubConfig.defaultForkOrg ||
      sanitizeGitHubSlug(policy.organizationName, 'platform-engineering'),
    [githubConfig.defaultForkOrg, policy.organizationName]
  );

  const [query, setQuery] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<GitPlatform | 'all'>('all');
  const [activeTab, setActiveTab] = useState<'search' | 'activity'>('search');
  const [liveResults, setLiveResults] = useState<Repository[]>([]);
  const [isSearchingGitHub, setIsSearchingGitHub] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);

  const [expandedAction, setExpandedAction] = useState<{
    repoId: string;
    mode: 'clone' | 'fork';
  } | null>(null);
  const [cloneProtocol, setCloneProtocol] = useState<CloneProtocol>(
    resolvePreferredCloneProtocol(githubConfig)
  );
  const [forkOrgInput, setForkOrgInput] = useState(defaultOrgSlug);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isCloning, setIsCloning] = useState(false);
  const [cloneNotice, setCloneNotice] = useState<{
    kind: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const desktop = isTauriRuntime();

  useEffect(() => {
    if (!isOpen) return;
    setCloneProtocol(resolvePreferredCloneProtocol(githubConfig));
    setForkOrgInput(defaultOrgSlug);
    setCopiedKey(null);
    setSearchNotice(null);
    setCloneNotice(null);
    setIsCloning(false);

    if (initialRepo) {
      setQuery(initialRepo.fullName);
      setSelectedPlatform(getRepoPlatform(initialRepo));
      setActiveTab('search');
      setExpandedAction({
        repoId: initialRepo.id,
        mode: initialMode === 'fork' ? 'fork' : 'clone',
      });
    } else {
      setQuery('');
      setSelectedPlatform('all');
      setActiveTab('search');
      setExpandedAction(null);
    }
  }, [isOpen, initialRepo, initialMode, defaultOrgSlug, githubConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const combinedResults = useMemo(() => {
    const platformScopedCatalog =
      selectedPlatform === 'all'
        ? allEvaluatedRepos
        : allEvaluatedRepos.filter((item) => getRepoPlatform(item.repo) === selectedPlatform);
    const localMatches = searchEvaluatedCatalog(query, platformScopedCatalog, 12);
    const seen = new Set(localMatches.map((item) => item.repo.id));
    const merged: EvaluatedRepository[] = [...localMatches];

    const trimmedLower = query.trim().toLowerCase();
    for (const liveRepo of liveResults) {
      if (selectedPlatform !== 'all' && getRepoPlatform(liveRepo) !== selectedPlatform) {
        continue;
      }
      if (seen.has(liveRepo.id)) continue;
      if (
        trimmedLower &&
        !`${liveRepo.fullName} ${liveRepo.description} ${liveRepo.language} ${liveRepo.topics.join(' ')}`
          .toLowerCase()
          .includes(trimmedLower.split(/\s+/)[0] ?? '')
      ) {
        continue;
      }
      seen.add(liveRepo.id);
      merged.push({
        repo: liveRepo,
        evaluation: evaluateRepoCompatibility(liveRepo, policy),
      });
    }

    return merged;
  }, [query, selectedPlatform, allEvaluatedRepos, liveResults, policy]);

  const activityResults = useMemo(() => {
    const activityIds = new Set([
      ...workflowState.clonedRepoIds,
      ...Object.keys(workflowState.forks),
    ]);
    return allEvaluatedRepos.filter((item) => activityIds.has(item.repo.id));
  }, [allEvaluatedRepos, workflowState]);

  const displayedResults = activeTab === 'activity' ? activityResults : combinedResults;

  if (!isOpen) return null;

  const targetLivePlatform: GitPlatform =
    selectedPlatform === 'all' ? 'github' : selectedPlatform;
  const targetPlatformMeta = PLATFORM_META[targetLivePlatform];

  const runLivePlatformSearch = async (searchText: string) => {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setLiveResults([]);
      setSearchNotice(null);
      return;
    }

    if (preferences.offlineMode || !preferences.cloudEnrichment) {
      setSearchNotice(
        'Offline mode is enabled. Enable Optional cloud enrichment in Preferences to query live repositories.'
      );
      return;
    }

    setIsSearchingGitHub(true);
    setSearchNotice(null);

    try {
      const url = `/api/platforms/search?platform=${encodeURIComponent(targetLivePlatform)}&q=${encodeURIComponent(trimmed)}&per_page=8`;
      const response = await apiFetch(url, {
        sessionGitHubToken: targetLivePlatform === 'github' ? sessionGitHubToken || undefined : undefined,
      });
      const payload = (await response.json()) as {
        repos?: Repository[];
        error?: string;
        authSource?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || `${targetPlatformMeta.label} API responded with status ${response.status}`
        );
      }

      const mapped = Array.isArray(payload.repos) ? payload.repos : [];
      setLiveResults(mapped);

      if (mapped.length === 0) {
        setSearchNotice(`No live ${targetPlatformMeta.label} repositories matched "${trimmed}".`);
      } else {
        const authSuffix =
          payload.authSource === 'session-token'
            ? ' (authenticated via session token)'
            : payload.authSource === 'server-env'
            ? ' (authenticated via server token)'
            : '';
        setSearchNotice(
          `Found ${mapped.length} live ${targetPlatformMeta.label} repositories for "${trimmed}"${authSuffix}.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setSearchNotice(
        msg
          ? `${msg} Showing instant matches from your tracked ecosystem catalog.`
          : `${targetPlatformMeta.label} live search rate-limited or offline - displaying instant matches from your tracked ecosystem catalog.`
      );
    } finally {
      setIsSearchingGitHub(false);
    }
  };

  const handleSubmitSearch = (e: FormEvent) => {
    e.preventDefault();
    setActiveTab('search');
    void runLivePlatformSearch(query);
  };

  const handleCopyCommand = async (key: string, command: string, repoId?: string) => {
    await copyTextSafely(command);
    setCopiedKey(key);
    if (repoId && !desktop) {
      onRecordClone(repoId);
    }
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2200);
  };

  const toggleRepoAction = (repoId: string, mode: 'clone' | 'fork') => {
    setExpandedAction((prev) =>
      prev && prev.repoId === repoId && prev.mode === mode ? null : { repoId, mode }
    );
  };

  const totalActivityCount = new Set([
    ...workflowState.clonedRepoIds,
    ...Object.keys(workflowState.forks),
  ]).size;

  const handleNativeClone = async (
    repo: Repository,
    protocol: 'https' | 'ssh',
  ) => {
    if (!desktop) {
      setCloneNotice({
        kind: 'info',
        message: 'Native clone is available in the desktop build. Copy the command for the web build.',
      });
      return;
    }
    if (!preferences.cloneDirectory.trim()) {
      setCloneNotice({
        kind: 'info',
        message: 'Choose a clone directory in Preferences before cloning.',
      });
      onOpenPreferences();
      return;
    }
    if (preferences.confirmBeforeClone) {
      const confirmed = window.confirm(
        `Clone ${repo.fullName} into ${preferences.cloneDirectory} using ${protocol.toUpperCase()}?`,
      );
      if (!confirmed) return;
    }

    setIsCloning(true);
    setCloneNotice(null);
    try {
      const result = await cloneRepository({
        repoFullName: repo.fullName,
        host: PLATFORM_META[getRepoPlatform(repo)].host,
        destinationRoot: preferences.cloneDirectory,
        protocol,
      });
      onTrackRepo(repo);
      onRecordClone(repo.id);
      setCloneNotice({
        kind: 'success',
        message: `Cloned ${repo.fullName} to ${result.path} in ${(result.durationMs / 1000).toFixed(1)}s.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCloneNotice({
        kind: 'error',
        message: `Clone failed: ${message}`,
      });
    } finally {
      setIsCloning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="git-search-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 dark:bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[90vh] liquid-glass-overlay rounded-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="git-search-modal-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Search Repositories · Clone &amp; Fork
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Search tracked or live repositories across GitHub, GitLab, Bitbucket, and Codeberg, inspect SPDX compliance, copy clone commands, and fork into your workspace.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGitHubConfig();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span className="font-mono">
                {githubConfig.cliTool === 'gh'
                  ? 'gh CLI'
                  : `git (${githubConfig.gitProtocol.toUpperCase()})`}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close repository search modal"
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Tab Controls */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/45 dark:bg-white/[0.025] space-y-3">
          <div
            role="group"
            aria-label="Filter search by Git platform"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">Platform:</span>
            <button
              type="button"
              onClick={() => setSelectedPlatform('all')}
              aria-pressed={selectedPlatform === 'all'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                selectedPlatform === 'all'
                  ? 'liquid-glass-primary text-white'
                  : 'liquid-glass-btn text-slate-700 dark:text-slate-300'
              }`}
            >
              All Platforms
            </button>
            {GIT_PLATFORMS.map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setSelectedPlatform(plat)}
                aria-pressed={selectedPlatform === plat}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedPlatform === plat
                    ? 'liquid-glass-primary text-white'
                    : 'liquid-glass-btn text-slate-700 dark:text-slate-300'
                }`}
              >
                {PLATFORM_META[plat].label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitSearch} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 min-w-0">
              <label htmlFor="git-hub-repo-search" className="sr-only">
                Search repositories across GitHub, GitLab, Bitbucket, and Codeberg
              </label>
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="git-hub-repo-search"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (activeTab !== 'search') setActiveTab('search');
                }}
                placeholder={`Search ${targetPlatformMeta.label} or tracked catalog (e.g. gitlab, mesa, openpyxl, linux)...`}
                className="w-full h-10 pl-10 pr-4 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
            <button
              type="submit"
              disabled={isSearchingGitHub}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 text-xs sm:text-sm font-medium text-white liquid-glass-primary disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isSearchingGitHub ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-4 h-4" aria-hidden="true" />
              )}
              {isSearchingGitHub ? 'Searching...' : `Search ${targetPlatformMeta.label}`}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400 mr-1">Quick lookup:</span>
              {QUICK_SEARCH_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuery(q);
                    setActiveTab('search');
                  }}
                  className="px-2.5 py-1 font-mono text-xs liquid-glass-btn hover:text-blue-700 dark:hover:text-blue-400 text-slate-700 dark:text-slate-300 rounded-md whitespace-nowrap"
                >
                  {q}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Repository search view"
              className="inline-flex p-1 liquid-glass-sub rounded-lg"
            >
              <button
                type="button"
                onClick={() => setActiveTab('search')}
                aria-pressed={activeTab === 'search'}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'search'
                    ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Search Results ({combinedResults.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('activity')}
                aria-pressed={activeTab === 'activity'}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'activity'
                    ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Cloned &amp; Forked ({totalActivityCount})
              </button>
            </div>
          </div>

          {searchNotice && (
            <p role="status" className="text-xs text-slate-600 dark:text-slate-400">
              {searchNotice}
            </p>
          )}
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/[0.08]">
          {displayedResults.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeTab === 'activity'
                  ? 'No cloned or forked repositories recorded yet'
                  : 'No matching repositories in your local catalog'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {activeTab === 'activity'
                  ? 'Copy a clone command or record an ecosystem fork on any repository to track it here.'
                  : 'Press "Search GitHub" to query public GitHub repositories directly.'}
              </p>
            </div>
          ) : (
            displayedResults.map(({ repo, evaluation }) => {
              const verdict = VERDICT_ICON_META[evaluation.status];
              const VerdictIcon = verdict.Icon;
              const isTracked = trackedRepoIds.has(repo.id);
              const isCloned = workflowState.clonedRepoIds.includes(repo.id);
              const forkRecord = workflowState.forks[repo.id];
              const isCloneOpen =
                expandedAction?.repoId === repo.id && expandedAction.mode === 'clone';
              const isForkOpen =
                expandedAction?.repoId === repo.id && expandedAction.mode === 'fork';

              const cloneCmds = buildGitCloneCommands(repo);
              const activeCloneCommand = cloneCmds[cloneProtocol];
              const nativeProtocol = cloneProtocol === 'ssh' ? 'ssh' : 'https';
              const previewCloneCommand = buildCloneCommandWithDirectory(
                activeCloneCommand,
                preferences.cloneDirectory,
              );
              const forkWorkflow = buildConfiguredForkWorkflow(repo, githubConfig, forkOrgInput);
              const cloneCopyKey = `clone-${repo.id}-${cloneProtocol}`;
              const forkCopyKey = `fork-${repo.id}`;

              return (
                <div key={repo.id} className="px-6 py-4 space-y-3 hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={repo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 inline-flex items-center gap-1"
                        >
                          {repo.fullName}
                          <ExternalLink className="w-3 h-3 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                        </a>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {PLATFORM_META[getRepoPlatform(repo)].label}
                        </span>
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{repo.licenseSpdx}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${verdict.textClass}`}
                        >
                          <VerdictIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          {verdict.label}
                        </span>
                        {isCloned && (
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded">
                            Cloned
                          </span>
                        )}
                        {forkRecord && (
                          <span className="px-2 py-0.5 font-mono text-[11px] font-medium bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 rounded">
                            Forked → {forkRecord.targetFullName}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{repo.description}</p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>{repo.language}</span>
                        <span>★ {formatCompactNumber(repo.stars)}</span>
                        <span>{getCommitVelocity(repo)} c/wk</span>
                        <span>{formatCompactNumber(repo.openIssues)} issues</span>
                        {repo.frameworks.length > 0 && (
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            {repo.frameworks.join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!isTracked ? (
                        <button
                          type="button"
                          onClick={() => onTrackRepo(repo)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          Add to Radar
                        </button>
                      ) : (
                        <span className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          Tracked
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!isTracked) onTrackRepo(repo);
                          onCompareWithRepo(repo);
                        }}
                        aria-label={`Compare ${repo.fullName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap"
                      >
                        <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
                        Compare
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleRepoAction(repo.id, 'clone')}
                        aria-expanded={isCloneOpen}
                        aria-label={`Clone ${repo.fullName}`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          isCloneOpen
                            ? 'liquid-glass-primary text-white'
                            : 'liquid-glass-btn text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                        Clone
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleRepoAction(repo.id, 'fork')}
                        aria-expanded={isForkOpen}
                        aria-label={`Fork ${repo.fullName}`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          isForkOpen
                            ? 'liquid-glass-primary text-white'
                            : 'liquid-glass-btn text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                        Fork
                      </button>
                    </div>
                  </div>

                  {/* Inline Clone Panel */}
                  {isCloneOpen && (
                    <div
                      aria-label={`Clone options for ${repo.fullName}`}
                      className="p-4 liquid-glass-sub rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Clone {repo.fullName}
                        </span>
                        <div
                          role="group"
                          aria-label="Clone protocol"
                          className="inline-flex p-0.5 liquid-glass-sub rounded-md"
                        >
                          {(
                            [
                              { value: 'https', label: 'HTTPS' },
                              { value: 'ssh', label: 'SSH' },
                              { value: 'gh', label: cloneCmds.cliLabel },
                            ] as Array<{ value: CloneProtocol; label: string }>
                          ).map((proto) => (
                            <button
                              key={proto.value}
                              type="button"
                              onClick={() => setCloneProtocol(proto.value)}
                              aria-pressed={cloneProtocol === proto.value}
                              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                                cloneProtocol === proto.value
                                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              {proto.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                        <FolderOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        <span>Clone into</span>
                        <code className="font-mono text-slate-800 dark:text-slate-200">
                          {preferences.cloneDirectory || 'not configured'}
                        </code>
                        <button
                          type="button"
                          onClick={onOpenPreferences}
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium"
                        >
                          <Settings2 className="w-3 h-3" aria-hidden="true" />
                          Change
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <code className="flex-1 min-w-0 px-3 py-2 text-xs font-mono liquid-glass-sub rounded-md text-slate-900 dark:text-slate-100 overflow-x-auto whitespace-nowrap">
                          {previewCloneCommand}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyCommand(cloneCopyKey, previewCloneCommand, repo.id)
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-md whitespace-nowrap shrink-0"
                        >
                          {copiedKey === cloneCopyKey ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              Copy command
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleNativeClone(repo, nativeProtocol)}
                          disabled={!desktop || isCloning}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white liquid-glass-primary disabled:opacity-50 rounded-md whitespace-nowrap shrink-0"
                        >
                          {isCloning ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              Cloning...
                            </>
                          ) : (
                            <>
                              <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                              Clone now
                            </>
                          )}
                        </button>
                      </div>
                      {cloneNotice && (
                        <p
                          role="status"
                          className={`text-[11px] ${
                            cloneNotice.kind === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : cloneNotice.kind === 'error'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {cloneNotice.message}
                        </p>
                      )}
                      {!desktop && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Native clone is available in the installable desktop build. The web build keeps copy-command behavior.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Inline Fork Panel */}
                  {isForkOpen && (
                    <div
                      aria-label={`Fork options for ${repo.fullName}`}
                      className="p-4 liquid-glass-sub rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Fork {repo.fullName} ({forkWorkflow.primaryLabel})
                        </span>
                        <a
                          href={forkWorkflow.forkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                        >
                          Open {PLATFORM_META[getRepoPlatform(repo)].label} Fork Page
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                        <div>
                          <label
                            htmlFor={`fork-org-${repo.id}`}
                            className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                          >
                            Target Organization / Namespace
                          </label>
                          <input
                            id={`fork-org-${repo.id}`}
                            type="text"
                            value={forkOrgInput}
                            onChange={(e) => setForkOrgInput(e.target.value)}
                            placeholder="e.g. core-platform-engineering"
                            className="w-full h-9 px-3 text-xs font-mono liquid-glass-sub rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (!isTracked) onTrackRepo(repo);
                              onRecordFork(repo, forkOrgInput);
                            }}
                            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white liquid-glass-primary rounded-md whitespace-nowrap"
                          >
                            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                            {forkRecord ? 'Update Ecosystem Fork' : 'Record Ecosystem Fork'}
                          </button>

                          {forkRecord && (
                            <button
                              type="button"
                              onClick={() => onRemoveFork(repo.id)}
                              aria-label={`Remove fork record for ${repo.fullName}`}
                              className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-500/10 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <code className="flex-1 min-w-0 px-3 py-2 text-xs font-mono liquid-glass-sub rounded-md text-slate-900 dark:text-slate-100 overflow-x-auto whitespace-nowrap">
                          {forkWorkflow.primaryCommand}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyCommand(forkCopyKey, forkWorkflow.primaryCommand)
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-md whitespace-nowrap shrink-0"
                        >
                          {copiedKey === forkCopyKey ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              Copy fork CLI
                            </>
                          )}
                        </button>
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Target repository:{' '}
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                          {forkWorkflow.targetFullName}
                        </span>{' '}
                        · Alternate ({forkWorkflow.cliTool === 'gh' ? 'git' : 'gh'}):{' '}
                        <span className="font-mono text-slate-600 dark:text-slate-400">
                          {forkWorkflow.secondaryCommand}
                        </span>
                      </p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
