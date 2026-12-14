import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  CompatibilityStatus,
  EcosystemPolicy,
  GitPlatform,
  LicenseCategory,
  Repository,
  ShortlistDecision,
  ShortlistEntry,
} from '../types/repo';
import { formatCompactNumber, type EvaluatedRepository } from '../utils/ecosystem';
import { getRepoPlatform, GIT_PLATFORMS, PLATFORM_META } from '../utils/platforms';
import {
  buildShortlistComplianceCsv,
  buildShortlistCsvFilename,
  DEFAULT_SHORTLIST_FILTERS,
  filterShortlistEntries,
  hasActiveShortlistFilters,
  type ShortlistFilterState,
} from '../utils/shortlistFilter';
import {
  LazySbomExportModal as SbomExportModal,
  LazyAuditPdfExportModal as AuditPdfExportModal,
} from './lazyViews';

interface ShortlistViewProps {
  entries: Array<{
    shortlist: ShortlistEntry;
    evaluated: EvaluatedRepository;
  }>;
  allEvaluatedRepos?: EvaluatedRepository[];
  policy: EcosystemPolicy;
  onUpdateDecision: (repoId: string, decision: ShortlistDecision) => void;
  onRemove: (repoId: string) => void;
  onInspectRepo: (repo: Repository) => void;
  onBrowseRadar: () => void;
}

