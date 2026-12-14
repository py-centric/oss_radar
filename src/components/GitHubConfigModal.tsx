import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  GitBranch,
  KeyRound,
  Loader2,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildConfiguredForkWorkflow,
  buildTokenAuthSnippet,
  DEFAULT_GITHUB_CONFIG,
  isValidGitHubTokenFormat,
  resolvePreferredCloneProtocol,
  sanitizeGitHubConfig,
  type GitHubCliTool,
  type GitHubConfig,
  type GitTransportProtocol,
} from '../utils/githubConfig';
import { buildGitCloneCommands } from '../utils/repoWorkflow';
import { apiFetch } from '../utils/apiBridge';

interface GitHubConfigModalProps {
  isOpen: boolean;
  config: GitHubConfig;
  sessionToken: string;
  serverTokenConfigured: boolean;
  onSave: (nextConfig: GitHubConfig, nextSessionToken: string) => void;
  onClose: () => void;
}

interface VerifyResponse {
  authenticated: boolean;
  authSource: 'session-token' | 'server-env' | 'none';
  login?: string;
  coreLimit?: number;
  coreRemaining?: number;
  searchLimit?: number;
  searchRemaining?: number;
  error?: string;
}

const PREVIEW_REPO = {
  owner: 'ollama',
  name: 'ollama',
  fullName: 'ollama/ollama',
};

