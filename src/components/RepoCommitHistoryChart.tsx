import { useMemo, useState } from 'react';
import {
  Area,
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
  computeYearlyCommitHistory,
  type CommitTrendDirection,
  type WeeklyCommitPoint,
} from '../utils/commitHistory';

interface RepoCommitHistoryChartProps {
  repo: Repository;
}

type HistoryRange = '12m' | '6m';

const TREND_META: Record<CommitTrendDirection, { label: string; colorClass: string }> = {
  accelerating: { label: 'Accelerating', colorClass: 'text-emerald-700 dark:text-emerald-400' },
  steady: { label: 'Steady', colorClass: 'text-slate-600 dark:text-slate-400' },
  cooling: { label: 'Cooling', colorClass: 'text-amber-700 dark:text-amber-400' },
};

export function RepoCommitHistoryChart({ repo }: RepoCommitHistoryChartProps) {
  const [range, setRange] = useState<HistoryRange>('12m');

  const history = useMemo(() => computeYearlyCommitHistory(repo), [repo]);
  const visibleSeries = useMemo(
    () => (range === '6m' ? history.series.slice(-26) : history.series),
    [history.series, range]
  );

  // Pick clean evenly spaced month labels so X-axis stays legible inside the drawer
  const tickIndices = useMemo(() => {
    const step = range === '12m' ? 8 : 4;
    const set = new Set<string>();
    for (let i = 0; i < visibleSeries.length; i += step) {
      set.add(visibleSeries[i].weekStart);
    }
    const last = visibleSeries[visibleSeries.length - 1];
    if (last) set.add(last.weekStart);
    return set;
  }, [visibleSeries, range]);

  const trend = TREND_META[history.trendDirection];
  const signedDelta =
    history.trendDeltaPct > 0
      ? `+${history.trendDeltaPct}%`
      : `${history.trendDeltaPct}%`;

  const gradientId = `commit-fill-${repo.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

  return (
    <section
      aria-label="Historical weekly commit activity"
      data-testid="drawer-commit-history-chart"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Commit Activity (Last 12 Months)
            </h3>
            <span className={`text-xs font-medium font-mono tabular-nums ${trend.colorClass}`}>
              {signedDelta} {trend.label}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Weekly commits with 4-week rolling trend across the trailing {range === '12m' ? '52' : '26'} weeks.
          </p>
        </div>

        <div
          role="group"
          aria-label="Commit history window"
          className="inline-flex items-center p-0.5 liquid-glass-sub rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => setRange('12m')}
            aria-pressed={range === '12m'}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              range === '12m'
                ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            12M (52w)
          </button>
          <button
            type="button"
            onClick={() => setRange('6m')}
            aria-pressed={range === '6m'}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              range === '6m'
                ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            6M (26w)
          </button>
        </div>
      </div>

      {/* Compact 52-week stats strip */}
      <dl className="grid grid-cols-3 gap-4 py-2.5 border-y border-slate-200/70 dark:border-white/[0.08] text-xs">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">52w Total</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {history.totalCommits52w.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">Weekly Avg</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {history.avgWeeklyCommits} / wk
          </dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">Peak Week</dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {history.peakWeek.commits}{' '}
            <span className="font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
              ({history.peakWeek.weekLabel})
            </span>
          </dd>
        </div>
      </dl>

      {/* Recharts 52-week Area + 4-week Moving Average Line */}
      <div className="h-[190px] w-full">
        <ResponsiveContainer width="100%" height={190}>
          <ComposedChart
            data={visibleSeries}
            margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="weekStart"
              tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--chart-axis)' }}
              tickLine={false}
              interval={0}
              tickFormatter={(value: string) => {
                if (!tickIndices.has(value)) return '';
                const point = visibleSeries.find((pt) => pt.weekStart === value);
                return point ? point.monthLabel : '';
              }}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
              axisLine={false}
              tickLine={false}
              width={44}
            />
            <Tooltip
              cursor={{ stroke: 'var(--chart-cursor)', strokeDasharray: '3 3' }}
              labelFormatter={(_label: unknown, payload) => {
                const pt = payload?.[0]?.payload as WeeklyCommitPoint | undefined;
                return pt ? `Week of ${pt.weekLabel} (${pt.weekStart})` : '';
              }}
              formatter={(value: unknown, name: unknown) => [
                `${Number(value).toLocaleString()} commits`,
                String(name),
              ]}
              contentStyle={{
                backgroundColor: 'var(--tooltip-bg)',
                borderColor: 'var(--tooltip-border)',
                borderRadius: '8px',
                fontSize: '12px',
                color: 'var(--tooltip-text)',
              }}
              itemStyle={{ color: 'var(--tooltip-text)' }}
              labelStyle={{ color: 'var(--chart-tick)', marginBottom: '2px' }}
            />
            <Area
              type="monotone"
              dataKey="commits"
              name="Weekly Commits"
              stroke="#3B82F6"
              strokeWidth={1.75}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="rollingAvg"
              name="4-Week Avg"
              stroke="var(--chart-moving-avg)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Inline Chart Legend */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600/80 dark:bg-blue-500/80" aria-hidden="true" />
            Weekly commits
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3.5 h-0 border-t-2 border-dashed border-slate-900 dark:border-slate-200"
              aria-hidden="true"
            />
            4-week moving avg
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
          Latest: {history.latestWeekCommits} c/wk
        </span>
      </div>
    </section>
  );
}