export function ShortlistView({
  entries,
  allEvaluatedRepos = [],
  policy,
  onUpdateDecision,
  onRemove,
  onInspectRepo,
  onBrowseRadar,
}: ShortlistViewProps) {
  const [isSbomModalOpen, setIsSbomModalOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [filters, setFilters] = useState<ShortlistFilterState>(DEFAULT_SHORTLIST_FILTERS);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);

  const approvedCount = entries.filter((e) => e.shortlist.decision === 'approved').length;
  const evaluatingCount = entries.filter((e) => e.shortlist.decision === 'evaluating').length;
  const rejectedCount = entries.filter((e) => e.shortlist.decision === 'rejected').length;

  const filteredEntries = useMemo(
    () => filterShortlistEntries(entries, filters),
    [entries, filters]
  );

  const isFiltered = hasActiveShortlistFilters(filters);

  const handleExportCsv = () => {
    if (filteredEntries.length === 0) return;
    const csv = buildShortlistComplianceCsv(filteredEntries);
    const filename = buildShortlistCsvFilename(filters);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setCsvNotice(
      `Downloaded ${filename} (${filteredEntries.length} ${
        filteredEntries.length === 1 ? 'repository' : 'repositories'
      }${isFiltered ? ', filtered view' : ''}).`
    );
  };

  if (entries.length === 0) {
    return (
      <>
        <section className="liquid-glass rounded-xl px-6 py-16 text-center space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Your adoption shortlist is empty
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Bookmark trending repositories from the radar to track engineering reviews, record legal sign-off notes, and export compliance reports.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onBrowseRadar}
              className="px-4 py-2 text-sm font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap"
            >
              Browse Trending Radar
            </button>
            {allEvaluatedRepos.length > 0 && (
              <button
                type="button"
                onClick={() => setIsSbomModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap"
              >
                <FileCode2 className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Preview Catalog SBOM (JSON)
              </button>
            )}
          </div>
        </section>

        <SbomExportModal
          isOpen={isSbomModalOpen}
          entries={entries}
          allEvaluatedRepos={allEvaluatedRepos}
          policy={policy}
          onInspectRepo={onInspectRepo}
          onClose={() => setIsSbomModalOpen(false)}
        />
      </>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top KPI & Export Actions Strip */}
      <section className="liquid-glass rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 card-stagger-enter stagger-0">
        <div className="flex flex-wrap items-center gap-6">
          <div className="card-stagger-enter stagger-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">Shortlisted</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {entries.length}
            </p>
          </div>
          <div className="card-stagger-enter stagger-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Approved</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {approvedCount}
            </p>
          </div>
          <div className="card-stagger-enter stagger-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">Evaluating</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
              {evaluatingCount}
            </p>
          </div>
          <div className="card-stagger-enter stagger-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Rejected</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-red-700 dark:text-red-400">
              {rejectedCount}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            {isFiltered
              ? `Export Filtered CSV (${filteredEntries.length})`
              : `Export CSV Report (${filteredEntries.length})`}
          </button>

          <button
            type="button"
            onClick={() => setIsPdfModalOpen(true)}
            data-testid="open-audit-pdf-btn"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            Export PDF Audit
          </button>

          <button
            type="button"
            data-testid="shortlist-open-sbom-preview-btn"
            onClick={() => setIsSbomModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <FileCode2 className="w-4 h-4" aria-hidden="true" />
            Export SBOM (JSON)
          </button>
        </div>
      </section>

      {/* Filter Bar */}
      <section
        aria-label="Shortlist filters"
        className="liquid-glass rounded-xl p-4 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="shortlist-search"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Search Shortlist
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="shortlist-search"
                type="search"
                value={filters.search}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, search: e.target.value }));
                  setCsvNotice(null);
                }}
                placeholder="Filter by repo, SPDX license, or notes..."
                className="w-full h-9 pl-9 pr-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900/90 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="shortlist-filter-platform"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Git Platform
            </label>
            <select
              id="shortlist-filter-platform"
              value={filters.platform ?? 'all'}
              onChange={(e) => {
                setFilters((prev) => ({
                  ...prev,
                  platform: e.target.value as GitPlatform | 'all',
                }));
                setCsvNotice(null);
              }}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:bg-white/90 dark:focus:bg-white/[0.1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All platforms</option>
              {GIT_PLATFORMS.map((plat) => (
                <option key={plat} value={plat}>
                  {PLATFORM_META[plat].label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="shortlist-filter-decision"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Team Decision
            </label>
            <select
              id="shortlist-filter-decision"
              value={filters.decision}
              onChange={(e) => {
                setFilters((prev) => ({
                  ...prev,
                  decision: e.target.value as ShortlistDecision | 'all',
                }));
                setCsvNotice(null);
              }}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:bg-white/90 dark:focus:bg-white/[0.1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All decisions</option>
              <option value="approved">Approved</option>
              <option value="evaluating">Evaluating</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="shortlist-filter-compliance"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Compliance Status
            </label>
            <select
              id="shortlist-filter-compliance"
              value={filters.complianceStatus}
              onChange={(e) => {
                setFilters((prev) => ({
                  ...prev,
                  complianceStatus: e.target.value as CompatibilityStatus | 'all',
                }));
                setCsvNotice(null);
              }}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:bg-white/90 dark:focus:bg-white/[0.1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All statuses</option>
              <option value="adopt">Adopt</option>
              <option value="review">Review</option>
              <option value="restricted">Restricted</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="shortlist-filter-license"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              License Class
            </label>
            <select
              id="shortlist-filter-license"
              value={filters.licenseCategory}
              onChange={(e) => {
                setFilters((prev) => ({
                  ...prev,
                  licenseCategory: e.target.value as LicenseCategory | 'all',
                }));
                setCsvNotice(null);
              }}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:bg-white/90 dark:focus:bg-white/[0.1] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">All license classes</option>
              <option value="permissive">Permissive</option>
              <option value="weak-copyleft">Weak Copyleft</option>
              <option value="strong-copyleft">Strong Copyleft</option>
              <option value="source-available">Source-Available</option>
              <option value="unknown">Unverified</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
          <span data-testid="shortlist-filter-count">
            Showing{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {filteredEntries.length}
            </strong>{' '}
            of{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {entries.length}
            </strong>{' '}
            shortlisted repositories
            {isFiltered ? ' · CSV export includes only these filtered rows' : ''}
          </span>

          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setFilters(DEFAULT_SHORTLIST_FILTERS);
                setCsvNotice(null);
              }}
              className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap focus-visible:outline-none focus-visible:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset filters
            </button>
          )}
        </div>
      </section>

      {csvNotice && (
        <div
          role="status"
          data-testid="shortlist-csv-status"
          className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs liquid-glass-sub border-emerald-400/50 dark:border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/35 rounded-lg text-emerald-800 dark:text-emerald-300"
        >
          <span>{csvNotice}</span>
          <button
            type="button"
            onClick={() => setCsvNotice(null)}
            className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-950 dark:hover:text-emerald-200 font-medium whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Shortlist Table */}
      <section className="liquid-glass rounded-xl overflow-hidden">
        {filteredEntries.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No shortlisted repositories match these filters
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust your search, team decision, compliance verdict, or license filter to view and export rows.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setFilters(DEFAULT_SHORTLIST_FILTERS);
                  setCsvNotice(null);
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors whitespace-nowrap"
              >
                Reset shortlist filters
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-white/10 bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  <th scope="col" className="py-3 pl-5 pr-4">Repository</th>
                  <th scope="col" className="py-3 px-4">License</th>
                  <th scope="col" className="py-3 px-4">Policy Audit</th>
                  <th scope="col" className="py-3 px-4">Team Decision</th>
                  <th scope="col" className="py-3 px-4">Notes</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.08] text-sm">
                {filteredEntries.map(({ shortlist, evaluated }, rowIndex) => {
                  const { repo, evaluation } = evaluated;
                  const VerdictIcon =
                    evaluation.status === 'adopt'
                      ? CheckCircle2
                      : evaluation.status === 'review'
                      ? AlertTriangle
                      : ShieldAlert;
                  const verdictColor =
                    evaluation.status === 'adopt'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : evaluation.status === 'review'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400';
                  const staggerClass = `stagger-${Math.min(rowIndex, 14)}`;

                  return (
                    <tr
                      key={repo.id}
                      className={`hover:bg-white/65 dark:hover:bg-white/[0.045] transition-colors duration-150 row-stagger-enter ${staggerClass}`}
                    >
                      <td className="py-3.5 pl-5 pr-4 align-top">
                        <button
                          type="button"
                          onClick={() => onInspectRepo(repo)}
                          className="font-display font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 text-left focus-visible:outline-none focus-visible:underline"
                        >
                          {repo.fullName}
                        </button>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {PLATFORM_META[getRepoPlatform(repo)].label} · {repo.language} ·{' '}
                          {repo.frameworks.join(' / ')} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatCompactNumber(repo.stars)} stars
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {repo.licenseSpdx}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {LICENSE_CATEGORY_LABELS[evaluation.licenseCategory]}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${verdictColor}`}
                        >
                          <VerdictIcon className="w-4 h-4" aria-hidden="true" />
                          {evaluation.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <label htmlFor={`decision-${repo.id}`} className="sr-only">
                          Team decision for {repo.fullName}
                        </label>
                        <select
                          id={`decision-${repo.id}`}
                          value={shortlist.decision}
                          onChange={(e) =>
                            onUpdateDecision(repo.id, e.target.value as ShortlistDecision)
                          }
                          className="h-8 px-2.5 text-xs font-medium liquid-glass-sub rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          <option value="evaluating">Evaluating</option>
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                        </select>
                      </td>

                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {shortlist.notes || 'No notes recorded - click Audit to add.'}
                        </p>
                      </td>

                      <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onInspectRepo(repo)}
                            aria-label={`Audit ${repo.fullName}`}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                          >
                            Audit
                          </button>
                          <a
                            href={repo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${repo.fullName} on GitHub`}
                            className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                          <button
                            type="button"
                            onClick={() => onRemove(repo.id)}
                            aria-label={`Remove ${repo.fullName} from shortlist`}
                            className="p-2 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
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

      <SbomExportModal
        isOpen={isSbomModalOpen}
        entries={entries}
        allEvaluatedRepos={allEvaluatedRepos}
        policy={policy}
        onInspectRepo={onInspectRepo}
        onClose={() => setIsSbomModalOpen(false)}
      />

      <AuditPdfExportModal
        isOpen={isPdfModalOpen}
        allEntries={entries}
        filteredEntries={filteredEntries}
        isFiltered={isFiltered}
        policy={policy}
        onClose={() => setIsPdfModalOpen(false)}
      />
    </div>
  );
}
