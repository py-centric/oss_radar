import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  FileText,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import type {
  EcosystemPolicy,
  PolicyRuleAction,
  Repository,
  ShortlistEntry,
} from '../types/repo';
import { formatCompactNumber, type EvaluatedRepository } from '../utils/ecosystem';
import {
  buildCopyleftConditionMatrix,
  buildEnterprisePolicyLicenseMatrix,
  buildRepositoryEnterprisePolicyRows,
  ENTERPRISE_POLICY_PROFILES,
  evaluateSpdxAgainstEnterprisePolicy,
  summarizeEnterpriseCopyleftPosture,
  type CopyleftMatrixFilter,
  type EnterprisePolicyDecision,
  type EnterprisePolicyProfileId,
} from '../utils/enterpriseCopyleftMatrix';
import { getRepoPlatform, PLATFORM_META } from '../utils/platforms';
import type { SbomDatasetSource, SbomFormat } from '../utils/sbom';

type EnterpriseMatrixTab = 'spdx-vs-policies' | 'condition-clauses' | 'repo-readiness';

interface EnterpriseCopyleftMatrixViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlist: Record<string, ShortlistEntry>;
  policy: EcosystemPolicy;
  onInspectRepo: (repo: Repository) => void;
  onToggleShortlist: (repo: Repository) => void;
  onOpenSbomModal: (initialFormat?: SbomFormat, initialDataset?: SbomDatasetSource) => void;
  onOpenPolicyEditor: () => void;
  onOpenGeneralLicenseMatrix: () => void;
}

function renderDecisionInline(decision: EnterprisePolicyDecision, customText?: string) {
  if (decision === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {customText ?? 'Approved'}
      </span>
    );
  }
  if (decision === 'guardrailed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {customText ?? 'Guardrailed'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {customText ?? 'Prohibited'}
    </span>
  );
}

function formatOrgRule(action: PolicyRuleAction): { label: string; className: string } {
  if (action === 'allow') {
    return { label: 'Allow', className: 'text-emerald-700 dark:text-emerald-400 font-semibold' };
  }
  if (action === 'review') {
    return { label: 'Review', className: 'text-amber-700 dark:text-amber-400 font-semibold' };
  }
  return { label: 'Block', className: 'text-red-700 dark:text-red-400 font-semibold' };
}

