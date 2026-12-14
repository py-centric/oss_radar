import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAdvisoryScanSummary,
  dedupeAndSortAdvisories,
  getBaselineSecurityAdvisories,
  isValidRepoFullName,
  normalizeGitHubAdvisories,
  normalizeOsvAdvisories,
  resolvePackageTargetForOsv,
} from './securityAdvisories';
import { ANALYTICS_CHART_MOTION, getStaggeredBegin } from './chartMotion';

test('isValidRepoFullName validates owner/repo slugs and blocks traversal or injection', () => {
  assert.equal(isValidRepoFullName('vitejs/vite'), true);
  assert.equal(isValidRepoFullName('vercel/next.js'), true);
  assert.equal(isValidRepoFullName('gitlab-org/gitlab'), true);
  assert.equal(isValidRepoFullName('../etc/passwd'), false);
  assert.equal(isValidRepoFullName('owner/repo?foo=bar'), false);
  assert.equal(isValidRepoFullName('just-one-segment'), false);
  assert.equal(isValidRepoFullName('owner/repo/extra'), false);
});

test('normalizeGitHubAdvisories normalizes payloads and rejects unsafe URLs', () => {
  const normalized = normalizeGitHubAdvisories(
    [
      {
        ghsa_id: 'GHSA-1111-2222-3333',
        cve_id: 'CVE-2025-99999',
        summary: 'Sample critical advisory',
        severity: 'CRITICAL',
        cvss: { score: 9.8 },
        published_at: '2025-04-10T12:00:00Z',
        html_url: 'javascript:alert(1)',
        vulnerabilities: [
          {
            package: { name: 'demo-pkg' },
            first_patched_version: '2.4.1',
          },
        ],
      },
    ],
    'acme/demo-pkg'
  );

  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].id, 'GHSA-1111-2222-3333');
  assert.equal(normalized[0].cveId, 'CVE-2025-99999');
  assert.equal(normalized[0].severity, 'critical');
  assert.equal(normalized[0].cvssScore, 9.8);
  assert.equal(normalized[0].patchedVersion, '2.4.1');
  assert.equal(
    normalized[0].url,
    'https://github.com/advisories/GHSA-1111-2222-3333'
  );
});

test('normalizeOsvAdvisories parses OSV.dev responses and extracts CVE aliases and fixes', () => {
  const normalized = normalizeOsvAdvisories(
    {
      vulns: [
        {
          id: 'GHSA-abcd-efgh-ijkl',
          aliases: ['CVE-2025-12345'],
          summary: 'Improper input handling in parser',
          published: '2025-03-01T00:00:00Z',
          database_specific: { severity: 'HIGH', cvss_score: 7.5 },
          affected: [
            {
              package: { name: 'vite' },
              ranges: [{ events: [{ fixed: '6.2.3' }] }],
            },
          ],
          references: [{ type: 'ADVISORY', url: 'https://github.com/advisories/GHSA-abcd-efgh-ijkl' }],
        },
      ],
    },
    'vite'
  );

  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].cveId, 'CVE-2025-12345');
  assert.equal(normalized[0].severity, 'high');
  assert.equal(normalized[0].patchedVersion, '6.2.3');
  assert.equal(normalized[0].source, 'osv');
});

test('dedupeAndSortAdvisories merges duplicate CVE records and ranks by severity then date', () => {
  const merged = dedupeAndSortAdvisories([
    {
      id: 'OSV-1',
      cveId: 'CVE-2025-0001',
      summary: 'From OSV',
      severity: 'moderate',
      cvssScore: null,
      publishedAt: '2025-01-10',
      patchedVersion: null,
      affectedPackage: 'pkg',
      source: 'osv',
      url: 'https://osv.dev/vulnerability/OSV-1',
    },
    {
      id: 'GHSA-1',
      cveId: 'CVE-2025-0001',
      summary: 'From GitHub with CVSS',
      severity: 'high',
      cvssScore: 8.1,
      publishedAt: '2025-01-11',
      patchedVersion: '1.2.3',
      affectedPackage: 'pkg',
      source: 'github',
      url: 'https://github.com/advisories/GHSA-1',
    },
    {
      id: 'GHSA-2',
      cveId: 'CVE-2025-0002',
      summary: 'Critical issue',
      severity: 'critical',
      cvssScore: 9.8,
      publishedAt: '2024-12-01',
      patchedVersion: '2.0.0',
      affectedPackage: 'pkg',
      source: 'github',
      url: 'https://github.com/advisories/GHSA-2',
    },
  ]);

  assert.equal(merged.length, 2);
  assert.equal(merged[0].severity, 'critical');
  assert.equal(merged[1].cveId, 'CVE-2025-0001');
  assert.equal(merged[1].cvssScore, 8.1);
  assert.equal(merged[1].patchedVersion, '1.2.3');
});

test('computeAdvisoryScanSummary computes posture scores and tiers accurately', () => {
  const clean = computeAdvisoryScanSummary([], true);
  assert.equal(clean.riskTier, 'clean');
  assert.equal(clean.postureScore, 100);

  const nextBaseline = getBaselineSecurityAdvisories('vercel/next.js');
  const nextSummary = computeAdvisoryScanSummary(nextBaseline, true);
  assert.equal(nextSummary.riskTier, 'critical');
  assert.equal(nextSummary.counts.critical, 1);
  assert.equal(nextSummary.counts.high, 1);
  assert.ok(nextSummary.postureScore < 70);
});

test('resolvePackageTargetForOsv maps curated and generic repositories to OSV ecosystems', () => {
  assert.deepEqual(resolvePackageTargetForOsv('vitejs/vite', 'TypeScript'), {
    ecosystem: 'npm',
    name: 'vite',
  });
  assert.deepEqual(resolvePackageTargetForOsv('custom-org/my-crate', 'Rust'), {
    ecosystem: 'crates.io',
    name: 'my-crate',
  });
  assert.equal(getStaggeredBegin(ANALYTICS_CHART_MOTION.lineSeries.begin, 2, 70), 200);
});
