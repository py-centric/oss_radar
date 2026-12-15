import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import {
  ALL_FRAMEWORKS,
  ALL_LANGUAGES,
  DEFAULT_ECOSYSTEM_POLICY,
  SYNCED_CURATED_REPOSITORIES,
} from './data/repositories';
import {
  LazyAnalyticsView,
  LazyEcosystemMapView,
  LazyEnterpriseCopyleftMatrixView,
  LazyLicenseMatrixView,
  LazySbomExportModal,
} from './components/lazyViews';
import { GitHubConfigModal } from './components/GitHubConfigModal';
import { GitSearchModal } from './components/GitSearchModal';
import { PreferencesModal } from './components/PreferencesModal';
import { LicenseRiskHeaderSummary } from './components/LicenseRiskHeaderSummary';
import { PolicyEditorView } from './components/PolicyEditorView';
import { RepoComparisonModal } from './components/RepoComparisonModal';
import { RepoInspectorDrawer } from './components/RepoInspectorDrawer';
import { RepoTable } from './components/RepoTable';
import { ShortlistView } from './components/ShortlistView';
import { Sidebar } from './components/Sidebar';
import { WebhookConfigView } from './components/WebhookConfigView';
import type {
  EcosystemPolicy,
  RepoFilterState,
  Repository,
  ShortlistDecision,
  ShortlistEntry,
  WorkspaceView,
} from './types/repo';
import {
  evaluateRepoCompatibility,
  filterAndSortRepos,
  mapGitHubApiRepo,
  type GitHubSearchRepoItem,
} from './utils/ecosystem';
import {
  addCustomTag,
  collectAllCustomTags,
  CUSTOM_TAGS_STORAGE_KEY,
  DEFAULT_CUSTOM_TAGS,
  removeCustomTag,
  sanitizeStoredTagMap,
} from './utils/tags';
import {
  recordRepoClone,
  recordRepoFork,
  removeRepoFork,
  sanitizeWorkflowState,
  WORKFLOW_STORAGE_KEY,
  type RepoWorkflowState,
} from './utils/repoWorkflow';
import {
  DEFAULT_GITHUB_CONFIG,
  GITHUB_CONFIG_STORAGE_KEY,
  sanitizeGitHubConfig,
  type GitHubConfig,
} from './utils/githubConfig';
import {
  createDefaultPreferences,
  isTauriRuntime,
  loadPreferences,
  savePreferences,
  type DesktopPreferences,
} from './utils/preferences';
import {
  DEFAULT_WEBHOOK_SUBSCRIPTIONS,
  evaluatedReposToAlertPayloads,
  sanitizeWebhookSubscriptions,
  selectWebhookMatchingRepos,
  WEBHOOKS_STORAGE_KEY,
  type WebhookAlertRepoPayload,
  type WebhookDeliveryLogEntry,
  type WebhookSubscription,
} from './utils/webhooks';
import {
  apiFetch,
  apiBaseUrl,
} from './utils/apiBridge';
import {
  applyTriageMatchesToShortlist,
  evaluateIncomingReposWithPolicyTriage,
  evaluateTriageRulesForRepos,
  getPolicyTriageRules,
  sanitizeAutoTriageRules,
} from './utils/triageRules';
import type { SbomDatasetSource, SbomFormat } from './utils/sbom';
import {
  applyThemeToDocument,
  getNextToggledTheme,
  getSystemPrefersDark,
  loadStoredThemePreference,
  resolveEffectiveTheme,
  saveThemePreference,
  type ThemePreference,
} from './utils/theme';

const POLICY_STORAGE_KEY = 'oss_radar_policy_v1';
const SHORTLIST_STORAGE_KEY = 'oss_radar_shortlist_v1';

const DEFAULT_FILTERS: RepoFilterState = {
  search: '',
  platform: 'all',
  language: 'all',
  framework: 'all',
  licenseSpdx: 'all',
  licenseCategory: 'all',
  aiPolicy: 'all',
  compatibility: 'all',
  trendingWindow: 'weekly',
  sortBy: 'trending',
  onlyEcosystemMatch: false,
  zeroOpenIssuesOnly: false,
  activePreset: null,
  customTags: [],
  minCommitVelocity: 0,
  minStarGrowth30dPct: 0,
};

const VIEW_TITLES: Record<WorkspaceView, { crumb: string; heading: string; subtitle: string }> = {
  radar: {
    crumb: 'Trending Repositories',
    heading: 'Open Source Repository Radar',
    subtitle:
      'Discover trending repositories across GitHub, GitLab, Bitbucket, and Codeberg with SPDX license compatibility and governance insights.',
  },
  analytics: {
    crumb: 'Ecosystem Analytics',
    heading: 'Ecosystem Compliance & Growth Analytics',
    subtitle:
      'Visualize SPDX license compliance distribution, framework adoption readiness, and star velocity across tracked repositories.',
  },
  matrix: {
    crumb: 'License Matrix',
    heading: 'SPDX License Compatibility Matrix',
    subtitle:
      'Compare permissive versus copyleft obligations, linking rules, patent grants, and pairwise SPDX outbound compatibility across tracked repositories.',
  },
  'enterprise-matrix': {
    crumb: 'Enterprise Copyleft Matrix',
    heading: 'SPDX Copyleft vs. Enterprise Adoption Policies',
    subtitle:
      'Evaluate weak, strong, and network copyleft clauses and source-available restrictions against commercial SaaS, on-prem binary, OEM SDK, and internal enterprise policies.',
  },
  policy: {
    crumb: 'Ecosystem Policy',
    heading: 'Ecosystem Compatibility Policy',
    subtitle:
      'Configure allowed SPDX license classes, target languages, frameworks, and maintenance thresholds.',
  },
  shortlist: {
    crumb: 'Adoption Shortlist',
    heading: 'Team Adoption Shortlist',
    subtitle:
      'Track architecture sign-offs, record license review notes, and export PDF audit dossiers, CSV reports, or CycloneDX/SPDX SBOMs.',
  },
  webhooks: {
    crumb: 'Webhook Alerts',
    heading: 'Slack & Microsoft Teams Webhook Alerts',
    subtitle:
      'Automatically alert engineering and OSPO channels when sync discovers new repositories matching your active ecosystem policy.',
  },
  map: {
    crumb: 'Global Hub Map',
    heading: 'Global Open-Source Maintainer Hubs',
    subtitle:
      'Explore open-source foundations and maintainer hubs using Google Maps and Places.',
  },
};

