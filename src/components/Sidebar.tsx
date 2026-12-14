import {
  BarChart3,
  Bell,
  Bookmark,
  Building2,
  Compass,
  Globe,
  Monitor,
  Moon,
  Scale,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import type { EcosystemPolicy, WorkspaceView } from '../types/repo';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type { LicenseCategory } from '../types/repo';
import type { ThemePreference } from '../utils/theme';

interface SidebarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  shortlistCount: number;
  enabledWebhookCount: number;
  adoptableCount: number;
  totalCount: number;
  policy: EcosystemPolicy;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  themePreference: ThemePreference;
  onChangeThemePreference: (pref: ThemePreference) => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  icon: typeof Compass;
}> = [
  { id: 'radar', label: 'Trending Radar', icon: Compass },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'matrix', label: 'License Matrix', icon: Scale },
  { id: 'enterprise-matrix', label: 'Enterprise Copyleft', icon: Building2 },
  { id: 'policy', label: 'Ecosystem Policy', icon: ShieldCheck },
  { id: 'shortlist', label: 'Adoption Shortlist', icon: Bookmark },
  { id: 'webhooks', label: 'Webhook Alerts', icon: Bell },
  { id: 'map', label: 'Global Hub Map', icon: Globe },
];

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Auto', icon: Monitor },
];

export function Sidebar({
  activeView,
  onSelectView,
  shortlistCount,
  enabledWebhookCount,
  adoptableCount,
  totalCount,
  policy,
  mobileOpen,
  onCloseMobile,
  themePreference,
  onChangeThemePreference,
}: SidebarProps) {
  const allowedCategories = (
    Object.entries(policy.licenseRules) as Array<[LicenseCategory, string]>
  )
    .filter(([, rule]) => rule === 'allow')
    .map(([cat]) => LICENSE_CATEGORY_LABELS[cat]);

  const blockedCategories = (
    Object.entries(policy.licenseRules) as Array<[LicenseCategory, string]>
  )
    .filter(([, rule]) => rule === 'block')
    .map(([cat]) => LICENSE_CATEGORY_LABELS[cat]);

  const navContent = (
    <div className="flex h-full flex-col liquid-glass-chrome border-r border-slate-200/70 dark:border-white/10 transition-colors">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200/70 dark:border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectView('radar');
            onCloseMobile();
          }}
          className="text-left font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          OSS Radar
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Primary workspace navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'bg-blue-600/12 text-blue-700 border border-blue-500/25 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.5)] dark:bg-blue-500/18 dark:text-blue-300 dark:border-blue-400/25 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-600 border border-transparent hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'shortlist' && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {shortlistCount}
                </span>
              )}
              {item.id === 'webhooks' && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {enabledWebhookCount}
                </span>
              )}
              {item.id === 'radar' && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {totalCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 pt-3 pb-2 border-t border-slate-200/70 dark:border-white/10 shrink-0">
        <div
          role="group"
          aria-label="Color theme preference"
          data-testid="sidebar-theme-selector"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg liquid-glass-sub"
        >
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = themePreference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                data-testid={`theme-opt-${opt.value}`}
                aria-pressed={active}
                onClick={() => onChangeThemePreference(opt.value)}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-white/95 text-slate-900 shadow-xs dark:bg-white/15 dark:text-slate-100 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.2)]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-5 py-4 border-t border-slate-200/70 dark:border-white/10 space-y-3 text-xs text-slate-600 dark:text-slate-400 shrink-0">
        <div className="flex items-center justify-between">
          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
            {policy.organizationName}
          </span>
          <button
            type="button"
            onClick={() => {
              onSelectView('policy');
              onCloseMobile();
            }}
            className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 font-medium whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:underline"
          >
            Edit
          </button>
        </div>

        <dl className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Ready to adopt</dt>
            <dd className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
              {adoptableCount} / {totalCount}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Allowed licenses</dt>
            <dd className="text-slate-800 dark:text-slate-200 mt-0.5 leading-snug">
              {allowedCategories.length > 0 ? allowedCategories.join(' · ') : 'Manual review only'}
            </dd>
          </div>
          {blockedCategories.length > 0 && (
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Blocked licenses</dt>
              <dd className="text-red-700 dark:text-red-400 mt-0.5 leading-snug">
                {blockedCategories.join(' · ')}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Primary languages</dt>
            <dd className="text-slate-800 dark:text-slate-200 mt-0.5 leading-snug">
              {policy.preferredLanguages.length > 0
                ? policy.preferredLanguages.join(' · ')
                : 'Any language'}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 dark:bg-slate-950/75 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[82vw] h-full z-10">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
