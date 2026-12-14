import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { EcosystemPolicy } from '../types/repo';
import {
  buildAuditPdfFilename,
  buildShortlistAuditData,
  generateAuditReportPdfBytes,
  type AuditPdfScope,
} from '../utils/pdfAuditReport';
import type { ShortlistTableItem } from '../utils/shortlistFilter';

interface AuditPdfExportModalProps {
  isOpen: boolean;
  allEntries: ShortlistTableItem[];
  filteredEntries: ShortlistTableItem[];
  isFiltered: boolean;
  policy: EcosystemPolicy;
  onClose: () => void;
}

function triggerPdfDownload(filename: string, bytes: Uint8Array): void {
  const safeBuffer = new Uint8Array(bytes.byteLength);
  safeBuffer.set(bytes);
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

export function AuditPdfExportModal({
  isOpen,
  allEntries,
  filteredEntries,
  isFiltered,
  policy,
  onClose,
}: AuditPdfExportModalProps) {
  const [scope, setScope] = useState<AuditPdfScope>(isFiltered ? 'filtered' : 'all');
  const [includePolicyRules, setIncludePolicyRules] = useState(true);
  const [includeGovernanceRisk, setIncludeGovernanceRisk] = useState(true);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setScope(isFiltered ? 'filtered' : 'all');
      setDownloadNotice(null);
    }
  }, [isOpen, isFiltered]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const generatedAt = useMemo(
    () => (isOpen ? new Date().toISOString() : ''),
    [isOpen]
  );

  const approvedCount = useMemo(
    () => allEntries.filter((e) => e.shortlist.decision === 'approved').length,
    [allEntries]
  );

  const auditData = useMemo(() => {
    if (!isOpen) return null;
    return buildShortlistAuditData(allEntries, filteredEntries, policy, {
      scope,
      includePolicyRules,
      includeGovernanceRisk,
      generatedAt,
    });
  }, [isOpen, allEntries, filteredEntries, policy, scope, includePolicyRules, includeGovernanceRisk, generatedAt]);

  const filename = useMemo(
    () => buildAuditPdfFilename(policy.organizationName, scope, generatedAt.slice(0, 10) || undefined),
    [policy.organizationName, scope, generatedAt]
  );

  if (!isOpen || !auditData) return null;

  const canExport = auditData.totalRepos > 0;

  const handleDownloadPdf = () => {
    if (!canExport) return;
    const pdfBytes = generateAuditReportPdfBytes(auditData, {
      includePolicyRules,
      includeGovernanceRisk,
    });
    triggerPdfDownload(filename, pdfBytes);
    const sizeKb = Math.max(1, Math.round(pdfBytes.byteLength / 1024));
    setDownloadNotice(
      `Downloaded ${filename} (${sizeKb} KB · ${auditData.totalRepos} ${
        auditData.totalRepos === 1 ? 'repository' : 'repositories'
      }).`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 dark:bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-pdf-modal-title"
      data-testid="audit-pdf-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-overlay rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="audit-pdf-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              Export Shortlist PDF Audit Report
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Generate a downloadable PDF compliance dossier with license verdicts, risk scores, governance findings, and architectural review notes for {policy.organizationName}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PDF audit export dialog"
            className="p-2 -mr-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 liquid-glass-sub rounded-lg p-4">
            <div className="lg:col-span-6 space-y-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Report Scope</span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: `All Shortlisted (${allEntries.length})` },
                    { id: 'filtered', label: `Filtered View (${filteredEntries.length})` },
                    { id: 'approved-only', label: `Approved Only (${approvedCount})` },
                  ] as Array<{ id: AuditPdfScope; label: string }>
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setScope(item.id);
                        setDownloadNotice(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        active
                          ? 'liquid-glass-primary text-white'
                          : 'liquid-glass-btn text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 space-y-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Audit Sections Included</span>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePolicyRules}
                    onChange={(e) => {
                      setIncludePolicyRules(e.target.checked);
                      setDownloadNotice(null);
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                  />
                  Include active ecosystem policy baseline
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeGovernanceRisk}
                    onChange={(e) => {
                      setIncludeGovernanceRisk(e.target.checked);
                      setDownloadNotice(null);
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
                  />
                  Include maintainer dependency risk, bus factor &amp; BDFL governance
                </label>
              </div>
            </div>
          </div>

          {/* Executive KPI Preview */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="liquid-glass-sub rounded-lg p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Audited Repos
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {auditData.totalRepos}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {auditData.counts.approved} approved · {auditData.counts.evaluating} evaluating
              </p>
            </div>
            <div className="liquid-glass-sub rounded-lg p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Health Score
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {auditData.ecosystemHealthScore}/100 ({auditData.ecosystemGrade})
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {auditData.counts.adopt} adopt · {auditData.counts.review} review
              </p>
            </div>
            <div className="liquid-glass-sub rounded-lg p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                License Posture
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                {auditData.permissiveToCopyleftRatio}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{auditData.licenseRiskLabel}</p>
            </div>
            <div className="liquid-glass-sub rounded-lg p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Risk Watch
              </p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  auditData.counts.restricted > 0 || auditData.counts.highMaintainerRisk > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {auditData.counts.restricted} blocked
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {auditData.counts.highMaintainerRisk} high bus-factor risk
              </p>
            </div>
          </div>

          {downloadNotice && (
            <div
              role="status"
              data-testid="audit-pdf-download-status"
              className="px-4 py-2.5 text-xs bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{downloadNotice}</span>
            </div>
          )}

          {/* Document Preview */}
          <div className="liquid-glass-sub rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-900/95 dark:bg-black/60 text-white border-b border-white/[0.08] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-wide uppercase truncate">
                  Audit Dossier Preview · {auditData.scopeLabel}
                </p>
                <p className="font-mono text-[11px] text-slate-300 truncate">{filename}</p>
              </div>
              <span className="font-mono text-[11px] text-slate-300 shrink-0">
                PDF 1.4 · US Letter
              </span>
            </div>

            {auditData.rows.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No shortlisted repositories match this scope. Switch to All Shortlisted or approve a repository first.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] max-h-[340px] overflow-y-auto">
                {auditData.rows.map((row, idx) => {
                  const StatusIcon =
                    row.complianceStatus === 'adopt'
                      ? CheckCircle2
                      : row.complianceStatus === 'review'
                      ? AlertTriangle
                      : ShieldAlert;
                  const statusColor =
                    row.complianceStatus === 'adopt'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : row.complianceStatus === 'review'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400';
                  const riskColor =
                    row.maintainerRiskScore >= 65
                      ? 'text-red-700 dark:text-red-400'
                      : row.maintainerRiskScore >= 38
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400';

                  return (
                    <div key={row.repoId} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {row.fullName}
                          </span>
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                            {row.platformLabel} · {row.language} ·{' '}
                            <span className="font-mono text-slate-700 dark:text-slate-300">{row.licenseSpdx}</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs shrink-0">
                          <span className={`inline-flex items-center gap-1 font-semibold uppercase ${statusColor}`}>
                            <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {row.complianceStatus}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
                          <span className="font-medium capitalize text-slate-700 dark:text-slate-300">
                            Decision: {row.teamDecision}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        <span>Health: {row.healthScore}/100</span>
                        <span>
                          Policy Checks: {row.passedChecks}/{row.totalChecks}
                        </span>
                        <span>Stars: {row.starsLabel}</span>
                        <span>Velocity: {row.weeklyCommits} c/wk</span>
                        {includeGovernanceRisk && (
                          <span className={`font-semibold ${riskColor}`}>
                            Maintainer Risk: {row.maintainerRiskScore}/100 ({row.maintainerRiskLabel}) · Bus Factor {row.busFactor}
                            {row.bdflName ? ` · BDFL: ${row.bdflName}` : ''}
                          </span>
                        )}
                      </div>

                      {row.failedOrWarnChecks.length > 0 && (
                        <ul className="text-xs text-amber-800 dark:text-amber-300 space-y-0.5 pl-3 border-l-2 border-amber-300 dark:border-amber-700">
                          {row.failedOrWarnChecks.map((check) => (
                            <li key={check}>{check}</li>
                          ))}
                        </ul>
                      )}

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-medium text-slate-900 dark:text-slate-100">Architectural &amp; Review Notes: </span>
                        {row.notes || 'No architectural or legal review notes recorded yet.'}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-100/55 dark:bg-white/[0.025] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generated locally in your browser with zero external upload.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!canExport}
              data-testid="download-audit-pdf-btn"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white liquid-glass-primary disabled:opacity-50 rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download PDF Audit Report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