export function EnterpriseCopyleftMatrixView({
  allEvaluatedRepos,
  shortlist,
  policy,
  onInspectRepo,
  onToggleShortlist,
  onOpenSbomModal,
  onOpenPolicyEditor,
  onOpenGeneralLicenseMatrix,
}: EnterpriseCopyleftMatrixViewProps) {
  const [activeTab, setActiveTab] = useState<EnterpriseMatrixTab>('spdx-vs-policies');
  const [filter, setFilter] = useState<CopyleftMatrixFilter>('copyleft-and-restricted');
  const [search, setSearch] = useState('');
  const [selectedCell, setSelectedCell] = useState<{
    spdxId: string;
    profileId: EnterprisePolicyProfileId;
  }>({
    spdxId: 'GPL-3.0',
    profileId: 'commercial-saas',
  });

  const posture = useMemo(
    () => summarizeEnterpriseCopyleftPosture(allEvaluatedRepos, policy),
    [allEvaluatedRepos, policy]
  );

  const licenseMatrixRows = useMemo(
    () => buildEnterprisePolicyLicenseMatrix(allEvaluatedRepos, policy, { filter, search }),
    [allEvaluatedRepos, policy, filter, search]
  );

  const conditionRows = useMemo(
    () => buildCopyleftConditionMatrix(allEvaluatedRepos, search),
    [allEvaluatedRepos, search]
  );

  const repoReadinessRows = useMemo(
    () =>
      buildRepositoryEnterprisePolicyRows(allEvaluatedRepos, shortlist, policy, {
        filter,
        search,
      }),
    [allEvaluatedRepos, shortlist, policy, filter, search]
  );

  const activeCellEvaluation = useMemo(
    () => evaluateSpdxAgainstEnterprisePolicy(selectedCell.spdxId, selectedCell.profileId),
    [selectedCell]
  );

  const activeProfileMeta = useMemo(
    () =>
      ENTERPRISE_POLICY_PROFILES.find((p) => p.id === selectedCell.profileId) ??
      ENTERPRISE_POLICY_PROFILES[1],
    [selectedCell.profileId]
  );

  const activeCellTrackedRepos = useMemo(
    () =>
      allEvaluatedRepos.filter(
        (r) => r.repo.licenseSpdx.toUpperCase() === selectedCell.spdxId.toUpperCase()
      ),
    [allEvaluatedRepos, selectedCell.spdxId]
  );

  const hasFilters = filter !== 'copyleft-and-restricted' || search.trim().length > 0;

  const handleReset = () => {
    setFilter('copyleft-and-restricted');
    setSearch('');
  };

  return (
    <div className="space-y-5" data-testid="enterprise-copyleft-matrix-view">
      {/* Top Enterprise Copyleft Posture Strip */}
      <section className="liquid-glass rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Copyleft &amp; Restricted
            </p>
            <p
              data-testid="enterprise-copyleft-total"
              className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap"
            >
              {posture.totalCopyleftAndRestrictedRepos}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                / {posture.totalCatalogRepos}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {posture.weakCopyleftRepos} weak · {posture.strongCopyleftRepos} strong ·{' '}
              {posture.sourceAvailableRepos} src-avail
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Internal Tooling Fit
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              {posture.clearedInternalCount} / {posture.totalCopyleftAndRestrictedRepos}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Non-distributed CI &amp; dev ops
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Commercial SaaS Fit
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-blue-700 dark:text-blue-400 whitespace-nowrap">
              {posture.clearedSaasCount} / {posture.totalCopyleftAndRestrictedRepos}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Approved or IPC-guardrailed
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              On-Prem / Binary Fit
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
              {posture.clearedOnPremCount} / {posture.totalCopyleftAndRestrictedRepos}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Weak copyleft isolation only
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Active Org Policy
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-red-700 dark:text-red-400 whitespace-nowrap">
              {posture.orgBlockedReposCount} / {posture.totalCopyleftAndRestrictedRepos}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">blocked</span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {posture.orgReviewReposCount} flagged for legal review
            </p>
          </div>
        </div>

        <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Comparing SPDX copyleft &amp; source-available obligations against 5 enterprise deployment profiles and{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {policy.organizationName}
            </span>{' '}
            rules.
          </p>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenGeneralLicenseMatrix}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Scale className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              SPDX Pairwise Matrix
            </button>

            <button
              type="button"
              onClick={onOpenPolicyEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              Org Policy
            </button>

            <button
              type="button"
              data-testid="enterprise-open-sbom-audit-btn"
              onClick={() => onOpenSbomModal('cyclonedx', 'catalog-all')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              SBOM PDF &amp; JSON Audit
            </button>
          </div>
        </div>
      </section>

      {/* Matrix Mode Switcher & Filter Bar */}
      <section
        aria-label="Enterprise copyleft policy matrix controls"
        className="liquid-glass rounded-xl p-4 space-y-3.5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Enterprise copyleft comparison mode"
            className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 liquid-glass-sub rounded-lg w-fit"
          >
            <button
              type="button"
              data-testid="enterprise-tab-spdx-policies"
              aria-pressed={activeTab === 'spdx-vs-policies'}
              onClick={() => setActiveTab('spdx-vs-policies')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'spdx-vs-policies'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              SPDX Copyleft × Enterprise Policies
            </button>
            <button
              type="button"
              data-testid="enterprise-tab-condition-clauses"
              aria-pressed={activeTab === 'condition-clauses'}
              onClick={() => setActiveTab('condition-clauses')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'condition-clauses'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Copyleft Condition Clauses ({conditionRows.length})
            </button>
            <button
              type="button"
              data-testid="enterprise-tab-repo-readiness"
              aria-pressed={activeTab === 'repo-readiness'}
              onClick={() => setActiveTab('repo-readiness')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeTab === 'repo-readiness'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Tracked Repository Readiness ({repoReadinessRows.length})
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 shrink-0">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Approved
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Guardrailed
            </span>
            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
              <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Prohibited
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6">
            <label
              htmlFor="enterprise-matrix-search"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Search Copyleft Clauses, SPDX IDs, or Repositories
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="enterprise-matrix-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by clause (e.g. Sec. 13, dynamic link, anti-tivoization), SPDX, or repo..."
                className="w-full h-9 pl-9 pr-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="enterprise-spectrum-filter"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              License Spectrum Scope
            </label>
            <select
              id="enterprise-spectrum-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value as CopyleftMatrixFilter)}
              disabled={activeTab === 'condition-clauses'}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 disabled:opacity-50 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            >
              <option value="copyleft-and-restricted">
                Copyleft &amp; Source-Available (8 SPDX)
              </option>
              <option value="weak-copyleft">Weak Copyleft Only (MPL-2.0, LGPL-3.0)</option>
              <option value="strong-copyleft">
                Strong &amp; Network Copyleft (GPL-2.0, GPL-3.0, AGPL-3.0)
              </option>
              <option value="source-available">
                Source-Available Only (BSL-1.1, Elastic-2.0, SSPL-1.0)
              </option>
              <option value="all-with-permissive">
                Include Permissive Baseline (Apache-2.0, MIT)
              </option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-end h-9">
            {hasFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap focus-visible:outline-none focus-visible:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
        </div>
      </section>

      {/* TAB 1: SPDX COPYLEFT LICENSES × COMMERCIAL ENTERPRISE ADOPTION POLICIES */}
      {activeTab === 'spdx-vs-policies' && (
        <div className="space-y-5">
          <section className="liquid-glass rounded-xl overflow-hidden">
            {licenseMatrixRows.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No SPDX copyleft rows match your current filter
                </p>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-testid="enterprise-spdx-policy-table"
                  className="w-full text-left border-collapse"
                >
                  <thead>
                    <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      <th scope="col" className="py-3 pl-4 pr-2">
                        SPDX &amp; Copyleft Clause
                      </th>
                      <th scope="col" className="py-3 px-2">
                        Reciprocity Scope
                      </th>
                      {ENTERPRISE_POLICY_PROFILES.map((profile) => (
                        <th
                          key={profile.id}
                          scope="col"
                          className="py-3 px-1.5 text-center"
                        >
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {profile.shortLabel}
                          </div>
                        </th>
                      ))}
                      <th scope="col" className="py-3 pl-2 pr-4 text-right">
                        Org
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {licenseMatrixRows.map((row, rowIndex) => {
                      const orgRuleMeta = formatOrgRule(row.orgPolicyAction);
                      const staggerClass = `stagger-${Math.min(rowIndex, 14)}`;

                      return (
                        <tr
                          key={row.spdxId}
                          className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors duration-150 row-stagger-enter ${staggerClass}`}
                        >
                          <th scope="row" className="py-2.5 pl-4 pr-2 align-middle max-w-[180px]">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {row.spdxId}
                              </span>
                              <span className="text-slate-400 dark:text-slate-600">·</span>
                              <span className="font-normal text-slate-500 dark:text-slate-400">
                                {row.categoryLabel}
                              </span>
                              {row.repoCount > 0 && (
                                <span className="font-mono text-[11px] font-normal tabular-nums text-slate-400 dark:text-slate-500">
                                  ({row.repoCount})
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-normal text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                              {row.primaryCopyleftClause}
                            </div>
                          </th>

                          <td className="py-2.5 px-2 align-middle text-slate-600 dark:text-slate-300 max-w-[160px]">
                            <div className="leading-tight">{row.viralityScope}</div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                              {row.patentRetaliationClause
                                ? 'Explicit patent clause'
                                : 'No patent termination'}
                            </div>
                          </td>

                          {ENTERPRISE_POLICY_PROFILES.map((profile) => {
                            const cell = row.evaluations[profile.id];
                            const isSelected =
                              selectedCell.spdxId === row.spdxId &&
                              selectedCell.profileId === profile.id;

                            const cellTone =
                              cell.decision === 'approved'
                                ? 'text-emerald-800 bg-emerald-50/65 hover:bg-emerald-100/75 dark:text-emerald-300 dark:bg-emerald-950/45 dark:hover:bg-emerald-900/60'
                                : cell.decision === 'guardrailed'
                                ? 'text-amber-800 bg-amber-50/75 hover:bg-amber-100/75 dark:text-amber-300 dark:bg-amber-950/45 dark:hover:bg-amber-900/60'
                                : 'text-red-800 bg-red-50/65 hover:bg-red-100/75 dark:text-red-300 dark:bg-red-950/45 dark:hover:bg-red-900/60';

                            return (
                              <td key={profile.id} className="p-1 align-middle text-center">
                                <button
                                  type="button"
                                  data-testid={`enterprise-cell-${row.spdxId}-${profile.id}`}
                                  aria-pressed={isSelected}
                                  aria-label={`${row.spdxId} under ${profile.label}: ${cell.decision} (${cell.shortTag})`}
                                  onClick={() =>
                                    setSelectedCell({
                                      spdxId: row.spdxId,
                                      profileId: profile.id,
                                    })
                                  }
                                  className={`w-full py-2 px-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${cellTone} ${
                                    isSelected ? 'ring-2 ring-blue-600 dark:ring-blue-400' : ''
                                  }`}
                                >
                                  {cell.shortTag}
                                </button>
                              </td>
                            );
                          })}

                          <td
                            className={`py-2.5 pl-2 pr-4 align-middle text-right whitespace-nowrap ${orgRuleMeta.className}`}
                          >
                            {orgRuleMeta.label}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Selected Cell Enterprise Policy & Architectural Guardrail Inspector */}
          <section
            data-testid="enterprise-cell-inspector"
            className="liquid-glass rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {activeCellEvaluation.spdxId}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                    ×
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeProfileMeta.label}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {activeProfileMeta.distributionContext}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Condition Trigger: {activeCellEvaluation.copyleftConditionTrigger}
                </p>
              </div>

              <div className="shrink-0">
                {renderDecisionInline(
                  activeCellEvaluation.decision,
                  `${activeCellEvaluation.decision.toUpperCase()} · ${activeCellEvaluation.shortTag}`
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
              <div className="space-y-1">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Enterprise Policy Assessment
                </h3>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {activeCellEvaluation.enterprisePolicyRationale}
                </p>
              </div>

              <div className="space-y-1">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Required Architectural Guardrail
                </h3>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {activeCellEvaluation.architecturalGuardrail}
                </p>
              </div>

              <div className="space-y-1">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Commercial Remediation / Alternative
                </h3>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {activeCellEvaluation.remediationPath}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Tracked {activeCellEvaluation.spdxId} repositories (
                  {activeCellTrackedRepos.length}):
                </span>
                {activeCellTrackedRepos.length === 0 ? (
                  <span className="text-slate-400 dark:text-slate-500">
                    None currently in catalog
                  </span>
                ) : (
                  activeCellTrackedRepos.map(({ repo }, idx) => (
                    <span key={repo.id} className="inline-flex items-center gap-2">
                      {idx > 0 && <span className="text-slate-300 dark:text-slate-700">·</span>}
                      <button
                        type="button"
                        onClick={() => onInspectRepo(repo)}
                        className="font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 hover:underline focus-visible:outline-none focus-visible:underline"
                      >
                        {repo.fullName}
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: 8 CORE COPYLEFT CONDITION CLAUSES × ENTERPRISE POLICIES */}
      {activeTab === 'condition-clauses' && (
        <section className="liquid-glass rounded-xl overflow-hidden">
          {conditionRows.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No copyleft condition clauses match your search
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                data-testid="copyleft-condition-clauses-table"
                className="w-full text-left border-collapse"
              >
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    <th scope="col" className="py-3 pl-4 pr-2">
                      Copyleft / Commercial Condition
                    </th>
                    <th scope="col" className="py-3 px-2">
                      Triggering SPDX
                    </th>
                    {ENTERPRISE_POLICY_PROFILES.map((profile) => (
                      <th key={profile.id} scope="col" className="py-3 px-1.5">
                        {profile.shortLabel}
                      </th>
                    ))}
                    <th scope="col" className="py-3 pl-2 pr-4 text-right">
                      Repos
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {conditionRows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="py-3 pl-4 pr-2 max-w-[230px]">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.conditionTitle}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {row.clauseReference}
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300 leading-snug">
                          {row.obligationMechanism}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          Mitigation: {row.enterpriseMitigation}
                        </p>
                      </td>

                      <td className="py-3 px-2 font-mono text-[11px] text-slate-800 dark:text-slate-200 max-w-[125px] leading-relaxed">
                        {row.triggeredBySpdx.join(' · ')}
                      </td>

                      {ENTERPRISE_POLICY_PROFILES.map((profile) => {
                        const cell = row.policyImpact[profile.id];
                        return (
                          <td key={profile.id} className="py-3 px-1.5 whitespace-nowrap">
                            <div>{renderDecisionInline(cell.decision)}</div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {cell.note}
                            </div>
                          </td>
                        );
                      })}

                      <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {row.affectedRepoCount}
                        </span>
                        {row.affectedRepos.length > 0 && (
                          <div className="mt-1 space-y-0.5">
                            {row.affectedRepos.slice(0, 2).map(({ repo }) => (
                              <button
                                key={repo.id}
                                type="button"
                                onClick={() => onInspectRepo(repo)}
                                className="block ml-auto text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
                              >
                                {repo.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: TRACKED REPOSITORY ENTERPRISE ADOPTION POLICY READINESS */}
      {activeTab === 'repo-readiness' && (
        <section className="liquid-glass rounded-xl overflow-hidden">
          {repoReadinessRows.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No tracked repositories match this copyleft spectrum filter
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                data-testid="enterprise-repo-readiness-table"
                className="w-full text-left border-collapse"
              >
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    <th scope="col" className="py-3 pl-4 pr-2">
                      Repository
                    </th>
                    <th scope="col" className="py-3 px-2">
                      SPDX &amp; Clause
                    </th>
                    {ENTERPRISE_POLICY_PROFILES.map((profile) => (
                      <th key={profile.id} scope="col" className="py-3 px-1.5">
                        {profile.shortLabel}
                      </th>
                    ))}
                    <th scope="col" className="py-3 px-1.5">
                      Org
                    </th>
                    <th scope="col" className="py-3 pl-1.5 pr-4 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {repoReadinessRows.map((row) => {
                    const { repo } = row.evaluated;
                    const orgMeta = formatOrgRule(row.orgPolicyAction);

                    return (
                      <tr
                        key={repo.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 pl-4 pr-2 align-top max-w-[175px]">
                          <button
                            type="button"
                            onClick={() => onInspectRepo(repo)}
                            className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 text-left truncate block max-w-full focus-visible:outline-none focus-visible:underline"
                          >
                            {repo.fullName}
                          </button>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {PLATFORM_META[getRepoPlatform(repo)].label} · {repo.language} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatCompactNumber(repo.stars)}★
                            </span>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 align-top max-w-[150px]">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {row.spdxId}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                            {row.primaryCondition}
                          </div>
                        </td>

                        {ENTERPRISE_POLICY_PROFILES.map((profile) => {
                          const cell = row.evaluations[profile.id];
                          return (
                            <td key={profile.id} className="py-2.5 px-1.5 align-top whitespace-nowrap">
                              {renderDecisionInline(cell.decision, cell.shortTag)}
                            </td>
                          );
                        })}

                        <td className={`py-2.5 px-1.5 align-top whitespace-nowrap ${orgMeta.className}`}>
                          {orgMeta.label}
                        </td>

                        <td className="py-2.5 pl-1.5 pr-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleShortlist(repo)}
                              aria-label={
                                row.shortlist
                                  ? `Remove ${repo.fullName} from shortlist`
                                  : `Add ${repo.fullName} to shortlist`
                              }
                              className={`p-1.5 rounded-md transition-colors ${
                                row.shortlist
                                  ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                  : 'text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectRepo(repo)}
                              className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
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
      )}
    </div>
  );
}
