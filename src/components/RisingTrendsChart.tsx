import { useMemo, useState } from 'react';
import { ArrowUpRight, GitCommitHorizontal, TrendingUp } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Repository } from '../types/repo';
import {
  computeAggregateRisingTrend,
  computeRisingRepoTrends,
} from '../utils/analytics';
import { formatCompactNumber, type EvaluatedRepository } from '../utils/ecosystem';
import { ANALYTICS_CHART_MOTION, prefersReducedMotion } from '../utils/chartMotion';
import { RisingTrendsTooltip } from './AnalyticsTooltips';

interface RisingTrendsChartProps {
  allEvaluatedRepos: EvaluatedRepository[];
  onInspectRepo: (repo: Repository) => void;
}

export function RisingTrendsChart({
  allEvaluatedRepos,
  onInspectRepo,
}: RisingTrendsChartProps) {
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null);

  const risingRepos = useMemo(
    () => computeRisingRepoTrends(allEvaluatedRepos, 6),
    [allEvaluatedRepos]
  );

  const aggregateSeries = useMemo(
    () => computeAggregateRisingTrend(risingRepos),
    [risingRepos]
  );

  const activeRepo = useMemo(
    () => risingRepos.find((r) => r.id === selectedRepoId) ?? null,
    [risingRepos, selectedRepoId]
  );

  const chartSeries = activeRepo ? activeRepo.series : aggregateSeries;

  const focusMetrics = useMemo(() => {
    if (activeRepo) {
      return {
        label: activeRepo.fullName,
        commitsPerWeek: activeRepo.weeklyCommits,
        starsPerWeek: activeRepo.starsWeekly,
        accelerationPct: activeRepo.starAccelerationPct,
      };
    }
    const latest = aggregateSeries[aggregateSeries.length - 1];
    const first = aggregateSeries[0];
    const accel =
      first && first.starsGained > 0 && latest
        ? Math.round(((latest.starsGained - first.starsGained) / first.starsGained) * 100)
        : 0;
    return {
      label: `Top ${risingRepos.length} Rising Combined`,
      commitsPerWeek: latest?.commits ?? 0,
      starsPerWeek: latest?.starsGained ?? 0,
      accelerationPct: accel,
    };
  }, [activeRepo, aggregateSeries, risingRepos.length]);

  const handleAuditRepo = (repoId: string) => {
    const match = allEvaluatedRepos.find((item) => item.repo.id === repoId);
    if (match) {
      onInspectRepo(match.repo);
    }
  };

  const animateCharts = !prefersReducedMotion();

  return (
    <section
      aria-label="Commit velocity and star growth trend chart"
      className="liquid-glass rounded-xl p-6 space-y-5 analytics-enter"
      style={{ animationDelay: '90ms' }}
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Rising Repositories: Commit Velocity &amp; Star Growth Trends
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            6-week commit cadence (bars) plotted against weekly star acceleration (trend line). Select a rising repository to isolate its trajectory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 shrink-0">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="w-3 h-2.5 rounded-xs bg-blue-500/25 border border-blue-600 dark:border-blue-400"
              aria-hidden="true"
            />
            Weekly Commits
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
            Star Growth Trend
          </span>
        </div>
      </div>

      {/* Main Split: Dual-Axis Trend Chart + Rising Spotlight List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Focus Strip + Recharts ComposedChart */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 liquid-glass-sub rounded-lg">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">Viewing:</span>
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {focusMetrics.label}
              </span>
              {activeRepo && (
                <button
                  type="button"
                  onClick={() => setSelectedRepoId(null)}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap ml-1 focus-visible:outline-none focus-visible:underline"
                >
                  Show combined
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                <GitCommitHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {focusMetrics.commitsPerWeek.toLocaleString()}
                </strong>
                <span className="text-slate-500 dark:text-slate-400">commits/wk</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{formatCompactNumber(focusMetrics.starsPerWeek)}
                </strong>
                <span className="text-slate-500 dark:text-slate-400">stars/wk</span>
              </span>
              <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                +{focusMetrics.accelerationPct}% 6w pace
              </span>
            </div>
          </div>

          <div data-testid="chart-commit-star-trend" className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart
                key={`rising-${selectedRepoId ?? 'combined'}`}
                data={chartSeries}
                margin={{ top: 12, right: 12, left: 2, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="week"
                  tick={{ fill: 'var(--chart-tick-strong)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--chart-axis)' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="commits"
                  orientation="left"
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickFormatter={(val: number) => formatCompactNumber(val)}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <YAxis
                  yAxisId="stars"
                  orientation="right"
                  tick={{ fill: '#16a34a', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  tickFormatter={(val: number) => `+${formatCompactNumber(val)}`}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  cursor={{ fill: 'var(--chart-cursor)', fillOpacity: 0.7 }}
                  content={<RisingTrendsTooltip />}
                  wrapperStyle={{ zIndex: 20, outline: 'none' }}
                />
                <Bar
                  yAxisId="commits"
                  dataKey="commits"
                  name="Weekly Commits"
                  fill="#3B82F6"
                  fillOpacity={0.22}
                  stroke="#2563EB"
                  strokeWidth={1}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                  isAnimationActive={animateCharts}
                  animationBegin={ANALYTICS_CHART_MOTION.composedBar.begin}
                  animationDuration={ANALYTICS_CHART_MOTION.composedBar.duration}
                  animationEasing={ANALYTICS_CHART_MOTION.composedBar.easing}
                />
                <Line
                  yAxisId="stars"
                  type="monotone"
                  dataKey="starsGained"
                  name="Star Growth"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#16A34A', stroke: 'var(--chart-dot-stroke)', strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: '#15803d', stroke: 'var(--chart-dot-stroke)', strokeWidth: 2 }}
                  isAnimationActive={animateCharts}
                  animationBegin={ANALYTICS_CHART_MOTION.composedLine.begin}
                  animationDuration={ANALYTICS_CHART_MOTION.composedLine.duration}
                  animationEasing={ANALYTICS_CHART_MOTION.composedLine.easing}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Rising Repositories Spotlight Selector */}
        <div className="lg:col-span-4 liquid-glass-sub rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-100/60 dark:bg-white/[0.03] border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Rising Repositories Spotlight
            </span>
            <button
              type="button"
              onClick={() => setSelectedRepoId(null)}
              aria-pressed={selectedRepoId === null}
              className={`text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:underline ${
                selectedRepoId === null
                  ? 'text-blue-700 dark:text-blue-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Combined
            </button>
          </div>

          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
            {risingRepos.map((item, idx) => {
              const isSelected = selectedRepoId === item.id;
              return (
                <div
                  key={item.id}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-blue-500/12 dark:bg-blue-500/15'
                      : 'hover:bg-white/45 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedRepoId(isSelected ? null : item.id)}
                    aria-pressed={isSelected}
                    className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums w-3 shrink-0">
                        {idx + 1}
                      </span>
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: item.statusColor }}
                        aria-hidden="true"
                      />
                      <span
                        className={`text-xs font-semibold truncate ${
                          isSelected ? 'text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.fullName}
                      </span>
                    </div>
                    <div className="mt-0.5 pl-5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>{item.weeklyCommits} cmt/wk</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        +{formatCompactNumber(item.starsWeekly)} ★/wk
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAuditRepo(item.id)}
                    aria-label={`Audit rising repository ${item.fullName}`}
                    title={`Open audit drawer for ${item.fullName}`}
                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
