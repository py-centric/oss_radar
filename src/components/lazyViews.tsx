import { Suspense, lazy, type ComponentType } from 'react';
import type { Repository, ShortlistEntry, EcosystemPolicy } from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import type { ShortlistTableItem } from '../utils/shortlistFilter';
import type { SbomDatasetSource, SbomFormat, SbomShortlistItem } from '../utils/sbom';

/**
 * Lazily loads a heavy subview once at module scope, supporting both named
 * and default component exports.
 */
function createLazyView<P extends object>(
  importFn: () => Promise<Record<string, unknown>>,
  exportName: string,
  testId: string
): ComponentType<P> {
  const LazyComp = lazy(async () => {
    const mod = await importFn();
    const Comp = (mod[exportName] ?? mod.default) as ComponentType<P> | undefined;
    if (!Comp) {
      throw new Error(`Lazy view export "${exportName}" not found`);
    }
    return { default: Comp };
  });

  return function LazyViewWrapper(props: P) {
    return (
      <Suspense fallback={<div data-testid={testId} role="status" />}>
        <LazyComp {...props} />
      </Suspense>
    );
  };
}

export interface LazyAnalyticsViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlistEntries: ShortlistTableItem[];
  onInspectRepo: (repo: Repository) => void;
  onBrowseRadar?: () => void;
}

export const LazyAnalyticsView = createLazyView<LazyAnalyticsViewProps>(
  () => import('./AnalyticsView'),
  'AnalyticsView',
  'lazy-analytics-view'
);

export interface LazyEcosystemMapViewProps {
  evaluatedRepos: EvaluatedRepository[];
  focusedRepo: Repository | null;
  onInspectRepo: (repo: Repository) => void;
  onClearFocusedRepo: () => void;
}

export const LazyEcosystemMapView = createLazyView<LazyEcosystemMapViewProps>(
  () => import('./EcosystemMapView'),
  'EcosystemMapView',
  'lazy-ecosystem-map-view'
);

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

export const LazyLicenseMatrixView = createLazyView<LazyLicenseMatrixViewProps>(
  () => import('./LicenseMatrixView'),
  'LicenseMatrixView',
  'lazy-license-matrix-view'
);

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

export const LazyEnterpriseCopyleftMatrixView = createLazyView<LazyEnterpriseCopyleftMatrixViewProps>(
  () => import('./EnterpriseCopyleftMatrixView'),
  'EnterpriseCopyleftMatrixView',
  'lazy-enterprise-copyleft-matrix-view'
);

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

export const LazySbomExportModal = createLazyView<LazySbomExportModalProps>(
  () => import('./SbomExportModal'),
  'SbomExportModal',
  'lazy-sbom-export-modal'
);

export interface LazyAuditPdfExportModalProps {
  isOpen: boolean;
  allEntries: ShortlistTableItem[];
  filteredEntries: ShortlistTableItem[];
  isFiltered: boolean;
  policy: EcosystemPolicy;
  onClose: () => void;
}

export const LazyAuditPdfExportModal = createLazyView<LazyAuditPdfExportModalProps>(
  () => import('./AuditPdfExportModal'),
  'AuditPdfExportModal',
  'lazy-audit-pdf-export-modal'
);
