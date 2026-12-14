import type { GitPlatform, Repository } from '../types/repo';
import { sanitizeHttpsUrl } from './platforms';

export type AdvisorySeverity = 'critical' | 'high' | 'moderate' | 'low';
export type AdvisorySource = 'github' | 'osv' | 'baseline';
export type AdvisoryRiskTier = 'clean' | 'low' | 'elevated' | 'critical';

export interface SecurityAdvisory {
  id: string;
  cveId: string | null;
  summary: string;
  severity: AdvisorySeverity;
  cvssScore: number | null;
  publishedAt: string;
  patchedVersion: string | null;
  affectedPackage: string;
  source: AdvisorySource;
  url: string;
}

export interface AdvisoryScanSummary {
  totalCount: number;
  counts: Record<AdvisorySeverity, number>;
  patchedCount: number;
  unpatchedCount: number;
  highestSeverity: AdvisorySeverity | null;
  postureScore: number;
  riskTier: AdvisoryRiskTier;
  riskLabel: string;
  recommendation: string;
}

export interface AdvisoryScanResponse {
  repoFullName: string;
  platform: GitPlatform;
  scannedAt: string;
  live: boolean;
  sourcesQueried: string[];
  sourceLabel: string;
  warning?: string;
  advisories: SecurityAdvisory[];
}

export interface OsvPackageTarget {
  ecosystem: string;
  name: string;
}

export const REPO_FULLNAME_REGEX = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,120}$/;

const SEVERITY_RANK: Record<AdvisorySeverity, number> = {
  critical: 4,
  high: 3,
  moderate: 2,
  low: 1,
};

const KNOWN_OSV_PACKAGE_MAP: Record<string, OsvPackageTarget> = {
  'vitejs/vite': { ecosystem: 'npm', name: 'vite' },
  'vercel/next.js': { ecosystem: 'npm', name: 'next' },
  'facebook/react': { ecosystem: 'npm', name: 'react' },
  'tailwindlabs/tailwindcss': { ecosystem: 'npm', name: 'tailwindcss' },
  'sveltejs/svelte': { ecosystem: 'npm', name: 'svelte' },
  'vuejs/core': { ecosystem: 'npm', name: 'vue' },
  'supabase/supabase': { ecosystem: 'npm', name: '@supabase/supabase-js' },
  'shadcn-ui/ui': { ecosystem: 'npm', name: 'shadcn' },
  'fastapi/fastapi': { ecosystem: 'PyPI', name: 'fastapi' },
  'django/django': { ecosystem: 'PyPI', name: 'Django' },
  'langchain-ai/langchain': { ecosystem: 'PyPI', name: 'langchain' },
  'openpyxl/openpyxl': { ecosystem: 'PyPI', name: 'openpyxl' },
  'tokio-rs/tokio': { ecosystem: 'crates.io', name: 'tokio' },
  'astral-sh/ruff': { ecosystem: 'PyPI', name: 'ruff' },
  'ollama/ollama': { ecosystem: 'Go', name: 'github.com/ollama/ollama' },
  'kubernetes/kubernetes': { ecosystem: 'Go', name: 'k8s.io/kubernetes' },
  'opentofu/opentofu': { ecosystem: 'Go', name: 'github.com/opentofu/opentofu' },
  'hashicorp/terraform': { ecosystem: 'Go', name: 'github.com/hashicorp/terraform' },
  'prometheus/prometheus': { ecosystem: 'Go', name: 'github.com/prometheus/prometheus' },
  'grafana/grafana': { ecosystem: 'Go', name: 'github.com/grafana/grafana' },
  'forgejo/forgejo': { ecosystem: 'Go', name: 'codeberg.org/forgejo/forgejo' },
  'torvalds/linux': { ecosystem: 'Linux', name: 'Kernel' },
  'gitlab-org/gitlab': { ecosystem: 'RubyGems', name: 'gitlab' },
  'atlassian/aui': { ecosystem: 'npm', name: '@atlassian/aui' },
  'apache/arrow': { ecosystem: 'PyPI', name: 'pyarrow' },
  'duckdb/duckdb': { ecosystem: 'PyPI', name: 'duckdb' },
  'postgres/postgres': { ecosystem: 'Debian', name: 'postgresql-16' },
  'sqlite/sqlite': { ecosystem: 'Debian', name: 'sqlite3' },
};

export function isValidRepoFullName(value: string): boolean {
  if (!REPO_FULLNAME_REGEX.test(value)) return false;
  if (value.includes('..')) return false;
  return true;
}

