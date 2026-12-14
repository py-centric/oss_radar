import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GitPlatform, Repository, TrendingWindow } from '../types/repo';
import {
  computeLicenseDistribution,
  computeStarGrowthLeaders,
  computeTopFrameworks,
  computeVerdictDistribution,
  type StarGrowthDatum,
} from '../utils/analytics';
import {
  formatCompactNumber,
  getTrendingVelocity,
  type EvaluatedRepository,
} from '../utils/ecosystem';
import { getRepoPlatform, GIT_PLATFORMS, PLATFORM_META } from '../utils/platforms';
import type { ShortlistTableItem } from '../utils/shortlistFilter';
import { CumulativeStarTimelineChart } from './CumulativeStarTimelineChart';
import { EcosystemHealthWidget } from './EcosystemHealthWidget';
import { LanguageStackDistributionWidget } from './LanguageStackDistributionWidget';
import { MaintainerRiskChart } from './MaintainerRiskChart';
import { RisingTrendsChart } from './RisingTrendsChart';
import { ShortlistStarVelocityChart } from './ShortlistStarVelocityChart';
import {
  FrameworkReadinessTooltip,
  LicenseDistributionTooltip,
  StarGrowthMomentumTooltip,
} from './AnalyticsTooltips';
import {
  ANALYTICS_CHART_MOTION,
  getStaggeredBegin,
  prefersReducedMotion,
} from '../utils/chartMotion';

interface AnalyticsViewProps {
  allEvaluatedRepos: EvaluatedRepository[];
  shortlistEntries: ShortlistTableItem[];
  onInspectRepo: (repo: Repository) => void;
  onBrowseRadar?: () => void;
}

const TIME_WINDOWS: Array<{ value: TrendingWindow; label: string; fullLabel: string }> = [
  { value: 'daily', label: '24h', fullLabel: '24-hour star growth' },
  { value: 'weekly', label: '7d', fullLabel: '7-day star growth' },
  { value: 'monthly', label: '30d', fullLabel: '30-day star growth' },
];

