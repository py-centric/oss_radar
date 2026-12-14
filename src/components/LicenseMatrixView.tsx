import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Building2,
  CheckCircle2,
  FileCode2,
  RotateCcw,
  Search,
  ShieldAlert,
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
  buildRepositoryConstraintRows,
  buildSpdxLicenseMatrixRows,
  DISTRIBUTION_SCENARIOS,
  evaluatePairwiseSpdxCompatibility,
  PAIRWISE_INBOUND_SPDX_LIST,
  PAIRWISE_OUTBOUND_TARGETS,
  summarizePermissiveVsCopyleftMatrix,
  type CompatibilityVerdict,
  type DistributionScenarioId,
  type LinkingPermission,
  type MatrixClassFilter,
  type MatrixConstraintFilter,
  type OutboundTargetId,
} from '../utils/licenseMatrix';
import { getRepoPlatform, PLATFORM_META } from '../utils/platforms';
import type { SbomDatasetSource, SbomFormat } from '../utils/sbom';

export type MatrixLensMode = 'spdx-constraints' | 'pairwise-grid' | 'repo-constraints';

interface LicenseMatrixViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlist: Record<string, ShortlistEntry>;
  policy: EcosystemPolicy;
  onInspectRepo: (repo: Repository) => void;
  onToggleShortlist: (repo: Repository) => void;
  onOpenSbomModal: (initialFormat?: SbomFormat, initialDataset?: SbomDatasetSource) => void;
  onOpenPolicyEditor: () => void;
  onOpenEnterpriseCopyleftMatrix?: () => void;
}

function renderVerdictText(verdict: CompatibilityVerdict, customLabel?: string) {
  if (verdict === 'compatible') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {customLabel ?? 'Compatible'}
      </span>
    );
  }
  if (verdict === 'conditional') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {customLabel ?? 'Conditional'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {customLabel ?? 'Incompatible'}
    </span>
  );
}

function formatLinkingSummary(
  staticLink: LinkingPermission,
  dynamicLink: LinkingPermission
): { text: string; toneClass: string } {
  if (staticLink === 'allowed' && dynamicLink === 'allowed') {
    return { text: 'Static + Dynamic', toneClass: 'text-emerald-700 dark:text-emerald-400' };
  }
  if (staticLink === 'conditional' && dynamicLink === 'allowed') {
    return { text: 'File-Isolated Link', toneClass: 'text-amber-700 dark:text-amber-400' };
  }
  if (dynamicLink === 'conditional') {
    return { text: 'Dynamic Link Only', toneClass: 'text-amber-700 dark:text-amber-400' };
  }
  return { text: 'Reciprocal / Blocked', toneClass: 'text-red-700 dark:text-red-400' };
}

function formatSaasRule(
  rule: 'unrestricted' | 'attribution-only' | 'network-copyleft' | 'service-restricted'
): { text: string; toneClass: string } {
  switch (rule) {
    case 'unrestricted':
      return { text: 'No Network Trigger', toneClass: 'text-emerald-700 dark:text-emerald-400' };
    case 'attribution-only':
      return { text: 'Notice Only', toneClass: 'text-slate-700 dark:text-slate-300' };
    case 'network-copyleft':
      return {
        text: 'Network Disclosure',
        toneClass: 'text-red-700 dark:text-red-400 font-medium',
      };
    case 'service-restricted':
      return {
        text: 'Managed SaaS Blocked',
        toneClass: 'text-red-700 dark:text-red-400 font-medium',
      };
  }
}

function formatPolicyRuleLabel(action: PolicyRuleAction): { text: string; toneClass: string } {
  if (action === 'allow') {
    return { text: 'Allow', toneClass: 'text-emerald-700 dark:text-emerald-400 font-medium' };
  }
  if (action === 'review') {
    return { text: 'Review', toneClass: 'text-amber-700 dark:text-amber-400 font-medium' };
  }
  return { text: 'Block', toneClass: 'text-red-700 dark:text-red-400 font-medium' };
}

