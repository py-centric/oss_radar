import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  buildShortlistComplianceCsv,
  buildShortlistCsvFilename,
  DEFAULT_SHORTLIST_FILTERS,
  filterShortlistEntries,
  hasActiveShortlistFilters,
  type ShortlistTableItem,
} from './shortlistFilter';

function makeSampleShortlist(): ShortlistTableItem[] {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite')!;
  const opentofu = CURATED_REPOSITORIES.find((r) => r.id === 'opentofu/opentofu')!;
  const grafana = CURATED_REPOSITORIES.find((r) => r.id === 'grafana/grafana')!;

  return [
    {
      shortlist: {
        repoId: vite.id,
        decision: 'approved',
        notes: 'Standard web bundler, approved by security.',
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
        notes: 'Check MPL-2.0 file disclosure terms.',
        addedAt: '2026-12-05',
      },
      evaluated: {
        repo: opentofu,
        evaluation: evaluateRepoCompatibility(opentofu, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
    {
      shortlist: {
        repoId: grafana.id,
        decision: 'rejected',
        notes: '=HYPERLINK("https://evil.example","Blocked AGPL-3.0")',
        addedAt: '2026-12-09',
      },
      evaluated: {
        repo: grafana,
        evaluation: evaluateRepoCompatibility(grafana, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
  ];
}

test('filterShortlistEntries filters accurately by decision, compliance status, license class, and search query', () => {
  const items = makeSampleShortlist();
  assert.equal(hasActiveShortlistFilters(DEFAULT_SHORTLIST_FILTERS), false);
  assert.equal(filterShortlistEntries(items, DEFAULT_SHORTLIST_FILTERS).length, 3);

  const approvedOnly = filterShortlistEntries(items, {
    ...DEFAULT_SHORTLIST_FILTERS,
    decision: 'approved',
  });
  assert.equal(approvedOnly.length, 1);
  assert.equal(approvedOnly[0].evaluated.repo.id, 'vitejs/vite');

  const reviewOnly = filterShortlistEntries(items, {
    ...DEFAULT_SHORTLIST_FILTERS,
    complianceStatus: 'review',
  });
  assert.equal(reviewOnly.length, 1);
  assert.equal(reviewOnly[0].evaluated.repo.id, 'opentofu/opentofu');

  const strongCopyleftOnly = filterShortlistEntries(items, {
    ...DEFAULT_SHORTLIST_FILTERS,
    licenseCategory: 'strong-copyleft',
  });
  assert.equal(strongCopyleftOnly.length, 1);
  assert.equal(strongCopyleftOnly[0].evaluated.repo.id, 'grafana/grafana');

  const searchByNote = filterShortlistEntries(items, {
    ...DEFAULT_SHORTLIST_FILTERS,
    search: 'MPL-2.0',
  });
  assert.equal(searchByNote.length, 1);
  assert.equal(searchByNote[0].evaluated.repo.id, 'opentofu/opentofu');
});

test('buildShortlistComplianceCsv exports filtered entries with compliance columns and formula-safe quoting', () => {
  const items = makeSampleShortlist();
  const filtered = filterShortlistEntries(items, {
    ...DEFAULT_SHORTLIST_FILTERS,
    decision: 'approved',
  });

  const csv = buildShortlistComplianceCsv(filtered);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('Compliance Status'));
  assert.ok(lines[0].includes('Checks Passed'));
  assert.ok(lines[0].includes('Team Decision'));
  assert.ok(lines[1].includes('vitejs/vite'));
  assert.ok(lines[1].includes('ADOPT'));
  assert.ok(lines[1].includes('APPROVED'));

  // Neutralizes leading '=' spreadsheet formula characters safely
  const fullCsv = buildShortlistComplianceCsv(items);
  assert.ok(fullCsv.includes(`"'=HYPERLINK(""https://evil.example"",""Blocked AGPL-3.0"")"`));
});

test('buildShortlistCsvFilename reflects active filter segments cleanly', () => {
  assert.equal(
    buildShortlistCsvFilename(DEFAULT_SHORTLIST_FILTERS, '2026-12-11'),
    'oss-radar-shortlist-compliance-2026-12-11.csv'
  );
  assert.equal(
    buildShortlistCsvFilename(
      {
        search: 'vite',
        decision: 'approved',
        complianceStatus: 'adopt',
        licenseCategory: 'permissive',
      },
      '2026-12-11'
    ),
    'oss-radar-shortlist-approved-adopt-permissive-filtered-compliance-2026-12-11.csv'
  );
});