export function normalizeSeverity(raw: unknown, cvssScore?: number | null): AdvisorySeverity {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'critical') return 'critical';
    if (lower === 'high') return 'high';
    if (lower === 'moderate' || lower === 'medium') return 'moderate';
    if (lower === 'low') return 'low';
  }
  if (typeof cvssScore === 'number' && Number.isFinite(cvssScore)) {
    if (cvssScore >= 9.0) return 'critical';
    if (cvssScore >= 7.0) return 'high';
    if (cvssScore >= 4.0) return 'moderate';
    return 'low';
  }
  return 'moderate';
}

export function parseCvssScore(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 10) {
    return Math.round(raw * 10) / 10;
  }
  if (typeof raw === 'string') {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10) {
      return Math.round(parsed * 10) / 10;
    }
  }
  return null;
}

export function resolvePackageTargetForOsv(
  repoFullName: string,
  language?: string
): OsvPackageTarget | null {
  const key = repoFullName.trim().toLowerCase();
  if (KNOWN_OSV_PACKAGE_MAP[key]) {
    return KNOWN_OSV_PACKAGE_MAP[key];
  }

  const parts = repoFullName.split('/');
  if (parts.length !== 2) return null;
  const repoName = parts[1].trim();
  if (!repoName) return null;

  const lang = (language ?? '').trim().toLowerCase();
  if (lang === 'typescript' || lang === 'javascript') {
    return { ecosystem: 'npm', name: repoName.toLowerCase() };
  }
  if (lang === 'python') {
    return { ecosystem: 'PyPI', name: repoName.toLowerCase() };
  }
  if (lang === 'rust') {
    return { ecosystem: 'crates.io', name: repoName.toLowerCase() };
  }
  if (lang === 'go') {
    return { ecosystem: 'Go', name: `github.com/${repoFullName}` };
  }
  if (lang === 'ruby') {
    return { ecosystem: 'RubyGems', name: repoName.toLowerCase() };
  }
  return null;
}

interface GitHubRawAdvisory {
  ghsa_id?: unknown;
  cve_id?: unknown;
  summary?: unknown;
  severity?: unknown;
  cvss?: { score?: unknown };
  published_at?: unknown;
  html_url?: unknown;
  vulnerabilities?: Array<{
    package?: { name?: unknown };
    patched_versions?: unknown;
    first_patched_version?: unknown;
  }>;
}

export function normalizeGitHubAdvisories(
  raw: unknown,
  repoFullName: string
): SecurityAdvisory[] {
  if (!Array.isArray(raw)) return [];
  const results: SecurityAdvisory[] = [];

  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const adv = item as GitHubRawAdvisory;
    const ghsaId =
      typeof adv.ghsa_id === 'string' && adv.ghsa_id.trim() ? adv.ghsa_id.trim().slice(0, 64) : '';
    const cveId =
      typeof adv.cve_id === 'string' && adv.cve_id.trim() ? adv.cve_id.trim().slice(0, 64) : null;
    const id = ghsaId || cveId;
    if (!id) continue;

    const cvssScore = parseCvssScore(adv.cvss?.score);
    const severity = normalizeSeverity(adv.severity, cvssScore);
    const summary =
      typeof adv.summary === 'string' && adv.summary.trim()
        ? adv.summary.trim().slice(0, 260)
        : `Published security advisory for ${repoFullName}.`;
    const publishedAt =
      typeof adv.published_at === 'string' && adv.published_at.length >= 10
        ? adv.published_at.slice(0, 10)
        : new Date().toISOString().slice(0, 10);

    const firstVuln = Array.isArray(adv.vulnerabilities) ? adv.vulnerabilities[0] : undefined;
    const patchedRaw = firstVuln?.first_patched_version ?? firstVuln?.patched_versions;
    const patchedVersion =
      typeof patchedRaw === 'string' && patchedRaw.trim() ? patchedRaw.trim().slice(0, 48) : null;
    const affectedPackage =
      typeof firstVuln?.package?.name === 'string' && firstVuln.package.name.trim()
        ? firstVuln.package.name.trim().slice(0, 80)
        : repoFullName.split('/')[1] || repoFullName;

    const fallbackUrl = ghsaId
      ? `https://github.com/advisories/${encodeURIComponent(ghsaId)}`
      : `https://github.com/${repoFullName}/security/advisories`;
    const url = sanitizeHttpsUrl(typeof adv.html_url === 'string' ? adv.html_url : '', fallbackUrl);

    results.push({
      id,
      cveId,
      summary,
      severity,
      cvssScore,
      publishedAt,
      patchedVersion,
      affectedPackage,
      source: 'github',
      url,
    });
  }

  return results;
}

