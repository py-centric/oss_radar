import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { EcosystemPolicy, Repository } from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import {
  buildSlackAlertPayload,
  buildTeamsAlertPayload,
  evaluatedReposToAlertPayloads,
  maskWebhookUrl,
  selectWebhookMatchingRepos,
  validateWebhookUrl,
  type WebhookDeliveryLogEntry,
  type WebhookMatchPolicy,
  type WebhookProvider,
  type WebhookSubscription,
} from '../utils/webhooks';

interface WebhookConfigViewProps {
  subscriptions: WebhookSubscription[];
  sessionWebhookUrls: Record<string, string>;
  serverWebhookEnv: {
    slackEnvConfigured: boolean;
    teamsEnvConfigured: boolean;
  };
  deliveryLogs: WebhookDeliveryLogEntry[];
  allEvaluatedRepos: EvaluatedRepository[];
  allRepos: Repository[];
  policy: EcosystemPolicy;
  onAddSubscription: (subscription: WebhookSubscription, sessionUrl?: string) => void;
  onUpdateSubscription: (id: string, patch: Partial<WebhookSubscription>) => void;
  onDeleteSubscription: (id: string) => void;
  onSetSessionWebhookUrl: (id: string, url: string) => void;
  onTestSubscription: (subscription: WebhookSubscription) => Promise<void>;
  onSimulatePolicyMatchSync: () => Promise<void>;
  onClearDeliveryLogs: () => void;
}

