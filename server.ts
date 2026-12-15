/// <reference types="node" />
import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EcosystemPolicy, RiskToleranceLevel } from './src/types/repo.ts';
import { parseAndValidatePolicyJson } from './src/utils/policyJson.ts';
import {
  normalizeAuditReportPayload,
  VALID_RISK_TOLERANCES,
} from './src/utils/policyAudit.ts';
import { mapGitHubApiRepo, type GitHubSearchRepoItem } from './src/utils/ecosystem.ts';
import {
  isValidPlatform,
  mapBitbucketRepoToRepo,
  mapCodebergRepoToRepo,
  mapGitLabProjectToRepo,
  sanitizeHttpsUrl,
  type BitbucketRepoItem,
  type CodebergRepoItem,
  type GitLabProjectItem,
} from './src/utils/platforms.ts';
import {
  buildSlackAlertPayload,
  buildTeamsAlertPayload,
  validateWebhookUrl,
  type WebhookAlertRepoPayload,
  type WebhookProvider,
} from './src/utils/webhooks.ts';
import {
  dedupeAndSortAdvisories,
  getBaselineSecurityAdvisories,
  isValidRepoFullName,
  normalizeGitHubAdvisories,
  normalizeOsvAdvisories,
  resolvePackageTargetForOsv,
  type SecurityAdvisory,
} from './src/utils/securityAdvisories.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Sovereign AI Gateway: self-hosted, OpenAI-compatible inference endpoint used
// for compliance audits. No third-party AI SaaS or API keys are required.
export const SOVEREIGN_AI_GATEWAY_DEFAULT_URL = 'http://127.0.0.1:8173';
export const SOVEREIGN_AUDIT_DEFAULT_MODEL = 'qwen3-4b-instruct';

// ---------------------------------------------------------------------------
// Admin / BFF access guard (optional, env-driven).
//
// When OSS_RADAR_ADMIN_TOKEN is set, mutating/admin endpoints require either
// a matching Authorization: Bearer <token> header or a loopback client
// (127.0.0.0/8, ::1). When the token is unset every client is allowed
// (backwards compatible behavior). A fixed-window rate limiter and an
// in-memory audit log hook protect mutating endpoints from abuse.
// Zero-CDN: all network targets are self-hosted or public data APIs listed in
// the Tauri CSP; no external CDN is used.
// ---------------------------------------------------------------------------

export const ADMIN_TOKEN_ENV_NAMES = ['OSS_RADAR_ADMIN_TOKEN', 'API_BEARER_TOKEN'];

