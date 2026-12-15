import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitCompareArrows,
  MapPin,
  Minus,
  ShieldAlert,
  Tag,
  Terminal,
  X,
} from 'lucide-react';
import { AI_POLICY_META, getRepoAiPolicy } from '../data/aiPolicies';
import { getLicenseMetadata, LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  CompatibilityEvaluation,
  Repository,
  ShortlistDecision,
  ShortlistEntry,
} from '../types/repo';
import { formatCompactNumber } from '../utils/ecosystem';
import { getRepoPlatform, PLATFORM_META } from '../utils/platforms';
import { SUGGESTED_CUSTOM_TAGS } from '../utils/tags';
import { RepoCommitHistoryChart } from './RepoCommitHistoryChart';
import { RepoComplianceBadgeWidget } from './RepoComplianceBadgeWidget';
import { RepoContributorPrWidget } from './RepoContributorPrWidget';
import { RepoSecurityAdvisoryWidget } from './RepoSecurityAdvisoryWidget';

interface RepoInspectorDrawerProps {
  repo: Repository | null;
  evaluation: CompatibilityEvaluation | null;
  shortlistEntry?: ShortlistEntry;
  customTags: string[];
  sessionGitHubToken?: string;
  organizationName?: string;
  onClose: () => void;
  onSaveShortlist: (repoId: string, decision: ShortlistDecision, notes: string) => void;
  onRemoveShortlist: (repoId: string) => void;
  onLocateHub: (repo: Repository) => void;
  onAddCustomTag: (
    repoId: string,
    rawTag: string
  ) => { ok: boolean; error?: string; addedTag?: string };
  onRemoveCustomTag: (repoId: string, tag: string) => void;
  onFilterByCustomTag: (tag: string) => void;
  onCompareRepo: (repo: Repository) => void;
  onOpenGitActions: (repo: Repository, mode: 'clone' | 'fork') => void;
}

const DISCLOSE_SOURCE_LABELS: Record<string, string> = {
  none: 'Not required',
  file: 'Modified licensed files only',
  derivative: 'Full derivative work on distribution',
  network: 'Full source on network / SaaS usage',
};