function loadStoredPolicy(): EcosystemPolicy {
  try {
    const raw = localStorage.getItem(POLICY_STORAGE_KEY);
    if (!raw) return DEFAULT_ECOSYSTEM_POLICY;
    const parsed = JSON.parse(raw) as Partial<EcosystemPolicy>;
    return {
      ...DEFAULT_ECOSYSTEM_POLICY,
      ...parsed,
      licenseRules: {
        ...DEFAULT_ECOSYSTEM_POLICY.licenseRules,
        ...(parsed.licenseRules ?? {}),
      },
      aiPolicyRules: {
        ...(DEFAULT_ECOSYSTEM_POLICY.aiPolicyRules ?? {
          'ai-friendly': 'allow',
          'disclosure-required': 'allow',
          'human-only': 'review',
          'no-training': 'review',
          unspecified: 'allow',
        }),
        ...(parsed.aiPolicyRules ?? {}),
      },
      aiPolicyStatement:
        typeof parsed.aiPolicyStatement === 'string' && parsed.aiPolicyStatement.trim().length > 0
          ? parsed.aiPolicyStatement.trim()
          : DEFAULT_ECOSYSTEM_POLICY.aiPolicyStatement,
      autoTriageRules: Array.isArray(parsed.autoTriageRules)
        ? sanitizeAutoTriageRules(parsed.autoTriageRules)
        : DEFAULT_ECOSYSTEM_POLICY.autoTriageRules,
    };
  } catch {
    return DEFAULT_ECOSYSTEM_POLICY;
  }
}

function loadStoredShortlist(): Record<string, ShortlistEntry> {
  try {
    const raw = localStorage.getItem(SHORTLIST_STORAGE_KEY);
    if (!raw) {
      return {
        'vitejs/vite': {
          repoId: 'vitejs/vite',
          decision: 'approved',
          notes: 'MIT permissive license; standard frontend build toolchain across web apps.',
          addedAt: new Date().toISOString().slice(0, 10),
        },
        'opentofu/opentofu': {
          repoId: 'opentofu/opentofu',
          decision: 'evaluating',
          notes: 'MPL-2.0 weak copyleft requires legal check as drop-in alternative to BSL Terraform.',
          addedAt: new Date().toISOString().slice(0, 10),
        },
      };
    }
    return JSON.parse(raw) as Record<string, ShortlistEntry>;
  } catch {
    return {};
  }
}

function loadStoredCustomTags(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(CUSTOM_TAGS_STORAGE_KEY);
    if (raw === null) return { ...DEFAULT_CUSTOM_TAGS };
    return sanitizeStoredTagMap(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CUSTOM_TAGS };
  }
}

function loadStoredWorkflowState(): RepoWorkflowState {
  try {
    const raw = localStorage.getItem(WORKFLOW_STORAGE_KEY);
    if (!raw) return { clonedRepoIds: [], forks: {} };
    return sanitizeWorkflowState(JSON.parse(raw));
  } catch {
    return { clonedRepoIds: [], forks: {} };
  }
}

function loadStoredGitHubConfig(): GitHubConfig {
  try {
    const raw = localStorage.getItem(GITHUB_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GITHUB_CONFIG };
    return sanitizeGitHubConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_GITHUB_CONFIG };
  }
}