interface OsvRawVuln {
  id?: unknown;
  aliases?: unknown;
  summary?: unknown;
  details?: unknown;
  published?: unknown;
  database_specific?: { severity?: unknown; cvss_score?: unknown };
  severity?: Array<{ type?: unknown; score?: unknown }>;
  references?: Array<{ type?: unknown; url?: unknown }>;
  affected?: Array<{
    package?: { name?: unknown };
    ranges?: Array<{ events?: Array<{ fixed?: unknown }> }>;
  }>;
}

export function normalizeOsvAdvisories(
  raw: unknown,
  fallbackPackage: string
): SecurityAdvisory[] {
  const vulns =
    raw && typeof raw === 'object' && Array.isArray((raw as { vulns?: unknown }).vulns)
      ? ((raw as { vulns: unknown[] }).vulns as OsvRawVuln[])
      : [];

  const results: SecurityAdvisory[] = [];
  for (const vuln of vulns.slice(0, 20)) {
    if (!vuln || typeof vuln !== 'object') continue;
    const id = typeof vuln.id === 'string' && vuln.id.trim() ? vuln.id.trim().slice(0, 64) : '';
    if (!id) continue;

    const aliases = Array.isArray(vuln.aliases)
      ? vuln.aliases.filter((a): a is string => typeof a === 'string')
      : [];
    const cveId =
      (id.startsWith('CVE-') ? id : aliases.find((a) => a.startsWith('CVE-'))) ?? null;

    const cvssScore = parseCvssScore(vuln.database_specific?.cvss_score);
    const severity = normalizeSeverity(vuln.database_specific?.severity, cvssScore);

    const rawSummary =
      typeof vuln.summary === 'string' && vuln.summary.trim()
        ? vuln.summary.trim()
        : typeof vuln.details === 'string' && vuln.details.trim()
        ? vuln.details.trim().split('\n')[0]
        : `Advisory ${id} affecting ${fallbackPackage}.`;
    const summary = rawSummary.slice(0, 260);

    const publishedAt =
      typeof vuln.published === 'string' && vuln.published.length >= 10
        ? vuln.published.slice(0, 10)
        : new Date().toISOString().slice(0, 10);

    let patchedVersion: string | null = null;
    let affectedPackage = fallbackPackage;
    if (Array.isArray(vuln.affected)) {
      for (const aff of vuln.affected) {
        if (typeof aff.package?.name === 'string' && aff.package.name.trim()) {
          affectedPackage = aff.package.name.trim().slice(0, 80);
        }
        if (Array.isArray(aff.ranges)) {
          for (const range of aff.ranges) {
            if (!Array.isArray(range.events)) continue;
            for (const ev of range.events) {
              if (typeof ev.fixed === 'string' && ev.fixed.trim()) {
                patchedVersion = ev.fixed.trim().slice(0, 48);
              }
            }
          }
        }
      }
    }

    const advisoryRef = Array.isArray(vuln.references)
      ? vuln.references.find(
          (r) =>
            typeof r.url === 'string' &&
            (r.type === 'ADVISORY' || r.url.startsWith('https://github.com/advisories/'))
        )?.url
      : undefined;

    const fallbackUrl = `https://osv.dev/vulnerability/${encodeURIComponent(id)}`;
    const url = sanitizeHttpsUrl(typeof advisoryRef === 'string' ? advisoryRef : '', fallbackUrl);

    results.push({
      id,
      cveId,
      summary,
      severity,
      cvssScore,
      publishedAt,
      patchedVersion,
      affectedPackage,
      source: 'osv',
      url,
    });
  }

  return results;
}

export function dedupeAndSortAdvisories(advisories: SecurityAdvisory[]): SecurityAdvisory[] {
  const byKey = new Map<string, SecurityAdvisory>();

  for (const adv of advisories) {
    const dedupeKey = (adv.cveId || adv.id).toUpperCase();
    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, adv);
      continue;
    }

    // Prefer richer metadata (higher severity, CVSS score, or patched version)
    const existingScore =
      (existing.cvssScore !== null ? 2 : 0) +
      (existing.patchedVersion ? 1 : 0) +
      (existing.source === 'github' ? 1 : 0);
    const candidateScore =
      (adv.cvssScore !== null ? 2 : 0) +
      (adv.patchedVersion ? 1 : 0) +
      (adv.source === 'github' ? 1 : 0);

    if (
      SEVERITY_RANK[adv.severity] > SEVERITY_RANK[existing.severity] ||
      candidateScore > existingScore
    ) {
      byKey.set(dedupeKey, {
        ...existing,
        ...adv,
        cveId: adv.cveId ?? existing.cveId,
        cvssScore: adv.cvssScore ?? existing.cvssScore,
        patchedVersion: adv.patchedVersion ?? existing.patchedVersion,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.publishedAt.localeCompare(a.publishedAt);
  });
}

