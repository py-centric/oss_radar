import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  CompatibilityStatus,
  GitPlatform,
  LicenseCategory,
  ShortlistDecision,
  ShortlistEntry,
} from '../types/repo';
import type { EvaluatedRepository } from './ecosystem';
import { getRepoPlatform } from './platforms';

export interface ShortlistTableItem {
  shortlist: ShortlistEntry;
  evaluated: EvaluatedRepository;
}

export interface ShortlistFilterState {
  search: string;
  platform?: GitPlatform | 'all';
  decision: ShortlistDecision | 'all';
  complianceStatus: CompatibilityStatus | 'all';
  licenseCategory: LicenseCategory | 'all';
}

export const DEFAULT_SHORTLIST_FILTERS: ShortlistFilterState = {
  search: '',
  platform: 'all',
  decision: 'all',
  complianceStatus: 'all',
  licenseCategory: 'all',
};

export function hasActiveShortlistFilters(filters: ShortlistFilterState): boolean {
  return (
    filters.search.trim().length > 0 ||
    (filters.platform !== undefined && filters.platform !== 'all') ||
    filters.decision !== 'all' ||
    filters.complianceStatus !== 'all' ||
    filters.licenseCategory !== 'all'
  );
}

export function filterShortlistEntries(
  entries: ShortlistTableItem[],
  filters: ShortlistFilterState
): ShortlistTableItem[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter(({ shortlist, evaluated }) => {
    const { repo, evaluation } = evaluated;

    if (
      filters.platform &&
      filters.platform !== 'all' &&
      getRepoPlatform(repo) !== filters.platform
    ) {
      return false;
    }

    if (filters.decision !== 'all' && shortlist.decision !== filters.decision) {
      return false;
    }

    if (
      filters.complianceStatus !== 'all' &&
      evaluation.status !== filters.complianceStatus
    ) {
      return false;
    }

    if (
      filters.licenseCategory !== 'all' &&
      evaluation.licenseCategory !== filters.licenseCategory
    ) {
      return false;
    }

    if (query) {
      const haystack = [
        repo.fullName,
        repo.description,
        repo.language,
        repo.licenseSpdx,
        LICENSE_CATEGORY_LABELS[evaluation.licenseCategory],
        evaluation.status,
        evaluation.summary,
        shortlist.decision,
        shortlist.notes,
        ...repo.frameworks,
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

function escapeCsvCellSafe(value: string | number): string {
  const raw = String(value);
  // Prevent spreadsheet formula injection while preserving plain text/numbers
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildShortlistComplianceCsv(entries: ShortlistTableItem[]): string {
  const headers = [
    'Repository',
    'URL',
    'Language',
    'Frameworks',
    'License (SPDX)',
    'License Category',
    'Compliance Status',
    'Compliance Summary',
    'Checks Passed',
    'Checks Total',
    'Security Policy',
    'Stars',
    'Weekly Growth',
    'Open Issues',
    'Days Since Last Commit',
    'Team Decision',
    'Shortlisted At',
    'Review Notes',
  ];

  const lines = [headers.join(',')];

  for (const { shortlist, evaluated } of entries) {
    const { repo, evaluation } = evaluated;
    const checksPassed = evaluation.checks.filter((c) => c.passed).length;
    const checksTotal = evaluation.checks.length;

    lines.push(
      [
        repo.fullName,
        repo.url,
        repo.language,
        repo.frameworks.join(' | '),
        repo.licenseSpdx,
        LICENSE_CATEGORY_LABELS[evaluation.licenseCategory],
        evaluation.status.toUpperCase(),
        evaluation.summary,
        checksPassed,
        checksTotal,
        repo.hasSecurityPolicy ? 'YES' : 'NO',
        repo.stars,
        repo.starsWeekly,
        repo.openIssues,
        repo.daysSinceLastCommit,
        shortlist.decision.toUpperCase(),
        shortlist.addedAt,
        shortlist.notes,
      ]
        .map(escapeCsvCellSafe)
        .join(',')
    );
  }

  return lines.join('\n');
}

export function buildShortlistCsvFilename(
  filters: ShortlistFilterState,
  dateStr = new Date().toISOString().slice(0, 10)
): string {
  const parts = ['oss-radar-shortlist'];
  if (filters.platform && filters.platform !== 'all') {
    parts.push(filters.platform);
  }
  if (filters.decision !== 'all') {
    parts.push(filters.decision);
  }
  if (filters.complianceStatus !== 'all') {
    parts.push(filters.complianceStatus);
  }
  if (filters.licenseCategory !== 'all') {
    parts.push(filters.licenseCategory);
  }
  if (filters.search.trim()) {
    parts.push('filtered');
  }
  parts.push('compliance', dateStr);
  return `${parts.join('-')}.csv`;
}
