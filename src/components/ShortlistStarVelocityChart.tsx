import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GitPlatform, Repository } from '../types/repo';
import {
  computeShortlistStarVelocityCurves,
  type StarVelocityChartMetric,
} from '../utils/analytics';
import { formatCompactNumber } from '../utils/ecosystem';
import { PLATFORM_META } from '../utils/platforms';
import type { ShortlistTableItem } from '../utils/shortlistFilter';
import {
  ANALYTICS_CHART_MOTION,
  getStaggeredBegin,
  prefersReducedMotion,
} from '../utils/chartMotion';
import { ShortlistVelocityTooltip } from './AnalyticsTooltips';

interface ShortlistStarVelocityChartProps {
  shortlistEntries: ShortlistTableItem[];
  activePlatform: GitPlatform | 'all';
  onResetPlatform?: () => void;
  onInspectRepo: (repo: Repository) => void;
  onBrowseRadar?: () => void;
}

const METRIC_OPTIONS: Array<{
  id: StarVelocityChartMetric;
  label: string;
  description: string;
}> = [
  {
    id: 'monthly-velocity',
    label: 'Monthly Velocity',
    description: 'New stars gained per month over the last 12 months',
  },
  {
    id: 'growth-index',
    label: 'Indexed Velocity (M1=100)',
    description: 'Relative star acceleration normalized to 100 in month 1',
  },
  {
    id: 'cumulative-stars',
    label: 'Cumulative Stars',
    description: 'Total cumulative star history over the last 12 months',
  },
];