export function computeAdvisoryScanSummary(
  advisories: SecurityAdvisory[],
  hasSecurityPolicy: boolean
): AdvisoryScanSummary {
  const counts: Record<AdvisorySeverity, number> = {
    critical: 0,
    high: 0,
    moderate: 0,
    low: 0,
  };

  let patchedCount = 0;
  let unpatchedCount = 0;

  for (const adv of advisories) {
    counts[adv.severity] += 1;
    if (adv.patchedVersion) {
      patchedCount += 1;
    } else {
      unpatchedCount += 1;
    }
  }

  const highestSeverity: AdvisorySeverity | null =
    counts.critical > 0
      ? 'critical'
      : counts.high > 0
      ? 'high'
      : counts.moderate > 0
      ? 'moderate'
      : counts.low > 0
      ? 'low'
      : null;

  const penalty =
    counts.critical * 28 +
    counts.high * 15 +
    counts.moderate * 7 +
    counts.low * 3 +
    unpatchedCount * 10 +
    (hasSecurityPolicy ? 0 : 8);

  const postureScore = Math.max(0, Math.min(100, 100 - penalty));

  let riskTier: AdvisoryRiskTier = 'clean';
  let riskLabel = 'No Active CVEs';
  let recommendation = hasSecurityPolicy
    ? 'No open vulnerability advisories matched. Continue automated SBOM monitoring on dependency updates.'
    : 'No open advisories matched, though SECURITY.md disclosure policy is missing. Verify maintainer contact path.';

  if (counts.critical > 0 || (counts.high > 0 && unpatchedCount > 0)) {
    riskTier = 'critical';
    riskLabel = 'Critical Exposure';
    recommendation =
      unpatchedCount > 0
        ? 'Unpatched critical/high advisory detected. Block production rollout until upstream fix or WAF mitigation is verified.'
        : 'Critical advisories exist in older releases. Pin to the latest patched release and enforce lockfile verification in CI.';
  } else if (counts.high > 0 || counts.moderate >= 2) {
    riskTier = 'elevated';
    riskLabel = 'Elevated Review';
    recommendation =
      'Recent high/moderate advisories recorded. Confirm your pinned version is at or above the patched release before adoption.';
  } else if (advisories.length > 0) {
    riskTier = 'low';
    riskLabel = 'Low Exposure';
    recommendation =
      'Only low-impact or patched advisories found. Keep Dependabot/OSV checks active on minor upgrades.';
  }

  return {
    totalCount: advisories.length,
    counts,
    patchedCount,
    unpatchedCount,
    highestSeverity,
    postureScore,
    riskTier,
    riskLabel,
    recommendation,
  };
}