export function adminBearerToken(): string | null {
  for (const name of ADMIN_TOKEN_ENV_NAMES) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

export const MUTATING_ADMIN_PATHS = ['/api/webhooks/dispatch', '/api/policy-audit', '/api/github/verify'];

export function isMutatingAdminPath(path: string): boolean {
  return MUTATING_ADMIN_PATHS.some(
    (pattern) => path === pattern || path.startsWith(`${pattern}/`),
  );
}

export function clientIp(req: express.Request): string | null {
  const headers = (req as unknown as Record<string, unknown>).headers as
    | Record<string, string | string[] | undefined>
    | undefined;
  let forwarded: string | undefined;
  if (headers) {
    const raw = headers['x-forwarded-for'];
    forwarded = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : undefined;
  }
  if (!forwarded && typeof req.header === 'function') {
    const raw = req.header('x-forwarded-for');
    forwarded = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : undefined;
  }
  const first = forwarded ? forwarded.split(',')[0]?.trim() : undefined;
  return first ?? req.socket?.remoteAddress ?? null;
}

export function isLoopbackIp(ip: string | null): boolean {
  if (!ip) return false;
  if (ip === 'localhost' || ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') {
    return true;
  }
  return ip.startsWith('127.');
}

export interface AdminAuditEntry {
  ts: string;
  method: string;
  path: string;
  ip: string | null;
  auth: 'bearer' | 'loopback' | 'none';
  allowed: boolean;
}

export const adminAuditLog: AdminAuditEntry[] = [];
const MAX_ADMIN_AUDIT_ENTRIES = 1000;

function pushAdminAuditEntry(entry: AdminAuditEntry): void {
  adminAuditLog.push(entry);
  if (adminAuditLog.length > MAX_ADMIN_AUDIT_ENTRIES) {
    adminAuditLog.shift();
  }
  console.log(
    `[oss-radar audit] ${entry.ts} ${entry.method} ${entry.path} ip=${entry.ip ?? '-'} auth=${entry.auth} allowed=${entry.allowed}`,
  );
}

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;

interface RateLimitWindow {
  count: number;
  windowStart: number;
}

const rateLimitWindows = new Map<string, RateLimitWindow>();

export function rateLimitCheck(ip: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const current = rateLimitWindows.get(ip);
  if (!current || now - current.windowStart >= RATE_LIMIT_WINDOW_MS) {
    rateLimitWindows.set(ip, { count: 1, windowStart: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1 };
  }
  current.count += 1;
  return {
    allowed: current.count <= RATE_LIMIT_MAX_REQUESTS,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - current.count),
  };
}

export function adminAuthKind(req: express.Request): 'bearer' | 'loopback' | 'none' {
  const token = adminBearerToken();
  const authorization = req.header('authorization');
  if (token && authorization === `Bearer ${token}`) {
    return 'bearer';
  }
  if (isLoopbackIp(clientIp(req))) {
    return 'loopback';
  }
  return 'none';
}

export function adminGuard(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  if (!isMutatingAdminPath(req.path)) {
    next();
    return;
  }

  const token = adminBearerToken();
  const kind = adminAuthKind(req);
  const allowed = !token || kind === 'bearer' || kind === 'loopback';
  const ip = clientIp(req);
  pushAdminAuditEntry({
    ts: new Date().toISOString(),
    method: req.method,
    path: req.path,
    ip,
    auth: kind,
    allowed,
  });

  if (!allowed) {
    metrics.rateLimitBlocks.inc({});
    res.status(401).json({
      error: 'Admin endpoint requires Authorization: Bearer <token> or a loopback client.',
    });
    return;
  }

  const limit = rateLimitCheck(ip ?? 'unknown');
  if (!limit.allowed) {
    metrics.rateLimitBlocks.inc({});
    res.status(429).json({
      error: 'Too many requests to this endpoint. Please retry shortly.',
    });
    return;
  }

  next();
}

const RISK_TOLERANCE_PROFILES: Record<RiskToleranceLevel, string> = {
  conservative:
    'Conservative / Regulated (FinTech, Healthcare, Defense, Enterprise SaaS distributing binaries/SDKs): strictly avoid copyleft disclosure obligations, block unverified/unknown licenses, enforce SECURITY.md, require mature maintenance.',
  balanced:
    'Balanced / Commercial SaaS (Cloud web applications & B2B services): pre-approve permissive licenses, require legal sign-off on weak-copyleft, block strong-copyleft/AGPL and restrictive source-available licenses, maintain strong freshness and community maturity thresholds.',
  permissive:
    'Permissive / Internal Tooling & R&D (Internal developer tools, prototypes, non-distributed services): maximize engineering velocity with permissive and weak-copyleft libraries while still flagging strong network copyleft or unmaintained projects.',
};

// ---------------------------------------------------------------------------
// Prometheus metrics instrumentation (text exposition format)
// Matches the OSS Radar Grafana dashboard contract (oss_radar.json).
// ---------------------------------------------------------------------------

type Labels = Record<string, string>;

class Counter {
  private values = new Map<string, number>();
  constructor(public name: string, public help: string, public labelNames: string[] = []) {}
  key(labels: Labels): string {
    return this.labelNames.map((k) => labels[k] ?? '').join('\u0001');
  }
  inc(labels: Labels, amount = 1): void {
    const k = this.key(labels);
    this.values.set(k, (this.values.get(k) ?? 0) + amount);
  }
  get(labels: Labels): number {
    return this.values.get(this.key(labels)) ?? 0;
  }
  all(): Array<{ labels: Labels; value: number }> {
    return Array.from(this.values.entries()).map(([k, v]) => ({
      labels: Object.fromEntries(this.labelNames.map((name, i) => [name, k.split('\u0001')[i] ?? ''])),
      value: v,
    }));
  }
}

class Gauge {
  private values = new Map<string, number>();
  constructor(public name: string, public help: string, public labelNames: string[] = []) {}
  key(labels: Labels): string {
    return this.labelNames.map((k) => labels[k] ?? '').join('\u0001');
  }
  set(labels: Labels, value: number): void {
    this.values.set(this.key(labels), value);
  }
  all(): Array<{ labels: Labels; value: number }> {
    return Array.from(this.values.entries()).map(([k, v]) => ({
      labels: Object.fromEntries(this.labelNames.map((name, i) => [name, k.split('\u0001')[i] ?? ''])),
      value: v,
    }));
  }
}

class Histogram {
  buckets: number[];
  counts = new Map<string, number>();
  sum = 0;
  count = 0;
  constructor(public name: string, public help: string, public labelNames: string[] = [], buckets: number[] = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]) {
    this.buckets = buckets;
  }
  key(labels: Labels): string {
    return this.labelNames.map((k) => labels[k] ?? '').join('\u0001');
  }
  observe(labels: Labels, value: number): void {
    const k = this.key(labels);
    this.count += 1;
    this.sum += value;
    let le = this.buckets[this.buckets.length - 1];
    for (const b of this.buckets) {
      if (value <= b) { le = b; break; }
    }
    const bucketKey = `${k}\u0001le=${String(le)}`;
    this.counts.set(bucketKey, (this.counts.get(bucketKey) ?? 0) + 1);
    for (const b of this.buckets) {
      if (value <= b) {
        const bk = `${k}\u0001le=${String(b)}`;
        this.counts.set(bk, (this.counts.get(bk) ?? 0) + 1);
      }
    }
    const countKey = `${k}\u0001le=+Inf`;
    this.counts.set(countKey, (this.counts.get(countKey) ?? 0) + 1);
  }
  all(): Array<{ labels: Labels; value: number; suffix: string }> {
    const out: Array<{ labels: Labels; value: number; suffix: string }> = [];
    for (const [k, v] of this.counts) {
      const parts = k.split('\u0001');
      const le = parts[parts.length - 1];
      const labelParts = parts.slice(0, parts.length - 1);
      const labels = Object.fromEntries(this.labelNames.map((name, i) => [name, labelParts[i] ?? '']));
      out.push({ labels, value: v, suffix: le === '+Inf' ? '' : `le=${le}` });
    }
    out.push({ labels: {}, value: this.count, suffix: '' });
    out.push({ labels: {}, value: this.sum, suffix: '' });
    return out;
  }
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function renderCounter(c: Counter): string {
  let out = `# HELP ${c.name} ${c.help}\n# TYPE ${c.name} counter\n`;
  for (const { labels, value } of c.all()) {
    const labelStr = c.labelNames.map((k) => `${k}="${escapeLabel(labels[k] ?? '')}"`).join(',');
    out += `${c.name}{${labelStr}} ${value}\n`;
  }
  return out;
}

function renderGauge(g: Gauge): string {
  let out = `# HELP ${g.name} ${g.help}\n# TYPE ${g.name} gauge\n`;
  for (const { labels, value } of g.all()) {
    const labelStr = g.labelNames.map((k) => `${k}="${escapeLabel(labels[k] ?? '')}"`).join(',');
    out += `${g.name}{${labelStr}} ${value}\n`;
  }
  return out;
}

function renderHistogram(h: Histogram): string {
  let out = `# HELP ${h.name} ${h.help}\n# TYPE ${h.name} histogram\n`;
  for (const { labels, value, suffix } of h.all()) {
    const base = h.labelNames.map((k) => `${k}="${escapeLabel(labels[k] ?? '')}"`).join(',');
    const extra = suffix ? `,${suffix}` : '';
    out += `${h.name}{${base}${extra}} ${value}\n`;
  }
  out += `# HELP ${h.name}_sum Sum of observed values\n# TYPE ${h.name}_sum counter\n`;
  out += `${h.name}_sum ${h.sum}\n`;
  out += `# HELP ${h.name}_count Count of observed values\n# TYPE ${h.name}_count counter\n`;
  out += `${h.name}_count ${h.count}\n`;
  return out;
}

// Registry of OSS Radar domain metrics.
const metrics = {
  httpRequests: new Counter('oss_radar_http_requests_total', 'Total HTTP requests handled by OSS Radar', ['route', 'status']),
  rateLimitBlocks: new Counter('oss_radar_rate_limit_blocks_total', 'Total rate-limit blocks applied by OSS Radar'),
  upstreamLatency: new Histogram('oss_radar_upstream_latency_seconds', 'Upstream API request latency in seconds', ['platform']),
  webhookDeliveries: new Counter('oss_radar_webhook_deliveries_total', 'Total webhook delivery attempts', ['provider', 'status']),
  policyAudits: new Counter('oss_radar_policy_audit_total', 'Total policy audit outcomes', ['status']),
  sbomExports: new Counter('oss_radar_sbom_exports_total', 'Total SBOM exports by format', ['format']),
  shortlist: new Counter('oss_radar_shortlist_total', 'Total shortlist entries by decision', ['decision']),
  advisoryRequests: new Counter('oss_radar_advisory_requests_total', 'Total security advisory lookups', ['source', 'status']),
  healthReady: new Gauge('oss_radar_health_ready', 'Readiness gauge (1 = ready, 0 = not ready)'),
};

function metricsText(): string {
  const parts: string[] = [];
  parts.push(renderCounter(metrics.httpRequests));
  parts.push(renderCounter(metrics.rateLimitBlocks));
  parts.push(renderHistogram(metrics.upstreamLatency));
  parts.push(renderCounter(metrics.webhookDeliveries));
  parts.push(renderCounter(metrics.policyAudits));
  parts.push(renderCounter(metrics.sbomExports));
  parts.push(renderCounter(metrics.shortlist));
  parts.push(renderCounter(metrics.advisoryRequests));
  parts.push(renderGauge(metrics.healthReady));
  return parts.join('\n') + '\n';
}

function normalizeRoute(req: import('express').Request): string {
  const route = req.route?.path;
  if (route) return route;
  return req.path;
}

function statusClass(status: number): string {
  if (status >= 500) return '5xx';
  if (status >= 400) return '4xx';
  if (status >= 300) return '3xx';
  if (status >= 200) return '2xx';
  return String(status);
}

export interface AuditClient {
  baseUrl: string;
  model: string;
}

export function createAuditClient(): AuditClient | null {
  const rawUrl = process.env.SOVEREIGN_AI_GATEWAY_URL?.trim() || SOVEREIGN_AI_GATEWAY_DEFAULT_URL;
  let baseUrl: string;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    // Strip trailing slashes so `${baseUrl}/v1/chat/completions` is well-formed.
    baseUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
  const model = process.env.SOVEREIGN_AUDIT_MODEL?.trim() || SOVEREIGN_AUDIT_DEFAULT_MODEL;
  return { baseUrl, model };
}

export async function generateAuditWithRetry(
  ai: AuditClient,
  policy: EcosystemPolicy,
  riskTolerance: RiskToleranceLevel,
  industryContext: string,
  ecosystemSummary: { total: number; adopt: number; review: number; restricted: number }
) {
  const prompt = [
    'You are an expert Open Source Program Office (OSPO) compliance and application security auditor.',
    'Review the organization ecosystem policy below against the stated company risk tolerance and context.',
    '',
    `Organization: ${policy.organizationName}`,
    `Company Risk Tolerance: ${riskTolerance.toUpperCase()} - ${RISK_TOLERANCE_PROFILES[riskTolerance]}`,
    `Additional Organization Context: ${industryContext || 'Standard commercial software engineering team.'}`,
    '',
    'Current Policy Rules:',
    `- License Rules: ${JSON.stringify(policy.licenseRules)}`,
    `- Preferred Languages: ${policy.preferredLanguages.join(', ') || 'None specified'}`,
    `- Preferred Frameworks: ${policy.preferredFrameworks.join(', ') || 'None specified'}`,
    `- Minimum Stars Threshold: ${policy.minStars}`,
    `- Max Days Since Last Commit: ${policy.maxDaysSinceCommit}`,
    `- Require SECURITY.md Policy: ${policy.requireSecurityPolicy}`,
    '',
    `Current Tracked Ecosystem Impact (${ecosystemSummary.total} repositories):`,
    `- Ready to Adopt: ${ecosystemSummary.adopt}`,
    `- Needs Review: ${ecosystemSummary.review}`,
    `- Restricted: ${ecosystemSummary.restricted}`,
    '',
    'Instructions:',
    '1. Evaluate every one of the 5 SPDX license categories (permissive, weak-copyleft, strong-copyleft, source-available, unknown) relative to the selected risk tolerance.',
    '2. Provide 3 to 4 concrete, actionable policy hardening recommendations tailored to close gaps or right-size overly loose/strict rules for this risk tolerance.',
    '3. Each recommendation MUST include a valid "patch" object specifying the exact rule changes (at least one field among licenseRules, minStars, maxDaysSinceCommit, or requireSecurityPolicy) that differs from the current policy whenever hardening is warranted.',
    '4. Keep executiveSummary to 2-3 concise sentences and each assessment/rationale to 1-2 crisp sentences.',
  ].join('\n');

  // Standard JSON Schema describing the compliance audit report. It is sent to
  // the Sovereign AI Gateway through the OpenAI-compatible response_format
  // field so the model returns exactly the structure that
  // normalizeAuditReportPayload expects.
  const responseSchema = {
    type: 'object',
    properties: {
      overallRiskLevel: {
        type: 'string',
        description: 'Overall compliance risk posture: low, moderate, elevated, or high.',
      },
      hardeningScore: {
        type: 'integer',
        description: 'Compliance hardening score from 0 to 100.',
      },
      executiveSummary: {
        type: 'string',
        description: '2-3 sentence executive summary of policy alignment against risk tolerance.',
      },
      licenseFindings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              description:
                'One of: permissive, weak-copyleft, strong-copyleft, source-available, unknown.',
            },
            status: {
              type: 'string',
              description: 'One of: aligned, caution, exposure.',
            },
            assessment: {
              type: 'string',
              description: 'Concise compliance review for this SPDX license class.',
            },
          },
          required: ['category', 'status', 'assessment'],
        },
      },
      recommendations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            priority: {
              type: 'string',
              description: 'One of: high, medium, low.',
            },
            rationale: { type: 'string' },
            impactSummary: { type: 'string' },
            patch: {
              type: 'object',
              properties: {
                licenseRules: {
                  type: 'object',
                  properties: {
                    permissive: { type: 'string' },
                    'weak-copyleft': { type: 'string' },
                    'strong-copyleft': { type: 'string' },
                    'source-available': { type: 'string' },
                    unknown: { type: 'string' },
                  },
                },
                minStars: { type: 'integer' },
                maxDaysSinceCommit: { type: 'integer' },
                requireSecurityPolicy: { type: 'boolean' },
              },
            },
          },
          required: ['id', 'title', 'priority', 'rationale', 'impactSummary', 'patch'],
        },
      },
    },
    required: [
      'overallRiskLevel',
      'hardeningScore',
      'executiveSummary',
      'licenseFindings',
      'recommendations',
    ],
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let response: Response;
      try {
        response = await fetch(`${ai.baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: ai.model,
            messages: [
              {
                role: 'system',
                content:
                  'You are a precise enterprise Open Source Program Office (OSPO) compliance auditor. Return strictly valid JSON matching the requested schema.',
              },
              { role: 'user', content: prompt },
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'policy_audit_report',
                strict: true,
                schema: responseSchema,
              },
            },
          }),
        });
      } catch (err) {
        const cause = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Unable to reach the Sovereign AI Gateway at ${ai.baseUrl} (${cause}). Verify SOVEREIGN_AI_GATEWAY_URL.`
        );
      }

      if (!response.ok) {
        const err = new Error(
          `Sovereign AI Gateway request failed with HTTP ${response.status}.`
        ) as Error & { status?: number };
        err.status = response.status;
        throw err;
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const rawText = (payload.choices?.[0]?.message?.content ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response received from the Sovereign AI Gateway compliance auditor.');
      }
      return JSON.parse(rawText);
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if (attempt === 0 && (status === 503 || status === 504 || status === 500)) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function createApp(): Promise<express.Application> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Admin BFF guard: optional bearer-token / loopback allowlist protection for
  // mutating/admin endpoints, plus rate-limit and audit-log hooks.
  app.use(adminGuard);

  // Prometheus HTTP request middleware: count every request by route & status.
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const status = res.statusCode ?? 0;
      metrics.httpRequests.inc({ route: normalizeRoute(req), status: statusClass(status) });
      const end = process.hrtime.bigint();
      const seconds = Number(end - start) / 1e9;
      // Also record latency for API routes under an implicit platform label of 'local'.
      if (req.path.startsWith('/api/')) {
        metrics.upstreamLatency.observe({ platform: 'local' }, seconds);
      }
    });
    next();
  });

  app.get('/metrics', (_req, res) => {
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(metricsText());
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'oss-radar' });
  });

  app.get('/health/readiness', (_req, res) => {
    metrics.healthReady.set({}, 1);
    res.json({ status: 'ready', service: 'oss-radar' });
  });

  app.post('/api/policy-audit', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }

    const policyCheck = parseAndValidatePolicyJson(JSON.stringify(body.policy ?? null));
    if (!policyCheck.ok) {
      res.status(400).json({ error: `Invalid policy payload: ${policyCheck.error}` });
      return;
    }

    const riskTolerance = body.riskTolerance as RiskToleranceLevel;
    if (typeof riskTolerance !== 'string' || !VALID_RISK_TOLERANCES.has(riskTolerance)) {
      res.status(400).json({
        error: 'Invalid "riskTolerance". Expected conservative, balanced, or permissive.',
      });
      return;
    }

    const rawContext = typeof body.industryContext === 'string' ? body.industryContext.trim() : '';
    const industryContext = rawContext.slice(0, 300);

    const rawStats =
      body.ecosystemStats && typeof body.ecosystemStats === 'object'
        ? (body.ecosystemStats as Record<string, unknown>)
        : {};
    const clampCount = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(10000, Math.round(val))) : 0;

    const ecosystemSummary = {
      total: clampCount(rawStats.total),
      adopt: clampCount(rawStats.adopt),
      review: clampCount(rawStats.review),
      restricted: clampCount(rawStats.restricted),
    };

    const ai = createAuditClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Sovereign AI Gateway is not configured on the server. Configure SOVEREIGN_AI_GATEWAY_URL (defaults to http://127.0.0.1:8173) in Settings > Secrets to run AI compliance audits.',
      });
      return;
    }

    try {
      const parsedJson = await generateAuditWithRetry(
        ai,
        policyCheck.policy,
        riskTolerance,
        industryContext,
        ecosystemSummary
      );
      const report = normalizeAuditReportPayload(parsedJson, policyCheck.policy, ai.model);
      if (!report) {
        metrics.policyAudits.inc({ status: 'error' });
        res.status(502).json({
          error: 'The AI auditor returned an unexpected format. Please try running the audit again.',
        });
        return;
      }
      metrics.policyAudits.inc({ status: 'ok' });
      res.json(report);
    } catch (err) {
      metrics.policyAudits.inc({ status: 'error' });
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : 'Unexpected Sovereign AI Gateway error.';

      if (status === 401 || status === 403) {
        res.status(403).json({
          error:
            'Sovereign AI Gateway authentication failed. Please verify the gateway access credentials and SOVEREIGN_AI_GATEWAY_URL in the Settings > Secrets panel.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Sovereign AI Gateway rate limit reached. Please retry shortly or scale the gateway configured via SOVEREIGN_AI_GATEWAY_URL.',
        });
        return;
      }

      res.status(502).json({
        error: `AI compliance audit failed: ${message}`,
      });
    }
  });

  const GITHUB_TOKEN_REGEX = /^[A-Za-z0-9_=-]{10,255}$/;
  const ALLOWED_GH_SORTS = new Set(['stars', 'updated', 'forks']);
  const ALLOWED_GH_ORDERS = new Set(['desc', 'asc']);

  const resolveServerGitHubToken = (req: express.Request): {
    token: string | null;
    source: 'session-token' | 'server-env' | 'none';
  } => {
    const headerVal = req.header('x-github-token')?.trim() ?? '';
    if (headerVal && GITHUB_TOKEN_REGEX.test(headerVal)) {
      return { token: headerVal, source: 'session-token' };
    }
    const envToken = process.env.GITHUB_TOKEN?.trim() ?? '';
    if (envToken && envToken !== 'MY_GITHUB_TOKEN' && GITHUB_TOKEN_REGEX.test(envToken)) {
      return { token: envToken, source: 'server-env' };
    }
    return { token: null, source: 'none' };
  };

  app.get('/api/github/status', (req, res) => {
    const envToken = process.env.GITHUB_TOKEN?.trim() ?? '';
    const serverTokenConfigured =
      Boolean(envToken) && envToken !== 'MY_GITHUB_TOKEN' && GITHUB_TOKEN_REGEX.test(envToken);
    const resolved = resolveServerGitHubToken(req);
    res.json({
      serverTokenConfigured,
      authSource: resolved.source,
    });
  });

  app.post('/api/github/verify', async (req, res) => {
    const resolved = resolveServerGitHubToken(req);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'oss-radar-app',
    };
    if (resolved.token) {
      headers.Authorization = `Bearer ${resolved.token}`;
    }

    try {
      const rateRes = await fetch('https://api.github.com/rate_limit', { headers });
      if (rateRes.status === 401 || rateRes.status === 403) {
        res.status(401).json({
          authenticated: false,
          authSource: resolved.source,
          error: 'GitHub rejected the token. Check token scopes or expiration.',
        });
        return;
      }
      if (!rateRes.ok) {
        res.status(502).json({
          authenticated: false,
          authSource: resolved.source,
          error: `GitHub API returned status ${rateRes.status}.`,
        });
        return;
      }

      const rateData = (await rateRes.json()) as {
        resources?: {
          core?: { limit?: number; remaining?: number; reset?: number };
          search?: { limit?: number; remaining?: number };
        };
      };

      let login: string | undefined;
      if (resolved.token) {
        try {
          const userRes = await fetch('https://api.github.com/user', { headers });
          if (userRes.ok) {
            const userData = (await userRes.json()) as { login?: string };
            if (typeof userData.login === 'string') {
              login = userData.login;
            }
          }
        } catch {
          // Non-fatal if fine-grained token lacks user:read
        }
      }

      const core = rateData.resources?.core;
      const search = rateData.resources?.search;
      res.json({
        authenticated: Boolean(resolved.token),
        authSource: resolved.source,
        login,
        coreLimit: core?.limit ?? (resolved.token ? 5000 : 60),
        coreRemaining: core?.remaining ?? 0,
        searchLimit: search?.limit ?? (resolved.token ? 30 : 10),
        searchRemaining: search?.remaining ?? 0,
        resetAt: core?.reset ? new Date(core.reset * 1000).toISOString() : null,
      });
    } catch {
      res.status(503).json({
        authenticated: false,
        authSource: resolved.source,
        error: 'Unable to reach api.github.com from this environment.',
      });
    }
  });

  app.get('/api/github/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ || rawQ.length > 200) {
      res.status(400).json({ error: 'Query parameter "q" must be between 1 and 200 characters.' });
      return;
    }

    const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'stars';
    const sort = ALLOWED_GH_SORTS.has(rawSort) ? rawSort : 'stars';

    const rawOrder = typeof req.query.order === 'string' ? req.query.order : 'desc';
    const order = ALLOWED_GH_ORDERS.has(rawOrder) ? rawOrder : 'desc';

    const rawPerPage = Number(req.query.per_page);
    const perPage =
      Number.isFinite(rawPerPage) && rawPerPage >= 1
        ? Math.min(20, Math.round(rawPerPage))
        : 10;

    const resolved = resolveServerGitHubToken(req);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'oss-radar-app',
    };
    if (resolved.token) {
      headers.Authorization = `Bearer ${resolved.token}`;
    }

    const params = new URLSearchParams({
      q: rawQ,
      sort,
      order,
      per_page: String(perPage),
    });

    try {
      const ghRes = await fetch(`https://api.github.com/search/repositories?${params.toString()}`, {
        headers,
      });

      if (!ghRes.ok) {
        const status = ghRes.status === 401 ? 401 : ghRes.status === 403 ? 429 : 502;
        if (status === 429) metrics.rateLimitBlocks.inc({});
        res.status(status).json({
          error:
            ghRes.status === 401
              ? 'GitHub token was rejected. Update your token in GitHub Config.'
              : ghRes.status === 403
              ? 'GitHub API rate limit reached. Add a GitHub token in GitHub Config for 5,000 req/hr.'
              : `GitHub search failed with status ${ghRes.status}.`,
          authSource: resolved.source,
        });
        return;
      }

      const payload = (await ghRes.json()) as { items?: unknown[]; total_count?: number };
      res.json({
        items: Array.isArray(payload.items) ? payload.items : [],
        total_count: typeof payload.total_count === 'number' ? payload.total_count : 0,
        authSource: resolved.source,
      });
    } catch {
      res.status(503).json({
        error: 'Unable to reach GitHub API from this environment.',
        authSource: resolved.source,
      });
    }
  });

  app.get('/api/platforms/search', async (req, res) => {
    const rawPlatform = typeof req.query.platform === 'string' ? req.query.platform.trim().toLowerCase() : 'github';
    if (!isValidPlatform(rawPlatform)) {
      res.status(400).json({
        error: 'Invalid "platform". Expected one of: github, gitlab, bitbucket, codeberg.',
      });
      return;
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ || rawQ.length > 200) {
      res.status(400).json({ error: 'Query parameter "q" must be between 1 and 200 characters.' });
      return;
    }

    const rawPerPage = Number(req.query.per_page);
    const perPage =
      Number.isFinite(rawPerPage) && rawPerPage >= 1
        ? Math.min(20, Math.round(rawPerPage))
        : 10;

    try {
      if (rawPlatform === 'github') {
        const resolved = resolveServerGitHubToken(req);
        const headers: Record<string, string> = {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'oss-radar-app',
        };
        if (resolved.token) {
          headers.Authorization = `Bearer ${resolved.token}`;
        }
        const params = new URLSearchParams({
          q: rawQ,
          sort: 'stars',
          order: 'desc',
          per_page: String(perPage),
        });
        const ghRes = await fetch(`https://api.github.com/search/repositories?${params.toString()}`, {
          headers,
        });
        if (!ghRes.ok) {
          const status = ghRes.status === 401 ? 401 : ghRes.status === 403 ? 429 : 502;
          res.status(status).json({
            error:
              ghRes.status === 403
                ? 'GitHub API rate limit reached. Add a GitHub token in GitHub Config for 5,000 req/hr.'
                : `GitHub search failed with status ${ghRes.status}.`,
            platform: rawPlatform,
          });
          return;
        }
        const payload = (await ghRes.json()) as { items?: GitHubSearchRepoItem[] };
        const items = Array.isArray(payload.items) ? payload.items : [];
        res.json({
          platform: rawPlatform,
          repos: items.map((item) => mapGitHubApiRepo(item)),
          authSource: resolved.source,
        });
        return;
      }

      if (rawPlatform === 'gitlab') {
        const envGitLabToken = process.env.GITLAB_TOKEN?.trim() ?? '';
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'User-Agent': 'oss-radar-app',
        };
        if (envGitLabToken && GITHUB_TOKEN_REGEX.test(envGitLabToken)) {
          headers['PRIVATE-TOKEN'] = envGitLabToken;
        }
        const params = new URLSearchParams({
          search: rawQ,
          order_by: 'star_count',
          sort: 'desc',
          per_page: String(perPage),
          visibility: 'public',
        });
        const glRes = await fetch(`https://gitlab.com/api/v4/projects?${params.toString()}`, {
          headers,
        });
        if (!glRes.ok) {
          if (glRes.status === 429) metrics.rateLimitBlocks.inc({});
          res.status(glRes.status === 429 ? 429 : 502).json({
            error: `GitLab public search failed with status ${glRes.status}.`,
            platform: rawPlatform,
          });
          return;
        }
        const payload = (await glRes.json()) as GitLabProjectItem[];
        const items = Array.isArray(payload) ? payload : [];
        res.json({
          platform: rawPlatform,
          repos: items.map((item) => mapGitLabProjectToRepo(item)),
        });
        return;
      }

      if (rawPlatform === 'bitbucket') {
        const safeTerm = rawQ.replace(/["\\]/g, '').slice(0, 80);
        const bbQuery = `name ~ "${safeTerm}"`;
        const params = new URLSearchParams({
          q: bbQuery,
          pagelen: String(perPage),
          sort: '-updated_on',
        });
        const bbRes = await fetch(`https://api.bitbucket.org/2.0/repositories?${params.toString()}`, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'oss-radar-app',
          },
        });
        if (!bbRes.ok) {
          if (bbRes.status === 429) metrics.rateLimitBlocks.inc({});
          res.status(bbRes.status === 429 ? 429 : 502).json({
            error: `Bitbucket public search failed with status ${bbRes.status}.`,
            platform: rawPlatform,
          });
          return;
        }
        const payload = (await bbRes.json()) as { values?: BitbucketRepoItem[] };
        const items = Array.isArray(payload.values) ? payload.values : [];
        res.json({
          platform: rawPlatform,
          repos: items.map((item) => mapBitbucketRepoToRepo(item)),
        });
        return;
      }

      // Codeberg (Gitea/Forgejo compatible API on fixed codeberg.org host)
      const cbParams = new URLSearchParams({
        q: rawQ,
        sort: 'stars',
        order: 'desc',
        limit: String(perPage),
      });
      const cbRes = await fetch(`https://codeberg.org/api/v1/repos/search?${cbParams.toString()}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'oss-radar-app',
        },
      });
      if (!cbRes.ok) {
        if (cbRes.status === 429) metrics.rateLimitBlocks.inc({});
        res.status(cbRes.status === 429 ? 429 : 502).json({
          error: `Codeberg public search failed with status ${cbRes.status}.`,
          platform: rawPlatform,
        });
        return;
      }
      const payload = (await cbRes.json()) as { data?: CodebergRepoItem[] };
      const items = Array.isArray(payload.data) ? payload.data : [];
      res.json({
        platform: rawPlatform,
        repos: items.map((item) => mapCodebergRepoToRepo(item)),
      });
    } catch {
      res.status(503).json({
        error: `Unable to reach ${rawPlatform} API from this environment.`,
        platform: rawPlatform,
      });
    }
  });

  app.get('/api/webhooks/status', (_req, res) => {
    const rawSlack = process.env.SLACK_WEBHOOK_URL?.trim() ?? '';
    const rawTeams = process.env.TEAMS_WEBHOOK_URL?.trim() ?? '';
    const slackEnvConfigured = Boolean(rawSlack) && validateWebhookUrl(rawSlack, 'slack').valid;
    const teamsEnvConfigured = Boolean(rawTeams) && validateWebhookUrl(rawTeams, 'teams').valid;
    res.json({
      slackEnvConfigured,
      teamsEnvConfigured,
    });
  });

  app.post('/api/webhooks/dispatch', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid JSON request payload.' });
      return;
    }

    const rawProvider = body.provider;
    if (rawProvider !== 'slack' && rawProvider !== 'teams') {
      res.status(400).json({ ok: false, error: 'Invalid "provider". Expected "slack" or "teams".' });
      return;
    }
    const provider: WebhookProvider = rawProvider;

    const trigger: 'sync-discovery' | 'test' =
      body.trigger === 'sync-discovery' ? 'sync-discovery' : 'test';
    const organizationName =
      typeof body.organizationName === 'string' && body.organizationName.trim()
        ? body.organizationName.trim().slice(0, 120)
        : 'Engineering Organization';
    const channelLabel =
      typeof body.channelLabel === 'string' && body.channelLabel.trim()
        ? body.channelLabel.trim().slice(0, 80)
        : provider === 'slack'
        ? '#oss-alerts'
        : 'Engineering Channel';
    const includeRiskScores = body.includeRiskScores !== false;
    const useServerSecret = Boolean(body.useServerSecret);
    const dryRun = Boolean(body.dryRun);

    const rawRepos = Array.isArray(body.repositories) ? body.repositories : [];
    const safeRepos: WebhookAlertRepoPayload[] = [];
    const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, Math.round(n)));
    };

    for (const item of rawRepos.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const fullName =
        typeof r.fullName === 'string' && r.fullName.trim()
          ? r.fullName.trim().slice(0, 140)
          : '';
      if (!fullName) continue;
      const complianceStatus =
        r.complianceStatus === 'adopt' ||
        r.complianceStatus === 'review' ||
        r.complianceStatus === 'restricted'
          ? r.complianceStatus
          : 'adopt';
      safeRepos.push({
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 140) : fullName,
        fullName,
        url: sanitizeHttpsUrl(typeof r.url === 'string' ? r.url : '', 'https://github.com'),
        platformLabel:
          typeof r.platformLabel === 'string' && r.platformLabel.trim()
            ? r.platformLabel.trim().slice(0, 32)
            : 'GitHub',
        language:
          typeof r.language === 'string' && r.language.trim()
            ? r.language.trim().slice(0, 40)
            : 'Unknown',
        licenseSpdx:
          typeof r.licenseSpdx === 'string' && r.licenseSpdx.trim()
            ? r.licenseSpdx.trim().slice(0, 48)
            : 'NOASSERTION',
        complianceStatus,
        stars: clampInt(r.stars, 0, 5_000_000, 0),
        weeklyCommits: clampInt(r.weeklyCommits, 0, 100_000, 0),
        busFactor: clampInt(r.busFactor, 1, 50, 2),
        maintainerRiskScore: clampInt(r.maintainerRiskScore, 0, 100, 35),
        bdflName:
          typeof r.bdflName === 'string' && r.bdflName.trim()
            ? r.bdflName.trim().slice(0, 80)
            : null,
      });
    }

    if (safeRepos.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'At least one valid repository entry is required to dispatch a webhook alert.',
      });
      return;
    }

    const payload =
      provider === 'slack'
        ? buildSlackAlertPayload({
            organizationName,
            channelLabel,
            trigger,
            repositories: safeRepos,
            includeRiskScores,
          })
        : buildTeamsAlertPayload({
            organizationName,
            channelLabel,
            trigger,
            repositories: safeRepos,
            includeRiskScores,
          });

    if (dryRun) {
      metrics.webhookDeliveries.inc({ provider, status: 'simulated' });
      res.json({
        ok: true,
        status: 'simulated',
        provider,
        matchedCount: safeRepos.length,
        payload,
      });
      return;
    }

    const targetUrl = useServerSecret
      ? (provider === 'slack'
          ? process.env.SLACK_WEBHOOK_URL?.trim()
          : process.env.TEAMS_WEBHOOK_URL?.trim()) ?? ''
      : typeof body.webhookUrl === 'string'
      ? body.webhookUrl.trim()
      : '';

    if (!targetUrl) {
      res.status(400).json({
        ok: false,
        error: useServerSecret
          ? `Server secret ${provider === 'slack' ? 'SLACK_WEBHOOK_URL' : 'TEAMS_WEBHOOK_URL'} is not configured in Settings > Secrets.`
          : 'A valid HTTPS webhook URL is required for live dispatch.',
      });
      return;
    }

    const validation = validateWebhookUrl(targetUrl, provider);
    if (!validation.valid || !validation.normalizedUrl) {
      res.status(400).json({
        ok: false,
        error: validation.error || 'Webhook URL is not permitted.',
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const upstreamRes = await fetch(validation.normalizedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'oss-radar-webhook-dispatcher',
        },
        body: JSON.stringify(payload),
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        metrics.webhookDeliveries.inc({ provider, status: 'failed' });
        res.status(502).json({
          ok: false,
          status: 'failed',
          provider,
          error: 'Webhook endpoint attempted a redirect, which is blocked for security.',
        });
        return;
      }

      if (!upstreamRes.ok) {
        metrics.webhookDeliveries.inc({ provider, status: 'failed' });
        res.status(502).json({
          ok: false,
          status: 'failed',
          provider,
          httpStatus: upstreamRes.status,
          error: `${provider === 'slack' ? 'Slack' : 'Microsoft Teams'} rejected the webhook request with HTTP ${upstreamRes.status}.`,
        });
        return;
      }

      metrics.webhookDeliveries.inc({ provider, status: 'delivered' });
      res.json({
        ok: true,
        status: 'delivered',
        provider,
        httpStatus: upstreamRes.status,
        matchedCount: safeRepos.length,
      });
    } catch (err) {
      metrics.webhookDeliveries.inc({ provider, status: 'failed' });
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(isTimeout ? 504 : 503).json({
        ok: false,
        status: 'failed',
        provider,
        error: isTimeout
          ? 'Webhook dispatch timed out after 8 seconds.'
          : `Unable to reach ${provider === 'slack' ? 'Slack' : 'Microsoft Teams'} webhook endpoint from this environment.`,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });


  app.get('/api/security/advisories', async (req, res) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    if (!isValidRepoFullName(rawRepo)) {
      res.status(400).json({
        error: 'Invalid "repo" query parameter. Expected strict "owner/name" format.',
      });
      return;
    }

    const rawPlatform =
      typeof req.query.platform === 'string'
        ? req.query.platform.trim().toLowerCase()
        : 'github';
    const platform = isValidPlatform(rawPlatform) ? rawPlatform : 'github';

    const rawLanguage =
      typeof req.query.language === 'string' ? req.query.language.trim().slice(0, 40) : '';

    const [owner, repoName] = rawRepo.split('/');
    const resolvedToken = resolveServerGitHubToken(req);

    const fetchWithTimeout = async (url: string, init: RequestInit): Promise<Response> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      try {
        return await fetch(url, { ...init, redirect: 'manual', signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
    };

    const sourcesQueried: string[] = [];
    const collected: SecurityAdvisory[] = [];
    let anyLiveSuccess = false;
    const warnings: string[] = [];

    const tasks: Array<Promise<void>> = [];

    // 1. Live GitHub Repository Security Advisories API (for GitHub repos)
    if (platform === 'github') {
      tasks.push(
        (async () => {
          const headers: Record<string, string> = {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'oss-radar-app',
          };
          if (resolvedToken.token) {
            headers.Authorization = `Bearer ${resolvedToken.token}`;
          }
          const ghUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
            repoName
          )}/security-advisories?per_page=15`;
          try {
            const ghRes = await fetchWithTimeout(ghUrl, { method: 'GET', headers });
            if (ghRes.ok) {
              const payload = await ghRes.json();
              collected.push(...normalizeGitHubAdvisories(payload, rawRepo));
              sourcesQueried.push('GitHub Advisory DB');
              anyLiveSuccess = true;
            } else if (ghRes.status === 404) {
              // Repo has no published GitHub security advisories or advisories disabled
              sourcesQueried.push('GitHub Advisory DB');
              anyLiveSuccess = true;
            } else if (ghRes.status === 403 || ghRes.status === 429) {
              warnings.push('GitHub Advisory API rate-limited');
            }
          } catch {
            warnings.push('GitHub Advisory API unreachable');
          }
        })()
      );
    }

    // 2. Live OSV.dev Vulnerability Database API (cross-platform package ecosystems)
    const osvTarget = resolvePackageTargetForOsv(rawRepo, rawLanguage);
    if (osvTarget) {
      tasks.push(
        (async () => {
          try {
            const osvRes = await fetchWithTimeout('https://api.osv.dev/v1/query', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'oss-radar-app',
              },
              body: JSON.stringify({
                package: {
                  ecosystem: osvTarget.ecosystem,
                  name: osvTarget.name,
                },
              }),
            });
            if (osvRes.ok) {
              const payload = await osvRes.json();
              collected.push(...normalizeOsvAdvisories(payload, osvTarget.name));
              sourcesQueried.push(`OSV.dev (${osvTarget.ecosystem})`);
              anyLiveSuccess = true;
            } else {
              warnings.push(`OSV.dev responded with HTTP ${osvRes.status}`);
            }
          } catch {
            warnings.push('OSV.dev API unreachable');
          }
        })()
      );
    }

    await Promise.all(tasks);

    if (anyLiveSuccess) {
      const advisories = dedupeAndSortAdvisories(collected).slice(0, 15);
      for (const source of sourcesQueried) {
        metrics.advisoryRequests.inc({ source, status: 'ok' });
      }
      res.json({
        repoFullName: rawRepo,
        platform,
        scannedAt: new Date().toISOString(),
        live: true,
        sourcesQueried,
        sourceLabel:
          sourcesQueried.length > 0 ? `Live · ${sourcesQueried.join(' + ')}` : 'Live Advisory Scan',
        warning: warnings.length > 0 ? warnings.join('; ') : undefined,
        advisories,
      });
      return;
    }

    // Graceful offline / rate-limited fallback so the inspector always shows a clear baseline
    const baseline = getBaselineSecurityAdvisories(rawRepo);
    metrics.advisoryRequests.inc({ source: 'baseline', status: 'baseline' });
    res.json({
      repoFullName: rawRepo,
      platform,
      scannedAt: new Date().toISOString(),
      live: false,
      sourcesQueried: ['Baseline Advisory Feed'],
      sourceLabel: 'Cached Baseline Feed',
      warning:
        warnings.length > 0
          ? `${warnings.join('; ')}. Showing baseline vulnerability intelligence.`
          : 'Live advisory feeds unavailable. Showing baseline vulnerability intelligence.',
      advisories: baseline,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 injects /@vite/client even when hmr/ws are disabled in middleware mode.
    // Serve a WebSocket-free ESM shim so styles and modules load cleanly without
    // attempting ws://...:24678 connections (which fail behind HTTPS reverse proxies).
    const noopViteClient = [
      'const sheetsMap = new Map();',
      'export function updateStyle(id, content) {',
      '  let style = sheetsMap.get(id);',
      '  if (!style) {',
      '    style = document.createElement("style");',
      '    style.setAttribute("type", "text/css");',
      '    style.setAttribute("data-vite-dev-id", id);',
      '    style.textContent = content;',
      '    document.head.appendChild(style);',
      '    sheetsMap.set(id, style);',
      '  } else {',
      '    style.textContent = content;',
      '  }',
      '}',
      'export function removeStyle(id) {',
      '  const style = sheetsMap.get(id);',
      '  if (style) {',
      '    style.remove();',
      '    sheetsMap.delete(id);',
      '  }',
      '}',
      'export function createHotContext() {',
      '  return {',
      '    data: {},',
      '    accept() {},',
      '    acceptExports() {},',
      '    dispose() {},',
      '    prune() {},',
      '    invalidate() {},',
      '    on() {},',
      '    off() {},',
      '    send() {},',
      '  };',
      '}',
      'export function injectQuery(url) { return url; }',
      'export class ErrorOverlay {}',
    ].join('\n');

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/javascript').send(noopViteClient);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  return app;
}

async function startServer() {
  const app = await createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OSS Radar server running on http://0.0.0.0:${PORT}`);
  });
}

if (import.meta.main) {
  void startServer();
}