export function RepoInspectorDrawer({
  repo,
  evaluation,
  shortlistEntry,
  customTags,
  sessionGitHubToken,
  organizationName,
  onClose,
  onSaveShortlist,
  onRemoveShortlist,
  onLocateHub,
  onAddCustomTag,
  onRemoveCustomTag,
  onFilterByCustomTag,
  onCompareRepo,
  onOpenGitActions,
}: RepoInspectorDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [decision, setDecision] = useState<ShortlistDecision>('evaluating');
  const [notes, setNotes] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);

  useEffect(() => {
    if (repo) {
      setDecision(shortlistEntry?.decision ?? 'evaluating');
      setNotes(shortlistEntry?.notes ?? '');
      setTagDraft('');
      setTagError(null);
    }
  }, [repo, shortlistEntry]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (repo && evaluation) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [repo, evaluation]);

  if (!repo || !evaluation) return null;

  const license = getLicenseMetadata(repo.licenseSpdx);
  const platformMeta = PLATFORM_META[getRepoPlatform(repo)];
  const isShortlisted = Boolean(shortlistEntry);
  const suggestedTags = SUGGESTED_CUSTOM_TAGS.filter((t) => !customTags.includes(t));

  const handleDrawerTagSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddCustomTag(repo.id, tagDraft);
    if (!res.ok) {
      setTagError(res.error ?? 'Could not add custom label.');
      return;
    }
    setTagDraft('');
    setTagError(null);
  };

  const verdictLabel =
    evaluation.status === 'adopt'
      ? 'Ready to Adopt'
      : evaluation.status === 'review'
      ? 'Legal / Architecture Review Required'
      : 'Restricted by Ecosystem Policy';

  const verdictColor =
    evaluation.status === 'adopt'
      ? 'text-emerald-700 dark:text-emerald-400'
      : evaluation.status === 'review'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-red-700 dark:text-red-400';

  const VerdictIcon =
    evaluation.status === 'adopt'
      ? CheckCircle2
      : evaluation.status === 'review'
      ? AlertTriangle
      : ShieldAlert;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="inspector-repo-title"
      data-testid="repo-inspector-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="oss-inspector-modal fixed inset-0 m-auto w-[92vw] max-w-4xl max-h-[88dvh] p-0 bg-transparent border-0 rounded-2xl overflow-visible shadow-none"
    >
      <div className="w-full max-h-[88dvh] liquid-glass-overlay rounded-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200/70 dark:border-white/[0.08] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {platformMeta.label} · {repo.maintainerOrg} · {repo.language} · {repo.frameworks.join(' / ')}
            </div>
            <h1
              id="inspector-repo-title"
              className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-slate-100 truncate"
            >
              {repo.fullName}
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close repository audit modal"
            className="p-2 -mr-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{repo.description}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <a
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Open on {platformMeta.label}
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCompareRepo(repo);
                }}
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 whitespace-nowrap"
              >
                <GitCompareArrows className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Compare
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGitActions(repo, 'clone');
                }}
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 whitespace-nowrap"
              >
                <Terminal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Clone
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGitActions(repo, 'fork');
                }}
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 whitespace-nowrap"
              >
                <GitBranch className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Fork
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLocateHub(repo);
                }}
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Hub map
              </button>
            </div>
          </div>

          {/* Metrics Row */}
          <dl className="grid grid-cols-4 border-y border-slate-200/70 dark:border-white/[0.08] py-4 gap-4">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Stars</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCompactNumber(repo.stars)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">7d Growth</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                +{formatCompactNumber(repo.starsWeekly)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Forks</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCompactNumber(repo.forks)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Last Commit</dt>
              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {repo.daysSinceLastCommit}d ago
              </dd>
            </div>
          </dl>

          {/* Historical Commit Activity Trend (12 Months) */}
          <RepoCommitHistoryChart repo={repo} />

          {/* Governance / BDFL Status + Contributor Activity & PR Velocity Breakdown */}
          <RepoContributorPrWidget repo={repo} />

          {/* Real-Time Vulnerability & CVE Advisory Scan Summary */}
          <RepoSecurityAdvisoryWidget
            repo={repo}
            sessionGitHubToken={sessionGitHubToken}
          />

          {/* Ecosystem Policy Audit */}
          <section className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ecosystem Compatibility Audit
              </h3>
              <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${verdictColor}`}>
                <VerdictIcon className="w-4 h-4" aria-hidden="true" />
                {verdictLabel}
              </span>
            </div>

            <ul className="divide-y divide-slate-200/70 dark:divide-white/[0.08] liquid-glass-sub rounded-lg">
              {evaluation.checks.map((check) => (
                <li key={check.label} className="px-4 py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{check.label}</p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{check.detail}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                      check.severity === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : check.severity === 'warn'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {check.severity === 'pass'
                      ? 'Pass'
                      : check.severity === 'warn'
                      ? 'Review'
                      : 'Blocked'}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* License Obligations */}
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                License Profile · <span className="font-mono">{license.spdxId}</span>
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {license.name} ({LICENSE_CATEGORY_LABELS[license.category]}) - {license.summary}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-200/70 dark:border-white/[0.08] pt-3 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Commercial use</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1">
                  {license.commercialUse ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      Permitted
                    </>
                  ) : (
                    <>
                      <Minus className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                      Restricted
                    </>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Patent grant</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {license.patentGrant ? 'Explicit' : 'Not stated'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Attribution</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {license.attributionRequired ? 'Required' : 'Optional'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Modification</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {license.modification ? 'Permitted' : 'Verify'}
                </dd>
              </div>
              <div className="col-span-2 flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                <dt className="text-slate-500 dark:text-slate-400">Source disclosure scope</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {DISCLOSE_SOURCE_LABELS[license.discloseSource]}
                </dd>
              </div>
            </dl>
          </section>

          {/* AI Contribution & Training Terms */}
          {(() => {
            const repoAiPolicy = getRepoAiPolicy(repo);
            const aiMeta = AI_POLICY_META[repoAiPolicy.status];
            const safePolicyUrl =
              repoAiPolicy.policyUrl && /^https?:\/\//i.test(repoAiPolicy.policyUrl)
                ? repoAiPolicy.policyUrl
                : null;
            return (
              <section
                data-testid="drawer-ai-policy-section"
                className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    AI Policy &amp; Training Terms
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium ${aiMeta.badgeClass}`}
                  >
                    {aiMeta.label}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {repoAiPolicy.summary}
                </p>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">AI-assisted PRs</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {repoAiPolicy.allowsAiPrs === true
                        ? 'Allowed'
                        : repoAiPolicy.allowsAiPrs === false
                        ? 'Not Allowed'
                        : 'Unspecified'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Model training</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {repoAiPolicy.allowsModelTraining === true
                        ? 'Permitted'
                        : repoAiPolicy.allowsModelTraining === false
                        ? 'Restricted'
                        : 'Unspecified'}
                    </dd>
                  </div>
                </dl>
                {safePolicyUrl && (
                  <a
                    href={safePolicyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Read upstream contribution / AI guidelines
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </section>
            );
          })()}

          {/* README Compliance Badge Generator */}
          <RepoComplianceBadgeWidget
            repo={repo}
            evaluation={evaluation}
            shortlistEntry={shortlistEntry}
            organizationName={organizationName}
          />

          {/* Custom Labels */}
          <section className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Tag className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Custom Labels
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {customTags.length} assigned
              </span>
            </div>

            {customTags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {customTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 liquid-glass-sub rounded-md pl-2.5 pr-1 py-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onFilterByCustomTag(tag)}
                      title={`Filter radar table by "${tag}"`}
                      className="font-mono font-medium text-slate-800 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 focus-visible:outline-none focus-visible:underline"
                    >
                      {tag}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCustomTag(repo.id, tag)}
                      aria-label={`Remove ${tag} label`}
                      className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No custom labels assigned yet. Add labels like microservice, cli, or security to group repositories in the radar table.
              </p>
            )}

            <form onSubmit={handleDrawerTagSubmit} className="flex items-center gap-2">
              <label htmlFor="drawer-custom-tag-input" className="sr-only">
                Add custom label
              </label>
              <input
                id="drawer-custom-tag-input"
                type="text"
                value={tagDraft}
                onChange={(e) => {
                  setTagDraft(e.target.value);
                  if (tagError) setTagError(null);
                }}
                placeholder="Add label (e.g. microservice, cli, security)..."
                className="flex-1 min-w-0 h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
              <button
                type="submit"
                className="h-9 px-3.5 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Add label
              </button>
            </form>

            {tagError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {tagError}
              </p>
            )}

            {suggestedTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="whitespace-nowrap">Suggestions:</span>
                {suggestedTags.map((suggested) => (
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
                    className="px-2 py-0.5 font-mono text-xs text-slate-600 dark:text-slate-300 liquid-glass-sub hover:border-blue-400/60 hover:text-blue-700 dark:hover:text-blue-400 rounded transition-colors whitespace-nowrap"
                  >
                    +{suggested}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Team Adoption Decision */}
          <section className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Team Shortlist &amp; Review Notes
            </h3>

            <div className="space-y-3">
              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Adoption Status
                </span>
                <div className="inline-flex p-1 liquid-glass-sub rounded-lg">
                  {(['evaluating', 'approved', 'rejected'] as ShortlistDecision[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setDecision(opt)}
                      aria-pressed={decision === opt}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                        decision === opt
                          ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="inspector-notes"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Engineering / Legal Review Notes
                </label>
                <textarea
                  id="inspector-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Record security review findings, upgrade impact, or legal sign-off..."
                  className="w-full px-3 py-2 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-100/55 dark:bg-white/[0.025] flex items-center justify-between gap-3">
          {isShortlisted ? (
            <button
              type="button"
              onClick={() => onRemoveShortlist(repo.id)}
              className="px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors whitespace-nowrap"
            >
              Remove from shortlist
            </button>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">Not in shortlist yet</span>
          )}

          <button
            type="button"
            onClick={() => {
              onSaveShortlist(repo.id, decision, notes.trim());
              onClose();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isShortlisted ? (
              <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Bookmark className="w-4 h-4" aria-hidden="true" />
            )}
            {isShortlisted ? 'Update Shortlist' : 'Save to Shortlist'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
