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
import type { Repository } from '../types/repo';
import {
  computeCumulativeStarTimeline,
  type StarTimelineRankingMode,
} from '../utils/analytics';
import { formatCompactNumber, type EvaluatedRepository } from '../utils/ecosystem';
import {
  ANALYTICS_CHART_MOTION,
  getStaggeredBegin,
  prefersReducedMotion,
} from '../utils/chartMotion';
import { CumulativeTimelineTooltip } from './AnalyticsTooltips';

interface CumulativeStarTimelineChartProps {
  allEvaluatedRepos: EvaluatedRepository[];
  onInspectRepo: (repo: Repository) => void;
}

export function CumulativeStarTimelineChart({
  allEvaluatedRepos,
  onInspectRepo,
}: CumulativeStarTimelineChartProps) {
  const [rankingMode, setRankingMode] = useState<StarTimelineRankingMode>('top-stars');
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({});

  const timeline = useMemo(
    () => computeCumulativeStarTimeline(allEvaluatedRepos, 6, rankingMode),
    [allEvaluatedRepos, rankingMode]
  );

  const visibleSeries = useMemo(
    () => timeline.series.filter((s) => !hiddenIds[s.id]),
    [timeline.series, hiddenIds]
  );

  const toggleSeries = (repoId: string) => {
    setHiddenIds((prev) => {
      const next = { ...prev, [repoId]: !prev[repoId] };
      const stillVisible = timeline.series.filter((s) => !next[s.id]);
      // Keep at least one line visible
      if (stillVisible.length === 0) return prev;
      return next;
    });
  };

  const animateCharts = !prefersReducedMotion();

  return (
    <section
      aria-label="Cumulative star growth historical timeline"
      className="liquid-glass rounded-xl p-6 space-y-5 analytics-enter"
      style={{ animationDelay: '120ms' }}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Cumulative Star Growth Timeline (Past 12 Months)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Month-by-month cumulative star trajectory comparing the top 6 tracked repositories over the past year. Toggle any series below or click its summary row to inspect.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
            +{formatCompactNumber(timeline.totalAnnualStarsAdded)} stars added (12m)
          </span>
          <div
            role="group"
            aria-label="Cumulative star timeline ranking mode"
            className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
          >
            <button
              type="button"
              onClick={() => {
                setRankingMode('top-stars');
                setHiddenIds({});
              }}
              aria-pressed={rankingMode === 'top-stars'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                rankingMode === 'top-stars'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Top 6 by Stars
            </button>
            <button
              type="button"
              onClick={() => {
                setRankingMode('fastest-growing');
                setHiddenIds({});
              }}
              aria-pressed={rankingMode === 'fastest-growing'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                rankingMode === 'fastest-growing'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Fastest Growing 6
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Repository Series Selector */}
      <div className="flex flex-wrap items-center gap-2">
        {timeline.series.map((s) => {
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
                +{formatCompactNumber(s.annualGain)}
              </span>
            </button>
          );
        })}
      </div>

      <div data-testid="chart-cumulative-stars" className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height={320}>
          <LineChart
            key={`cumulative-${rankingMode}`}
            data={timeline.points}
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
              tickFormatter={(val: number) => formatCompactNumber(val)}
              tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip
              cursor={{ stroke: 'var(--chart-axis)', strokeDasharray: '3 3' }}
              content={<CumulativeTimelineTooltip />}
              wrapperStyle={{ zIndex: 20, outline: 'none' }}
            />
            {visibleSeries.map((s, idx) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={s.id}
                name={s.fullName}
                stroke={s.color}
                strokeWidth={2.25}
                dot={{ r: 2.5, fill: s.color, strokeWidth: 0 }}
                activeDot={{ r: 5, stroke: 'var(--chart-dot-stroke)', strokeWidth: 2 }}
                isAnimationActive={animateCharts}
                animationBegin={getStaggeredBegin(ANALYTICS_CHART_MOTION.lineSeries.begin, idx, 60)}
                animationDuration={ANALYTICS_CHART_MOTION.lineSeries.duration}
                animationEasing={ANALYTICS_CHART_MOTION.lineSeries.easing}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Compact Annual Comparison Footer Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-slate-200/70 dark:border-white/[0.08]">
        {timeline.series.map((s) => {
          const match = allEvaluatedRepos.find((item) => item.repo.id === s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                if (match) onInspectRepo(match.repo);
              }}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-left rounded-lg liquid-glass-sub hover:border-blue-400/60 dark:hover:border-blue-400/40 hover:bg-white/75 dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{s.fullName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {s.language} · {s.licenseSpdx}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 font-mono tabular-nums">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {formatCompactNumber(s.currentStars)}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">+{s.annualGrowthPct.toFixed(1)}%/yr</p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
