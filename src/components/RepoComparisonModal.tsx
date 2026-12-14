import { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  CircleDot,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  GitCompareArrows,
  Minus,
  ShieldAlert,
  Star,
  Terminal,
  X,
} from 'lucide-react';
import type { CompatibilityStatus, Repository } from '../types/repo';
import { formatCompactNumber, type EvaluatedRepository } from '../utils/ecosystem';
import { compareEvaluatedRepositories } from '../utils/repoWorkflow';

interface RepoComparisonModalProps {
  isOpen: boolean;
  leftRepoId: string | null;
  rightRepoId: string | null;
  allEvaluatedRepos: EvaluatedRepository[];
  onChangeLeft: (repoId: string) => void;
  onChangeRight: (repoId: string) => void;
  onSwap: () => void;
  onClose: () => void;
  onOpenGitActions: (repo: Repository, mode: 'clone' | 'fork') => void;
}

const VERDICT_META: Record<
  CompatibilityStatus,
  { label: string; badgeClass: string; Icon: typeof CheckCircle2 }
> = {
  adopt: {
    label: 'Ready to Adopt',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    Icon: CheckCircle2,
  },
  review: {
    label: 'Needs Review',
    badgeClass: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    Icon: AlertTriangle,
  },
  restricted: {
    label: 'Restricted',
    badgeClass: 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70',
    Icon: ShieldAlert,
  },
};