export function LicenseMatrixView({
  allEvaluatedRepos,
  shortlist,
  policy,
  onInspectRepo,
  onToggleShortlist,
  onOpenSbomModal,
  onOpenPolicyEditor,
  onOpenEnterpriseCopyleftMatrix,
}: LicenseMatrixViewProps) {
  const [scenario, setScenario] = useState<DistributionScenarioId>('proprietary-saas');
  const [lens, setLens] = useState<MatrixLensMode>('spdx-constraints');
  const [classFilter, setClassFilter] = useState<MatrixClassFilter>('all');
  const [constraintFilter, setConstraintFilter] = useState<MatrixConstraintFilter>('all');
  const [search, setSearch] = useState('');
  const [showUntrackedSpdx, setShowUntrackedSpdx] = useState(true);
  const [selectedSpdxId, setSelectedSpdxId] = useState<string>('MIT');
  const [selectedPairCell, setSelectedPairCell] = useState<{
    inbound: string;
    outbound: OutboundTargetId;
  }>({
    inbound: 'Apache-2.0',
    outbound: 'GPL-2.0',
  });

  const activeScenarioMeta = useMemo(
    () => DISTRIBUTION_SCENARIOS.find((s) => s.id === scenario) ?? DISTRIBUTION_SCENARIOS[0],
    [scenario]
  );

  const summary = useMemo(
    () => summarizePermissiveVsCopyleftMatrix(allEvaluatedRepos, scenario),
    [allEvaluatedRepos, scenario]
  );

  const spdxRows = useMemo(
    () =>
      buildSpdxLicenseMatrixRows(allEvaluatedRepos, policy, scenario, {
        search,
        classFilter,
        constraintFilter,
        includeZeroRepoCatalogLicenses: showUntrackedSpdx,
      }),
    [allEvaluatedRepos, policy, scenario, search, classFilter, constraintFilter, showUntrackedSpdx]
  );

  const repoRows = useMemo(
    () =>
      buildRepositoryConstraintRows(allEvaluatedRepos, shortlist, policy, scenario, {
        search,
        classFilter,
        constraintFilter,
      }),
    [allEvaluatedRepos, shortlist, policy, scenario, search, classFilter, constraintFilter]
  );

  const activeSpdxRow = useMemo(
    () => spdxRows.find((r) => r.spdxId === selectedSpdxId) ?? spdxRows[0] ?? null,
    [spdxRows, selectedSpdxId]
  );

  const filteredPairwiseInbound = useMemo(() => {
    const allCatalogRows = buildSpdxLicenseMatrixRows(allEvaluatedRepos, policy, scenario, {
      search,
      classFilter,
      constraintFilter: 'all',
      includeZeroRepoCatalogLicenses: true,
    });
    const allowedSet = new Set(allCatalogRows.map((r) => r.spdxId));
    return PAIRWISE_INBOUND_SPDX_LIST.filter((id) => allowedSet.has(id));
  }, [allEvaluatedRepos, policy, scenario, search, classFilter]);

  const activePairEvaluation = useMemo(
    () =>
      evaluatePairwiseSpdxCompatibility(
        selectedPairCell.inbound,
        selectedPairCell.outbound
      ),
    [selectedPairCell]
  );

  const activePairTrackedRepos = useMemo(
    () =>
      allEvaluatedRepos.filter(
        (item) => item.repo.licenseSpdx.toUpperCase() === selectedPairCell.inbound.toUpperCase()
      ),
    [allEvaluatedRepos, selectedPairCell.inbound]
  );

  const hasActiveFilters =
    classFilter !== 'all' || constraintFilter !== 'all' || search.trim().length > 0;

  const handleResetFilters = () => {
    setClassFilter('all');
    setConstraintFilter('all');
    setSearch('');
  };

  const permissiveBarWidth =
    summary.totalRepos > 0 ? (summary.permissiveRepos / summary.totalRepos) * 100 : 0;
  const weakCopyleftBarWidth =
    summary.totalRepos > 0 ? (summary.weakCopyleftRepos / summary.totalRepos) * 100 : 0;
  const strongCopyleftBarWidth =
    summary.totalRepos > 0 ? (summary.strongCopyleftRepos / summary.totalRepos) * 100 : 0;
  const restrictedBarWidth = Math.max(
    0,
    100 - permissiveBarWidth - weakCopyleftBarWidth - strongCopyleftBarWidth
  );

  return (
    <div className="space-y-5" data-testid="license-matrix-view">
      {/* Top KPI & Permissive vs Copyleft Ratio Strip */}
      <section className="liquid-glass rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-5 flex-1">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Permissive Repositories</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {summary.permissiveRepos}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                  ({summary.permissivePct}%)
                </span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                MIT · Apache-2.0 · BSD · ISC
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Weak Copyleft</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {summary.weakCopyleftRepos}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                MPL-2.0 · LGPL-3.0 file/lib scope
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Strong Copyleft</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-red-700 dark:text-red-400">
                {summary.strongCopyleftRepos}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                GPL-2.0 · GPL-3.0 · AGPL-3.0
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Permissive : Copyleft</p>
              <p
                data-testid="matrix-permissive-copyleft-ratio"
                className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {summary.permissiveToCopyleftRatioLabel}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {summary.patentGrantRepos} with explicit patent grant
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fit: {activeScenarioMeta.shortLabel}
              </p>
              <p
                data-testid="matrix-scenario-fit-count"
                className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-blue-700 dark:text-blue-400"
              >
                {summary.scenarioCompatibleRepos} / {summary.totalRepos}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {summary.scenarioConditionalRepos} cond · {summary.scenarioIncompatibleRepos} clash
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-center">
            {onOpenEnterpriseCopyleftMatrix && (
              <button
                type="button"
                data-testid="matrix-open-enterprise-copyleft-btn"
                onClick={onOpenEnterpriseCopyleftMatrix}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Enterprise Copyleft
              </button>
            )}

            <button
              type="button"
              onClick={onOpenPolicyEditor}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              Org Policy
            </button>

            <button
              type="button"
              data-testid="matrix-open-sbom-preview-btn"
              onClick={() => onOpenSbomModal('cyclonedx', 'catalog-adoptable')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              SBOM Export Preview
            </button>
          </div>
        </div>

        {/* Visual Permissive vs Copyleft Proportion Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <div
            className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex"
            role="img"
            aria-label={`License mix: ${summary.permissiveRepos} permissive, ${summary.weakCopyleftRepos} weak copyleft, ${summary.strongCopyleftRepos} strong copyleft, ${summary.sourceAvailableRepos + summary.unknownRepos} source-available or unverified`}
          >
            {permissiveBarWidth > 0 && (
              <div
                className="bg-emerald-500 transition-all duration-200"
                style={{ width: `${permissiveBarWidth}%` }}
              />
            )}
            {weakCopyleftBarWidth > 0 && (
              <div
                className="bg-amber-500 transition-all duration-200"
                style={{ width: `${weakCopyleftBarWidth}%` }}
              />
            )}
            {strongCopyleftBarWidth > 0 && (
              <div
                className="bg-red-500 transition-all duration-200"
                style={{ width: `${strongCopyleftBarWidth}%` }}
              />
            )}
            {restrictedBarWidth > 0 && (
              <div
                className="bg-slate-400 dark:bg-slate-600 transition-all duration-200"
                style={{ width: `${restrictedBarWidth}%` }}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Permissive ({summary.permissiveRepos}) · Weak Copyleft ({summary.weakCopyleftRepos}) · Strong Copyleft ({summary.strongCopyleftRepos}) · Source-Available / Unverified ({summary.sourceAvailableRepos + summary.unknownRepos})
            </span>
            <span>
              Network disclosure exposure:{' '}
              <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {summary.networkDisclosureRepos}
              </strong>{' '}
              {summary.networkDisclosureRepos === 1 ? 'repository' : 'repositories'}
            </span>
          </div>
        </div>
      </section>

      {/* Interactive Architecture Target, Matrix Lens & Filter Toolbar */}
      <section
        aria-label="License matrix controls"
        className="liquid-glass rounded-xl p-4 space-y-4"
      >
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          {/* Target Distribution Scenario Selector */}
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Target Outbound Architecture
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeScenarioMeta.description}
              </span>
            </div>
            <div
              role="group"
              aria-label="Target outbound distribution architecture"
              className="inline-flex flex-wrap sm:flex-nowrap items-center gap-0.5 p-1 liquid-glass-sub rounded-lg w-fit"
            >
              {DISTRIBUTION_SCENARIOS.map((item) => {
                const active = scenario === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`scenario-btn-${item.id}`}
                    aria-pressed={active}
                    onClick={() => setScenario(item.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      active
                        ? 'bg-white/95 text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Matrix Lens Switcher */}
          <div className="space-y-1.5 shrink-0">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Comparison Lens
            </span>
            <div
              role="group"
              aria-label="Matrix comparison lens"
              className="inline-flex flex-wrap items-center gap-1 p-1 liquid-glass-sub rounded-lg"
            >
              <button
                type="button"
                data-testid="matrix-lens-spdx"
                aria-pressed={lens === 'spdx-constraints'}
                onClick={() => setLens('spdx-constraints')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  lens === 'spdx-constraints'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                SPDX Constraint Matrix
              </button>
              <button
                type="button"
                data-testid="matrix-lens-pairwise"
                aria-pressed={lens === 'pairwise-grid'}
                onClick={() => setLens('pairwise-grid')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  lens === 'pairwise-grid'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Pairwise SPDX Grid
              </button>
              <button
                type="button"
                data-testid="matrix-lens-repos"
                aria-pressed={lens === 'repo-constraints'}
                onClick={() => setLens('repo-constraints')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  lens === 'repo-constraints'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Repository Constraints ({repoRows.length})
              </button>
            </div>
          </div>
        </div>

        {/* Search & Constraint Filters */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="matrix-search-input"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Search Licenses or Tracked Repositories
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="matrix-search-input"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by SPDX ID (e.g. MPL-2.0, AGPL) or repo..."
                className="w-full h-9 pl-9 pr-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="matrix-class-filter"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              License Comparison Focus
            </label>
            <select
              id="matrix-class-filter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as MatrixClassFilter)}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            >
              <option value="all">All license classes</option>
              <option value="permissive-vs-copyleft">Permissive vs. Copyleft</option>
              <option value="permissive">Permissive only</option>
              <option value="copyleft">Copyleft only (Weak + Strong)</option>
              <option value="source-available">Source-Available only</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="matrix-constraint-filter"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Obligation &amp; Compatibility Filter
            </label>
            <select
              id="matrix-constraint-filter"
              value={constraintFilter}
              onChange={(e) =>
                setConstraintFilter(e.target.value as MatrixConstraintFilter)
              }
              disabled={lens === 'pairwise-grid'}
              className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 disabled:opacity-50 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            >
              <option value="all">All obligations</option>
              <option value="compatible-only">Directly compatible with scenario</option>
              <option value="conflicts-only">Conditional or incompatible</option>
              <option value="patent-grant">Explicit patent grant included</option>
              <option value="no-disclosure">Zero source disclosure required</option>
              <option value="network-copyleft">Network / SaaS restrictions</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-3 h-9">
            {lens === 'spdx-constraints' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showUntrackedSpdx}
                  onChange={(e) => setShowUntrackedSpdx(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                />
                All 14 SPDX specs
              </label>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap focus-visible:outline-none focus-visible:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* LENS 1: SPDX CONSTRAINT MATRIX */}
      {lens === 'spdx-constraints' && (
        <div className="space-y-5">
          <section className="liquid-glass rounded-xl overflow-hidden">
            {spdxRows.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No SPDX licenses match these constraint filters
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Clear your search query or broaden the license comparison filter to inspect SPDX constraints.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleResetFilters();
                      setShowUntrackedSpdx(true);
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Reset matrix filters
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-testid="spdx-constraint-matrix-table"
                  className="w-full text-left border-collapse"
                >
                  <thead>
                    <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <th scope="col" className="py-3 pl-4 pr-2.5">
                        SPDX License
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        Class
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        Commercial
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        Patent
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        Disclosure
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        Linking
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        SaaS Rule
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        Policy
                      </th>
                      <th scope="col" className="py-3 px-2.5">
                        {activeScenarioMeta.shortLabel} Fit
                      </th>
                      <th scope="col" className="py-3 pl-2.5 pr-4 text-right">
                        Repos
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {spdxRows.map((row) => {
                      const isSelected = activeSpdxRow?.spdxId === row.spdxId;
                      const linkMeta = formatLinkingSummary(
                        row.staticLinkingProprietary,
                        row.dynamicLinkingProprietary
                      );
                      const saasMeta = formatSaasRule(row.saasNetworkRule);
                      const policyMeta = formatPolicyRuleLabel(row.policyAction);

                      return (
                        <tr
                          key={row.spdxId}
                          onClick={() => setSelectedSpdxId(row.spdxId)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/60 dark:bg-blue-950/40'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <th
                            scope="row"
                            className="py-2.5 pl-4 pr-2.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedSpdxId(row.spdxId)}
                              aria-pressed={isSelected}
                              className="text-left hover:text-blue-700 dark:hover:text-blue-400 focus-visible:outline-none focus-visible:underline"
                            >
                              {row.spdxId}
                            </button>
                          </th>
                          <td className="py-2.5 px-2.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {row.categoryLabel}
                          </td>
                          <td className="py-2.5 px-2.5 text-xs whitespace-nowrap">
                            {row.license.commercialUse ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Permitted
                              </span>
                            ) : (
                              <span className="text-red-700 dark:text-red-400 font-medium">
                                Restricted
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-xs whitespace-nowrap">
                            {row.license.patentGrant ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Explicit
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">None</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-xs whitespace-nowrap">
                            <span
                              className={
                                row.license.discloseSource === 'none'
                                  ? 'text-slate-600 dark:text-slate-300'
                                  : row.license.discloseSource === 'file'
                                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                                  : 'text-red-700 dark:text-red-400 font-medium'
                              }
                            >
                              {row.disclosureLabel}
                            </span>
                          </td>
                          <td className={`py-2.5 px-2.5 text-xs whitespace-nowrap ${linkMeta.toneClass}`}>
                            {linkMeta.text}
                          </td>
                          <td className={`py-2.5 px-2.5 text-xs whitespace-nowrap ${saasMeta.toneClass}`}>
                            {saasMeta.text}
                          </td>
                          <td className={`py-2.5 px-2.5 text-xs whitespace-nowrap ${policyMeta.toneClass}`}>
                            {policyMeta.text}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {renderVerdictText(
                              row.scenarioCompatibility.verdict,
                              row.scenarioCompatibility.label
                            )}
                          </td>
                          <td className="py-2.5 pl-2.5 pr-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                            <span
                              className={
                                row.repoCount > 0
                                  ? 'font-semibold text-slate-900 dark:text-slate-100'
                                  : 'text-slate-400 dark:text-slate-500'
                              }
                            >
                              {row.repoCount}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Selected SPDX Row Architectural & Repository Breakdown */}
          {activeSpdxRow && (
            <section
              data-testid="selected-spdx-detail-panel"
              className="liquid-glass rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 text-sm">
                      {activeSpdxRow.spdxId}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeSpdxRow.license.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeSpdxRow.categoryLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Attribution: {activeSpdxRow.license.attributionRequired ? 'Required' : 'None'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 max-w-3xl">
                    {activeSpdxRow.scenarioCompatibility.rationale}
                  </p>
                </div>

                <div className="shrink-0">
                  {renderVerdictText(
                    activeSpdxRow.scenarioCompatibility.verdict,
                    `${activeScenarioMeta.shortLabel}: ${activeSpdxRow.scenarioCompatibility.label}`
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Engineering &amp; Legal Obligations
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {activeSpdxRow.scenarioCompatibility.obligations.map((obligation, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-slate-400 dark:text-slate-500 select-none" aria-hidden="true">
                          •
                        </span>
                        <span>{obligation}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="lg:col-span-7 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Tracked Repositories Using {activeSpdxRow.spdxId} ({activeSpdxRow.repoCount})
                    </h3>
                    {activeSpdxRow.repoCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setLens('repo-constraints')}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap focus-visible:outline-none focus-visible:underline"
                      >
                        Compare all repository rows
                      </button>
                    )}
                  </div>

                  {activeSpdxRow.repositories.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      No currently tracked repositories declare {activeSpdxRow.spdxId}. Sync or search repositories to track dependencies under this license.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      {activeSpdxRow.repositories.slice(0, 6).map(({ repo, evaluation }) => {
                        const isShortlisted = Boolean(shortlist[repo.id]);
                        return (
                          <div
                            key={repo.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onInspectRepo(repo)}
                                className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 truncate block text-left focus-visible:outline-none focus-visible:underline"
                              >
                                {repo.fullName}
                              </button>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {PLATFORM_META[getRepoPlatform(repo)].label} · {repo.language} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {formatCompactNumber(repo.stars)} stars
                                </span>{' '}
                                · Policy: <span className="capitalize">{evaluation.status}</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onToggleShortlist(repo)}
                                aria-label={
                                  isShortlisted
                                    ? `Remove ${repo.fullName} from shortlist`
                                    : `Add ${repo.fullName} to shortlist`
                                }
                                className={`p-1.5 rounded-md transition-colors ${
                                  isShortlisted
                                    ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                    : 'text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onInspectRepo(repo)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
                              >
                                Inspect
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* LENS 2: PAIRWISE SPDX COMPATIBILITY CROSS-MATRIX */}
      {lens === 'pairwise-grid' && (
        <div className="space-y-5">
          <section className="liquid-glass rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Inbound Dependency SPDX (Rows) → Outbound Project License (Columns)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select any intersection cell to inspect legal combining rules, patent clauses, and affected tracked repositories.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 shrink-0">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Compatible
                </span>
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Conditional
                </span>
                <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Incompatible
                </span>
              </div>
            </div>

            {filteredPairwiseInbound.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No inbound SPDX rows match your current filter
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-testid="pairwise-spdx-grid-table"
                  className="w-full text-left border-collapse"
                >
                  <thead>
                    <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      <th scope="col" className="py-3 pl-5 pr-4">
                        Inbound Dependency ↓ \ Outbound →
                      </th>
                      {PAIRWISE_OUTBOUND_TARGETS.map((target) => (
                        <th
                          key={target.id}
                          scope="col"
                          className="py-3 px-2.5 text-center font-mono text-xs text-slate-800 dark:text-slate-200"
                        >
                          <div>{target.label}</div>
                          <div className="font-sans text-[11px] font-normal text-slate-400 dark:text-slate-500">
                            {target.categoryLabel}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {filteredPairwiseInbound.map((inboundSpdx) => {
                      const repoMatchCount = allEvaluatedRepos.filter(
                        (r) => r.repo.licenseSpdx.toUpperCase() === inboundSpdx.toUpperCase()
                      ).length;

                      return (
                        <tr key={inboundSpdx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <th
                            scope="row"
                            className="py-2.5 pl-5 pr-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span>{inboundSpdx}</span>
                              {repoMatchCount > 0 && (
                                <span className="font-mono text-[11px] font-normal tabular-nums text-slate-400 dark:text-slate-500">
                                  {repoMatchCount} {repoMatchCount === 1 ? 'repo' : 'repos'}
                                </span>
                              )}
                            </div>
                          </th>

                          {PAIRWISE_OUTBOUND_TARGETS.map((target) => {
                            const cell = evaluatePairwiseSpdxCompatibility(
                              inboundSpdx,
                              target.id
                            );
                            const isSelected =
                              selectedPairCell.inbound === inboundSpdx &&
                              selectedPairCell.outbound === target.id;

                            const cellTone =
                              cell.verdict === 'compatible'
                                ? 'text-emerald-800 bg-emerald-50/60 hover:bg-emerald-100/70 dark:text-emerald-300 dark:bg-emerald-950/45 dark:hover:bg-emerald-900/60'
                                : cell.verdict === 'conditional'
                                ? 'text-amber-800 bg-amber-50/70 hover:bg-amber-100/70 dark:text-amber-300 dark:bg-amber-950/45 dark:hover:bg-amber-900/60'
                                : 'text-red-800 bg-red-50/60 hover:bg-red-100/70 dark:text-red-300 dark:bg-red-950/45 dark:hover:bg-red-900/60';

                            const shortSymbol =
                              cell.verdict === 'compatible'
                                ? 'OK'
                                : cell.verdict === 'conditional'
                                ? 'Cond'
                                : 'Clash';

                            return (
                              <td key={target.id} className="p-1 text-center">
                                <button
                                  type="button"
                                  data-testid={`pair-cell-${inboundSpdx}-${target.id}`}
                                  aria-label={`Inbound ${inboundSpdx} to outbound ${target.label}: ${cell.verdict}`}
                                  aria-pressed={isSelected}
                                  onClick={() =>
                                    setSelectedPairCell({
                                      inbound: inboundSpdx,
                                      outbound: target.id,
                                    })
                                  }
                                  className={`w-full py-1.5 px-2 rounded font-mono text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${cellTone} ${
                                    isSelected ? 'ring-2 ring-blue-600 dark:ring-blue-400 font-bold' : ''
                                  }`}
                                >
                                  {shortSymbol}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Selected Pairwise Cell Legal Rule Inspector */}
          <section
            data-testid="pairwise-cell-inspector"
            className="liquid-glass rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Inbound Dependency:</span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {activePairEvaluation.inboundSpdx}
                </strong>
                <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                  →
                </span>
                <span className="text-slate-500 dark:text-slate-400">Outbound Distribution:</span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {activePairEvaluation.outboundTarget}
                </strong>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {activePairEvaluation.shortRule}
                </span>
              </div>

              <div>{renderVerdictText(activePairEvaluation.verdict)}</div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300">
              {activePairEvaluation.rationale}
            </p>

            {activePairTrackedRepos.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Tracked {activePairEvaluation.inboundSpdx} repositories ({activePairTrackedRepos.length}):
                </span>
                {activePairTrackedRepos.map(({ repo }, index) => (
                  <span key={repo.id} className="inline-flex items-center gap-2">
                    {index > 0 && <span className="text-slate-300 dark:text-slate-700">·</span>}
                    <button
                      type="button"
                      onClick={() => onInspectRepo(repo)}
                      className="font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 hover:underline focus-visible:outline-none focus-visible:underline"
                    >
                      {repo.fullName}
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* LENS 3: REPOSITORY-LEVEL CONSTRAINTS COMPARISON */}
      {lens === 'repo-constraints' && (
        <section className="liquid-glass rounded-xl overflow-hidden">
          {repoRows.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No tracked repositories match these constraint filters
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reset your search or obligation filters to compare copyleft versus permissive repository constraints.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors"
                >
                  Reset filters
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                data-testid="repo-constraint-matrix-table"
                className="w-full text-left border-collapse"
              >
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/60 dark:bg-white/[0.03] text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    <th scope="col" className="py-3 pl-5 pr-4">
                      Repository
                    </th>
                    <th scope="col" className="py-3 px-3.5">
                      SPDX &amp; Class
                    </th>
                    <th scope="col" className="py-3 px-3.5">
                      Patent &amp; Notice
                    </th>
                    <th scope="col" className="py-3 px-3.5">
                      Disclose Source
                    </th>
                    <th scope="col" className="py-3 px-3.5">
                      Proprietary Linking
                    </th>
                    <th scope="col" className="py-3 px-3.5">
                      Policy Audit
                    </th>
                    <th scope="col" className="py-3 px-3.5">
                      {activeScenarioMeta.shortLabel} Fit
                    </th>
                    <th scope="col" className="py-3 pl-3.5 pr-5 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {repoRows.map(({ evaluated, shortlist: shortlistEntry, profile }) => {
                    const { repo, evaluation } = evaluated;
                    const linkMeta = formatLinkingSummary(
                      profile.staticLinkingProprietary,
                      profile.dynamicLinkingProprietary
                    );
                    const PolicyIcon =
                      evaluation.status === 'adopt'
                        ? CheckCircle2
                        : evaluation.status === 'review'
                        ? AlertTriangle
                        : ShieldAlert;
                    const policyColor =
                      evaluation.status === 'adopt'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : evaluation.status === 'review'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400';

                    return (
                      <tr
                        key={repo.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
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
                            <span className="font-mono tabular-nums">
                              {formatCompactNumber(repo.stars)} stars
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 align-top whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {profile.spdxId}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {profile.categoryLabel}
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 align-top text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <div>
                            {profile.license.patentGrant ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Explicit Patent
                              </span>
                            ) : (
                              <span>No Patent Clause</span>
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {profile.license.attributionRequired
                              ? 'Attribution required'
                              : 'Public domain'}
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 align-top text-xs whitespace-nowrap">
                          <span
                            className={
                              profile.license.discloseSource === 'none'
                                ? 'text-slate-600 dark:text-slate-300'
                                : profile.license.discloseSource === 'file'
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : 'text-red-700 dark:text-red-400 font-medium'
                            }
                          >
                            {profile.disclosureLabel}
                          </span>
                        </td>

                        <td
                          className={`py-3.5 px-3.5 align-top text-xs whitespace-nowrap ${linkMeta.toneClass}`}
                        >
                          {linkMeta.text}
                        </td>

                        <td className="py-3.5 px-3.5 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${policyColor}`}
                          >
                            <PolicyIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {evaluation.status}
                          </span>
                        </td>

                        <td className="py-3.5 px-3.5 align-top whitespace-nowrap">
                          {renderVerdictText(
                            profile.scenarioCompatibility.verdict,
                            profile.scenarioCompatibility.label
                          )}
                        </td>

                        <td className="py-3.5 pl-3.5 pr-5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleShortlist(repo)}
                              aria-label={
                                shortlistEntry
                                  ? `Remove ${repo.fullName} from shortlist`
                                  : `Add ${repo.fullName} to shortlist`
                              }
                              className={`p-1.5 rounded-md transition-colors ${
                                shortlistEntry
                                  ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                  : 'text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Bookmark className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectRepo(repo)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                            >
                              Inspect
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