export function ShortlistStarVelocityChart({
  shortlistEntries,
  activePlatform,
  onResetPlatform,
  onInspectRepo,
  onBrowseRadar,
}: ShortlistStarVelocityChartProps) {
  const [metric, setMetric] = useState<StarVelocityChartMetric>('monthly-velocity');
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({});

  const comparison = useMemo(
    () => computeShortlistStarVelocityCurves(shortlistEntries, metric),
    [shortlistEntries, metric]
  );

  const visibleSeries = useMemo(
    () => comparison.series.filter((s) => !hiddenIds[s.id]),
    [comparison.series, hiddenIds]
  );

  const activeMetricMeta =
    METRIC_OPTIONS.find((m) => m.id === metric) ?? METRIC_OPTIONS[0];

  const toggleSeries = (repoId: string) => {
    setHiddenIds((prev) => {
      const next = { ...prev, [repoId]: !prev[repoId] };
      const stillVisible = comparison.series.filter((s) => !next[s.id]);
      if (stillVisible.length === 0) return prev;
      return next;
    });
  };

  const formatYAxis = (val: number): string => {
    if (metric === 'growth-index') return `${val}`;
    if (metric === 'monthly-velocity') return `+${formatCompactNumber(val)}`;
    return formatCompactNumber(val);
  };

  const animateCharts = !prefersReducedMotion();

  return (
    <section
      aria-label="Shortlisted repositories 12-month star velocity comparison"
      data-testid="shortlist-star-velocity-section"
      className="liquid-glass rounded-xl p-6 space-y-5 analytics-enter"
      style={{ animationDelay: '60ms' }}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Shortlisted Repositories Star Velocity Comparison (Last 12 Months)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {activeMetricMeta.description} across your shortlisted adoption candidates
            {activePlatform !== 'all' ? ` on ${PLATFORM_META[activePlatform].label}` : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {comparison.series.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
              +{formatCompactNumber(comparison.totalMonthlyVelocityNow)} stars/mo combined
            </span>
          )}
          <div
            role="group"
            aria-label="Shortlist star history comparison metric"
            className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
          >
            {METRIC_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                aria-pressed={metric === opt.id}
                data-testid={`shortlist-velocity-mode-${opt.id}`}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  metric === opt.id
                    ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {comparison.series.length === 0 ? (
        <div className="border border-dashed border-slate-200 dark:border-slate-700 rounded-lg px-6 py-10 text-center space-y-2.5">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {activePlatform !== 'all'
              ? `No shortlisted repositories on ${PLATFORM_META[activePlatform].label}`
              : 'No shortlisted repositories to compare yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {activePlatform !== 'all'
              ? `Switch back to All Platforms or shortlist a ${PLATFORM_META[activePlatform].label} repository to compare its 12-month star velocity curve.`
              : 'Shortlist repositories from the Trending Radar or run Automated Triage Rules in Ecosystem Policy to compare their 12-month star velocity curves here.'}
          </p>
          <div className="pt-1 flex items-center justify-center gap-2">
            {activePlatform !== 'all' && onResetPlatform && (
              <button
                type="button"
                onClick={onResetPlatform}
                className="px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-500/10 hover:bg-blue-500/15 border border-blue-500/25 rounded-lg transition-colors whitespace-nowrap"
              >
                Show All Platforms
              </button>
            )}
            {onBrowseRadar && (
              <button
                type="button"
                onClick={onBrowseRadar}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap"
              >
                Browse Trending Radar
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Interactive Shortlist Series Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            {comparison.series.map((s) => {
              const isVisible = !hiddenIds[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSeries(s.id)}
                  aria-pressed={isVisible}
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isVisible
                      ? 'liquid-glass-btn text-slate-900 dark:text-slate-100'
                      : 'liquid-glass-sub text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: isVisible ? s.color : 'var(--chart-bar-muted)' }}
                    aria-hidden="true"
                  />
                  <span className="font-mono">{s.fullName}</span>
                  <span className="font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{formatCompactNumber(s.currentMonthlyVelocity)}/mo
                  </span>
                </button>
              );
            })}
          </div>

          {/* 12-Month Multi-Repo Velocity Curve Chart */}
          <div data-testid="chart-shortlist-star-velocity" className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart
                key={`shortlist-vel-${metric}-${activePlatform}`}
                data={comparison.points}
                margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--chart-axis)' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatYAxis}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={58}
                />
                <Tooltip
                  cursor={{ stroke: 'var(--chart-axis)', strokeDasharray: '3 3' }}
                  content={<ShortlistVelocityTooltip metric={metric} />}
                  wrapperStyle={{ zIndex: 20, outline: 'none' }}
                />
                {visibleSeries.map((s, idx) => (
                  <Line
                    key={s.id}
                    type="monotone"
                    dataKey={s.id}
                    name={s.fullName}
                    stroke={s.color}
                    strokeWidth={2.4}
                    dot={{ r: 2.5, fill: s.color, strokeWidth: 0 }}
                    activeDot={{ r: 5, stroke: 'var(--chart-dot-stroke)', strokeWidth: 2 }}
                    isAnimationActive={animateCharts}
                    animationBegin={getStaggeredBegin(ANALYTICS_CHART_MOTION.lineSeries.begin, idx, 55)}
                    animationDuration={ANALYTICS_CHART_MOTION.lineSeries.duration}
                    animationEasing={ANALYTICS_CHART_MOTION.lineSeries.easing}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Shortlist Velocity Comparison Summary Table */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.08] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-white/[0.08] text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                  <th scope="col" className="py-2 pr-4">Shortlisted Repository</th>
                  <th scope="col" className="py-2 px-3">Decision</th>
                  <th scope="col" className="py-2 px-3 text-right">Current Velocity</th>
                  <th scope="col" className="py-2 px-3 text-right">12m Avg / Mo</th>
                  <th scope="col" className="py-2 px-3 text-right">Peak Month</th>
                  <th scope="col" className="py-2 pl-3 text-right">12m Acceleration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
                {comparison.series.map((s) => {
                  const match = shortlistEntries.find((item) => item.evaluated.repo.id === s.id);
                  const decisionColor =
                    s.decision === 'approved'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : s.decision === 'evaluating'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400';
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (match) onInspectRepo(match.evaluated.repo);
                          }}
                          className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 text-left focus-visible:outline-none focus-visible:underline"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: s.color }}
                            aria-hidden="true"
                          />
                          <span>{s.fullName}</span>
                        </button>
                        <span className="ml-2 text-slate-400 dark:text-slate-500">
                          {s.language} · {s.licenseSpdx}
                        </span>
                      </td>
                      <td className={`py-2.5 px-3 font-semibold capitalize whitespace-nowrap ${decisionColor}`}>
                        {s.decision}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        +{formatCompactNumber(s.currentMonthlyVelocity)}/mo
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        +{formatCompactNumber(s.avgMonthlyVelocity)}/mo
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        +{formatCompactNumber(s.peakMonthlyVelocity)}/mo
                      </td>
                      <td
                        className={`py-2.5 pl-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          s.velocityChangePct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {s.velocityChangePct >= 0 ? '+' : ''}
                        {s.velocityChangePct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
