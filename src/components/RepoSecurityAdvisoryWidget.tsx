import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { Repository } from '../types/repo';
import { getRepoPlatform } from '../utils/platforms';
import {
  buildAdvisoryScanFallback,
  computeAdvisoryScanSummary,
  type AdvisoryScanResponse,
  type AdvisorySeverity,
} from '../utils/securityAdvisories';
import { apiFetch } from '../utils/apiBridge';

interface RepoSecurityAdvisoryWidgetProps {
  repo: Repository;
  sessionGitHubToken?: string;
}

const SEVERITY_ORDER: AdvisorySeverity[] = ['critical', 'high', 'moderate', 'low'];

const SEVERITY_STYLES: Record<
  AdvisorySeverity,
  { label: string; textClass: string; activeBtnClass: string }
> = {
  critical: {
    label: 'Critical',
    textClass: 'text-red-700 dark:text-red-400',
    activeBtnClass: 'bg-red-50 dark:bg-red-950/60 border-red-300 dark:border-red-800 text-red-800 dark:text-red-300',
  },
  high: {
    label: 'High',
    textClass: 'text-orange-700 dark:text-orange-400',
    activeBtnClass: 'bg-orange-50 dark:bg-orange-950/60 border-orange-300 dark:border-orange-800 text-orange-800 dark:text-orange-300',
  },
  moderate: {
    label: 'Moderate',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBtnClass: 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300',
  },
  low: {
    label: 'Low',
    textClass: 'text-slate-600 dark:text-slate-400',
    activeBtnClass: 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200',
  },
};