export function WebhookConfigView({
  subscriptions,
  sessionWebhookUrls,
  serverWebhookEnv,
  deliveryLogs,
  allEvaluatedRepos,
  allRepos,
  policy,
  onAddSubscription,
  onUpdateSubscription,
  onDeleteSubscription,
  onSetSessionWebhookUrl,
  onTestSubscription,
  onSimulatePolicyMatchSync,
  onClearDeliveryLogs,
}: WebhookConfigViewProps) {
  const [selectedPreviewId, setSelectedPreviewId] = useState<string>(
    subscriptions[0]?.id ?? ''
  );
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newProvider, setNewProvider] = useState<WebhookProvider>('slack');
  const [newChannelLabel, setNewChannelLabel] = useState('#oss-discovery-feed');
  const [newMatchPolicy, setNewMatchPolicy] = useState<WebhookMatchPolicy>('adopt-only');
  const [newMinStars, setNewMinStars] = useState('5000');
  const [newUseServerSecret, setNewUseServerSecret] = useState(false);
  const [newSessionUrl, setNewSessionUrl] = useState('');
  const [createUrlError, setCreateUrlError] = useState<string | null>(null);

  // Per-subscription inline URL editor state
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>({});
  const [urlErrors, setUrlErrors] = useState<Record<string, string | null>>({});
  const [busySubId, setBusySubId] = useState<string | null>(null);
  const [isSimulatingSync, setIsSimulatingSync] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const enabledCount = subscriptions.filter((s) => s.enabled).length;
  const adoptableCount = useMemo(
    () => allEvaluatedRepos.filter((r) => r.evaluation.status === 'adopt').length,
    [allEvaluatedRepos]
  );

  const activePreviewSub = useMemo(() => {
    return (
      subscriptions.find((s) => s.id === selectedPreviewId) ??
      subscriptions[0] ??
      null
    );
  }, [subscriptions, selectedPreviewId]);

  const previewRepos = useMemo(() => {
    if (!activePreviewSub) return evaluatedReposToAlertPayloads(allEvaluatedRepos, 2);
    const matched = selectWebhookMatchingRepos(allRepos, policy, activePreviewSub);
    if (matched.length > 0) return matched.slice(0, 3);
    return evaluatedReposToAlertPayloads(allEvaluatedRepos, 2);
  }, [activePreviewSub, allRepos, allEvaluatedRepos, policy]);

  const previewPayload = useMemo(() => {
    if (!activePreviewSub) return null;
    const params = {
      organizationName: policy.organizationName,
      channelLabel: activePreviewSub.channelLabel,
      trigger: 'sync-discovery' as const,
      repositories: previewRepos,
      includeRiskScores: activePreviewSub.includeRiskScores,
    };
    return activePreviewSub.provider === 'slack'
      ? buildSlackAlertPayload(params)
      : buildTeamsAlertPayload(params);
  }, [activePreviewSub, policy.organizationName, previewRepos]);

  const formattedPayloadJson = useMemo(
    () => (previewPayload ? JSON.stringify(previewPayload, null, 2) : ''),
    [previewPayload]
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateUrlError(null);

    const trimmedUrl = newSessionUrl.trim();
    if (!newUseServerSecret && trimmedUrl) {
      const check = validateWebhookUrl(trimmedUrl, newProvider);
      if (!check.valid) {
        setCreateUrlError(check.error ?? 'Invalid webhook URL.');
        return;
      }
    }

    const id = `wh-${newProvider}-${Date.now().toString(36)}`;
    const parsedMinStars = Math.max(0, Math.min(250000, Math.round(Number(newMinStars) || 0)));
    const created: WebhookSubscription = {
      id,
      name:
        newName.trim() ||
        (newProvider === 'slack' ? 'Slack OSPO Discovery Alert' : 'Teams Compliance Alert'),
      provider: newProvider,
      channelLabel:
        newChannelLabel.trim() ||
        (newProvider === 'slack' ? '#oss-alerts' : 'Engineering Compliance'),
      enabled: true,
      matchPolicy: newMatchPolicy,
      minStars: parsedMinStars,
      notifyOnSync: true,
      includeRiskScores: true,
      useServerSecret: newUseServerSecret,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    onAddSubscription(created, !newUseServerSecret && trimmedUrl ? trimmedUrl : undefined);
    setSelectedPreviewId(id);
    setNewName('');
    setNewSessionUrl('');
    setCreateUrlError(null);
    setShowCreateForm(false);
  };

  const handleSaveInlineUrl = (sub: WebhookSubscription) => {
    const raw = (draftUrls[sub.id] ?? '').trim();
    if (!raw) {
      setUrlErrors((prev) => ({ ...prev, [sub.id]: 'Enter an HTTPS webhook URL first.' }));
      return;
    }
    const validation = validateWebhookUrl(raw, sub.provider);
    if (!validation.valid || !validation.normalizedUrl) {
      setUrlErrors((prev) => ({
        ...prev,
        [sub.id]: validation.error ?? 'Webhook URL is not allowed.',
      }));
      return;
    }
    setUrlErrors((prev) => ({ ...prev, [sub.id]: null }));
    onSetSessionWebhookUrl(sub.id, validation.normalizedUrl);
    setDraftUrls((prev) => ({ ...prev, [sub.id]: '' }));
  };

  const handleTriggerTest = async (sub: WebhookSubscription) => {
    setBusySubId(sub.id);
    setSelectedPreviewId(sub.id);
    try {
      await onTestSubscription(sub);
    } finally {
      setBusySubId(null);
    }
  };

  const handleSimulateSync = async () => {
    setIsSimulatingSync(true);
    try {
      await onSimulatePolicyMatchSync();
    } finally {
      setIsSimulatingSync(false);
    }
  };

  const handleCopyPayload = async () => {
    if (!formattedPayloadJson) return;
    try {
      await navigator.clipboard.writeText(formattedPayloadJson);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      setCopiedPayload(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top KPI & Actions Strip */}
      <section className="liquid-glass rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Active Webhooks</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {enabledCount} / {subscriptions.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Policy-Matching Repos</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {adoptableCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Server Secrets</p>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1">
              Slack:{' '}
              <span className={serverWebhookEnv.slackEnvConfigured ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                {serverWebhookEnv.slackEnvConfigured ? 'Configured' : 'Session URL'}
              </span>
              {' · '}Teams:{' '}
              <span className={serverWebhookEnv.teamsEnvConfigured ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                {serverWebhookEnv.teamsEnvConfigured ? 'Configured' : 'Session URL'}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Deliveries Logged</p>
            <p
              data-testid="webhook-delivery-count"
              className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
            >
              {deliveryLogs.length}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center shrink-0">
          <button
            type="button"
            onClick={() => void handleSimulateSync()}
            disabled={isSimulatingSync || enabledCount === 0}
            data-testid="simulate-sync-webhook-btn"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            {isSimulatingSync ? 'Dispatching...' : 'Simulate Policy-Match Sync'}
          </button>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            data-testid="add-webhook-btn"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Webhook
          </button>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Create Form + Webhook Subscription Cards */}
        <div className="xl:col-span-7 space-y-4">
          {showCreateForm && (
            <form
              onSubmit={handleCreateSubmit}
              data-testid="create-webhook-form"
              className="liquid-glass border-blue-400/50 dark:border-blue-500/40 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-white/[0.08] pb-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    New Webhook Alert Destination
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Dispatch Slack Block Kit or Microsoft Teams Adaptive Cards when sync discovers policy-compliant repositories.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="new-wh-provider" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Provider
                  </label>
                  <select
                    id="new-wh-provider"
                    value={newProvider}
                    onChange={(e) => {
                      const next = e.target.value as WebhookProvider;
                      setNewProvider(next);
                      setNewChannelLabel(
                        next === 'slack' ? '#oss-discovery-feed' : 'Engineering · Teams'
                      );
                      setCreateUrlError(null);
                    }}
                    className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="slack">Slack Incoming Webhook</option>
                    <option value="teams">Microsoft Teams Webhook / Workflow</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="new-wh-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Alert Rule Name
                  </label>
                  <input
                    id="new-wh-name"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={
                      newProvider === 'slack' ? 'OSPO Slack Feed' : 'Platform Teams Alerts'
                    }
                    className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="new-wh-channel" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Target Channel Label
                  </label>
                  <input
                    id="new-wh-channel"
                    type="text"
                    value={newChannelLabel}
                    onChange={(e) => setNewChannelLabel(e.target.value)}
                    placeholder="#oss-compliance-alerts"
                    className="w-full h-9 px-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="new-wh-policy" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Policy Match Trigger
                  </label>
                  <select
                    id="new-wh-policy"
                    value={newMatchPolicy}
                    onChange={(e) => setNewMatchPolicy(e.target.value as WebhookMatchPolicy)}
                    className="w-full h-9 px-2.5 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="adopt-only">Ready to Adopt only</option>
                    <option value="adopt-and-review">Adopt + Needs Review</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="new-wh-stars" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Minimum Repository Stars
                  </label>
                  <input
                    id="new-wh-stars"
                    type="number"
                    min={0}
                    max={250000}
                    step={500}
                    value={newMinStars}
                    onChange={(e) => setNewMinStars(e.target.value)}
                    className="w-full h-9 px-3 font-mono text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newUseServerSecret}
                      onChange={(e) => {
                        setNewUseServerSecret(e.target.checked);
                        setCreateUrlError(null);
                      }}
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                    />
                    Use server secret ({newProvider === 'slack' ? 'SLACK_WEBHOOK_URL' : 'TEAMS_WEBHOOK_URL'})
                  </label>
                </div>
              </div>

              {!newUseServerSecret && (
                <div>
                  <label htmlFor="new-wh-url" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Session Webhook URL (optional for dry-run preview; kept in memory only)
                  </label>
                  <input
                    id="new-wh-url"
                    type="url"
                    value={newSessionUrl}
                    onChange={(e) => {
                      setNewSessionUrl(e.target.value);
                      setCreateUrlError(null);
                    }}
                    placeholder={
                      newProvider === 'slack'
                        ? 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXX'
                        : 'https://contoso.webhook.office.com/webhookb2/...'
                    }
                    className="w-full h-9 px-3 font-mono text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                  />
                  {createUrlError && (
                    <p role="alert" className="mt-1.5 text-xs text-red-700 dark:text-red-400">
                      {createUrlError}
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setCreateUrlError(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium text-white liquid-glass-primary rounded-lg"
                >
                  Save Webhook Rule
                </button>
              </div>
            </form>
          )}

          {subscriptions.length === 0 ? (
            <section className="liquid-glass rounded-xl px-6 py-12 text-center space-y-2.5">
              <Bell className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                No webhook destinations configured
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Add a Slack or Microsoft Teams incoming webhook to alert your engineering or OSPO channel whenever sync discovers repositories matching your active ecosystem policy.
              </p>
            </section>
          ) : (
            subscriptions.map((sub) => {
              const sessionUrl = sessionWebhookUrls[sub.id] ?? '';
              const hasServerEnv =
                sub.provider === 'slack'
                  ? serverWebhookEnv.slackEnvConfigured
                  : serverWebhookEnv.teamsEnvConfigured;
              const hasLiveTarget = sub.useServerSecret ? hasServerEnv : Boolean(sessionUrl);
              const matchedCount = selectWebhookMatchingRepos(allRepos, policy, sub).length;
              const isSelectedPreview = activePreviewSub?.id === sub.id;
              const inlineError = urlErrors[sub.id];

              return (
                <section
                  key={sub.id}
                  data-testid={`webhook-card-${sub.id}`}
                  className={`liquid-glass rounded-xl p-5 space-y-4 transition-colors ${
                    isSelectedPreview ? 'border-blue-400/70 dark:border-blue-400/50' : ''
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {sub.provider === 'slack' ? 'Slack' : 'Microsoft Teams'}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-600 dark:text-slate-300 truncate">{sub.channelLabel}</span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {sub.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateSubscription(sub.id, { enabled: !sub.enabled })}
                        aria-pressed={sub.enabled}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          sub.enabled
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {sub.enabled ? 'Enabled' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSubscription(sub.id)}
                        aria-label={`Delete ${sub.name} webhook`}
                        className="p-2 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Policy Filter Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor={`wh-policy-${sub.id}`}
                        className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Policy Compliance Trigger
                      </label>
                      <select
                        id={`wh-policy-${sub.id}`}
                        value={sub.matchPolicy}
                        onChange={(e) =>
                          onUpdateSubscription(sub.id, {
                            matchPolicy: e.target.value as WebhookMatchPolicy,
                          })
                        }
                        className="w-full h-9 px-2.5 text-xs font-medium liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                      >
                        <option value="adopt-only">Ready to Adopt only</option>
                        <option value="adopt-and-review">Adopt + Needs Review</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor={`wh-stars-${sub.id}`}
                        className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Minimum Stars
                      </label>
                      <input
                        id={`wh-stars-${sub.id}`}
                        type="number"
                        min={0}
                        max={250000}
                        step={500}
                        value={sub.minStars}
                        onChange={(e) =>
                          onUpdateSubscription(sub.id, {
                            minStars: Math.max(0, Math.min(250000, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-9 px-3 font-mono text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700 dark:text-slate-300">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sub.notifyOnSync}
                        onChange={(e) =>
                          onUpdateSubscription(sub.id, { notifyOnSync: e.target.checked })
                        }
                        className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                      />
                      Auto-dispatch on GitHub sync discovery
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sub.includeRiskScores}
                        onChange={(e) =>
                          onUpdateSubscription(sub.id, { includeRiskScores: e.target.checked })
                        }
                        className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                      />
                      Include maintainer risk &amp; BDFL status
                    </label>
                  </div>

                  {/* Delivery Target & Secret Security Controls */}
                  <div className="liquid-glass-sub rounded-lg p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        Delivery Endpoint
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sub.useServerSecret}
                          onChange={(e) =>
                            onUpdateSubscription(sub.id, { useServerSecret: e.target.checked })
                          }
                          className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                        />
                        Use server secret (
                        <span className="font-mono text-[11px]">
                          {sub.provider === 'slack' ? 'SLACK_WEBHOOK_URL' : 'TEAMS_WEBHOOK_URL'}
                        </span>
                        )
                      </label>
                    </div>

                    {sub.useServerSecret ? (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {hasServerEnv ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                            Server secret configured - live dispatches route strictly through the server.
                          </span>
                        ) : (
                          <span>
                            Add{' '}
                            <code className="font-mono text-[11px] liquid-glass-sub px-1.5 py-0.5 rounded text-slate-800 dark:text-slate-200">
                              {sub.provider === 'slack' ? 'SLACK_WEBHOOK_URL' : 'TEAMS_WEBHOOK_URL'}
                            </code>{' '}
                            in Settings &gt; Secrets, or switch to a session URL below. Test alerts run in dry-run preview mode until configured.
                          </span>
                        )}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {sessionUrl && (
                          <div className="flex items-center justify-between gap-2 text-xs liquid-glass-sub border-emerald-400/50 dark:border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/35 rounded-md px-2.5 py-1.5">
                            <span className="font-mono text-emerald-800 dark:text-emerald-300 truncate">
                              {maskWebhookUrl(sessionUrl)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onSetSessionWebhookUrl(sub.id, '')}
                              className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 shrink-0"
                            >
                              Clear
                            </button>
                          </div>
                        )}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <label htmlFor={`wh-url-input-${sub.id}`} className="sr-only">
                            Session webhook URL for {sub.name}
                          </label>
                          <input
                            id={`wh-url-input-${sub.id}`}
                            data-testid={`webhook-url-input-${sub.id}`}
                            type="url"
                            value={draftUrls[sub.id] ?? ''}
                            onChange={(e) => {
                              setDraftUrls((prev) => ({ ...prev, [sub.id]: e.target.value }));
                              setUrlErrors((prev) => ({ ...prev, [sub.id]: null }));
                            }}
                            placeholder={
                              sub.provider === 'slack'
                                ? 'https://hooks.slack.com/services/T000/B000/XXXX...'
                                : 'https://tenant.webhook.office.com/webhookb2/...'
                            }
                            className="flex-1 h-8 px-2.5 font-mono text-xs liquid-glass-sub rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                          />
                          <button
                            type="button"
                            data-testid={`save-webhook-url-${sub.id}`}
                            onClick={() => handleSaveInlineUrl(sub)}
                            className="px-3 h-8 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-md whitespace-nowrap shrink-0"
                          >
                            Set Session URL
                          </button>
                        </div>
                        {inlineError && (
                          <p
                            role="alert"
                            data-testid={`webhook-url-error-${sub.id}`}
                            className="text-xs text-red-700 dark:text-red-400"
                          >
                            {inlineError}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          HTTPS only · Official {sub.provider === 'slack' ? 'hooks.slack.com' : 'Office / Azure Logic Apps / Power Platform'} domains · Session memory only (never stored in localStorage).
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Currently matches{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {matchedCount}
                      </strong>{' '}
                      tracked {matchedCount === 1 ? 'repository' : 'repositories'} under{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-300">{policy.organizationName}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPreviewId(sub.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          isSelectedPreview
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/70'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isSelectedPreview ? 'Inspecting Payload' : 'Inspect Payload'}
                      </button>
                      <button
                        type="button"
                        disabled={busySubId === sub.id}
                        data-testid={`test-webhook-btn-${sub.id}`}
                        onClick={() => void handleTriggerTest(sub)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white liquid-glass-primary disabled:opacity-50 rounded-lg whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        {busySubId === sub.id
                          ? 'Sending...'
                          : hasLiveTarget
                          ? 'Send Live Test'
                          : 'Test Dry-Run'}
                      </button>
                    </div>
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Right: Payload Inspector & Delivery History */}
        <div className="xl:col-span-5 space-y-5">
          {/* Payload Inspector */}
          <section className="liquid-glass rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activePreviewSub?.provider === 'teams'
                    ? 'Microsoft Teams Adaptive Card Payload'
                    : 'Slack Block Kit Payload'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activePreviewSub
                    ? `${activePreviewSub.name} · ${activePreviewSub.channelLabel}`
                    : 'Select a webhook subscription to preview'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyPayload()}
                disabled={!formattedPayloadJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg shrink-0"
              >
                {copiedPayload ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>

            <div className="p-4 bg-slate-950/90 text-slate-100 overflow-x-auto max-h-[340px] overflow-y-auto">
              <pre
                data-testid="webhook-payload-preview"
                className="font-mono text-[11px] leading-relaxed whitespace-pre"
              >
                {formattedPayloadJson || '// Add or select a webhook rule to preview its JSON payload.'}
              </pre>
            </div>
          </section>

          {/* Delivery History */}
          <section className="liquid-glass rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Alert Deliveries
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Dispatches triggered by GitHub sync discovery or manual tests.
                </p>
              </div>
              {deliveryLogs.length > 0 && (
                <button
                  type="button"
                  onClick={onClearDeliveryLogs}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Clear
                </button>
              )}
            </div>

            {deliveryLogs.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No webhook alerts dispatched yet. Run <strong>Test Dry-Run</strong> or{' '}
                <strong>Simulate Policy-Match Sync</strong> to verify alert routing.
              </div>
            ) : (
              <ul
                data-testid="webhook-delivery-log"
                className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[320px] overflow-y-auto"
              >
                {deliveryLogs.map((entry) => {
                  const Icon =
                    entry.status === 'delivered'
                      ? CheckCircle2
                      : entry.status === 'simulated'
                      ? AlertTriangle
                      : ShieldAlert;
                  const statusTone =
                    entry.status === 'delivered'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : entry.status === 'simulated'
                      ? 'text-blue-700 dark:text-blue-400'
                      : 'text-red-700 dark:text-red-400';

                  return (
                    <li key={entry.id} className="px-5 py-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {entry.subscriptionName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase shrink-0 ${statusTone}`}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          {entry.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span className="uppercase">{entry.provider}</span>
                        <span>·</span>
                        <span>
                          {entry.trigger === 'sync-discovery' ? 'Sync Discovery' : 'Test Alert'}
                        </span>
                        <span>·</span>
                        <span>{entry.matchedCount} matched</span>
                        <span>·</span>
                        <span>{entry.timestamp}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{entry.detail}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
