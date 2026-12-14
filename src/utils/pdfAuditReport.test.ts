import assert from 'node:assert/strict';
import test from 'node:test';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories.ts';
import { evaluateRepoCompatibility } from './ecosystem.ts';
import {
  buildAuditPdfFilename,
  buildShortlistAuditData,
  generateAuditReportPdfBytes,
} from './pdfAuditReport.ts';
import type { ShortlistTableItem } from './shortlistFilter.ts';

function makeEntries(): ShortlistTableItem[] {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite') ?? CURATED_REPOSITORIES[0];
  const linux =
    CURATED_REPOSITORIES.find((r) => r.id === 'torvalds/linux') ?? CURATED_REPOSITORIES[1];
  const opentofu =
    CURATED_REPOSITORIES.find((r) => r.id === 'opentofu/opentofu') ?? CURATED_REPOSITORIES[2];

  return [
    {
      shortlist: {
        repoId: vite.id,
        decision: 'approved',
        notes: 'Standardized frontend build tool (MIT) - verified by architecture & security.',
        addedAt: '2026-12-01',
      },
      evaluated: {
        repo: vite,
        evaluation: evaluateRepoCompatibility(vite, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
    {
      shortlist: {
        repoId: opentofu.id,
        decision: 'evaluating',
        notes: 'Evaluating MPL-2.0 file-level copyleft obligations for IaC runners (review).',
        addedAt: '2026-12-03',
      },
      evaluated: {
        repo: opentofu,
        evaluation: evaluateRepoCompatibility(opentofu, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
    {
      shortlist: {
        repoId: linux.id,
        decision: 'rejected',
        notes: 'Kernel dependency tracked for reference only; GPL-2.0-only with BDFL governance.',
        addedAt: '2026-12-05',
      },
      evaluated: {
        repo: linux,
        evaluation: evaluateRepoCompatibility(linux, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
  ];
}

test('buildShortlistAuditData aggregates compliance, risk scores, BDFL status, and scopes accurately', () => {
  const allEntries = makeEntries();
  const filteredEntries = allEntries.slice(0, 2);

  const fullAudit = buildShortlistAuditData(
    allEntries,
    filteredEntries,
    DEFAULT_ECOSYSTEM_POLICY,
    {
      scope: 'all',
      includePolicyRules: true,
      includeGovernanceRisk: true,
      generatedAt: '2026-12-11T10:00:00.000Z',
    }
  );

  assert.equal(fullAudit.totalRepos, 3);
  assert.equal(fullAudit.counts.approved, 1);
  assert.equal(fullAudit.counts.evaluating, 1);
  assert.equal(fullAudit.counts.rejected, 1);
  assert.ok(fullAudit.ecosystemHealthScore >= 0 && fullAudit.ecosystemHealthScore <= 100);
  const linuxRow = fullAudit.rows.find((r) => r.repoId === 'torvalds/linux');
  assert.ok(linuxRow, 'expected torvalds/linux row');
  assert.equal(linuxRow.bdflName, 'Linus Torvalds');
  assert.ok(linuxRow.maintainerRiskScore > 0);
  assert.ok(linuxRow.notes.includes('GPL-2.0-only'));

  const filteredAudit = buildShortlistAuditData(
    allEntries,
    filteredEntries,
    DEFAULT_ECOSYSTEM_POLICY,
    {
      scope: 'filtered',
      includePolicyRules: true,
      includeGovernanceRisk: true,
      generatedAt: '2026-12-11T10:00:00.000Z',
    }
  );
  assert.equal(filteredAudit.totalRepos, 2);
  assert.match(filteredAudit.scopeLabel, /Filtered Shortlist \(2 of 3\)/);

  const approvedAudit = buildShortlistAuditData(
    allEntries,
    filteredEntries,
    DEFAULT_ECOSYSTEM_POLICY,
    {
      scope: 'approved-only',
      includePolicyRules: false,
      includeGovernanceRisk: false,
      generatedAt: '2026-12-11T10:00:00.000Z',
    }
  );
  assert.equal(approvedAudit.totalRepos, 1);
  assert.equal(approvedAudit.rows[0].teamDecision, 'approved');
});

test('generateAuditReportPdfBytes emits valid multi-page PDF 1.4 with escaped literals and xref', () => {
  const baseEntries = makeEntries();
  // Create 10 entries to ensure multi-page pagination triggers
  const manyEntries: ShortlistTableItem[] = [];
  for (let i = 0; i < 10; i++) {
    const src = baseEntries[i % baseEntries.length];
    manyEntries.push({
      shortlist: {
        ...src.shortlist,
        notes: `Audit note #${i + 1} with (parentheses) and \\backslash\\ - special chars.`,
      },
      evaluated: src.evaluated,
    });
  }

  const auditData = buildShortlistAuditData(
    manyEntries,
    manyEntries,
    DEFAULT_ECOSYSTEM_POLICY,
    {
      scope: 'all',
      includePolicyRules: true,
      includeGovernanceRisk: true,
      generatedAt: '2026-12-11T10:00:00.000Z',
    }
  );

  const pdfBytes = generateAuditReportPdfBytes(auditData, {
    includePolicyRules: true,
    includeGovernanceRisk: true,
  });

  assert.ok(pdfBytes instanceof Uint8Array);
  assert.ok(pdfBytes.byteLength > 2000, 'PDF should have substantial binary size');

  const decoded = new TextDecoder('latin1').decode(pdfBytes);
  assert.ok(decoded.startsWith('%PDF-1.4\n'), 'Must start with PDF 1.4 header');
  assert.ok(decoded.trimEnd().endsWith('%%EOF'), 'Must end with %%EOF marker');
  assert.ok(decoded.includes('xref\n'), 'Must include cross-reference table');
  assert.ok(decoded.includes('startxref\n'), 'Must include startxref offset');
  assert.ok(decoded.includes('\\(parentheses\\)'), 'Parentheses must be escaped inside PDF strings');
  assert.ok(decoded.includes('\\\\backslash\\\\'), 'Backslashes must be escaped inside PDF strings');
  assert.ok(decoded.includes('Page 2 of'), '10 repositories should paginate across at least 2 pages');
});

test('buildAuditPdfFilename produces clean sanitized filenames', () => {
  assert.equal(
    buildAuditPdfFilename('Acme Cloud / Core Eng!', 'approved-only', '2026-12-11'),
    'oss-radar-audit-acme-cloud-core-eng-approved-2026-12-11.pdf'
  );
  assert.equal(
    buildAuditPdfFilename('   ', 'filtered', '2026-12-11'),
    'oss-radar-audit-oss-radar-filtered-2026-12-11.pdf'
  );
});
