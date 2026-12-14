import { Suspense, lazy, type ComponentType } from 'react';
import type { Repository, ShortlistEntry, EcosystemPolicy } from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import type { ShortlistTableItem } from '../utils/shortlistFilter';
import type { SbomDatasetSource, SbomFormat, SbomShortlistItem } from '../utils/sbom';

/**
 * Lazily loads a heavy subview behind React.lazy/Suspense so its module
 * (and any charting, mapping, or PDF libraries it pulls in) is excluded
 * from the initial main bundle chunk.
 */
function loadView(importFn: () => Promise<unknown>, testId: string): ComponentType<any> {
  const Raw = lazy(() =>
    importFn().then((module) => ({
      default: (module as { default: ComponentType<any> }).default,
    }))
  ) as unknown as ComponentType<any>;
  return (props: any) => (
    <Suspense fallback={<div data-testid={testId} role="status" />}>
      <Raw {...props} />
    </Suspense>
  );
}

export interface LazyAnalyticsViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlistEntries: ShortlistTableItem[];
  onInspectRepo: (repo: Repository) => void;
  onBrowseRadar?: () => void;
}

export function LazyAnalyticsView({
  allEvaluatedRepos,
  shortlistEntries,
  onInspectRepo,
  onBrowseRadar,
}: LazyAnalyticsViewProps) {
  const Raw = loadView(() => import('./AnalyticsView'), 'lazy-analytics-view');
  return (
    <Raw
      allEvaluatedRepos={allEvaluatedRepos}
      shortlistEntries={shortlistEntries}
      onInspectRepo={onInspectRepo}
      onBrowseRadar={onBrowseRadar}
    />
  );
}

export interface LazyEcosystemMapViewProps {
  evaluatedRepos: EvaluatedRepository[];
  focusedRepo: Repository | null;
  onInspectRepo: (repo: Repository) => void;
  onClearFocusedRepo: () => void;
}

export function LazyEcosystemMapView({
  evaluatedRepos,
  focusedRepo,
  onInspectRepo,
  onClearFocusedRepo,
}: LazyEcosystemMapViewProps) {
  const Raw = loadView(() => import('./EcosystemMapView'), 'lazy-ecosystem-map-view');
  return (
    <Raw
      evaluatedRepos={evaluatedRepos}
      focusedRepo={focusedRepo}
      onInspectRepo={onInspectRepo}
      onClearFocusedRepo={onClearFocusedRepo}
    />
  );
}

export interface LazyLicenseMatrixViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlist: Record<string, ShortlistEntry>;
  policy: EcosystemPolicy;
  onInspectRepo: (repo: Repository) => void;
  onToggleShortlist: (repo: Repository) => void;
  onOpenSbomModal: (initialFormat?: SbomFormat, initialDataset?: SbomDatasetSource) => void;
  onOpenPolicyEditor: () => void;
  onOpenEnterpriseCopyleftMatrix?: () => void;
}

export function LazyLicenseMatrixView({
  allEvaluatedRepos,
  shortlist,
  policy,
  onInspectRepo,
  onToggleShortlist,
  onOpenSbomModal,
  onOpenPolicyEditor,
  onOpenEnterpriseCopyleftMatrix,
}: LazyLicenseMatrixViewProps) {
  const Raw = loadView(() => import('./LicenseMatrixView'), 'lazy-license-matrix-view');
  return (
    <Raw
      allEvaluatedRepos={allEvaluatedRepos}
      shortlist={shortlist}
      policy={policy}
      onInspectRepo={onInspectRepo}
      onToggleShortlist={onToggleShortlist}
      onOpenSbomModal={onOpenSbomModal}
      onOpenPolicyEditor={onOpenPolicyEditor}
      onOpenEnterpriseCopyleftMatrix={onOpenEnterpriseCopyleftMatrix}
    />
  );
}

export interface LazyEnterpriseCopyleftMatrixViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlist: Record<string, ShortlistEntry>;
  policy: EcosystemPolicy;
  onInspectRepo: (repo: Repository) => void;
  onToggleShortlist: (repo: Repository) => void;
  onOpenSbomModal: (initialFormat?: SbomFormat, initialDataset?: SbomDatasetSource) => void;
  onOpenPolicyEditor: () => void;
  onOpenGeneralLicenseMatrix: () => void;
}

export function LazyEnterpriseCopyleftMatrixView({
  allEvaluatedRepos,
  shortlist,
  policy,
  onInspectRepo,
  onToggleShortlist,
  onOpenSbomModal,
  onOpenPolicyEditor,
  onOpenGeneralLicenseMatrix,
}: LazyEnterpriseCopyleftMatrixViewProps) {
  const Raw = loadView(() => import('./EnterpriseCopyleftMatrixView'), 'lazy-enterprise-copyleft-matrix-view');
  return (
    <Raw
      allEvaluatedRepos={allEvaluatedRepos}
      shortlist={shortlist}
      policy={policy}
      onInspectRepo={onInspectRepo}
      onToggleShortlist={onToggleShortlist}
      onOpenSbomModal={onOpenSbomModal}
      onOpenPolicyEditor={onOpenPolicyEditor}
      onOpenGeneralLicenseMatrix={onOpenGeneralLicenseMatrix}
    />
  );
}

export interface LazySbomExportModalProps {
  isOpen: boolean;
  entries: SbomShortlistItem[];
  allEvaluatedRepos?: EvaluatedRepository[];
  policy: EcosystemPolicy;
  initialFormat?: SbomFormat;
  initialDataset?: SbomDatasetSource;
  onInspectRepo?: (repo: Repository) => void;
  onClose: () => void;
}

export function LazySbomExportModal({
  isOpen,
  entries,
  allEvaluatedRepos,
  policy,
  initialFormat,
  initialDataset,
  onInspectRepo,
  onClose,
}: LazySbomExportModalProps) {
  const Raw = loadView(() => import('./SbomExportModal'), 'lazy-sbom-export-modal');
  return (
    <Raw
      isOpen={isOpen}
      entries={entries}
      allEvaluatedRepos={allEvaluatedRepos}
      policy={policy}
      initialFormat={initialFormat}
      initialDataset={initialDataset}
      onInspectRepo={onInspectRepo}
      onClose={onClose}
    />
  );
}

export interface LazyAuditPdfExportModalProps {
  isOpen: boolean;
  allEntries: ShortlistTableItem[];
  filteredEntries: ShortlistTableItem[];
  isFiltered: boolean;
  policy: EcosystemPolicy;
  onClose: () => void;
}

export function LazyAuditPdfExportModal({
  isOpen,
  allEntries,
  filteredEntries,
  isFiltered,
  policy,
  onClose,
}: LazyAuditPdfExportModalProps) {
  const Raw = loadView(() => import('./AuditPdfExportModal'), 'lazy-audit-pdf-export-modal');
  return (
    <Raw
      isOpen={isOpen}
      allEntries={allEntries}
      filteredEntries={filteredEntries}
      isFiltered={isFiltered}
      policy={policy}
      onClose={onClose}
    />
  );
}