export function AnalyticsView({
  allEvaluatedRepos,
  shortlistEntries,
  onInspectRepo,
  onBrowseRadar,
}: AnalyticsViewProps) {
  const [growthWindow, setGrowthWindow] = useState<TrendingWindow>('weekly');
  const [platformFilter, setPlatformFilter] = useState<GitPlatform | 'all'>('all');
  const animateCharts = !prefersReducedMotion();

  const platformCounts = useMemo(() => {
    const counts: Record<GitPlatform, number> = {
      github: 0,
      gitlab: 0,
      bitbucket: 0,
      codeberg: 0,
    };
    for (const item of allEvaluatedRepos) {
      counts[getRepoPlatform(item.repo)] += 1;
    }
    return counts;
  }, [allEvaluatedRepos]);

  const scopedEvaluatedRepos = useMemo(
    () =>
      platformFilter === 'all'
        ? allEvaluatedRepos
        : allEvaluatedRepos.filter((item) => getRepoPlatform(item.repo) === platformFilter),
    [allEvaluatedRepos, platformFilter]
  );

  const scopedShortlistEntries = useMemo(
    () =>
      platformFilter === 'all'
        ? shortlistEntries
        : shortlistEntries.filter(
            (item) => getRepoPlatform(item.evaluated.repo) === platformFilter
          ),
    [shortlistEntries, platformFilter]
  );

  const licenseData = useMemo(
    () => computeLicenseDistribution(scopedEvaluatedRepos),
    [scopedEvaluatedRepos]
  );

  const verdictData = useMemo(
    () => computeVerdictDistribution(scopedEvaluatedRepos),
    [scopedEvaluatedRepos]
  );

  const frameworkData = useMemo(
    () => computeTopFrameworks(scopedEvaluatedRepos, 8),
    [scopedEvaluatedRepos]
  );

  const growthData = useMemo(
    () => computeStarGrowthLeaders(scopedEvaluatedRepos, growthWindow, 10),
    [scopedEvaluatedRepos, growthWindow]
  );

  const totalStars = useMemo(
    () => scopedEvaluatedRepos.reduce((sum, item) => sum + item.repo.stars, 0),
    [scopedEvaluatedRepos]
  );

  const totalVelocity = useMemo(
    () =>
      scopedEvaluatedRepos.reduce(
        (sum, item) => sum + getTrendingVelocity(item.repo, growthWindow),
        0
      ),
    [scopedEvaluatedRepos, growthWindow]
  );

  const permissiveShare = useMemo(() => {
    const perm = licenseData.find((d) => d.category === 'permissive');
    return perm ? perm.percentage : 0;
  }, [licenseData]);

  const adoptShare = useMemo(() => {
    const adopt = verdictData.find((d) => d.status === 'adopt');
    return adopt ? adopt.percentage : 0;
  }, [verdictData]);

  const activeWindowMeta =
    TIME_WINDOWS.find((w) => w.value === growthWindow) ?? TIME_WINDOWS[1];

  const handleBarClick = (datum: StarGrowthDatum) => {
    const match = scopedEvaluatedRepos.find((r) => r.repo.id === datum.id);
    if (match) {
      onInspectRepo(match.repo);
    }
  };

  return (
    <div className="space-y-6">
      {/* Git Platform Scope Filter Bar */}
      <section
        aria-label="Filter analytics by Git platform"
        data-testid="analytics-platform-filter"
        className="liquid-glass rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">Git Platform:</span>
          <div
            role="group"
            aria-label="Select Git platform for analytics"
            className="inline-flex flex-wrap items-center gap-1 p-1 liquid-glass-sub rounded-lg"
          >
            <button
              type="button"
              onClick={() => setPlatformFilter('all')}
              aria-pressed={platformFilter === 'all'}
              data-testid="analytics-platform-all"
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                platformFilter === 'all'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              All Platforms{' '}
              <span className="font-mono tabular-nums text-slate-400 dark:text-slate-400 ml-1">
                {allEvaluatedRepos.length}
              </span>
            </button>
            {GIT_PLATFORMS.map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatformFilter(plat)}
                aria-pressed={platformFilter === plat}
                data-testid={`analytics-platform-${plat}`}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  platformFilter === plat
                    ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {PLATFORM_META[plat].label}{' '}
                <span className="font-mono tabular-nums text-slate-400 dark:text-slate-400 ml-1">
                  {platformCounts[plat]}
                </span>
              </button>
            ))}
          </div>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Analyzing {scopedEvaluatedRepos.length} tracked · {scopedShortlistEntries.length} shortlisted
        </span>
      </section>

      {/* KPI Summary Strip */}
      <section
        aria-label="Analytics overview metrics"
        className="grid grid-cols-2 lg:grid-cols-4 liquid-glass rounded-xl overflow-hidden card-stagger-enter stagger-0"
      >
        <div className="p-5 border-b border-r border-slate-200/70 dark:border-white/[0.08] lg:border-b-0 card-stagger-enter stagger-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Ecosystem Stars</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCompactNumber(totalStars)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across {scopedEvaluatedRepos.length} tracked repositories
          </p>
        </div>

        <div className="p-5 border-b border-slate-200/70 dark:border-white/[0.08] lg:border-b-0 lg:border-r card-stagger-enter stagger-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Permissive License Share</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {permissiveShare}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">MIT, Apache-2.0, BSD, ISC</p>
        </div>

        <div className="p-5 border-r border-slate-200/70 dark:border-white/[0.08] card-stagger-enter stagger-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Policy Adoption Readiness</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-blue-700 dark:text-blue-400">
            {adoptShare}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Passing active organization policy</p>
        </div>

        <div className="p-5 card-stagger-enter stagger-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Combined Growth ({activeWindowMeta.label})
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            +{formatCompactNumber(totalVelocity)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">New stars in {activeWindowMeta.label} window</p>
        </div>
      </section>

      {/* Ecosystem Health Score Widget */}
      <EcosystemHealthWidget
        allEvaluatedRepos={scopedEvaluatedRepos}
        onInspectRepo={onInspectRepo}
      />

      {/* Language & Engineering Stack Distribution */}
      <LanguageStackDistributionWidget
        evaluatedRepos={scopedEvaluatedRepos}
        onInspectRepo={onInspectRepo}
      />

      {/* Multi-Repository Star Velocity Comparison (Shortlisted Repositories, Last 12 Months) */}
      <ShortlistStarVelocityChart
        shortlistEntries={scopedShortlistEntries}
        activePlatform={platformFilter}
        onResetPlatform={() => setPlatformFilter('all')}
        onInspectRepo={onInspectRepo}
        onBrowseRadar={onBrowseRadar}
      />

      {/* Rising Repositories: Commit Velocity & Star Growth Trend Chart */}
      <RisingTrendsChart
        allEvaluatedRepos={scopedEvaluatedRepos}
        onInspectRepo={onInspectRepo}
      />

      {/* Cumulative Star Growth Historical Timeline (Past 12 Months) */}
      <CumulativeStarTimelineChart
        allEvaluatedRepos={scopedEvaluatedRepos}
        onInspectRepo={onInspectRepo}
      />

      {/* Contributor & Maintainer Risk / Dependency Matrix */}
      <MaintainerRiskChart
        allEvaluatedRepos={scopedEvaluatedRepos}
        onInspectRepo={onInspectRepo}
      />

      {/* Top Row: License Compliance Distribution + Top Frameworks */}
      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch analytics-enter"
        style={{ animationDelay: '180ms' }}
      >
        {/* License Compliance Distribution */}
        <section
          aria-label="License compliance distribution chart"
          className="lg:col-span-5 liquid-glass rounded-xl p-6 flex flex-col justify-between gap-6"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              License Compliance Distribution
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              SPDX license category mix and live organization verdict split across tracked projects.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div
              data-testid="chart-license-distribution"
              className="sm:col-span-6 h-[220px] w-full relative"
            >
              <ResponsiveContainer width="100%" height={220}>
                <PieChart key={`pie-${platformFilter}`}>
                  <Pie
                    data={licenseData}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={86}
                    paddingAngle={2}
                    stroke="var(--chart-surface)"
                    strokeWidth={2}
                    isAnimationActive={animateCharts}
                    animationBegin={ANALYTICS_CHART_MOTION.pie.begin}
                    animationDuration={ANALYTICS_CHART_MOTION.pie.duration}
                    animationEasing={ANALYTICS_CHART_MOTION.pie.easing}
                  >
                    {licenseData.map((entry) => (
                      <Cell key={entry.category} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<LicenseDistributionTooltip />}
                    wrapperStyle={{ zIndex: 20, outline: 'none' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {scopedEvaluatedRepos.length}
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">repos</span>
              </div>
            </div>

            <div className="sm:col-span-6 space-y-2.5">
              {licenseData.map((item) => (
                <div
                  key={item.category}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 dark:text-slate-300 font-medium truncate">{item.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                    {item.count}{' '}
                    <span className="text-slate-400 dark:text-slate-500">({item.percentage}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Verdict Stacked Bar Summary */}
          <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Active Policy Verdict Split</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {scopedEvaluatedRepos.length} total
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-200/65 dark:bg-white/[0.08] flex">
              {verdictData.map((v) =>
                v.count > 0 ? (
                  <div
                    key={v.status}
                    style={{
                      width: `${(v.count / Math.max(1, scopedEvaluatedRepos.length)) * 100}%`,
                      backgroundColor: v.color,
                    }}
                    title={`${v.label}: ${v.count} (${v.percentage}%)`}
                  />
                ) : null
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              {verdictData.map((v) => (
                <span key={v.status} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: v.color }}
                    aria-hidden="true"
                  />
                  <span>{v.label}</span>
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {v.count}
                  </strong>
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Top Frameworks & Ecosystem Readiness */}
        <section
          aria-label="Top frameworks chart"
          className="lg:col-span-7 liquid-glass rounded-xl p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Top Frameworks &amp; Ecosystem Readiness
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Tracked repositories per framework segmented by Adopt, Review, and Restricted status.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" aria-hidden="true" />
                Adopt
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" aria-hidden="true" />
                Review
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" aria-hidden="true" />
                Restricted
              </span>
            </div>
          </div>

          <div data-testid="chart-top-frameworks" className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height={310}>
              <BarChart
                key={`frameworks-${platformFilter}`}
                data={frameworkData}
                layout="vertical"
                margin={{ top: 6, right: 18, left: 4, bottom: 4 }}
                barSize={18}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 12, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: 'var(--chart-axis)' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="framework"
                  width={90}
                  tick={{ fill: 'var(--chart-tick-strong)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--chart-cursor)', fillOpacity: 0.7 }}
                  content={<FrameworkReadinessTooltip />}
                  wrapperStyle={{ zIndex: 20, outline: 'none' }}
                />
                <Bar
                  dataKey="adopt"
                  name="Ready to Adopt"
                  stackId="a"
                  fill="#16A34A"
                  isAnimationActive={animateCharts}
                  animationBegin={getStaggeredBegin(ANALYTICS_CHART_MOTION.stackedBarBase.begin, 0, 90)}
                  animationDuration={ANALYTICS_CHART_MOTION.stackedBarBase.duration}
                  animationEasing={ANALYTICS_CHART_MOTION.stackedBarBase.easing}
                />
                <Bar
                  dataKey="review"
                  name="Needs Review"
                  stackId="a"
                  fill="#D97706"
                  isAnimationActive={animateCharts}
                  animationBegin={getStaggeredBegin(ANALYTICS_CHART_MOTION.stackedBarBase.begin, 1, 90)}
                  animationDuration={ANALYTICS_CHART_MOTION.stackedBarBase.duration}
                  animationEasing={ANALYTICS_CHART_MOTION.stackedBarBase.easing}
                />
                <Bar
                  dataKey="restricted"
                  name="Restricted"
                  stackId="a"
                  fill="#DC2626"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={animateCharts}
                  animationBegin={getStaggeredBegin(ANALYTICS_CHART_MOTION.stackedBarBase.begin, 2, 90)}
                  animationDuration={ANALYTICS_CHART_MOTION.stackedBarBase.duration}
                  animationEasing={ANALYTICS_CHART_MOTION.stackedBarBase.easing}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom Full-Width Chart: Star Growth Velocity */}
      <section
        aria-label="Star growth velocity chart"
        className="liquid-glass rounded-xl p-6 space-y-5 analytics-enter"
        style={{ animationDelay: '240ms' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Star Growth Momentum Across Tracked Ecosystem
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Top 10 repositories ranked by {activeWindowMeta.fullLabel}, colored by active compliance verdict. Click any bar to open its audit drawer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <div className="flex items-center gap-3.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" aria-hidden="true" />
                Adopt
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" aria-hidden="true" />
                Review
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" aria-hidden="true" />
                Restricted
              </span>
            </div>

            <div
              role="group"
              aria-label="Analytics star growth timeframe"
              className="inline-flex items-center p-1 liquid-glass-sub rounded-lg self-start sm:self-center shrink-0"
            >
              {TIME_WINDOWS.map((win) => (
                <button
                  key={win.value}
                  type="button"
                  onClick={() => setGrowthWindow(win.value)}
                  aria-pressed={growthWindow === win.value}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    growthWindow === win.value
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {win.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div data-testid="chart-star-growth" className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height={340}>
            <BarChart
              key={`growth-${platformFilter}-${growthWindow}`}
              data={growthData}
              margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
              maxBarSize={38}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis
                dataKey="repoName"
                tick={{ fill: 'var(--chart-tick-strong)', fontSize: 11 }}
                tickFormatter={(val: string) => (val.length > 11 ? `${val.slice(0, 10)}…` : val)}
                axisLine={{ stroke: 'var(--chart-axis)' }}
                tickLine={false}
                interval={0}
                angle={-35}
                textAnchor="end"
                height={68}
                tickMargin={6}
              />
              <YAxis
                tickFormatter={(val: number) => `+${formatCompactNumber(val)}`}
                tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
                width={54}
              />
              <Tooltip
                cursor={{ fill: 'var(--chart-cursor)', fillOpacity: 0.7 }}
                content={<StarGrowthMomentumTooltip windowLabel={activeWindowMeta.label} />}
                wrapperStyle={{ zIndex: 20, outline: 'none' }}
              />
              <Bar
                dataKey="growth"
                name="Star Growth"
                radius={[4, 4, 0, 0]}
                className="cursor-pointer"
                isAnimationActive={animateCharts}
                animationBegin={ANALYTICS_CHART_MOTION.barVertical.begin}
                animationDuration={ANALYTICS_CHART_MOTION.barVertical.duration}
                animationEasing={ANALYTICS_CHART_MOTION.barVertical.easing}
                onClick={(barData) => {
                  const payload = barData?.payload as StarGrowthDatum | undefined;
                  if (payload) handleBarClick(payload);
                }}
              >
                {growthData.map((entry) => (
                  <Cell key={entry.id} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
