import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  ListTree,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type { EcosystemPolicy, Repository } from '../types/repo';
import { prefersReducedMotion } from '../utils/chartMotion';
import type { EvaluatedRepository } from '../utils/ecosystem';
import {
  buildDatasetSbomFilename,
  buildRepoPurl,
  computeSbomPreviewDiagnostics,
  extractSbomAvailableLanguages,
  filterSbomComponents,
  resolveSbomDatasetEntries,
  serializeSbomJson,
  summarizeSbomCoverage,
  summarizeSbomRiskBuckets,
  type SbomComponentFilters,
  type SbomDatasetSource,
  type SbomFormat,
  type SbomLicenseRiskFilter,
  type SbomShortlistItem,
} from '../utils/sbom';
import {
  buildSbomCompliancePdfModel,
  buildSbomPdfFilename,
  generateSbomCompliancePdf,
} from '../utils/sbomPdf';

interface SbomExportModalProps {
  isOpen: boolean;
  entries: SbomShortlistItem[];
  allEvaluatedRepos?: EvaluatedRepository[];
  policy: EcosystemPolicy;
  initialFormat?: SbomFormat;
  initialDataset?: SbomDatasetSource;
  onInspectRepo?: (repo: Repository) => void;
  onClose: () => void;
}

type SbomPreviewTab = 'json' | 'manifest' | 'pdf';

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function triggerPdfDownload(filename: string, pdfBytes: Uint8Array): void {
  const safeBuffer = new Uint8Array(pdfBytes.byteLength);
  safeBuffer.set(pdfBytes);
  const blob = new Blob([safeBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function SbomExportModal({
  isOpen,
  entries,
  allEvaluatedRepos = [],
  policy,
  initialFormat = 'cyclonedx',
  initialDataset,
  onInspectRepo,
  onClose,
}: SbomExportModalProps) {
  const defaultDataset: SbomDatasetSource =
    initialDataset ??
    (entries.length > 0
      ? 'shortlist-all'
      : allEvaluatedRepos.length > 0
      ? 'catalog-adoptable'
      : 'shortlist-all');

  const [format, setFormat] = useState<SbomFormat>(initialFormat);
  const [dataset, setDataset] = useState<SbomDatasetSource>(defaultDataset);
  const [licenseRiskFilter, setLicenseRiskFilter] = useState<SbomLicenseRiskFilter>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [prettyPrint, setPrettyPrint] = useState(true);
  const [includeComplianceProperties, setIncludeComplianceProperties] = useState(true);
  const [includeReviewNotes, setIncludeReviewNotes] = useState(true);
  const [includeCopyleftPolicySummary, setIncludeCopyleftPolicySummary] = useState(true);
  const [includeJsonAttestation, setIncludeJsonAttestation] = useState(true);
  const [previewTab, setPreviewTab] = useState<SbomPreviewTab>('json');
  const [jsonFilterQuery, setJsonFilterQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      setIsClosing(false);
      return;
    }
    if (!shouldRender) return;
    if (prefersReducedMotion()) {
      setShouldRender(false);
      setIsClosing(false);
      return;
    }
    setIsClosing(true);
    const timer = window.setTimeout(() => {
      setShouldRender(false);
      setIsClosing(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isOpen, shouldRender]);

  useEffect(() => {
    if (isOpen) {
      setFormat(initialFormat);
      setDataset(
        initialDataset ??
          (entries.length > 0
            ? 'shortlist-all'
            : allEvaluatedRepos.length > 0
            ? 'catalog-adoptable'
            : 'shortlist-all')
      );
      setLicenseRiskFilter('all');
      setLanguageFilter('all');
      setPreviewTab('json');
      setJsonFilterQuery('');
      setCopied(false);
      setDownloadNotice(null);
    }
  }, [isOpen, initialFormat, initialDataset, entries.length, allEvaluatedRepos.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const generatedAt = useMemo(
    () => (shouldRender ? new Date().toISOString() : ''),
    [shouldRender]
  );

  const approvedShortlistCount = useMemo(
    () => entries.filter((item) => item.shortlist.decision === 'approved').length,
    [entries]
  );

  const adoptableCatalogCount = useMemo(
    () => allEvaluatedRepos.filter((item) => item.evaluation.status === 'adopt').length,
    [allEvaluatedRepos]
  );

  const baseEntries = useMemo(
    () =>
      resolveSbomDatasetEntries(
        dataset,
        entries,
        allEvaluatedRepos,
        generatedAt.slice(0, 10) || undefined
      ),
    [dataset, entries, allEvaluatedRepos, generatedAt]
  );

  const riskBucketCounts = useMemo(
    () => summarizeSbomRiskBuckets(baseEntries),
    [baseEntries]
  );

  const availableLanguages = useMemo(
    () => extractSbomAvailableLanguages(baseEntries),
    [baseEntries]
  );

  const appliedFilters: SbomComponentFilters = useMemo(
    () => ({
      licenseRisk: licenseRiskFilter,
      language: languageFilter,
    }),
    [licenseRiskFilter, languageFilter]
  );

  const resolvedEntries = useMemo(
    () => filterSbomComponents(baseEntries, appliedFilters),
    [baseEntries, appliedFilters]
  );

  const hasComponentFilters = licenseRiskFilter !== 'all' || languageFilter !== 'all';

  const generationOptions = useMemo(
    () => ({
      organizationName: policy.organizationName,
      policy,
      scope: 'all' as const,
      datasetSource: dataset,
      appliedFilters,
      generatedAt,
      prettyPrint,
      includeComplianceProperties,
      includeReviewNotes,
    }),
    [
      policy,
      dataset,
      appliedFilters,
      generatedAt,
      prettyPrint,
      includeComplianceProperties,
      includeReviewNotes,
    ]
  );

  const coverage = useMemo(
    () => summarizeSbomCoverage(resolvedEntries, 'all'),
    [resolvedEntries]
  );

  const sbomJson = useMemo(() => {
    if (!shouldRender) return '';
    return serializeSbomJson(format, resolvedEntries, generationOptions);
  }, [shouldRender, format, resolvedEntries, generationOptions]);

  const diagnostics = useMemo(() => {
    if (!shouldRender) {
      return {
        formatLabel: 'OWASP CycloneDX',
        specVersion: '1.5 (JSON)',
        schemaUri: '',
        documentIdentifier: '',
        lineCount: 0,
        byteSize: 0,
        formattedByteSize: '0 B',
      };
    }
    return computeSbomPreviewDiagnostics(format, sbomJson, resolvedEntries, generationOptions);
  }, [shouldRender, format, sbomJson, resolvedEntries, generationOptions]);

  const pdfPreviewModel = useMemo(() => {
    if (!shouldRender) return null;
    return buildSbomCompliancePdfModel(resolvedEntries, sbomJson, {
      format,
      datasetSource: dataset,
      organizationName: policy.organizationName,
      policy,
      generatedAt,
      includeReviewNotes,
      includeCopyleftPolicySummary,
      includeJsonAttestation,
    });
  }, [
    shouldRender,
    resolvedEntries,
    sbomJson,
    format,
    dataset,
    policy,
    generatedAt,
    includeReviewNotes,
    includeCopyleftPolicySummary,
    includeJsonAttestation,
  ]);

  const activeJsonFilename = useMemo(
    () =>
      buildDatasetSbomFilename(
        format,
        dataset,
        generatedAt.slice(0, 10) || undefined,
        appliedFilters
      ),
    [format, dataset, generatedAt, appliedFilters]
  );

  const activePdfFilename = useMemo(
    () =>
      buildSbomPdfFilename(
        format,
        dataset,
        policy.organizationName,
        generatedAt.slice(0, 10) || undefined
      ),
    [format, dataset, policy.organizationName, generatedAt]
  );

  const filteredPreviewText = useMemo(() => {
    const query = jsonFilterQuery.trim().toLowerCase();
    if (!query || !sbomJson) return { text: sbomJson, matchCount: 0, isFiltered: false };
    const lines = sbomJson.split('\n');
    const matchedLines: string[] = [];
    for (let idx = 0; idx < lines.length; idx += 1) {
      if (lines[idx].toLowerCase().includes(query)) {
        matchedLines.push(`${String(idx + 1).padStart(4, ' ')} | ${lines[idx]}`);
      }
    }
    return {
      text:
        matchedLines.length > 0
          ? matchedLines.join('\n')
          : `No JSON lines match "${jsonFilterQuery.trim()}".`,
      matchCount: matchedLines.length,
      isFiltered: true,
    };
  }, [sbomJson, jsonFilterQuery]);

  if (!shouldRender) return null;

  const canExport = coverage.includedCount > 0;
  const hasCatalogDatasets = allEvaluatedRepos.length > 0;

  const handleCopyJson = async () => {
    if (!canExport) return;
    try {
      await navigator.clipboard.writeText(sbomJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadActiveJson = () => {
    if (!canExport) return;
    triggerJsonDownload(activeJsonFilename, sbomJson);
    setDownloadNotice(`Downloaded ${activeJsonFilename} (${diagnostics.formattedByteSize})`);
  };

  const handleDownloadBothJson = () => {
    if (!canExport) return;
    const datePart = generatedAt.slice(0, 10) || undefined;
    const cdxFilename = buildDatasetSbomFilename('cyclonedx', dataset, datePart, appliedFilters);
    const spdxFilename = buildDatasetSbomFilename('spdx', dataset, datePart, appliedFilters);
    const cdxJson = serializeSbomJson('cyclonedx', resolvedEntries, generationOptions);
    const spdxJson = serializeSbomJson('spdx', resolvedEntries, generationOptions);
    triggerJsonDownload(cdxFilename, cdxJson);
    setTimeout(() => triggerJsonDownload(spdxFilename, spdxJson), 120);
    setDownloadNotice(`Downloaded both CycloneDX 1.5 (.cdx.json) and SPDX 2.3 (.spdx.json)`);
  };

  const handleExportCompliancePdf = () => {
    if (!canExport) return;
    const generated = generateSbomCompliancePdf(resolvedEntries, sbomJson, {
      format,
      datasetSource: dataset,
      organizationName: policy.organizationName,
      policy,
      generatedAt,
      includeReviewNotes,
      includeCopyleftPolicySummary,
      includeJsonAttestation,
    });
    triggerPdfDownload(generated.filename, generated.pdfBytes);
    setDownloadNotice(
      `Downloaded ${generated.filename} (${generated.byteSizeLabel} · ${generated.pageCount} ${
        generated.pageCount === 1 ? 'page' : 'pages'
      })`
    );
  };

  const displayedFilename =
    previewTab === 'pdf' ? activePdfFilename : activeJsonFilename;

  return (
    <div
      data-testid="sbom-export-modal-backdrop"
      data-modal-state={isClosing ? 'exiting' : 'open'}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 dark:bg-black/65 ${
        isClosing ? 'modal-backdrop-exit' : 'modal-backdrop-enter'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sbom-export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isClosing) onClose();
      }}
    >
      <div
        data-testid="sbom-export-modal-panel"
        className={`liquid-glass-overlay rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden ${
          isClosing ? 'modal-panel-exit' : 'modal-panel-enter'
        }`}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="sbom-export-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              SBOM Export Preview &amp; Compliance Generator
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Preview and export audit-ready CycloneDX 1.5 JSON, SPDX 2.3 JSON, and PDF compliance dossiers for {policy.organizationName}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SBOM export dialog"
            className="p-2 -mr-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-white/[0.08] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Generation Options & Coverage Summary */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] space-y-3.5 shrink-0">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            {/* Format Segmented Control */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">SBOM Specification</p>
              <div
                role="group"
                aria-label="SBOM specification format"
                className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
              >
                <button
                  type="button"
                  data-testid="sbom-format-cyclonedx"
                  onClick={() => {
                    setFormat('cyclonedx');
                    setDownloadNotice(null);
                  }}
                  aria-pressed={format === 'cyclonedx'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    format === 'cyclonedx'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  CycloneDX 1.5
                </button>
                <button
                  type="button"
                  data-testid="sbom-format-spdx"
                  onClick={() => {
                    setFormat('spdx');
                    setDownloadNotice(null);
                  }}
                  aria-pressed={format === 'spdx'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    format === 'spdx'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  SPDX 2.3
                </button>
              </div>
            </div>

            {/* Dataset Scope Selector */}
            <div className="space-y-1.5 flex-1 min-w-0 lg:max-w-xl">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Inventory Source Scope</p>
              <div
                role="group"
                aria-label="SBOM component scope"
                className="flex flex-wrap items-center gap-1 p-1 liquid-glass-sub rounded-lg w-fit"
              >
                <button
                  type="button"
                  data-testid="sbom-scope-shortlist-all"
                  onClick={() => {
                    setDataset('shortlist-all');
                    setDownloadNotice(null);
                  }}
                  aria-pressed={dataset === 'shortlist-all'}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    dataset === 'shortlist-all'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  All Shortlisted ({entries.length})
                </button>
                <button
                  type="button"
                  data-testid="sbom-scope-shortlist-approved"
                  onClick={() => {
                    setDataset('shortlist-approved');
                    setDownloadNotice(null);
                  }}
                  aria-pressed={dataset === 'shortlist-approved'}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    dataset === 'shortlist-approved'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Approved Only ({approvedShortlistCount})
                </button>
                {hasCatalogDatasets && (
                  <>
                    <button
                      type="button"
                      data-testid="sbom-scope-catalog-adoptable"
                      onClick={() => {
                        setDataset('catalog-adoptable');
                        setDownloadNotice(null);
                      }}
                      aria-pressed={dataset === 'catalog-adoptable'}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        dataset === 'catalog-adoptable'
                          ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Policy Adoptable ({adoptableCatalogCount})
                    </button>
                    <button
                      type="button"
                      data-testid="sbom-scope-catalog-all"
                      onClick={() => {
                        setDataset('catalog-all');
                        setDownloadNotice(null);
                      }}
                      aria-pressed={dataset === 'catalog-all'}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        dataset === 'catalog-all'
                          ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Full Catalog ({allEvaluatedRepos.length})
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Pre-Generation Component Filters (License Risk Level + Programming Language) */}
          <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label
                htmlFor="sbom-filter-license-risk"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                License Risk Level Filter
              </label>
              <select
                id="sbom-filter-license-risk"
                data-testid="sbom-filter-license-risk"
                value={licenseRiskFilter}
                onChange={(e) => {
                  setLicenseRiskFilter(e.target.value as SbomLicenseRiskFilter);
                  setDownloadNotice(null);
                }}
                className="w-full h-8 px-2.5 text-xs liquid-glass-sub rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="all">All Risk Levels ({riskBucketCounts.all})</option>
                <option value="low-permissive">
                  Low Risk · Permissive ({riskBucketCounts.lowPermissive})
                </option>
                <option value="moderate-weak-copyleft">
                  Moderate Risk · Weak Copyleft ({riskBucketCounts.moderateWeakCopyleft})
                </option>
                <option value="high-copyleft-restricted">
                  High Risk · Copyleft &amp; Restricted ({riskBucketCounts.highCopyleftRestricted})
                </option>
                <option value="strong-copyleft">
                  Strong Copyleft Only ({riskBucketCounts.strongCopyleft})
                </option>
                <option value="source-available">
                  Source-Available Only ({riskBucketCounts.sourceAvailable})
                </option>
                <option value="unverified">
                  Unverified SPDX ({riskBucketCounts.unverified})
                </option>
              </select>
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="sbom-filter-language"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Programming Language Filter
              </label>
              <select
                id="sbom-filter-language"
                data-testid="sbom-filter-language"
                value={languageFilter}
                onChange={(e) => {
                  setLanguageFilter(e.target.value);
                  setDownloadNotice(null);
                }}
                className="w-full h-8 px-2.5 text-xs liquid-glass-sub rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="all">All Languages ({baseEntries.length})</option>
                {availableLanguages.map((entry) => (
                  <option key={entry.language} value={entry.language}>
                    {entry.language} ({entry.count})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-2 h-8">
              <span
                data-testid="sbom-filter-match-count"
                className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                {resolvedEntries.length} / {baseEntries.length} matched
              </span>
              {hasComponentFilters && (
                <button
                  type="button"
                  data-testid="sbom-reset-filters-btn"
                  onClick={() => {
                    setLicenseRiskFilter('all');
                    setLanguageFilter('all');
                    setDownloadNotice(null);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Serialization & PDF Audit Options */}
          <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              {previewTab !== 'pdf' ? (
                <>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={prettyPrint}
                      onChange={(e) => setPrettyPrint(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                    />
                    Pretty-print JSON (2 spaces)
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeComplianceProperties}
                      onChange={(e) => setIncludeComplianceProperties(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                    />
                    Include policy compliance metadata
                  </label>
                </>
              ) : (
                <>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeCopyleftPolicySummary}
                      onChange={(e) => setIncludeCopyleftPolicySummary(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                    />
                    Include copyleft &amp; commercial policy summary
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeJsonAttestation}
                      onChange={(e) => setIncludeJsonAttestation(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                    />
                    Include JSON artifact checksum attestation
                  </label>
                </>
              )}

              <label className="inline-flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeReviewNotes}
                  onChange={(e) => setIncludeReviewNotes(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                />
                Include review notes
              </label>
            </div>

            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {diagnostics.formatLabel} · {diagnostics.specVersion}
            </span>
          </div>

          {/* Audit Coverage Summary Line */}
          <div
            data-testid="sbom-coverage-summary"
            className="pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400"
          >
            <span>
              Components:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {coverage.includedCount}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span>
              Unique Licenses:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {coverage.uniqueLicenses.length}
              </strong>{' '}
              {coverage.uniqueLicenses.length > 0 && (
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  ({coverage.uniqueLicenses.slice(0, 5).join(', ')}
                  {coverage.uniqueLicenses.length > 5
                    ? `, +${coverage.uniqueLicenses.length - 5}`
                    : ''}
                  )
                </span>
              )}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span>
              Permissive:{' '}
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {coverage.permissiveCount}
              </strong>
            </span>
            {coverage.nonPermissiveCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="text-amber-700 dark:text-amber-400 font-medium">
                  Copyleft / Review:{' '}
                  <strong className="font-mono tabular-nums">
                    {coverage.nonPermissiveCount}
                  </strong>
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {diagnostics.lineCount} {diagnostics.lineCount === 1 ? 'line' : 'lines'} ·{' '}
              {diagnostics.formattedByteSize}
            </span>
          </div>
        </div>

        {/* Preview Toolbar + Body (Live JSON vs Manifest vs Compliance PDF) */}
        <div className="flex-1 min-h-0 flex flex-col bg-slate-50/40 dark:bg-black/20">
          <div className="px-6 py-2.5 border-b border-slate-200/70 dark:border-white/[0.08] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-white/45 dark:bg-white/[0.025] shrink-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div
                role="tablist"
                aria-label="SBOM preview mode"
                className="inline-flex items-center p-0.5 liquid-glass-sub rounded-lg shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="sbom-tab-json"
                  aria-selected={previewTab === 'json'}
                  onClick={() => setPreviewTab('json')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    previewTab === 'json'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Live JSON
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="sbom-tab-manifest"
                  aria-selected={previewTab === 'manifest'}
                  onClick={() => setPreviewTab('manifest')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    previewTab === 'manifest'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
                  Components ({coverage.includedCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="sbom-tab-pdf"
                  aria-selected={previewTab === 'pdf'}
                  onClick={() => setPreviewTab('pdf')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    previewTab === 'pdf'
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  Compliance PDF
                </button>
              </div>

              <span
                title={displayedFilename}
                className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate hidden lg:inline min-w-0"
              >
                {displayedFilename}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {previewTab === 'json' && canExport && (
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filter lines in SBOM JSON preview"
                    value={jsonFilterQuery}
                    onChange={(e) => setJsonFilterQuery(e.target.value)}
                    placeholder="Filter JSON lines..."
                    className="h-7 w-36 sm:w-44 pl-7 pr-2 text-xs liquid-glass-sub rounded-md text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCopyJson()}
                disabled={!canExport}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Copied JSON
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
          </div>

          {!canExport ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2.5">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {hasComponentFilters && baseEntries.length > 0
                  ? 'No components match the active license risk or language filters'
                  : 'No repositories in selected SBOM scope'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                {hasComponentFilters && baseEntries.length > 0
                  ? 'Reset or broaden the License Risk Level or Language filters above to generate CycloneDX and SPDX JSON exports.'
                  : 'Approve at least one shortlisted repository, or switch Inventory Source Scope to All Shortlisted or Policy Adoptable to preview and export an SBOM.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {hasComponentFilters && baseEntries.length > 0 && (
                  <button
                    type="button"
                    data-testid="sbom-empty-reset-filters-btn"
                    onClick={() => {
                      setLicenseRiskFilter('all');
                      setLanguageFilter('all');
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Reset risk &amp; language filters
                  </button>
                )}
                {hasCatalogDatasets && !hasComponentFilters && (
                  <button
                    type="button"
                    onClick={() => setDataset('catalog-adoptable')}
                    className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Preview Policy Adoptable Catalog ({adoptableCatalogCount})
                  </button>
                )}
              </div>
            </div>
          ) : previewTab === 'json' ? (
            <pre
              data-testid="sbom-json-preview"
              className="flex-1 overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-black/25"
            >
              {filteredPreviewText.text}
            </pre>
          ) : previewTab === 'manifest' ? (
            <div className="flex-1 overflow-auto bg-white/30 dark:bg-white/[0.015]">
              <table
                data-testid="sbom-manifest-preview-table"
                className="w-full text-left border-collapse"
              >
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-100/80 dark:bg-[#0b101b]/90 backdrop-blur-sm text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap sticky top-0">
                    <th scope="col" className="py-2.5 pl-6 pr-4">
                      Component
                    </th>
                    <th scope="col" className="py-2.5 px-4">
                      Package URL (PURL)
                    </th>
                    <th scope="col" className="py-2.5 px-4">
                      Declared SPDX
                    </th>
                    <th scope="col" className="py-2.5 px-4">
                      License Class
                    </th>
                    <th scope="col" className="py-2.5 pl-4 pr-6 text-right">
                      Audit Verdict
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.08] text-xs">
                  {resolvedEntries.map(({ shortlist, evaluated }) => {
                    const { repo, evaluation } = evaluated;
                    const purl = buildRepoPurl(repo);
                    return (
                      <tr key={repo.id} className="hover:bg-white/45 dark:hover:bg-white/[0.04]">
                        <td className="py-2.5 pl-6 pr-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {onInspectRepo ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectRepo(repo);
                              }}
                              className="hover:text-blue-700 dark:hover:text-blue-400 text-left focus-visible:outline-none focus-visible:underline"
                            >
                              {repo.fullName}
                            </button>
                          ) : (
                            repo.fullName
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {purl}
                        </td>
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {repo.licenseSpdx}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {LICENSE_CATEGORY_LABELS[evaluation.licenseCategory]}
                        </td>
                        <td className="py-2.5 pl-4 pr-6 text-right whitespace-nowrap capitalize">
                          <span
                            className={
                              evaluation.status === 'adopt'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : evaluation.status === 'review'
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : 'text-red-700 dark:text-red-400 font-medium'
                            }
                          >
                            {evaluation.status} · {shortlist.decision}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Compliance PDF Audit Dossier Preview (jsPDF) */
            <div
              data-testid="sbom-pdf-audit-preview"
              className="flex-1 overflow-auto p-5 space-y-4 bg-slate-50/40 dark:bg-black/20"
            >
              {pdfPreviewModel && (
                <div className="liquid-glass-sub rounded-xl overflow-hidden">
                  <div className="px-5 py-4 bg-slate-900/95 dark:bg-black/60 text-white border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-semibold">
                        {pdfPreviewModel.title}
                      </p>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {pdfPreviewModel.organizationName} · {pdfPreviewModel.datasetLabel} ·{' '}
                        {pdfPreviewModel.formatLabel} {pdfPreviewModel.specVersion}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-300 whitespace-nowrap">
                      US Letter · Checksum {pdfPreviewModel.jsonFingerprint.slice(0, 12)}
                    </span>
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Audited Components</span>
                        <p className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                          {pdfPreviewModel.posture.totalComponents}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Permissive : Copyleft</span>
                        <p className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {pdfPreviewModel.posture.permissiveRatioLabel}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Policy Verdicts</span>
                        <p className="font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-blue-400 mt-0.5 whitespace-nowrap">
                          {pdfPreviewModel.posture.adoptCount} adopt ·{' '}
                          {pdfPreviewModel.posture.reviewCount} rev ·{' '}
                          {pdfPreviewModel.posture.restrictedCount} blk
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Copyleft &amp; Source-Avail</span>
                        <p className="font-mono text-base font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                          {pdfPreviewModel.posture.weakCopyleftCount +
                            pdfPreviewModel.posture.strongCopyleftCount +
                            pdfPreviewModel.posture.sourceAvailableCount}
                        </p>
                      </div>
                    </div>

                    {includeJsonAttestation && (
                      <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1 pb-3 border-b border-slate-100 dark:border-slate-800 font-mono">
                        <div className="truncate">
                          Artifact ID: {pdfPreviewModel.documentIdentifier}
                        </div>
                        <div>
                          JSON Fingerprint: {pdfPreviewModel.jsonFingerprint} (
                          {pdfPreviewModel.jsonByteSizeLabel})
                        </div>
                      </div>
                    )}

                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pdfPreviewModel.components.map((comp) => (
                        <div
                          key={comp.repoId}
                          className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {comp.index}. {comp.fullName}{' '}
                              <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                                ({comp.purl})
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-400">
                              {comp.copyleftCondition} · {comp.commercialImpact}
                            </p>
                            {comp.reviewNotes && (
                              <p className="text-slate-500 dark:text-slate-400 italic">Notes: {comp.reviewNotes}</p>
                            )}
                          </div>

                          <div className="shrink-0 font-mono whitespace-nowrap sm:text-right">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{comp.spdxId}</span>
                            <span className="text-slate-300 dark:text-slate-700 mx-1.5">·</span>
                            <span
                              className={
                                comp.policyVerdict === 'adopt'
                                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold uppercase'
                                  : comp.policyVerdict === 'review'
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold uppercase'
                                  : 'text-red-700 dark:text-red-400 font-semibold uppercase'
                              }
                            >
                              {comp.policyVerdict}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-100/55 dark:bg-white/[0.025] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 dark:text-slate-400 min-h-[1rem] truncate">
            {downloadNotice ? (
              <span
                role="status"
                data-testid="sbom-download-status"
                className="text-emerald-700 dark:text-emerald-400 font-medium"
              >
                {downloadNotice}
              </span>
            ) : (
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                ID: {diagnostics.documentIdentifier}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="sbom-export-pdf-btn"
              onClick={handleExportCompliancePdf}
              disabled={!canExport}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                previewTab === 'pdf'
                  ? 'text-white liquid-glass-primary'
                  : 'text-slate-800 dark:text-slate-200 liquid-glass-btn'
              }`}
            >
              <FileText
                className={`w-3.5 h-3.5 ${previewTab === 'pdf' ? 'text-white' : 'text-blue-600 dark:text-blue-400'}`}
                aria-hidden="true"
              />
              Export Audit PDF
            </button>

            <button
              type="button"
              onClick={handleDownloadBothJson}
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              Both JSONs
            </button>

            <button
              type="button"
              data-testid="sbom-download-active-btn"
              onClick={handleDownloadActiveJson}
              disabled={!canExport}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                previewTab === 'pdf'
                  ? 'text-slate-800 dark:text-slate-200 liquid-glass-btn'
                  : 'text-white liquid-glass-primary'
              }`}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              {format === 'cyclonedx' ? 'Download CycloneDX JSON' : 'Download SPDX JSON'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
