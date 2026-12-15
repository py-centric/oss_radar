import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Bot,
  CheckCircle2,
  GitBranch,
  GitCompareArrows,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AI_POLICY_META,
  AI_POLICY_STATUSES,
  DEFAULT_AI_POLICY_STATEMENT,
  getRepoAiPolicy,
} from '../data/aiPolicies';
import { LICENSE_CATALOG, LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  AiPolicyStatus,
  CompatibilityStatus,
  EcosystemPolicy,
  GitPlatform,
  LicenseCategory,
  RepoFilterState,
  Repository,
  SortField,
  TrendingWindow,
} from '../types/repo';
import {
  formatCompactNumber,
  getCommitVelocity,
  getStarGrowth30dPct,
  getTrendingVelocity,
  type EvaluatedRepository,
} from '../utils/ecosystem';
import { getRepoPlatform, GIT_PLATFORMS, PLATFORM_META } from '../utils/platforms';
import { QUICK_FILTER_PRESETS } from '../utils/presets';
import { SUGGESTED_CUSTOM_TAGS, type CustomTagSummary } from '../utils/tags';

interface RepoTableProps {
  evaluatedRepos: EvaluatedRepository[];
  allEvaluatedRepos: EvaluatedRepository[];
  policy: EcosystemPolicy;
  onOpenPolicyView?: () => void;
  filters: RepoFilterState;
  onUpdateFilters: (patch: Partial<RepoFilterState>) => void;
  onResetFilters: () => void;
  availableLanguages: string[];
  availableFrameworks: string[];
  availableCustomTags: CustomTagSummary[];
  customTagMap: Record<string, string[]>;
  onToggleCustomTagFilter: (tag: string) => void;
  onAddCustomTag: (
    repoId: string,
    rawTag: string
  ) => { ok: boolean; error?: string; addedTag?: string };
  onRemoveCustomTag: (repoId: string, tag: string) => void;
  shortlistIds: Set<string>;
  onToggleShortlist: (repo: Repository) => void;
  onInspectRepo: (repo: Repository) => void;
  onLocateHub: (repo: Repository) => void;
  compareRepoIds: string[];
  onToggleCompareRepo: (repoId: string) => void;
  onClearCompare: () => void;
  onOpenCompareModal: () => void;
  onOpenGitActions: (repo: Repository, mode: 'clone' | 'fork') => void;
  forkedRepoIds: Set<string>;
  isSyncing: boolean;
}

const TIME_WINDOWS: Array<{ value: TrendingWindow; label: string }> = [
  { value: 'daily', label: '24h' },
  { value: 'weekly', label: '7d' },
  { value: 'monthly', label: '30d' },
];

const VERDICT_META: Record<
  CompatibilityStatus,
  { label: string; textClass: string; Icon: typeof CheckCircle2 }