const CURATED_BASELINE_ADVISORIES: Record<string, SecurityAdvisory[]> = {
  'vitejs/vite': [
    {
      id: 'GHSA-356w-63v5-8wf4',
      cveId: 'CVE-2025-30208',
      summary: 'Vite dev server @fs access bypass via ?raw?? and ?import&raw?? query suffixes.',
      severity: 'high',
      cvssScore: 7.5,
      publishedAt: '2025-03-24',
      patchedVersion: '6.2.3',
      affectedPackage: 'vite',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-356w-63v5-8wf4',
    },
    {
      id: 'GHSA-vg6x-rcgg-rjx6',
      cveId: 'CVE-2025-24010',
      summary: 'Vite server.fs.deny bypass when serving files over WebSocket origin checks in dev mode.',
      severity: 'moderate',
      cvssScore: 6.5,
      publishedAt: '2025-01-20',
      patchedVersion: '6.0.9',
      affectedPackage: 'vite',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-vg6x-rcgg-rjx6',
    },
  ],
  'vercel/next.js': [
    {
      id: 'GHSA-f82v-jwr5-mffw',
      cveId: 'CVE-2025-29927',
      summary: 'Authorization bypass in Next.js middleware via crafted x-middleware-subrequest header.',
      severity: 'critical',
      cvssScore: 9.1,
      publishedAt: '2025-03-21',
      patchedVersion: '15.2.3',
      affectedPackage: 'next',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-f82v-jwr5-mffw',
    },
    {
      id: 'GHSA-gp8f-8m3g-qvj9',
      cveId: 'CVE-2024-46982',
      summary: 'Cache poisoning vulnerability in Next.js Pages Router static/SSR response caching.',
      severity: 'high',
      cvssScore: 7.5,
      publishedAt: '2024-09-18',
      patchedVersion: '14.2.10',
      affectedPackage: 'next',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-gp8f-8m3g-qvj9',
    },
  ],
  'ollama/ollama': [
    {
      id: 'GHSA-4p32-m77q-576f',
      cveId: 'CVE-2024-37032',
      summary: 'Path traversal during model manifest pull allowing arbitrary file read/overwrite (Probllama).',
      severity: 'high',
      cvssScore: 8.6,
      publishedAt: '2024-06-24',
      patchedVersion: '0.1.34',
      affectedPackage: 'ollama',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-4p32-m77q-576f',
    },
    {
      id: 'GHSA-9927-46p5-6gpx',
      cveId: 'CVE-2024-45436',
      summary: 'ZipSlip archive extraction flaw when unpacking custom GGUF model bundles.',
      severity: 'moderate',
      cvssScore: 6.2,
      publishedAt: '2024-09-12',
      patchedVersion: '0.3.10',
      affectedPackage: 'ollama',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-9927-46p5-6gpx',
    },
  ],
  'torvalds/linux': [
    {
      id: 'CVE-2025-21756',
      cveId: 'CVE-2025-21756',
      summary: 'Use-after-free in vsock transport reassignment enabling local privilege escalation.',
      severity: 'high',
      cvssScore: 7.8,
      publishedAt: '2025-02-27',
      patchedVersion: '6.13.4',
      affectedPackage: 'linux-kernel',
      source: 'baseline',
      url: 'https://nvd.nist.gov/vuln/detail/CVE-2025-21756',
    },
    {
      id: 'CVE-2024-53104',
      cveId: 'CVE-2024-53104',
      summary: 'Out-of-bounds write in USB Video Class (UVC) driver frame parsing.',
      severity: 'high',
      cvssScore: 7.8,
      publishedAt: '2024-12-02',
      patchedVersion: '6.12.2',
      affectedPackage: 'linux-kernel',
      source: 'baseline',
      url: 'https://nvd.nist.gov/vuln/detail/CVE-2024-53104',
    },
  ],
  'gitlab-org/gitlab': [
    {
      id: 'CVE-2025-0555',
      cveId: 'CVE-2025-0555',
      summary: 'Improper access control on CI pipeline artifact download endpoint for guest roles.',
      severity: 'high',
      cvssScore: 7.7,
      publishedAt: '2025-02-12',
      patchedVersion: '17.8.2',
      affectedPackage: 'gitlab',
      source: 'baseline',
      url: 'https://nvd.nist.gov/vuln/detail/CVE-2025-0555',
    },
  ],
  'fastapi/fastapi': [
    {
      id: 'GHSA-qf9m-vfgh-m389',
      cveId: 'CVE-2024-24762',
      summary: 'ReDoS via malformed Content-Type header in transitive python-multipart parser.',
      severity: 'high',
      cvssScore: 7.5,
      publishedAt: '2024-02-05',
      patchedVersion: '0.109.1',
      affectedPackage: 'fastapi',
      source: 'baseline',
      url: 'https://github.com/advisories/GHSA-qf9m-vfgh-m389',
    },
  ],
};

export function getBaselineSecurityAdvisories(repoFullName: string): SecurityAdvisory[] {
  const key = repoFullName.trim().toLowerCase();
  const known = CURATED_BASELINE_ADVISORIES[key];
  if (known) {
    return known.map((adv) => ({ ...adv }));
  }
  return [];
}

export function buildAdvisoryScanFallback(repo: Repository): AdvisoryScanResponse {
  const advisories = getBaselineSecurityAdvisories(repo.fullName);
  return {
    repoFullName: repo.fullName,
    platform: repo.platform ?? 'github',
    scannedAt: new Date().toISOString(),
    live: false,
    sourcesQueried: ['Baseline Advisory Feed'],
    sourceLabel: 'Cached Baseline Feed',
    warning: 'Live advisory feeds unreachable; showing curated vulnerability baseline.',
    advisories,
  };
}