export function RepoComparisonModal({
  isOpen,
  leftRepoId,
  rightRepoId,
  allEvaluatedRepos,
  onChangeLeft,
  onChangeRight,
  onSwap,
  onClose,
  onOpenGitActions,
}: RepoComparisonModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const leftEval = useMemo(
    () =>
      allEvaluatedRepos.find((item) => item.repo.id === leftRepoId) ??
      allEvaluatedRepos[0] ??
      null,
    [allEvaluatedRepos, leftRepoId]
  );

  const rightEval = useMemo(
    () =>
      allEvaluatedRepos.find((item) => item.repo.id === rightRepoId) ??
      allEvaluatedRepos.find((item) => item.repo.id !== leftEval?.repo.id) ??
      allEvaluatedRepos[0] ??
      null,
    [allEvaluatedRepos, rightRepoId, leftEval]
  );

  const comparison = useMemo(() => {
    if (!leftEval || !rightEval) return null;
    return compareEvaluatedRepositories(leftEval, rightEval);
  }, [leftEval, rightEval]);

  if (!isOpen || !leftEval || !rightEval || !comparison) return null;

  const { left, right } = comparison;
  const leftVerdict = VERDICT_META[left.evaluated.evaluation.status];
  const rightVerdict = VERDICT_META[right.evaluated.evaluation.status];
  const LeftVerdictIcon = leftVerdict.Icon;
  const RightVerdictIcon = rightVerdict.Icon;

  const maxStars = Math.max(1, left.stars, right.stars);
  const maxCommits = Math.max(1, left.commitVelocity, right.commitVelocity);
  const maxIssues = Math.max(1, left.openIssues, right.openIssues);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 dark:bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[90vh] liquid-glass-overlay rounded-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GitCompareArrows className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <h2
                id="compare-modal-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Side-by-Side Repository Comparison
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{comparison.recommendationHeadline}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSwap}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
              Swap
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparison modal"
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Comparison Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-slate-50/40 dark:bg-black/20">
          {/* Repository Selector Headers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                side: 'left' as const,
                data: left,
                verdict: leftVerdict,
                VerdictIcon: LeftVerdictIcon,
                onChange: onChangeLeft,
                selectId: 'compare-select-left',
                label: 'Repository A',
              },
              {
                side: 'right' as const,
                data: right,
                verdict: rightVerdict,
                VerdictIcon: RightVerdictIcon,
                onChange: onChangeRight,
                selectId: 'compare-select-right',
                label: 'Repository B',
              },
            ].map(({ side, data, verdict, VerdictIcon, onChange, selectId, label }) => {
              const isRecommended = comparison.recommendedSide === side;
              const repo = data.evaluated.repo;
              return (
                <div
                  key={side}
                  className={`liquid-glass-sub rounded-xl p-4 space-y-3 ${
                    isRecommended
                      ? 'border-blue-400/70 dark:border-blue-500/50 ring-1 ring-blue-500/20'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={selectId}
                      className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                    >
                      {label}
                    </label>
                    {isRecommended && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 rounded-md">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Recommended
                      </span>
                    )}
                  </div>

                  <select
                    id={selectId}
                    value={repo.id}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-medium liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  >
                    {allEvaluatedRepos.map((item) => (
                      <option key={item.repo.id} value={item.repo.id}>
                        {item.repo.fullName} ({item.repo.licenseSpdx})
                      </option>
                    ))}
                  </select>

                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 min-h-[2rem]">
                    {repo.description}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold border rounded-md ${verdict.badgeClass}`}
                    >
                      <VerdictIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      {verdict.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenGitActions(repo, 'clone')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-md whitespace-nowrap"
                      >
                        <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                        Clone
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenGitActions(repo, 'fork')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-md whitespace-nowrap"
                      >
                        <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                        Fork
                      </button>
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${repo.fullName} on GitHub`}
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Core Metrics Comparison Matrix */}
          <div className="liquid-glass-sub rounded-xl divide-y divide-slate-200/70 dark:divide-white/[0.08] overflow-hidden">
            {/* 1. Stars & Growth */}
            <section className="p-5 space-y-3" aria-label="Stars comparison">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Star className="w-4 h-4 text-amber-500" aria-hidden="true" />
                  Stars &amp; Community Adoption
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {comparison.starsDeltaLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { side: 'left' as const, data: left },
                  { side: 'right' as const, data: right },
                ].map(({ side, data }) => {
                  const isLeader = comparison.starsWinner === side;
                  const pct = Math.max(8, Math.round((data.stars / maxStars) * 100));
                  return (
                    <div key={side} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCompactNumber(data.stars)}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            isLeader ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          +{data.starGrowth30dPct.toFixed(1)}% (30d) · +{formatCompactNumber(data.evaluated.repo.starsWeekly)}/wk
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200/65 dark:bg-white/[0.08] overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            isLeader ? 'bg-blue-600' : 'bg-slate-400 dark:bg-slate-600'
                          }`}
                        />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatCompactNumber(data.evaluated.repo.forks)} forks · {data.evaluated.repo.language}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. License Compatibility */}
            <section className="p-5 space-y-3" aria-label="License compatibility comparison">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  License Compatibility &amp; Obligations
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {comparison.licenseComparisonSummary}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { side: 'left' as const, data: left, verdict: leftVerdict },
                  { side: 'right' as const, data: right, verdict: rightVerdict },
                ].map(({ side, data, verdict }) => (
                  <div
                    key={side}
                    className="p-3.5 bg-white/55 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.08] rounded-lg space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                          {data.licenseLabel}
                        </span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">{data.licenseCategoryLabel}</span>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                        {data.passedChecks}/{data.totalChecks} checks
                      </span>
                    </div>

                    <p className="text-slate-600 dark:text-slate-400">{data.evaluated.evaluation.summary}</p>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">Commercial</dt>
                        <dd className="font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1">
                          {data.commercialUse ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              Yes
                            </>
                          ) : (
                            <>
                              <Minus className="w-3 h-3 text-red-600 dark:text-red-400" aria-hidden="true" />
                              No
                            </>
                          )}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">Patent grant</dt>
                        <dd className="font-medium text-slate-900 dark:text-slate-100">
                          {data.patentGrant ? 'Explicit' : 'Not stated'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between col-span-2">
                        <dt className="text-slate-500 dark:text-slate-400">Source disclosure</dt>
                        <dd className="font-medium text-slate-900 dark:text-slate-100">{data.discloseSource}</dd>
                      </div>
                      <div className="flex items-center justify-between col-span-2">
                        <dt className="text-slate-500 dark:text-slate-400">Policy verdict</dt>
                        <dd className="font-semibold text-slate-900 dark:text-slate-100">{verdict.label}</dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            </section>

            {/* 3. Commit Velocity */}
            <section className="p-5 space-y-3" aria-label="Commit velocity comparison">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <GitCommitHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  Commit Velocity (30d avg)
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {comparison.commitVelocityDeltaLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { side: 'left' as const, data: left },
                  { side: 'right' as const, data: right },
                ].map(({ side, data }) => {
                  const isLeader = comparison.commitVelocityWinner === side;
                  const pct = Math.max(8, Math.round((data.commitVelocity / maxCommits) * 100));
                  return (
                    <div key={side} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {data.commitVelocity}{' '}
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">commits/wk</span>
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          Last push {data.evaluated.repo.daysSinceLastCommit}d ago
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200/65 dark:bg-white/[0.08] overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            isLeader ? 'bg-emerald-600' : 'bg-slate-400 dark:bg-slate-600'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 4. Open Issues */}
            <section className="p-5 space-y-3" aria-label="Open issues comparison">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <CircleDot className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                  Open Issues &amp; Maintenance Backlog
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {comparison.openIssuesDeltaLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { side: 'left' as const, data: left },
                  { side: 'right' as const, data: right },
                ].map(({ side, data }) => {
                  const isBetter = comparison.openIssuesWinner === side;
                  const pct =
                    data.openIssues === 0
                      ? 4
                      : Math.max(8, Math.round((data.openIssues / maxIssues) * 100));
                  return (
                    <div key={side} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`font-mono text-xl font-bold tabular-nums ${
                            data.openIssues === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {data.openIssues.toLocaleString()}
                          <span className="ml-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                            open issues
                          </span>
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            isBetter ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {data.openIssues === 0
                            ? 'Zero backlog'
                            : isBetter
                            ? 'Lower backlog'
                            : 'Higher backlog'}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200/65 dark:bg-white/[0.08] overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            isBetter ? 'bg-emerald-600' : 'bg-amber-500'
                          }`}
                        />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        SECURITY.md:{' '}
                        <strong className="font-medium text-slate-700 dark:text-slate-300">
                          {data.evaluated.repo.hasSecurityPolicy ? 'Published' : 'Not detected'}
                        </strong>{' '}
                        · Stack: {data.evaluated.repo.frameworks.join(', ')}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-100/55 dark:bg-white/[0.025] flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Metrics evaluated live against your active organization policy.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
