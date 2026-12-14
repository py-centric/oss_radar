/**
 * Shared Recharts animation timing and reduced-motion utilities for AnalyticsView
 * visualizations. Keeps chart entrance animations smooth, crisp, and accessible.
 */

export interface ChartAnimationPreset {
  duration: number;
  begin: number;
  easing: 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'linear';
}

export const ANALYTICS_CHART_MOTION = {
  pie: {
    duration: 680,
    begin: 80,
    easing: 'ease-out',
  },
  stackedBarBase: {
    duration: 620,
    begin: 60,
    easing: 'ease-out',
  },
  barVertical: {
    duration: 650,
    begin: 60,
    easing: 'ease-out',
  },
  lineSeries: {
    duration: 740,
    begin: 60,
    easing: 'ease-out',
  },
  composedBar: {
    duration: 560,
    begin: 40,
    easing: 'ease-out',
  },
  composedLine: {
    duration: 780,
    begin: 180,
    easing: 'ease-out',
  },
  scatter: {
    duration: 580,
    begin: 60,
    easing: 'ease-out',
  },
} as const satisfies Record<string, ChartAnimationPreset>;

export function getStaggeredBegin(baseBegin: number, index: number, stepMs = 70): number {
  return baseBegin + Math.max(0, index) * stepMs;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