export function RepoSecurityAdvisoryWidget({
  repo,
  sessionGitHubToken,
}: RepoSecurityAdvisoryWidgetProps) {
  const [scanData, setScanData] = useState<AdvisoryScanResponse | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<AdvisorySeverity | 'all'>('all');
  const [showAll, setShowAll] = useState(false);

  const runScan = useCallback(
    async (signal?: AbortSignal) => {
      setIsScanning(true);
      try {
        const params = new URLSearchParams({
          repo: repo.fullName,
          platform: getRepoPlatform(repo),
          language: repo.language,
        });
        const res = await apiFetch(`/api/security/advisories?${params.toString()}`, {
          sessionGitHubToken,
          signal,
        });
        if (!res.ok) {
          throw new Error(`Advisory scan failed (${res.status})`);
        }
        const payload = (await res.json()) as AdvisoryScanResponse;
        if (!signal?.aborted) {
          setScanData(payload);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!signal?.aborted) {
          setScanData(buildAdvisoryScanFallback(repo));
        }
      } finally {
        if (!signal?.aborted) {
          setIsScanning(false);
        }
      }
    },
    [repo, sessionGitHubToken]
  );

  useEffect(() => {
    setSeverityFilter('all');
    setShowAll(false);
    const controller = new AbortController();
    void runScan(controller.signal);
    return () => controller.abort();
  }, [runScan]);

  const advisories = scanData?.advisories ?? [];
  const summary = useMemo(
    () => computeAdvisoryScanSummary(advisories, repo.hasSecurityPolicy),
    [advisories, repo.hasSecurityPolicy]
  );

  const filteredAdvisories = useMemo(() => {
    if (severityFilter === 'all') return advisories;
    return advisories.filter((adv) => adv.severity === severityFilter);
  }, [advisories, severityFilter]);

  const displayedAdvisories = showAll ? filteredAdvisories : filteredAdvisories.slice(0, 4);

  const tierStyle =
    summary.riskTier === 'clean'
      ? { color: 'text-emerald-700 dark:text-emerald-400', Icon: ShieldCheck }
      : summary.riskTier === 'low'
      ? { color: 'text-blue-700 dark:text-blue-400', Icon: ShieldCheck }
      : summary.riskTier === 'elevated'
      ? { color: 'text-amber-700 dark:text-amber-400', Icon: AlertTriangle }
      : { color: 'text-red-700 dark:text-red-400', Icon: ShieldAlert };

  const TierIcon = tierStyle.Icon;

  const formattedScanTime = scanData?.scannedAt
    ? new Date(scanData.scannedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section
      aria-label="Vulnerability and CVE advisory scan summary"
      data-testid="security-advisory-widget"
      className="space-y-3.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Vulnerability &amp; CVE Advisory Scan
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isScanning && !scanData
              ? 'Scanning live GitHub Advisory DB & OSV.dev feeds...'
              : `${scanData?.sourceLabel ?? 'Live Advisory Scan'}${
                  formattedScanTime ? ` · Scanned ${formattedScanTime}` : ''
                }`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runScan()}
          disabled={isScanning}
          data-testid="security-advisory-rescan-btn"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isScanning ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {isScanning ? 'Scanning...' : 'Rescan'}
        </button>
      </div>

      {/* Loading Skeleton */}
      {isScanning && !scanData ? (
        <div
          data-testid="security-advisory-loading"
          className="liquid-glass-sub rounded-lg p-4 space-y-3 animate-pulse"
        >
          <div className="h-4 w-44 bg-slate-200/80 dark:bg-white/10 rounded" />
          <div className="grid grid-cols-4 gap-2">
            <div className="h-12 bg-slate-200/60 dark:bg-white/[0.06] rounded-md" />
            <div className="h-12 bg-slate-200/60 dark:bg-white/[0.06] rounded-md" />
            <div className="h-12 bg-slate-200/60 dark:bg-white/[0.06] rounded-md" />
            <div className="h-12 bg-slate-200/60 dark:bg-white/[0.06] rounded-md" />
          </div>
          <div className="h-14 bg-slate-200/60 dark:bg-white/[0.06] rounded-md" />
        </div>
      ) : (
        <div className="liquid-glass-sub rounded-lg overflow-hidden">
          {/* Posture & Status Strip */}
          <div className="px-4 py-3 bg-slate-100/55 dark:bg-white/[0.03] border-b border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${tierStyle.color}`}>
              <TierIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span data-testid="security-advisory-risk-label">{summary.riskLabel}</span>
            </span>

            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              <span>
                Posture:{' '}
                <strong className="text-slate-900 dark:text-slate-100">{summary.postureScore}/100</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className={repo.hasSecurityPolicy ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {repo.hasSecurityPolicy ? 'SECURITY.md present' : 'No SECURITY.md'}
              </span>
            </div>
          </div>

          {/* Severity Breakdown Counters (Interactive Filter Row) */}
          <div
            role="group"
            aria-label="Filter advisories by severity"
            className="grid grid-cols-4 divide-x divide-slate-200/70 dark:divide-white/[0.08] border-b border-slate-200/70 dark:border-white/[0.08]"
          >
            {SEVERITY_ORDER.map((sev) => {
              const count = summary.counts[sev];
              const meta = SEVERITY_STYLES[sev];
              const isSelected = severityFilter === sev;
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter((prev) => (prev === sev ? 'all' : sev))}
                  aria-pressed={isSelected}
                  data-testid={`advisory-severity-btn-${sev}`}
                  className={`px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                    isSelected
                      ? 'bg-blue-500/12 dark:bg-blue-500/15'
                      : 'hover:bg-white/45 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{meta.label}</p>
                  <p
                    className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
                      count > 0 ? meta.textClass : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {count}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Recommendation / Warning Banner */}
          <div className="px-4 py-2.5 border-b border-slate-200/70 dark:border-white/[0.08] text-xs text-slate-600 dark:text-slate-400 leading-relaxed space-y-1">
            <p>{summary.recommendation}</p>
            {scanData?.warning && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">{scanData.warning}</p>
            )}
          </div>

          {/* Advisories List */}
          {advisories.length === 0 ? (
            <div
              data-testid="security-advisory-clean-state"
              className="px-4 py-4 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/30"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Zero published CVEs or GHSA advisories found for{' '}
                <strong className="font-mono">{repo.fullName}</strong> across queried security feeds.
              </span>
            </div>
          ) : filteredAdvisories.length === 0 ? (
            <div className="px-4 py-4 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>No {severityFilter} severity advisories recorded.</span>
              <button
                type="button"
                onClick={() => setSeverityFilter('all')}
                className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Show all ({advisories.length})
              </button>
            </div>
          ) : (
            <div>
              <ul
                data-testid="security-advisory-list"
                className="divide-y divide-slate-200/70 dark:divide-white/[0.08]"
              >
                {displayedAdvisories.map((adv) => {
                  const sevMeta = SEVERITY_STYLES[adv.severity];
                  return (
                    <li
                      key={`${adv.id}-${adv.cveId ?? ''}`}
                      className="px-4 py-3 space-y-1.5 hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-xs">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {adv.cveId ?? adv.id}
                          </span>
                          {adv.cveId && adv.id !== adv.cveId && (
                            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                              {adv.id}
                            </span>
                          )}
                          <span className={`font-semibold uppercase text-[11px] ${sevMeta.textClass}`}>
                            {sevMeta.label}
                          </span>
                          {adv.cvssScore !== null && (
                            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                              CVSS {adv.cvssScore.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <a
                          href={adv.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open advisory ${adv.cveId ?? adv.id}`}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
                        >
                          Details
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-snug">{adv.summary}</p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>Published {adv.publishedAt}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            adv.patchedVersion
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-red-700 dark:text-red-400 font-medium'
                          }
                        >
                          {adv.patchedVersion
                            ? `Patched >= ${adv.patchedVersion}`
                            : 'Check upstream fix'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{adv.source}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {filteredAdvisories.length > 4 && (
                <div className="px-4 py-2 bg-slate-100/55 dark:bg-white/[0.025] border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Showing {displayedAdvisories.length} of {filteredAdvisories.length} advisories
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAll((prev) => !prev)}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    {showAll ? 'Show fewer' : `Show all ${filteredAdvisories.length}`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