function loadStoredWebhooks(): WebhookSubscription[] {
  try {
    const raw = localStorage.getItem(WEBHOOKS_STORAGE_KEY);
    if (!raw) return DEFAULT_WEBHOOK_SUBSCRIPTIONS.map((s) => ({ ...s }));
    return sanitizeWebhookSubscriptions(JSON.parse(raw));
  } catch {
    return DEFAULT_WEBHOOK_SUBSCRIPTIONS.map((s) => ({ ...s }));
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('radar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themePreference, setThemePreference] = useState<ThemePreference>(
    () => loadStoredThemePreference()
  );
  const [calmMode, setCalmMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pycentric_calm_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => getSystemPrefersDark());

  const [repos, setRepos] = useState<Repository[]>(SYNCED_CURATED_REPOSITORIES);
  const [policy, setPolicy] = useState<EcosystemPolicy>(loadStoredPolicy);
  const [filters, setFilters] = useState<RepoFilterState>(DEFAULT_FILTERS);
  const [shortlist, setShortlist] = useState<Record<string, ShortlistEntry>>(loadStoredShortlist);
  const [customTagMap, setCustomTagMap] = useState<Record<string, string[]>>(loadStoredCustomTags);
  const [workflowState, setWorkflowState] = useState<RepoWorkflowState>(loadStoredWorkflowState);
  const [githubConfig, setGitHubConfig] = useState<GitHubConfig>(loadStoredGitHubConfig);
  const [preferences, setPreferences] = useState<DesktopPreferences>(() =>
    createDefaultPreferences(isTauriRuntime())
  );
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const [sessionGitHubToken, setSessionGitHubToken] = useState('');
  const [serverGitHubTokenConfigured, setServerGitHubTokenConfigured] = useState(false);

  const [webhookSubscriptions, setWebhookSubscriptions] =
    useState<WebhookSubscription[]>(loadStoredWebhooks);
  const [sessionWebhookUrls, setSessionWebhookUrls] = useState<Record<string, string>>({});
  const [serverWebhookEnv, setServerWebhookEnv] = useState({
    slackEnvConfigured: false,
    teamsEnvConfigured: false,
  });
  const [webhookDeliveryLogs, setWebhookDeliveryLogs] = useState<WebhookDeliveryLogEntry[]>([]);

  const [compareRepoIds, setCompareRepoIds] = useState<string[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [isGitHubConfigOpen, setIsGitHubConfigOpen] = useState(false);
  const [gitModalState, setGitModalState] = useState<{
    isOpen: boolean;
    repo: Repository | null;
    mode: 'search' | 'clone' | 'fork';
  }>({ isOpen: false, repo: null, mode: 'search' });
  const [sbomModalState, setSbomModalState] = useState<{
    isOpen: boolean;
    format: SbomFormat;
    dataset?: SbomDatasetSource;
  }>({ isOpen: false, format: 'cyclonedx', dataset: 'catalog-adoptable' });

  const [inspectedRepoId, setInspectedRepoId] = useState<string | null>(null);
  const [focusedMapRepo, setFocusedMapRepo] = useState<Repository | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const effectiveTheme = useMemo(
    () => resolveEffectiveTheme(themePreference, systemPrefersDark),
    [themePreference, systemPrefersDark]
  );

  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [effectiveTheme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.calm = calmMode ? 'true' : 'false';
    }
    try {
      localStorage.setItem('pycentric_calm_mode', String(calmMode));
    } catch {
      // Ignore storage errors
    }
  }, [calmMode]);

  useEffect(() => {
    saveThemePreference(themePreference);
  }, [themePreference]);

  useEffect(() => {
    let active = true;
    void loadPreferences()
      .then((stored) => {
        if (active) setPreferences(stored);
      })
      .catch(() => {
        // Keep the runtime defaults when the preference file is unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleToggleQuickTheme = useCallback(() => {
    setThemePreference(getNextToggledTheme(effectiveTheme));
  }, [effectiveTheme]);

  useEffect(() => {
    try {
      localStorage.setItem(POLICY_STORAGE_KEY, JSON.stringify(policy));
    } catch {
      // Ignore storage quota issues
    }
  }, [policy]);

  useEffect(() => {
    try {
      localStorage.setItem(SHORTLIST_STORAGE_KEY, JSON.stringify(shortlist));
    } catch {
      // Ignore storage quota issues
    }
  }, [shortlist]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_TAGS_STORAGE_KEY, JSON.stringify(customTagMap));
    } catch {
      // Ignore storage quota issues
    }
  }, [customTagMap]);

  useEffect(() => {
    try {
      localStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(workflowState));
    } catch {
      // Ignore storage quota issues
    }
  }, [workflowState]);

  useEffect(() => {
    try {
      // Persist only non-sensitive GitHub CLI preferences (never tokens)
      localStorage.setItem(
        GITHUB_CONFIG_STORAGE_KEY,
        JSON.stringify(sanitizeGitHubConfig(githubConfig))
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [githubConfig]);

  useEffect(() => {
    try {
      // Persist only non-sensitive webhook routing rules (never secret URLs)
      localStorage.setItem(
        WEBHOOKS_STORAGE_KEY,
        JSON.stringify(sanitizeWebhookSubscriptions(webhookSubscriptions))
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [webhookSubscriptions]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/github/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { serverTokenConfigured?: boolean } | null) => {
        if (active && data && typeof data.serverTokenConfigured === 'boolean') {
          setServerGitHubTokenConfigured(data.serverTokenConfigured);
        }
      })
      .catch(() => {
        // Ignore status check error when offline
      });

    apiFetch('/api/webhooks/status')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: { slackEnvConfigured?: boolean; teamsEnvConfigured?: boolean } | null
        ) => {
          if (active && data) {
            setServerWebhookEnv({
              slackEnvConfigured: Boolean(data.slackEnvConfigured),
              teamsEnvConfigured: Boolean(data.teamsEnvConfigured),
            });
          }
        }
      )
      .catch(() => {
        // Ignore status check error when offline
      });
    return () => {
      active = false;
    };
  }, []);

  const allEvaluatedRepos = useMemo(
    () =>
      repos.map((repo) => ({
        repo,
        evaluation: evaluateRepoCompatibility(repo, policy),
      })),
    [repos, policy]
  );

  const filteredEvaluatedRepos = useMemo(
    () => filterAndSortRepos(repos, filters, policy, customTagMap),
    [repos, filters, policy, customTagMap]
  );

  const availableCustomTags = useMemo(() => {
    const repoIdSet = new Set(repos.map((r) => r.id));
    return collectAllCustomTags(customTagMap, repoIdSet);
  }, [customTagMap, repos]);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>(ALL_LANGUAGES);
    for (const r of repos) {
      if (r.language && r.language !== 'Unknown') set.add(r.language);
    }
    return Array.from(set).sort();
  }, [repos]);

  const availableFrameworks = useMemo(() => {
    const set = new Set<string>(ALL_FRAMEWORKS);
    for (const r of repos) {
      for (const fw of r.frameworks) set.add(fw);
    }
    return Array.from(set).sort();
  }, [repos]);

  const shortlistIds = useMemo(() => new Set(Object.keys(shortlist)), [shortlist]);
  const trackedRepoIds = useMemo(() => new Set(repos.map((r) => r.id)), [repos]);
  const forkedRepoIds = useMemo(
    () => new Set(Object.keys(workflowState.forks)),
    [workflowState.forks]
  );

  const shortlistEntries = useMemo(() => {
    return Object.values(shortlist)
      .map((entry) => {
        const evaluated = allEvaluatedRepos.find((r) => r.repo.id === entry.repoId);
        return evaluated ? { shortlist: entry, evaluated } : null;
      })
      .filter(
        (x): x is { shortlist: ShortlistEntry; evaluated: (typeof allEvaluatedRepos)[number] } =>
          x !== null
      );
  }, [shortlist, allEvaluatedRepos]);

  const adoptableCount = useMemo(
    () => allEvaluatedRepos.filter((r) => r.evaluation.status === 'adopt').length,
    [allEvaluatedRepos]
  );

  const enabledWebhookCount = useMemo(
    () => webhookSubscriptions.filter((s) => s.enabled).length,
    [webhookSubscriptions]
  );

  const inspectedItem = useMemo(
    () => allEvaluatedRepos.find((r) => r.repo.id === inspectedRepoId) ?? null,
    [allEvaluatedRepos, inspectedRepoId]
  );

  const handleUpdateFilters = useCallback((patch: Partial<RepoFilterState>) => {
    setFilters((prev) => ({
      ...prev,
      activePreset: patch.activePreset !== undefined ? patch.activePreset : null,
      ...patch,
    }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const handleToggleCustomTagFilter = useCallback((tag: string) => {
    setFilters((prev) => {
      const exists = prev.customTags.includes(tag);
      return {
        ...prev,
        activePreset: null,
        customTags: exists
          ? prev.customTags.filter((t) => t !== tag)
          : [...prev.customTags, tag],
      };
    });
  }, []);

  const handleAddCustomTag = useCallback(
    (repoId: string, rawTag: string): { ok: boolean; error?: string; addedTag?: string } => {
      const result = addCustomTag(customTagMap, repoId, rawTag);
      if (!result.addedTag) {
        return { ok: false, error: result.error };
      }
      setCustomTagMap(result.nextMap);
      return { ok: true, addedTag: result.addedTag };
    },
    [customTagMap]
  );

  const handleRemoveCustomTag = useCallback((repoId: string, tag: string) => {
    setCustomTagMap((prev) => {
      const nextMap = removeCustomTag(prev, repoId, tag);
      const stillUsed = Object.values(nextMap).some((tags) => tags.includes(tag));
      if (!stillUsed) {
        setFilters((prevFilters) =>
          prevFilters.customTags.includes(tag)
            ? {
                ...prevFilters,
                customTags: prevFilters.customTags.filter((t) => t !== tag),
              }
            : prevFilters
        );
      }
      return nextMap;
    });
  }, []);

  const handleFilterByCustomTagFromDrawer = useCallback((tag: string) => {
    setFilters((prev) => ({
      ...prev,
      activePreset: null,
      customTags: [tag],
    }));
    setActiveView('radar');
    setInspectedRepoId(null);
  }, []);

  const handleToggleShortlist = useCallback((repo: Repository) => {
    setShortlist((prev) => {
      const next = { ...prev };
      if (next[repo.id]) {
        delete next[repo.id];
      } else {
        next[repo.id] = {
          repoId: repo.id,
          decision: 'evaluating',
          notes: '',
          addedAt: new Date().toISOString().slice(0, 10),
        };
      }
      return next;
    });
  }, []);

  const handleSaveShortlist = useCallback(
    (repoId: string, decision: ShortlistDecision, notes: string) => {
      setShortlist((prev) => ({
        ...prev,
        [repoId]: {
          repoId,
          decision,
          notes,
          addedAt: prev[repoId]?.addedAt ?? new Date().toISOString().slice(0, 10),
        },
      }));
    },
    []
  );

  const handleRemoveShortlist = useCallback((repoId: string) => {
    setShortlist((prev) => {
      const next = { ...prev };
      delete next[repoId];
      return next;
    });
  }, []);

  const handleUpdateDecision = useCallback((repoId: string, decision: ShortlistDecision) => {
    setShortlist((prev) => {
      const existing = prev[repoId];
      if (!existing) return prev;
      return {
        ...prev,
        [repoId]: { ...existing, decision },
      };
    });
  }, []);

  const handleLocateHub = useCallback((repo: Repository) => {
    setFocusedMapRepo(repo);
    setActiveView('map');
  }, []);

  const handleClearFocusedRepo = useCallback(() => {
    setFocusedMapRepo(null);
  }, []);

  const handleToggleCompareRepo = useCallback((repoId: string) => {
    setCompareRepoIds((prev) => {
      if (prev.includes(repoId)) {
        return prev.filter((id) => id !== repoId);
      }
      if (prev.length >= 2) {
        return [prev[1], repoId];
      }
      return [...prev, repoId];
    });
  }, []);

  const handleOpenCompareModal = useCallback(() => {
    setCompareRepoIds((prev) => {
      if (prev.length >= 2) return prev;
      const first = prev[0] ?? filteredEvaluatedRepos[0]?.repo.id ?? repos[0]?.id;
      const second =
        filteredEvaluatedRepos.find((item) => item.repo.id !== first)?.repo.id ??
        repos.find((r) => r.id !== first)?.id;
      return [first, second].filter((id): id is string => Boolean(id));
    });
    setIsCompareModalOpen(true);
  }, [filteredEvaluatedRepos, repos]);

  const handleCompareWithRepo = useCallback(
    (repo: Repository) => {
      setCompareRepoIds((prev) => {
        const other =
          prev.find((id) => id !== repo.id) ??
          filteredEvaluatedRepos.find((item) => item.repo.id !== repo.id)?.repo.id ??
          repos.find((r) => r.id !== repo.id)?.id;
        return other ? [repo.id, other] : [repo.id];
      });
      setGitModalState((prev) => ({ ...prev, isOpen: false }));
      setIsCompareModalOpen(true);
    },
    [filteredEvaluatedRepos, repos]
  );

  const handleSwapCompareRepos = useCallback(() => {
    setCompareRepoIds((prev) => (prev.length >= 2 ? [prev[1], prev[0]] : prev));
  }, []);

  const handleOpenGitActions = useCallback((repo: Repository, mode: 'clone' | 'fork') => {
    setIsCompareModalOpen(false);
    setGitModalState({ isOpen: true, repo, mode });
  }, []);

  const handleApplyTriageRulesToCatalog = useCallback(() => {
    const evalResult = evaluateTriageRulesForRepos(
      allEvaluatedRepos,
      getPolicyTriageRules(policy),
      shortlist,
      { onlyUnshortlisted: true }
    );
    if (evalResult.matches.length === 0) {
      return { appliedShortlisted: 0, appliedRejected: 0 };
    }
    const applied = applyTriageMatchesToShortlist(shortlist, evalResult.matches, {
      overwriteExisting: false,
    });
    setShortlist(applied.nextShortlist);
    return {
      appliedShortlisted: applied.appliedShortlisted,
      appliedRejected: applied.appliedRejected,
    };
  }, [allEvaluatedRepos, policy, shortlist]);

  const handleTrackRepo = useCallback(
    (repo: Repository) => {
      setRepos((prev) => {
        if (prev.some((item) => item.id === repo.id)) return prev;
        return [repo, ...prev];
      });

      const triageResult = evaluateIncomingReposWithPolicyTriage([repo], policy, shortlist);
      if (triageResult.matches.length > 0) {
        const applied = applyTriageMatchesToShortlist(shortlist, triageResult.matches, {
          overwriteExisting: false,
        });
        if (applied.appliedShortlisted > 0 || applied.appliedRejected > 0) {
          setShortlist(applied.nextShortlist);
          const match = triageResult.matches[0];
          setSyncNotice(
            `Tracked ${repo.fullName} · Auto-${
              match.rule.action === 'shortlist' ? 'shortlisted' : 'rejected'
            } by policy rule "${match.rule.name}".`
          );
        }
      }
    },
    [policy, shortlist]
  );

  const handleRecordClone = useCallback((repoId: string) => {
    setWorkflowState((prev) => recordRepoClone(prev, repoId));
  }, []);

  const handleRecordFork = useCallback((repo: Repository, targetOrg: string) => {
    setWorkflowState((prev) => recordRepoFork(prev, repo, targetOrg));
  }, []);

  const handleRemoveFork = useCallback((repoId: string) => {
    setWorkflowState((prev) => removeRepoFork(prev, repoId));
  }, []);

  const dispatchSingleWebhook = useCallback(
    async (
      sub: WebhookSubscription,
      matchedRepos: WebhookAlertRepoPayload[],
      trigger: 'sync-discovery' | 'test'
    ): Promise<WebhookDeliveryLogEntry> => {
      const sessionUrl = sessionWebhookUrls[sub.id] ?? '';
      const hasServerEnv =
        sub.provider === 'slack'
          ? serverWebhookEnv.slackEnvConfigured
          : serverWebhookEnv.teamsEnvConfigured;
      const hasLiveTarget = sub.useServerSecret ? hasServerEnv : Boolean(sessionUrl);
      const timestamp = new Date().toISOString().replace('T', ' ').slice(11, 19) + ' UTC';

      try {
        const res = await apiFetch('/api/webhooks/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: sub.provider,
            trigger,
            organizationName: policy.organizationName,
            channelLabel: sub.channelLabel,
            includeRiskScores: sub.includeRiskScores,
            useServerSecret: sub.useServerSecret,
            webhookUrl: sub.useServerSecret ? undefined : sessionUrl || undefined,
            dryRun: !hasLiveTarget,
            repositories: matchedRepos,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          status?: 'delivered' | 'simulated' | 'failed';
          httpStatus?: number;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          return {
            id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            subscriptionId: sub.id,
            subscriptionName: sub.name,
            provider: sub.provider,
            trigger,
            status: 'failed',
            matchedCount: matchedRepos.length,
            detail: data.error || `Dispatch failed with HTTP ${res.status}.`,
            timestamp,
          };
        }

        const isSimulated = data.status === 'simulated';
        return {
          id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          subscriptionId: sub.id,
          subscriptionName: sub.name,
          provider: sub.provider,
          trigger,
          status: isSimulated ? 'simulated' : 'delivered',
          matchedCount: matchedRepos.length,
          detail: isSimulated
            ? `Validated ${sub.provider === 'slack' ? 'Slack Block Kit' : 'Teams Adaptive Card'} payload in dry-run mode (configure URL or server secret for live delivery).`
            : `Delivered ${matchedRepos.length} policy-matching ${
                matchedRepos.length === 1 ? 'repository' : 'repositories'
              } to ${sub.channelLabel} (HTTP ${data.httpStatus ?? 200}).`,
          timestamp,
        };
      } catch {
        return {
          id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          subscriptionId: sub.id,
          subscriptionName: sub.name,
          provider: sub.provider,
          trigger,
          status: 'failed',
          matchedCount: matchedRepos.length,
          detail: 'Unable to reach /api/webhooks/dispatch.',
          timestamp,
        };
      }
    },
    [policy.organizationName, serverWebhookEnv, sessionWebhookUrls]
  );

  const dispatchWebhooksForDiscoveredRepos = useCallback(
    async (discoveredRepos: Repository[]): Promise<number> => {
      if (discoveredRepos.length === 0) return 0;
      const activeSyncSubs = webhookSubscriptions.filter((s) => s.enabled && s.notifyOnSync);
      if (activeSyncSubs.length === 0) return 0;

      const newLogs: WebhookDeliveryLogEntry[] = [];
      for (const sub of activeSyncSubs) {
        const matched = selectWebhookMatchingRepos(discoveredRepos, policy, sub);
        if (matched.length === 0) continue;
        const logEntry = await dispatchSingleWebhook(sub, matched, 'sync-discovery');
        newLogs.push(logEntry);
      }

      if (newLogs.length > 0) {
        setWebhookDeliveryLogs((prev) => [...newLogs, ...prev].slice(0, 30));
      }
      return newLogs.length;
    },
    [dispatchSingleWebhook, policy, webhookSubscriptions]
  );

  const handleAddWebhookSubscription = useCallback(
    (sub: WebhookSubscription, sessionUrl?: string) => {
      setWebhookSubscriptions((prev) => [sub, ...prev].slice(0, 12));
      if (sessionUrl) {
        setSessionWebhookUrls((prev) => ({ ...prev, [sub.id]: sessionUrl }));
      }
    },
    []
  );

  const handleUpdateWebhookSubscription = useCallback(
    (id: string, patch: Partial<WebhookSubscription>) => {
      setWebhookSubscriptions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const handleDeleteWebhookSubscription = useCallback((id: string) => {
    setWebhookSubscriptions((prev) => prev.filter((item) => item.id !== id));
    setSessionWebhookUrls((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const handleSetSessionWebhookUrl = useCallback((id: string, url: string) => {
    setSessionWebhookUrls((prev) => {
      const next = { ...prev };
      if (!url) {
        delete next[id];
      } else {
        next[id] = url;
      }
      return next;
    });
  }, []);

  const handleTestWebhookSubscription = useCallback(
    async (sub: WebhookSubscription) => {
      const matched = selectWebhookMatchingRepos(repos, policy, sub);
      const sampleRepos =
        matched.length > 0
          ? matched.slice(0, 3)
          : evaluatedReposToAlertPayloads(allEvaluatedRepos, 2);
      const logEntry = await dispatchSingleWebhook(sub, sampleRepos, 'test');
      setWebhookDeliveryLogs((prev) => [logEntry, ...prev].slice(0, 30));
    },
    [allEvaluatedRepos, dispatchSingleWebhook, policy, repos]
  );

  const handleSimulatePolicyMatchSync = useCallback(async () => {
    const adoptRepos = allEvaluatedRepos
      .filter((item) => item.evaluation.status === 'adopt')
      .map((item) => item.repo);
    const candidates = adoptRepos.length > 0 ? adoptRepos.slice(0, 4) : repos.slice(0, 4);
    const dispatchedCount = await dispatchWebhooksForDiscoveredRepos(candidates);
    setSyncNotice(
      dispatchedCount > 0
        ? `Policy-match sync simulation dispatched ${dispatchedCount} webhook ${
            dispatchedCount === 1 ? 'alert' : 'alerts'
          }.`
        : 'No enabled webhook subscriptions matched the simulated policy discovery batch.'
    );
  }, [allEvaluatedRepos, dispatchWebhooksForDiscoveredRepos, repos]);

  const handleSyncGitHub = useCallback(async () => {
    if (preferences.offlineMode || !preferences.cloudEnrichment) {
      setSyncNotice(
        'Offline mode is enabled. Turn off Offline mode and enable Optional cloud enrichment in Preferences to sync GitHub.'
      );
      return;
    }

    setIsSyncing(true);
    setSyncNotice(null);

    try {
      const sinceDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const langQuery =
        filters.language !== 'all' ? ` language:${filters.language}` : '';
      const q = `pushed:>=${sinceDate} stars:>=3000${langQuery}`;
      const url = `/api/github/search?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=12`;

      const response = await apiFetch(url, { sessionGitHubToken });
      const payload = (await response.json()) as {
        items?: GitHubSearchRepoItem[];
        error?: string;
        authSource?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || `GitHub API responded with status ${response.status}`);
      }

      const items = Array.isArray(payload.items) ? payload.items : [];

      if (items.length === 0) {
        setSyncNotice('GitHub sync completed with no new repositories matching current filter.');
        return;
      }

      const mapped = items.map((item) => mapGitHubApiRepo(item));
      const existingIds = new Set(repos.map((r) => r.id));
      const newlyDiscovered = mapped.filter((liveRepo) => !existingIds.has(liveRepo.id));

      setRepos((prev) => {
        const byId: Record<string, Repository> = {};
        for (const r of prev) byId[r.id] = r;
        for (const liveRepo of mapped) {
          if (!byId[liveRepo.id]) {
            byId[liveRepo.id] = liveRepo;
          } else {
            // Preserve curated richer framework & hub metadata while updating live star/fork counts
            byId[liveRepo.id] = {
              ...byId[liveRepo.id],
              stars: liveRepo.stars,
              forks: liveRepo.forks,
              openIssues: liveRepo.openIssues,
              daysSinceLastCommit: liveRepo.daysSinceLastCommit,
            };
          }
        }
        return Object.values(byId);
      });

      let autoShortlisted = 0;
      let autoRejected = 0;
      if (newlyDiscovered.length > 0) {
        const triageResult = evaluateIncomingReposWithPolicyTriage(
          newlyDiscovered,
          policy,
          shortlist
        );
        if (triageResult.matches.length > 0) {
          const applied = applyTriageMatchesToShortlist(shortlist, triageResult.matches, {
            overwriteExisting: false,
          });
          autoShortlisted = applied.appliedShortlisted;
          autoRejected = applied.appliedRejected;
          if (autoShortlisted > 0 || autoRejected > 0) {
            setShortlist(applied.nextShortlist);
          }
        }
      }

      const webhooksDispatched =
        newlyDiscovered.length > 0
          ? await dispatchWebhooksForDiscoveredRepos(newlyDiscovered)
          : 0;

      const authSuffix =
        payload.authSource === 'session-token' || payload.authSource === 'server-env'
          ? ' (authenticated)'
          : '';
      const triageParts: string[] = [];
      if (autoShortlisted > 0) triageParts.push(`${autoShortlisted} auto-shortlisted`);
      if (autoRejected > 0) triageParts.push(`${autoRejected} auto-rejected`);
      const triageSuffix =
        triageParts.length > 0 ? ` · Policy triage: ${triageParts.join(', ')}` : '';
      const webhookSuffix =
        webhooksDispatched > 0
          ? ` · Dispatched ${webhooksDispatched} webhook ${
              webhooksDispatched === 1 ? 'alert' : 'alerts'
            }.`
          : '';

      setSyncNotice(
        newlyDiscovered.length > 0
          ? `Synced ${items.length} live GitHub repositories${authSuffix} (${newlyDiscovered.length} newly added)${triageSuffix}${webhookSuffix}`
          : `Refreshed star and commit metrics for ${items.length} live GitHub repositories${authSuffix}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setSyncNotice(
        msg
          ? `${msg} Displaying curated trending catalog.`
          : 'Live GitHub API rate limit or offline environment detected - displaying curated trending catalog.'
      );
    } finally {
      setIsSyncing(false);
    }
  }, [
    dispatchWebhooksForDiscoveredRepos,
    filters.language,
    policy,
    preferences.cloudEnrichment,
    preferences.offlineMode,
    repos,
    sessionGitHubToken,
    shortlist,
  ]);

  const currentMeta = VIEW_TITLES[activeView];

  return (
    <div className="min-h-screen flex flex-col carbon-canvas text-slate-900 dark:text-slate-100 transition-colors duration-150">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50/90 dark:bg-amber-950/75 backdrop-blur-md border-b border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800 dark:hover:text-amber-200"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex flex-1 min-w-0">
        <Sidebar
          activeView={activeView}
          onSelectView={setActiveView}
          shortlistCount={shortlistEntries.length}
          enabledWebhookCount={enabledWebhookCount}
          adoptableCount={adoptableCount}
          totalCount={repos.length}
          policy={policy}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          themePreference={themePreference}
          onChangeThemePreference={setThemePreference}
        />

        <div className="flex-1 flex flex-col min-w-0">
          {/* Sticky Top Bar Contract: Breadcrumb on left, compact actions on right */}
          <header className="sticky top-0 z-30 h-16 liquid-glass-chrome border-b border-slate-200/70 dark:border-white/10 px-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 transition-colors min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Menu className="w-5 h-5" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
                  OSS Radar
                </span>
                <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {currentMeta.crumb}
                </span>
              </nav>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                data-testid="header-calm-toggle"
                aria-pressed={calmMode}
                onClick={() => setCalmMode((c) => !c)}
                title="Toggle Calm Mode (reduced motion and softer contrast)"
                className={`inline-flex items-center gap-1 px-2 py-1.5 sm:px-2.5 sm:py-2 text-xs font-medium liquid-glass-btn rounded-lg shrink-0 ${
                  calmMode ? 'text-emerald-600 dark:text-emerald-300 ring-1 ring-emerald-500/40' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <span>{calmMode ? 'Calm On' : 'Calm'}</span>
              </button>
              <button
                type="button"
                data-testid="header-theme-toggle"
                onClick={handleToggleQuickTheme}
                aria-label={effectiveTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={effectiveTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex items-center justify-center p-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 liquid-glass-btn rounded-lg shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {effectiveTheme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsPreferencesOpen(true)}
                aria-label="Open desktop preferences"
                title="Desktop preferences"
                className="inline-flex items-center justify-center p-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 liquid-glass-btn rounded-lg shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Settings2 className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setIsGitHubConfigOpen(true)}
                aria-label="Open GitHub CLI and token settings"
                className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span className="hidden md:inline">GitHub Config</span>
                <span className="hidden sm:inline px-1.5 py-0.5 font-mono text-[11px] bg-slate-200/70 text-slate-700 dark:bg-white/10 dark:text-slate-200 rounded">
                  {githubConfig.cliTool}
                </span>
                {(Boolean(sessionGitHubToken) || serverGitHubTokenConfigured) && (
                  <KeyRound
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-label="GitHub token configured"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setGitModalState({ isOpen: true, repo: null, mode: 'search' })}
                aria-label="Search and Clone repositories"
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Search className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span className="hidden sm:inline">Search &amp; Clone</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSyncGitHub()}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-white liquid-glass-primary disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{isSyncing ? 'Syncing GitHub...' : 'Sync GitHub'}</span>
                <span className="sm:hidden">{isSyncing ? 'Syncing' : 'Sync'}</span>
              </button>
            </div>
          </header>

          <main className="flex-1 px-3 sm:px-5 lg:px-6 py-5 lg:py-6 max-w-[96%] w-full mx-auto space-y-6">
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {currentMeta.heading}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-4xl">
                  {currentMeta.subtitle}
                </p>
              </div>
              {(activeView === 'analytics' || activeView === 'policy') && (
                <LicenseRiskHeaderSummary
                  allEvaluatedRepos={allEvaluatedRepos}
                  className="w-full xl:w-auto xl:min-w-[430px] xl:max-w-[480px] shrink-0"
                />
              )}
            </div>

            {syncNotice && (
              <div
                role="status"
                className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs liquid-glass rounded-lg text-slate-700 dark:text-slate-300"
              >
                <span>{syncNotice}</span>
                <button
                  type="button"
                  onClick={() => setSyncNotice(null)}
                  className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 font-medium whitespace-nowrap"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeView === 'radar' && (
              <RepoTable
                evaluatedRepos={filteredEvaluatedRepos}
                allEvaluatedRepos={allEvaluatedRepos}
                policy={policy}
                onOpenPolicyView={() => setActiveView('policy')}
                filters={filters}
                onUpdateFilters={handleUpdateFilters}
                onResetFilters={handleResetFilters}
                availableLanguages={availableLanguages}
                availableFrameworks={availableFrameworks}
                availableCustomTags={availableCustomTags}
                customTagMap={customTagMap}
                onToggleCustomTagFilter={handleToggleCustomTagFilter}
                onAddCustomTag={handleAddCustomTag}
                onRemoveCustomTag={handleRemoveCustomTag}
                shortlistIds={shortlistIds}
                onToggleShortlist={handleToggleShortlist}
                onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
                onLocateHub={handleLocateHub}
                compareRepoIds={compareRepoIds}
                onToggleCompareRepo={handleToggleCompareRepo}
                onClearCompare={() => setCompareRepoIds([])}
                onOpenCompareModal={handleOpenCompareModal}
                onOpenGitActions={handleOpenGitActions}
                forkedRepoIds={forkedRepoIds}
                isSyncing={isSyncing}
              />
            )}

            {activeView === 'analytics' && (
              <LazyAnalyticsView
                allEvaluatedRepos={allEvaluatedRepos}
                shortlistEntries={shortlistEntries}
                onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
                onBrowseRadar={() => setActiveView('radar')}
              />
            )}

            {activeView === 'matrix' && (
              <LazyLicenseMatrixView
                allEvaluatedRepos={allEvaluatedRepos}
                shortlist={shortlist}
                policy={policy}
                onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
                onToggleShortlist={handleToggleShortlist}
                onOpenSbomModal={(format = 'cyclonedx', dataset = 'catalog-adoptable') =>
                  setSbomModalState({ isOpen: true, format, dataset })
                }
                onOpenPolicyEditor={() => setActiveView('policy')}
                onOpenEnterpriseCopyleftMatrix={() => setActiveView('enterprise-matrix')}
              />
            )}

            {activeView === 'enterprise-matrix' && (
              <LazyEnterpriseCopyleftMatrixView
                allEvaluatedRepos={allEvaluatedRepos}
                shortlist={shortlist}
                policy={policy}
                onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
                onToggleShortlist={handleToggleShortlist}
                onOpenSbomModal={(format = 'cyclonedx', dataset = 'catalog-adoptable') =>
                  setSbomModalState({ isOpen: true, format, dataset })
                }
                onOpenPolicyEditor={() => setActiveView('policy')}
                onOpenGeneralLicenseMatrix={() => setActiveView('matrix')}
              />
            )}

            {activeView === 'policy' && (
              <PolicyEditorView
                policy={policy}
                onChangePolicy={setPolicy}
                onResetPolicy={() => setPolicy(DEFAULT_ECOSYSTEM_POLICY)}
                allEvaluatedRepos={allEvaluatedRepos}
                shortlist={shortlist}
                onApplyTriageRules={handleApplyTriageRulesToCatalog}
              />
            )}

            {activeView === 'shortlist' && (
              <ShortlistView
                entries={shortlistEntries}
                allEvaluatedRepos={allEvaluatedRepos}
                policy={policy}
                onUpdateDecision={handleUpdateDecision}
                onRemove={handleRemoveShortlist}
                onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
                onBrowseRadar={() => setActiveView('radar')}
              />
            )}

            {activeView === 'webhooks' && (
              <WebhookConfigView
                subscriptions={webhookSubscriptions}
                sessionWebhookUrls={sessionWebhookUrls}
                serverWebhookEnv={serverWebhookEnv}
                deliveryLogs={webhookDeliveryLogs}
                allEvaluatedRepos={allEvaluatedRepos}
                allRepos={repos}
                policy={policy}
                onAddSubscription={handleAddWebhookSubscription}
                onUpdateSubscription={handleUpdateWebhookSubscription}
                onDeleteSubscription={handleDeleteWebhookSubscription}
                onSetSessionWebhookUrl={handleSetSessionWebhookUrl}
                onTestSubscription={handleTestWebhookSubscription}
                onSimulatePolicyMatchSync={handleSimulatePolicyMatchSync}
                onClearDeliveryLogs={() => setWebhookDeliveryLogs([])}
              />
            )}

            {activeView === 'map' && (
              <LazyEcosystemMapView
                evaluatedRepos={allEvaluatedRepos}
                focusedRepo={focusedMapRepo}
                onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
                onClearFocusedRepo={handleClearFocusedRepo}
              />
            )}
          </main>
        </div>
      </div>

      <RepoInspectorDrawer
        repo={inspectedItem?.repo ?? null}
        evaluation={inspectedItem?.evaluation ?? null}
        shortlistEntry={inspectedItem ? shortlist[inspectedItem.repo.id] : undefined}
        customTags={inspectedItem ? (customTagMap[inspectedItem.repo.id] ?? []) : []}
        sessionGitHubToken={sessionGitHubToken}
        organizationName={policy.organizationName}
        onClose={() => setInspectedRepoId(null)}
        onSaveShortlist={handleSaveShortlist}
        onRemoveShortlist={handleRemoveShortlist}
        onLocateHub={handleLocateHub}
        onAddCustomTag={handleAddCustomTag}
        onRemoveCustomTag={handleRemoveCustomTag}
        onFilterByCustomTag={handleFilterByCustomTagFromDrawer}
        onCompareRepo={handleCompareWithRepo}
        onOpenGitActions={handleOpenGitActions}
      />

      <RepoComparisonModal
        isOpen={isCompareModalOpen}
        leftRepoId={compareRepoIds[0] ?? null}
        rightRepoId={compareRepoIds[1] ?? null}
        allEvaluatedRepos={allEvaluatedRepos}
        onChangeLeft={(repoId) =>
          setCompareRepoIds((prev) => [repoId, prev[1] ?? repos.find((r) => r.id !== repoId)?.id ?? repoId])
        }
        onChangeRight={(repoId) =>
          setCompareRepoIds((prev) => [prev[0] ?? repos.find((r) => r.id !== repoId)?.id ?? repoId, repoId])
        }
        onSwap={handleSwapCompareRepos}
        onClose={() => setIsCompareModalOpen(false)}
        onOpenGitActions={handleOpenGitActions}
      />

      <GitSearchModal
        isOpen={gitModalState.isOpen}
        initialRepo={gitModalState.repo}
        initialMode={gitModalState.mode}
        allEvaluatedRepos={allEvaluatedRepos}
        policy={policy}
        githubConfig={githubConfig}
        preferences={preferences}
        sessionGitHubToken={sessionGitHubToken}
        workflowState={workflowState}
        trackedRepoIds={trackedRepoIds}
        onClose={() => setGitModalState((prev) => ({ ...prev, isOpen: false }))}
        onOpenGitHubConfig={() => setIsGitHubConfigOpen(true)}
        onOpenPreferences={() => setIsPreferencesOpen(true)}
        onTrackRepo={handleTrackRepo}
        onRecordClone={handleRecordClone}
        onRecordFork={handleRecordFork}
        onRemoveFork={handleRemoveFork}
        onCompareWithRepo={handleCompareWithRepo}
      />

      <GitHubConfigModal
        isOpen={isGitHubConfigOpen}
        config={githubConfig}
        sessionToken={sessionGitHubToken}
        serverTokenConfigured={serverGitHubTokenConfigured}
        onSave={(nextConfig, nextSessionToken) => {
          setGitHubConfig(nextConfig);
          setSessionGitHubToken(nextSessionToken);
        }}
        onClose={() => setIsGitHubConfigOpen(false)}
      />

      <PreferencesModal
        isOpen={isPreferencesOpen}
        preferences={preferences}
        onSave={(next) => {
          setPreferences(next);
          void savePreferences(next)
            .then((stored) => setPreferences(stored))
            .catch(() => {
              setSyncNotice('Preferences were applied for this session but could not be written to disk.');
            });
        }}
        onClose={() => setIsPreferencesOpen(false)}
      />

      <LazySbomExportModal
        isOpen={sbomModalState.isOpen}
        entries={shortlistEntries}
        allEvaluatedRepos={allEvaluatedRepos}
        policy={policy}
        initialFormat={sbomModalState.format}
        initialDataset={sbomModalState.dataset}
        onInspectRepo={(repo) => setInspectedRepoId(repo.id)}
        onClose={() => setSbomModalState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