> = {
  adopt: {
    label: 'Adopt',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  review: {
    label: 'Review',
    textClass: 'text-amber-700 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  restricted: {
    label: 'Restricted',
    textClass: 'text-red-700 dark:text-red-400',
    Icon: ShieldAlert,
  },
};

export function RepoTable({
  evaluatedRepos,
  allEvaluatedRepos,
  policy,
  onOpenPolicyView,
  filters,
  onUpdateFilters,
  onResetFilters,
  availableLanguages,
  availableFrameworks,
  availableCustomTags,
  customTagMap,
  onToggleCustomTagFilter,
  onAddCustomTag,
  onRemoveCustomTag,
  shortlistIds,
  onToggleShortlist,
  onInspectRepo,
  onLocateHub,
  compareRepoIds,
  onToggleCompareRepo,
  onClearCompare,
  onOpenCompareModal,
  onOpenGitActions,
  forkedRepoIds,
  isSyncing,
}: RepoTableProps) {
  const [editingTagRepoId, setEditingTagRepoId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);

  const adoptCount = allEvaluatedRepos.filter((r) => r.evaluation.status === 'adopt').length;
  const reviewCount = allEvaluatedRepos.filter((r) => r.evaluation.status === 'review').length;
  const restrictedCount = allEvaluatedRepos.filter(
    (r) => r.evaluation.status === 'restricted'
  ).length;
  const permissiveCount = allEvaluatedRepos.filter(
    (r) => r.evaluation.licenseCategory === 'permissive'
  ).length;

  const hasActiveFilters =
    filters.search.trim() !== '' ||
    (filters.platform !== undefined && filters.platform !== 'all') ||
    filters.language !== 'all' ||
    filters.framework !== 'all' ||
    filters.licenseSpdx !== 'all' ||
    filters.licenseCategory !== 'all' ||
    (filters.aiPolicy !== undefined && filters.aiPolicy !== 'all') ||
    filters.compatibility !== 'all' ||
    filters.onlyEcosystemMatch ||
    filters.zeroOpenIssuesOnly ||
    filters.activePreset !== null ||
    filters.customTags.length > 0 ||
    filters.minCommitVelocity > 0 ||
    filters.minStarGrowth30dPct > 0;

  const activePresetMeta = QUICK_FILTER_PRESETS.find((p) => p.id === filters.activePreset) ?? null;

  const spdxOptions = Object.keys(LICENSE_CATALOG);

  const openTagEditor = (repoId: string) => {
    if (editingTagRepoId === repoId) {
      setEditingTagRepoId(null);
      setTagDraft('');
      setTagError(null);
      return;
    }
    setEditingTagRepoId(repoId);
    setTagDraft('');
    setTagError(null);
  };

  const handleInlineTagSubmit = (e: FormEvent, repoId: string) => {
    e.preventDefault();
    const res = onAddCustomTag(repoId, tagDraft);
    if (!res.ok) {
      setTagError(res.error ?? 'Could not add custom label.');
      return;
    }
    setTagDraft('');
    setTagError(null);
  };

  return (
    <div className="space-y-6">
      {/* KPI summary strip - translucent liquid glass surface with specular hairline dividers */}
      <section
        aria-label="Ecosystem repository summary"
        className="grid grid-cols-2 lg:grid-cols-4 liquid-glass rounded-xl overflow-hidden card-stagger-enter stagger-0"
      >
        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              compatibility: 'all',
              onlyEcosystemMatch: false,
              zeroOpenIssuesOnly: false,
            })
          }
          className={`p-5 text-left transition-colors duration-150 hover:bg-white/60 dark:hover:bg-white/[0.04] border-b border-r border-slate-200/70 dark:border-white/10 lg:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 card-stagger-enter stagger-0 ${
            filters.compatibility === 'all' &&
            !filters.onlyEcosystemMatch &&
            !filters.zeroOpenIssuesOnly
              ? 'bg-white/50 dark:bg-white/[0.04]'
              : ''
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tracked Repositories
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {allEvaluatedRepos.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {permissiveCount} permissive SPDX licenses
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              compatibility: filters.compatibility === 'adopt' ? 'all' : 'adopt',
              onlyEcosystemMatch: false,
            })
          }
          className={`p-5 text-left transition-colors duration-150 hover:bg-white/60 dark:hover:bg-white/[0.04] border-b border-slate-200/70 dark:border-white/10 lg:border-b-0 lg:border-r focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 card-stagger-enter stagger-1 ${
            filters.compatibility === 'adopt' ? 'bg-emerald-500/10 dark:bg-emerald-500/15' : ''
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Ready to Adopt</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {adoptCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Passes license &amp; stack policy
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              compatibility: filters.compatibility === 'review' ? 'all' : 'review',
              onlyEcosystemMatch: false,
            })
          }
          className={`p-5 text-left transition-colors duration-150 hover:bg-white/60 dark:hover:bg-white/[0.04] border-r border-slate-200/70 dark:border-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 card-stagger-enter stagger-2 ${
            filters.compatibility === 'review' ? 'bg-amber-500/10 dark:bg-amber-500/15' : ''
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Needs Review</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {reviewCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Weak copyleft or outside stack
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              compatibility: filters.compatibility === 'restricted' ? 'all' : 'restricted',
              onlyEcosystemMatch: false,
            })
          }
          className={`p-5 text-left transition-colors duration-150 hover:bg-white/60 dark:hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 card-stagger-enter stagger-3 ${
            filters.compatibility === 'restricted' ? 'bg-red-500/10 dark:bg-red-500/15' : ''
          }`}
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Restricted</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400">
            {restrictedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Blocked by license policy
          </p>
        </button>
      </section>

      {/* AI Policy Governance Statement & Quick-Filter Strip */}
      <section
        data-testid="ai-policy-banner"
        aria-label="Repository AI contribution and training policy statement"
        className="liquid-glass rounded-xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                AI Contribution &amp; Training Policy Statement
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {policy.aiPolicyStatement ?? DEFAULT_AI_POLICY_STATEMENT}
            </p>
          </div>
          {onOpenPolicyView && (
            <button
              type="button"
              onClick={onOpenPolicyView}
              className="self-start px-3 py-1.5 text-xs font-medium liquid-glass-btn text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Edit AI Policy
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter repositories by upstream AI policy"
          className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/60 dark:border-white/10"
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            AI Policy:
          </span>
          <button
            type="button"
            data-testid="ai-policy-pill-all"
            aria-pressed={(filters.aiPolicy ?? 'all') === 'all'}
            onClick={() => onUpdateFilters({ aiPolicy: 'all' })}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              (filters.aiPolicy ?? 'all') === 'all'
                ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                : 'liquid-glass-btn text-slate-700 dark:text-slate-300'
            }`}
          >
            All ({allEvaluatedRepos.length})
          </button>
          {AI_POLICY_STATUSES.map((status) => {
            const count = allEvaluatedRepos.filter(
              (item) => getRepoAiPolicy(item.repo).status === status
            ).length;
            const active = filters.aiPolicy === status;
            const meta = AI_POLICY_META[status];
            return (
              <button
                key={status}
                type="button"
                data-testid={`ai-policy-pill-${status}`}
                aria-pressed={active}
                title={meta.description}
                onClick={() => onUpdateFilters({ aiPolicy: active ? 'all' : status })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                    : `${meta.badgeClass} hover:opacity-90`
                }`}
              >
                <span>{meta.label}</span>
                <span className="font-mono tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Repository filters"
        className="liquid-glass rounded-xl p-5 space-y-4"
      >
        {/* One-Click Git Platform Segmented Selector */}
        <div
          data-testid="radar-platform-selector"
          className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-white/10"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Platform:</span>
            <div
              role="group"
              aria-label="Filter repositories by Git hosting platform"
              className="inline-flex flex-wrap items-center gap-1 p-1 liquid-glass-sub rounded-lg"
            >
              <button
                type="button"
                onClick={() => onUpdateFilters({ platform: 'all' })}
                aria-pressed={(filters.platform ?? 'all') === 'all'}
                data-testid="radar-platform-btn-all"
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  (filters.platform ?? 'all') === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                All Platforms{' '}
                <span className="font-mono tabular-nums text-slate-400 dark:text-slate-400 ml-1">
                  {allEvaluatedRepos.length}
                </span>
              </button>
              {GIT_PLATFORMS.map((plat) => {
                const count = allEvaluatedRepos.filter(
                  (item) => getRepoPlatform(item.repo) === plat
                ).length;
                const active = filters.platform === plat;
                return (
                  <button
                    key={plat}
                    type="button"
                    onClick={() =>
                      onUpdateFilters({ platform: active ? 'all' : plat })
                    }
                    aria-pressed={active}
                    data-testid={`radar-platform-btn-${plat}`}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {PLATFORM_META[plat].label}{' '}
                    <span className="font-mono tabular-nums text-slate-400 dark:text-slate-400 ml-1">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {filters.platform && filters.platform !== 'all' && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Showing {PLATFORM_META[filters.platform].label} repositories
            </span>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="repo-search" className="sr-only">
              Search repositories by name, topic, or description
            </label>
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="repo-search"
              type="search"
              value={filters.search}
              onChange={(e) => onUpdateFilters({ search: e.target.value })}
              placeholder="Search repositories, owners, frameworks, topics, or custom labels..."
              className="w-full h-10 pl-10 pr-4 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white/90 dark:focus:bg-white/[0.1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label="Trending growth timeframe"
              className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
            >
              {TIME_WINDOWS.map((win) => (
                <button
                  key={win.value}
                  type="button"
                  onClick={() => onUpdateFilters({ trendingWindow: win.value })}
                  aria-pressed={filters.trendingWindow === win.value}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    filters.trendingWindow === win.value
                      ? 'bg-white/95 text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {win.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={filters.onlyEcosystemMatch}
                onChange={(e) =>
                  onUpdateFilters({
                    onlyEcosystemMatch: e.target.checked,
                    compatibility: e.target.checked ? 'all' : filters.compatibility,
                  })
                }
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
              />
              Adoptable only
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <div>
            <label
              htmlFor="filter-platform"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Git Platform
            </label>
            <select
              id="filter-platform"
              value={filters.platform ?? 'all'}
              onChange={(e) =>
                onUpdateFilters({ platform: e.target.value as GitPlatform | 'all' })
              }
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All platforms</option>
              {GIT_PLATFORMS.map((plat) => (
                <option key={plat} value={plat}>
                  {PLATFORM_META[plat].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-language"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Language
            </label>
            <select
              id="filter-language"
              value={filters.language}
              onChange={(e) => onUpdateFilters({ language: e.target.value })}
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All languages</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-framework"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Framework / Ecosystem
            </label>
            <select
              id="filter-framework"
              value={filters.framework}
              onChange={(e) => onUpdateFilters({ framework: e.target.value })}
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All frameworks</option>
              {availableFrameworks.map((fw) => (
                <option key={fw} value={fw}>
                  {fw}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-license-cat"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              License Class
            </label>
            <select
              id="filter-license-cat"
              value={filters.licenseCategory}
              onChange={(e) =>
                onUpdateFilters({ licenseCategory: e.target.value as LicenseCategory | 'all' })
              }
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All license classes</option>
              <option value="permissive">Permissive (MIT, Apache, BSD)</option>
              <option value="weak-copyleft">Weak Copyleft (MPL, LGPL)</option>
              <option value="strong-copyleft">Strong Copyleft (GPL, AGPL)</option>
              <option value="source-available">Source-Available (BSL, SSPL)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-ai-policy"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              AI Policy
            </label>
            <select
              id="filter-ai-policy"
              data-testid="ai-policy-filter"
              aria-label="Filter by AI policy"
              value={filters.aiPolicy ?? 'all'}
              onChange={(e) =>
                onUpdateFilters({ aiPolicy: e.target.value as AiPolicyStatus | 'all' })
              }
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All AI Policies</option>
              {AI_POLICY_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {AI_POLICY_META[status].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-license-spdx"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              SPDX License
            </label>
            <select
              id="filter-license-spdx"
              value={filters.licenseSpdx}
              onChange={(e) => onUpdateFilters({ licenseSpdx: e.target.value })}
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All SPDX IDs</option>
              {spdxOptions.map((spdx) => (
                <option key={spdx} value={spdx}>
                  {spdx}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-sort"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Sort Order
            </label>
            <select
              id="filter-sort"
              value={filters.sortBy}
              onChange={(e) => onUpdateFilters({ sortBy: e.target.value as SortField })}
              className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="trending">Trending velocity</option>
              <option value="star-growth-pct">30d star growth (%)</option>
              <option value="commit-velocity">Commit velocity (commits/wk)</option>
              <option value="stars">Total stars</option>
              <option value="compatibility">Ecosystem compatibility</option>
              <option value="activity">Most recently active</option>
            </select>
          </div>
        </div>

        {/* 30-Day Momentum Threshold Filters */}
        <div
          role="group"
          aria-label="Filter by 30-day commit velocity and star growth percentage"
          className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200/70 dark:border-white/[0.08]"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="filter-min-commits"
                className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                Min Commit Velocity (30d avg)
              </label>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center liquid-glass-sub rounded-md px-2 h-7 focus-within:bg-white/90 dark:focus-within:bg-white/[0.1] focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
                  <input
                    id="filter-min-commits"
                    type="number"
                    min={0}
                    max={500}
                    step={5}
                    value={filters.minCommitVelocity}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const next = Number.isFinite(raw) && raw > 0 ? Math.min(500, Math.round(raw)) : 0;
                      onUpdateFilters({ minCommitVelocity: next });
                    }}
                    className="w-12 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                  />
                  <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    commits/wk
                  </span>
                </div>
                {filters.minCommitVelocity > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdateFilters({ minCommitVelocity: 0 })}
                    aria-label="Clear minimum commit velocity filter"
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              aria-label="Minimum commit velocity slider"
              min={0}
              max={220}
              step={5}
              value={Math.min(220, filters.minCommitVelocity)}
              onChange={(e) => onUpdateFilters({ minCommitVelocity: Number(e.target.value) })}
              className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="filter-min-star-growth"
                className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                Min Star Growth (Last 30d)
              </label>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center liquid-glass-sub rounded-md px-2 h-7 focus-within:bg-white/90 dark:focus-within:bg-white/[0.1] focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
                  <input
                    id="filter-min-star-growth"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={filters.minStarGrowth30dPct}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const next =
                        Number.isFinite(raw) && raw > 0
                          ? Math.min(100, Math.round(raw * 10) / 10)
                          : 0;
                      onUpdateFilters({ minStarGrowth30dPct: next });
                    }}
                    className="w-12 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                  />
                  <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    %
                  </span>
                </div>
                {filters.minStarGrowth30dPct > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdateFilters({ minStarGrowth30dPct: 0 })}
                    aria-label="Clear minimum 30-day star growth percentage filter"
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              aria-label="Minimum 30-day star growth percentage slider"
              min={0}
              max={15}
              step={0.5}
              value={Math.min(15, filters.minStarGrowth30dPct)}
              onChange={(e) => onUpdateFilters({ minStarGrowth30dPct: Number(e.target.value) })}
              className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
          </div>
        </div>

        {/* Custom Labels Filter Row */}
        <div
          role="group"
          aria-label="Filter by custom labels"
          className="pt-3 border-t border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center gap-2"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mr-1 whitespace-nowrap">
            <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            Custom labels:
          </span>

          {availableCustomTags.length === 0 ? (
            <span className="text-xs text-slate-400 dark:text-slate-500">
              No custom labels assigned yet - click + Tag on any repository row to add one.
            </span>
          ) : (
            <>
              {availableCustomTags.map(({ tag, count }) => {
                const isSelected = filters.customTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onToggleCustomTagFilter(tag)}
                    aria-pressed={isSelected}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'bg-blue-600 border-blue-500 text-white shadow-xs'
                        : 'liquid-glass-btn text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="font-mono">{tag}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isSelected ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              {filters.customTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateFilters({ customTags: [] })}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 ml-1 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:underline"
                >
                  Clear labels
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between pt-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Showing <strong className="font-semibold text-slate-900 dark:text-slate-100">{evaluatedRepos.length}</strong> of{' '}
            {allEvaluatedRepos.length} repositories
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium whitespace-nowrap focus-visible:outline-none focus-visible:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* High-density Repository Data Grid */}
      <section
        aria-label="Trending repositories list"
        className="liquid-glass rounded-xl overflow-hidden"
      >
        {/* Quick-Filter Preset Chips Bar */}
        <div
          role="group"
          aria-label="Quick-filter presets"
          className="px-5 py-3.5 border-b border-slate-200/70 dark:border-white/10 bg-slate-100/45 dark:bg-white/[0.025] space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1 whitespace-nowrap">
                Quick presets:
              </span>
              {QUICK_FILTER_PRESETS.map((preset) => {
                const isActive = filters.activePreset === preset.id;
                const matchCount = allEvaluatedRepos.filter((item) => preset.matchesRepo(item)).length;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      if (isActive) {
                        onResetFilters();
                      } else {
                        onUpdateFilters(preset.buildFilters(filters));
                      }
                    }}
                    aria-pressed={isActive}
                    title={preset.description}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive
                        ? 'bg-blue-600 border-blue-500 text-white shadow-xs'
                        : 'liquid-glass-btn text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {matchCount}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenCompareModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn hover:border-blue-400/50 hover:text-blue-700 dark:hover:text-blue-300 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
              Compare Repos{compareRepoIds.length > 0 ? ` (${compareRepoIds.length}/2)` : ''}
            </button>
          </div>
          {activePresetMeta && (
            <div className="flex items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span>{activePresetMeta.description}</span>
              <button
                type="button"
                onClick={onResetFilters}
                className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium whitespace-nowrap shrink-0"
              >
                Clear preset
              </button>
            </div>
          )}
        </div>

        {/* Contextual Side-by-Side Comparison Selection Bar */}
        {compareRepoIds.length > 0 && (
          <div
            role="region"
            aria-label="Selected repositories for comparison"
            className="px-5 py-3 border-b border-blue-200 dark:border-blue-900/80 bg-blue-50/60 dark:bg-blue-950/40 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900 dark:text-blue-200 whitespace-nowrap">
                <GitCompareArrows className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Compare selection:
              </span>
              {compareRepoIds.map((repoId) => {
                const match = allEvaluatedRepos.find((item) => item.repo.id === repoId);
                return (
                  <span
                    key={repoId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 liquid-glass-sub border-blue-300/70 dark:border-blue-500/40 rounded-md font-mono text-xs text-slate-900 dark:text-slate-100"
                  >
                    <span>{match?.repo.fullName ?? repoId}</span>
                    <button
                      type="button"
                      onClick={() => onToggleCompareRepo(repoId)}
                      aria-label={`Remove ${match?.repo.fullName ?? repoId} from comparison`}
                      className="text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                );
              })}
              {compareRepoIds.length === 1 && (
                <span className="text-blue-800 dark:text-blue-300">
                  Select a 2nd repository or click Compare to pair with top match.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenCompareModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
                Compare Side by Side
              </button>
              <button
                type="button"
                onClick={onClearCompare}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {isSyncing && evaluatedRepos.length === 0 ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="px-5 py-4 flex items-center justify-between animate-pulse">
                <div className="space-y-2 w-2/3">
                  <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-48" />
                  <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-96 max-w-full" />
                </div>
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-24" />
              </div>
            ))}
          </div>
        ) : evaluatedRepos.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No repositories match the active filters
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Broaden your language, framework, or license policy selection to inspect more open-source projects.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onResetFilters}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
              >
                Reset all filters
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-white/10 bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  <th scope="col" className="py-3 pl-3 pr-1.5">Repository</th>
                  <th scope="col" className="py-3 px-1.5 hidden xl:table-cell">Language &amp; Stack</th>
                  <th scope="col" className="py-3 px-1.5">License</th>
                  <th scope="col" className="py-3 px-1.5 text-right">Stars</th>
                  <th scope="col" className="py-3 px-1.5 text-right hidden sm:table-cell">
                    Growth ({filters.trendingWindow === 'daily' ? '24h' : filters.trendingWindow === 'weekly' ? '7d' : '30d'})
                  </th>
                  <th scope="col" className="py-3 px-1.5">Verdict</th>
                  <th scope="col" className="py-3 pl-1.5 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.08] text-sm">
                {evaluatedRepos.map(({ repo, evaluation }, rowIndex) => {
                  const velocity = getTrendingVelocity(repo, filters.trendingWindow);
                  const commitVelocity = getCommitVelocity(repo);
                  const starGrowth30dPct = getStarGrowth30dPct(repo);
                  const verdict = VERDICT_META[evaluation.status];
                  const VerdictIcon = verdict.Icon;
                  const isShortlisted = shortlistIds.has(repo.id);
                  const repoTags = customTagMap[repo.id] ?? [];
                  const isEditingTags = editingTagRepoId === repo.id;
                  const availableSuggestions = SUGGESTED_CUSTOM_TAGS.filter(
                    (t) => !repoTags.includes(t)
                  );
                  const staggerClass = `stagger-${Math.min(rowIndex, 14)}`;

                  return (
                    <tr
                      key={repo.id}
                      className={`hover:bg-white/65 dark:hover:bg-white/[0.045] transition-colors duration-150 group row-stagger-enter ${staggerClass}`}
                    >
                      <td className="py-3 pl-3 pr-1.5 align-top max-w-[240px] lg:max-w-[270px] xl:max-w-[300px]">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => onInspectRepo(repo)}
                            className="text-left focus-visible:outline-none focus-visible:underline"
                          >
                            <div className="font-display font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                              {repo.fullName}
                            </div>
                          </button>
                          {(() => {
                            const plat = getRepoPlatform(repo);
                            return plat !== 'github' ? (
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                · {PLATFORM_META[plat].label}
                              </span>
                            ) : null;
                          })()}
                          {repo.governance?.bdfl?.status === 'active' && (
                            <span
                              title={`Benevolent Dictator for Life (BDFL): ${repo.governance.bdfl.name}`}
                              className="text-[11px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap"
                            >
                              · BDFL: {repo.governance.bdfl.name}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {repo.description}
                        </p>

                        {/* AI Policy Status Badge */}
                        {(() => {
                          const repoAiPolicy = getRepoAiPolicy(repo);
                          const aiMeta = AI_POLICY_META[repoAiPolicy.status];
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <span
                                data-testid="repo-ai-policy-badge"
                                title={repoAiPolicy.summary}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${aiMeta.badgeClass}`}
                              >
                                <Bot className="w-3 h-3 shrink-0" aria-hidden="true" />
                                {aiMeta.label}
                              </span>
                            </div>
                          );
                        })()}

                        {/* Inline Custom Labels & Tag Editor Trigger */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          {repoTags.map((tag, idx) => {
                            const isFiltered = filters.customTags.includes(tag);
                            return (
                              <span key={tag} className="inline-flex items-center gap-1">
                                {idx > 0 && (
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                    ·
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onToggleCustomTagFilter(tag)}
                                  title={
                                    isFiltered
                                      ? `Remove "${tag}" filter`
                                      : `Filter radar by "${tag}"`
                                  }
                                  className={`font-mono transition-colors focus-visible:outline-none focus-visible:underline ${
                                    isFiltered
                                      ? 'font-semibold text-blue-700 dark:text-blue-400 underline'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400'
                                  }`}
                                >
                                  {tag}
                                </button>
                              </span>
                            );
                          })}
                          {repoTags.length > 0 && (
                            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                              ·
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openTagEditor(repo.id)}
                            aria-expanded={isEditingTags}
                            aria-label={`Manage custom labels for ${repo.fullName}`}
                            className={`inline-flex items-center gap-1 font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:underline ${
                              isEditingTags
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400'
                            }`}
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            {repoTags.length > 0 ? 'Edit tags' : 'Tag'}
                          </button>
                        </div>

                        {isEditingTags && (
                          <div
                            className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2"
                            aria-label={`Custom labels editor for ${repo.fullName}`}
                          >
                            {repoTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                {repoTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center gap-1 font-mono text-slate-800 dark:text-slate-200"
                                  >
                                    <span>{tag}</span>
                                    <button
                                      type="button"
                                      onClick={() => onRemoveCustomTag(repo.id, tag)}
                                      aria-label={`Remove ${tag} label from ${repo.fullName}`}
                                      className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}

                            <form
                              onSubmit={(e) => handleInlineTagSubmit(e, repo.id)}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                value={tagDraft}
                                onChange={(e) => {
                                  setTagDraft(e.target.value);
                                  if (tagError) setTagError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setEditingTagRepoId(null);
                                    setTagDraft('');
                                    setTagError(null);
                                  }
                                }}
                                aria-label={`New custom label for ${repo.fullName}`}
                                placeholder="e.g. microservice, cli, security"
                                className="flex-1 min-w-0 h-8 px-2.5 text-xs liquid-glass-sub rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white/90 dark:focus:bg-white/[0.1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                              />
                              <button
                                type="submit"
                                className="h-8 px-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTagRepoId(null);
                                  setTagDraft('');
                                  setTagError(null);
                                }}
                                className="h-8 px-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                              >
                                Done
                              </button>
                            </form>

                            {tagError && (
                              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                                {tagError}
                              </p>
                            )}

                            {availableSuggestions.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="whitespace-nowrap">Quick add:</span>
                                {availableSuggestions.slice(0, 5).map((suggested) => (
                                  <button
                                    key={suggested}
                                    type="button"
                                    onClick={() => {
                                      const res = onAddCustomTag(repo.id, suggested);
                                      if (!res.ok) {
                                        setTagError(res.error ?? null);
                                      } else {
                                        setTagError(null);
                                      }
                                    }}
                                    className="px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 rounded transition-colors whitespace-nowrap"
                                  >
                                    +{suggested}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 dark:text-slate-500 md:hidden">
                          <span className="text-slate-600 dark:text-slate-300 font-medium">
                            {repo.language}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{repo.frameworks.join(' / ')}</span>
                        </div>
                      </td>

                      <td className="py-3 px-1.5 align-top hidden xl:table-cell whitespace-nowrap">
                        <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {repo.language}
                        </div>
                        <div
                          className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 max-w-[120px] truncate"
                          title={repo.frameworks.join(' · ')}
                        >
                          {repo.frameworks.join(' · ')}
                        </div>
                      </td>

                      <td className="py-3 px-1.5 align-top whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {repo.licenseSpdx}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {LICENSE_CATEGORY_LABELS[evaluation.licenseCategory]}
                        </div>
                      </td>

                      <td className="py-3 px-1.5 align-top text-right whitespace-nowrap">
                        <div className="font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCompactNumber(repo.stars)}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                          {repo.daysSinceLastCommit}d ago ·{' '}
                          <span
                            className={
                              repo.openIssues === 0
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : ''
                            }
                          >
                            {repo.openIssues === 0
                              ? '0 issues'
                              : `${formatCompactNumber(repo.openIssues)} issues`}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-1.5 align-top text-right whitespace-nowrap hidden sm:table-cell">
                        <div className="inline-flex items-center justify-end gap-1 font-mono text-sm font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                          <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                          +{formatCompactNumber(velocity)}
                        </div>
                        <div
                          className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400"
                          title={`+${starGrowth30dPct.toFixed(1)}% star growth over last 30 days · ${commitVelocity} commits/week`}
                        >
                          <span
                            className={
                              filters.minStarGrowth30dPct > 0
                                ? 'text-blue-700 dark:text-blue-400 font-medium'
                                : ''
                            }
                          >
                            +{starGrowth30dPct.toFixed(1)}% 30d
                          </span>
                          <span className="text-slate-300 dark:text-slate-700 mx-1" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              filters.minCommitVelocity > 0
                                ? 'text-blue-700 dark:text-blue-400 font-medium'
                                : ''
                            }
                          >
                            {commitVelocity} c/wk
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-1.5 align-top whitespace-nowrap">
                        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${verdict.textClass}`}>
                          <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{verdict.label}</span>
                        </div>
                        <div
                          className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 max-w-[115px] truncate"
                          title={evaluation.summary}
                        >
                          {evaluation.summary.replace(/^(Ready to adopt|Review|Restricted)\s*-\s*/i, '')}
                        </div>
                      </td>

                      <td className="py-3 pl-1 pr-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-0">
                          <button
                            type="button"
                            onClick={() => onToggleCompareRepo(repo.id)}
                            aria-label={
                              compareRepoIds.includes(repo.id)
                                ? `Remove ${repo.fullName} from side-by-side comparison`
                                : `Select ${repo.fullName} to compare`
                            }
                            aria-pressed={compareRepoIds.includes(repo.id)}
                            title={
                              compareRepoIds.includes(repo.id)
                                ? 'Selected for comparison'
                                : 'Compare side by side'
                            }
                            className={`p-1 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              compareRepoIds.includes(repo.id)
                                ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                : 'text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                            }`}
                          >
                            <GitCompareArrows className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenGitActions(repo, 'clone')}
                            aria-label={`Clone or fork ${repo.fullName}`}
                            title={
                              forkedRepoIds.has(repo.id)
                                ? 'Clone or manage ecosystem fork'
                                : 'Clone or fork repository'
                            }
                            className={`p-1 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              forkedRepoIds.has(repo.id)
                                ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                                : 'text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <GitBranch className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onLocateHub(repo)}
                            aria-label={`Locate ${repo.fullName} maintainer hub on map`}
                            title="Locate maintainer hub on map"
                            className="p-1 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleShortlist(repo)}
                            aria-label={
                              isShortlisted
                                ? `Remove ${repo.fullName} from shortlist`
                                : `Add ${repo.fullName} to shortlist`
                            }
                            aria-pressed={isShortlisted}
                            title={isShortlisted ? 'Remove from shortlist' : 'Add to shortlist'}
                            className={`p-1 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              isShortlisted
                                ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                : 'text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {isShortlisted ? (
                              <BookmarkCheck className="w-4 h-4" />
                            ) : (
                              <Bookmark className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onInspectRepo(repo)}
                            aria-label={`Inspect ${repo.fullName}`}
                            className="px-1.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            Audit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