export function GitHubConfigModal({
  isOpen,
  config,
  sessionToken,
  serverTokenConfigured,
  onSave,
  onClose,
}: GitHubConfigModalProps) {
  const [cliTool, setCliTool] = useState<GitHubCliTool>(config.cliTool);
  const [gitProtocol, setGitProtocol] = useState<GitTransportProtocol>(config.gitProtocol);
  const [defaultForkOrg, setDefaultForkOrg] = useState(config.defaultForkOrg);
  const [tokenDraft, setTokenDraft] = useState(sessionToken);
  const [showToken, setShowToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCliTool(config.cliTool);
    setGitProtocol(config.gitProtocol);
    setDefaultForkOrg(config.defaultForkOrg);
    setTokenDraft(sessionToken);
    setShowToken(false);
    setTokenError(null);
    setVerifyResult(null);
  }, [isOpen, config, sessionToken]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const draftConfig: GitHubConfig = useMemo(
    () =>
      sanitizeGitHubConfig({
        cliTool,
        gitProtocol,
        defaultForkOrg,
      }),
    [cliTool, gitProtocol, defaultForkOrg]
  );

  const previewCloneCmd = useMemo(() => {
    const cmds = buildGitCloneCommands(PREVIEW_REPO);
    return cmds[resolvePreferredCloneProtocol(draftConfig)];
  }, [draftConfig]);

  const previewForkWorkflow = useMemo(
    () => buildConfiguredForkWorkflow(PREVIEW_REPO, draftConfig),
    [draftConfig]
  );

  const authSnippet = useMemo(() => buildTokenAuthSnippet(draftConfig), [draftConfig]);

  if (!isOpen) return null;

  const trimmedToken = tokenDraft.trim();

  const handleTestConnection = async () => {
    if (trimmedToken && !isValidGitHubTokenFormat(trimmedToken)) {
      setTokenError(
        'Token must be 10-255 characters containing only letters, numbers, underscores, hyphens, or "=".'
      );
      return;
    }

    setTokenError(null);
    setIsVerifying(true);
    setVerifyResult(null);

    try {
      const res = await apiFetch('/api/github/verify', {
        method: 'POST',
        sessionGitHubToken: trimmedToken || undefined,
      });
      const data = (await res.json()) as VerifyResponse;
      setVerifyResult(data);
    } catch {
      setVerifyResult({
        authenticated: false,
        authSource: 'none',
        error: 'Could not reach the server to verify GitHub connectivity.',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (trimmedToken && !isValidGitHubTokenFormat(trimmedToken)) {
      setTokenError(
        'Token must be 10-255 characters containing only letters, numbers, underscores, hyphens, or "=".'
      );
      return;
    }
    onSave(draftConfig, trimmedToken);
    onClose();
  };

  const handleReset = () => {
    setCliTool(DEFAULT_GITHUB_CONFIG.cliTool);
    setGitProtocol(DEFAULT_GITHUB_CONFIG.gitProtocol);
    setDefaultForkOrg(DEFAULT_GITHUB_CONFIG.defaultForkOrg);
    setTokenDraft('');
    setTokenError(null);
    setVerifyResult(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="github-config-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 dark:bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-2xl max-h-[90vh] liquid-glass-overlay rounded-xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="github-config-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              GitHub CLI &amp; Token Configuration
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Choose whether clone and fork workflows use standard <code className="font-mono">git</code> or GitHub CLI (<code className="font-mono">gh</code>), and configure API token authentication.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub configuration modal"
            className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* 1. Tool Selection: git vs gh */}
          <section className="space-y-3" aria-label="GitHub CLI tool preference">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Preferred Command Tool</h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Active: {cliTool === 'gh' ? 'gh (GitHub CLI)' : `git (${gitProtocol.toUpperCase()})`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCliTool('git')}
                aria-pressed={cliTool === 'git'}
                className={`p-4 text-left rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  cliTool === 'git'
                    ? 'bg-blue-500/12 dark:bg-blue-500/15 border-blue-500/70 ring-1 ring-blue-500/20'
                    : 'liquid-glass-sub hover:border-slate-400/50 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                    <GitBranch className="w-4 h-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
                    Use <code className="font-mono">git</code> CLI
                  </span>
                  {cliTool === 'git' && (
                    <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Standard Git commands (<code className="font-mono">git clone</code> and upstream remote setup) over HTTPS or SSH.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCliTool('gh')}
                aria-pressed={cliTool === 'gh'}
                className={`p-4 text-left rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  cliTool === 'gh'
                    ? 'bg-blue-500/12 dark:bg-blue-500/15 border-blue-500/70 ring-1 ring-blue-500/20'
                    : 'liquid-glass-sub hover:border-slate-400/50 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                    <Terminal className="w-4 h-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
                    Use <code className="font-mono">gh</code> CLI
                  </span>
                  {cliTool === 'gh' && (
                    <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Official GitHub CLI (<code className="font-mono">gh repo clone</code> &amp; <code className="font-mono">gh repo fork --org</code>) with automatic upstream remotes.
                </p>
              </button>
            </div>

            {cliTool === 'git' && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Git Transport Protocol</span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Applied to all default <code className="font-mono">git clone</code> and fork remote URLs.
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Git transport protocol"
                  className="inline-flex p-1 liquid-glass-sub rounded-lg"
                >
                  {(
                    [
                      { value: 'https', label: 'HTTPS' },
                      { value: 'ssh', label: 'SSH' },
                    ] as Array<{ value: GitTransportProtocol; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setGitProtocol(opt.value)}
                      aria-pressed={gitProtocol === opt.value}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        gitProtocol === opt.value
                          ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Default Fork Organization */}
            <div className="pt-1">
              <label
                htmlFor="github-default-fork-org"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Default Fork Organization / GitHub Handle (Optional)
              </label>
              <input
                id="github-default-fork-org"
                type="text"
                value={defaultForkOrg}
                onChange={(e) => setDefaultForkOrg(e.target.value)}
                placeholder="e.g. core-platform-engineering"
                className="w-full h-9 px-3 text-xs font-mono liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            {/* Live Command Preview */}
            <div className="p-3.5 liquid-glass-sub rounded-lg space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Live Command Preview
              </p>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Clone: </span>
                  <code className="font-mono text-slate-900 dark:text-slate-100 break-all">{previewCloneCmd}</code>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Fork ({previewForkWorkflow.primaryLabel}): </span>
                  <code className="font-mono text-slate-900 dark:text-slate-100 break-all">
                    {previewForkWorkflow.primaryCommand}
                  </code>
                </div>
              </div>
            </div>
          </section>

          {/* 2. GitHub Token Configuration */}
          <section
            className="pt-5 border-t border-slate-200/70 dark:border-white/[0.08] space-y-3"
            aria-label="GitHub access token configuration"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <KeyRound className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                GitHub Access Token
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${
                  trimmedToken
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                    : serverTokenConfigured
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                {trimmedToken
                  ? 'Session token active'
                  : serverTokenConfigured
                  ? 'Server GITHUB_TOKEN active'
                  : 'Unauthenticated (60 req/hr)'}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Add a GitHub Personal Access Token (<code className="font-mono">ghp_...</code> or fine-grained <code className="font-mono">github_pat_...</code>) to increase GitHub search rate limits to 5,000 req/hr. Session tokens stay strictly in memory (never saved to <code className="font-mono">localStorage</code>) and are proxied through the server. For persistent team-wide access, configure <code className="font-mono">GITHUB_TOKEN</code> in Settings &gt; Secrets.
            </p>

            <div className="space-y-2">
              <label
                htmlFor="github-session-token"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Session Personal Access Token
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    id="github-session-token"
                    type={showToken ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={tokenDraft}
                    onChange={(e) => {
                      setTokenDraft(e.target.value);
                      if (tokenError) setTokenError(null);
                    }}
                    placeholder={
                      serverTokenConfigured
                        ? 'Using server GITHUB_TOKEN (enter token here to override for this session)'
                        : 'ghp_... or github_pat_...'
                    }
                    className="w-full h-9 pl-3 pr-9 text-xs font-mono liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    aria-label={showToken ? 'Hide GitHub token' : 'Show GitHub token'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 rounded"
                  >
                    {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {tokenDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      setTokenDraft('');
                      setTokenError(null);
                      setVerifyResult(null);
                    }}
                    aria-label="Clear session token"
                    className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleTestConnection()}
                  disabled={isVerifying}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
                >
                  {isVerifying && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  Test Connection
                </button>
              </div>

              {tokenError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {tokenError}
                </p>
              )}

              {verifyResult && (
                <div
                  role="status"
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    verifyResult.error
                      ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-300'
                      : verifyResult.authenticated
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-300'
                  }`}
                >
                  {verifyResult.error ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    {verifyResult.error ? (
                      <p>{verifyResult.error}</p>
                    ) : verifyResult.authenticated ? (
                      <p>
                        Authenticated{verifyResult.login ? ` as @${verifyResult.login}` : ''} (
                        {verifyResult.authSource === 'session-token'
                          ? 'session token'
                          : 'server GITHUB_TOKEN'}
                        ) · Core quota:{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {verifyResult.coreRemaining?.toLocaleString()}/
                          {verifyResult.coreLimit?.toLocaleString()}
                        </span>{' '}
                        · Search:{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {verifyResult.searchRemaining}/{verifyResult.searchLimit}
                        </span>
                      </p>
                    ) : (
                      <p>
                        Connected unauthenticated · Core quota:{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {verifyResult.coreRemaining}/{verifyResult.coreLimit}
                        </span>{' '}
                        · Add a token to raise limits to 5,000 req/hr.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Local CLI auth helper:{' '}
                <code className="font-mono text-slate-700 dark:text-slate-300">{authSnippet}</code>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-100/55 dark:bg-white/[0.025] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
          >
            Reset defaults
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
