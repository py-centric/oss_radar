import { getLicenseMetadata, LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type { EcosystemPolicy, Repository, ShortlistEntry } from '../types/repo';
import type { EvaluatedRepository } from './ecosystem';
import { getRepoPlatform } from './platforms';

export type SbomFormat = 'cyclonedx' | 'spdx';
export type SbomExportScope = 'all' | 'approved-only';
export type SbomDatasetSource =
  | 'shortlist-all'
  | 'shortlist-approved'
  | 'catalog-adoptable'
  | 'catalog-all';

export type SbomLicenseRiskFilter =
  | 'all'
  | 'low-permissive'
  | 'moderate-weak-copyleft'
  | 'high-copyleft-restricted'
  | 'strong-copyleft'
  | 'source-available'
  | 'unverified';

export interface SbomComponentFilters {
  licenseRisk: SbomLicenseRiskFilter;
  language: string;
}

export interface SbomRiskBucketCounts {
  all: number;
  lowPermissive: number;
  moderateWeakCopyleft: number;
  highCopyleftRestricted: number;
  strongCopyleft: number;
  sourceAvailable: number;
  unverified: number;
}

export interface SbomShortlistItem {
  shortlist: ShortlistEntry;
  evaluated: EvaluatedRepository;
}

export interface SbomGenerationOptions {
  organizationName: string;
  policy?: EcosystemPolicy;
  scope?: SbomExportScope;
  datasetSource?: SbomDatasetSource;
  appliedFilters?: SbomComponentFilters;
  generatedAt?: string;
  prettyPrint?: boolean;
  includeComplianceProperties?: boolean;
  includeReviewNotes?: boolean;
}

export interface SbomCoverageSummary {
  totalShortlisted: number;
  includedCount: number;
  approvedCount: number;
  evaluatingCount: number;
  rejectedCount: number;
  uniqueLicenses: string[];
  permissiveCount: number;
  nonPermissiveCount: number;
  unverifiedLicenseCount: number;
}

export interface SbomPreviewDiagnostics {
  formatLabel: string;
  specVersion: string;
  schemaUri: string;
  documentIdentifier: string;
  lineCount: number;
  byteSize: number;
  formattedByteSize: string;
}

export interface CycloneDxDocument {
  $schema: string;
  bomFormat: 'CycloneDX';
  specVersion: '1.5';
  serialNumber: string;
  version: number;
  metadata: {
    timestamp: string;
    tools: {
      components: Array<{
        type: 'application';
        name: string;
        version: string;
      }>;
    };
    component: {
      type: 'application';
      'bom-ref': string;
      name: string;
      version: string;
      description: string;
    };
    properties: Array<{ name: string; value: string }>;
  };
  components: Array<{
    type: 'library';
    'bom-ref': string;
    group: string;
    name: string;
    version: string;
    description: string;
    purl: string;
    licenses: Array<{ license: { id?: string; name?: string } }>;
    externalReferences: Array<{ type: string; url: string }>;
    properties: Array<{ name: string; value: string }>;
  }>;
  dependencies: Array<{
    ref: string;
    dependsOn: string[];
  }>;
}

export interface SpdxDocument {
  spdxVersion: 'SPDX-2.3';
  dataLicense: 'CC0-1.0';
  SPDXID: 'SPDXRef-DOCUMENT';
  name: string;
  documentNamespace: string;
  creationInfo: {
    created: string;
    creators: string[];
    licenseListVersion: string;
  };
  documentDescribes: string[];
  packages: Array<{
    SPDXID: string;
    name: string;
    versionInfo: string;
    downloadLocation: string;
    filesAnalyzed: boolean;
    supplier: string;
    homepage: string;
    licenseConcluded: string;
    licenseDeclared: string;
    copyrightText: string;
    summary: string;
    comment: string;
    externalRefs: Array<{
      referenceCategory: 'PACKAGE-MANAGER';
      referenceType: 'purl';
      referenceLocator: string;
    }>;
  }>;
  relationships: Array<{
    spdxElementId: string;
    relationshipType: 'DESCRIBES';
    relatedSpdxElement: string;
  }>;
}

function slugifyIdentifier(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'organization';
}

function toSpdxIdSegment(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'package';
}

function deterministicUuidFromSeed(seed: string): string {
  const hexParts: string[] = [];
  for (let block = 0; block < 4; block++) {
    let hash = 2166136261 ^ (block * 0x9e3779b1);
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    hexParts.push((hash >>> 0).toString(16).padStart(8, '0'));
  }
  const full = hexParts.join('');
  // Format as RFC 4122 v4-like UUID
  const part3 = `4${full.slice(13, 16)}`;
  const variantNibble = ((parseInt(full[16], 16) & 0x3) | 0x8).toString(16);
  const part4 = `${variantNibble}${full.slice(17, 20)}`;
  return `${full.slice(0, 8)}-${full.slice(8, 12)}-${part3}-${part4}-${full.slice(20, 32)}`;
}

export function buildRepoPurl(repo: Pick<Repository, 'owner' | 'name' | 'platform' | 'url'>): string {
  const platform = getRepoPlatform(repo);
  const owner = repo.owner.toLowerCase();
  const name = repo.name.toLowerCase();
  if (platform === 'gitlab') return `pkg:gitlab/${owner}/${name}`;
  if (platform === 'bitbucket') return `pkg:bitbucket/${owner}/${name}`;
  if (platform === 'codeberg') return `pkg:generic/codeberg.org/${owner}/${name}`;
  return `pkg:github/${owner}/${name}`;
}

export function resolveSbomDatasetEntries(
  datasetSource: SbomDatasetSource,
  shortlistEntries: SbomShortlistItem[],
  allEvaluatedRepos: EvaluatedRepository[] = [],
  referenceDate = new Date().toISOString().slice(0, 10)
): SbomShortlistItem[] {
  if (datasetSource === 'shortlist-all') {
    return shortlistEntries;
  }
  if (datasetSource === 'shortlist-approved') {
    return shortlistEntries.filter((item) => item.shortlist.decision === 'approved');
  }

  const shortlistByRepoId = new Map<string, ShortlistEntry>();
  for (const item of shortlistEntries) {
    shortlistByRepoId.set(item.evaluated.repo.id, item.shortlist);
  }

  const targetRepos =
    datasetSource === 'catalog-adoptable'
      ? allEvaluatedRepos.filter((r) => r.evaluation.status === 'adopt')
      : allEvaluatedRepos;

  return targetRepos.map((evaluated) => {
    const existing = shortlistByRepoId.get(evaluated.repo.id);
    const synthesizedDecision =
      existing?.decision ??
      (evaluated.evaluation.status === 'adopt'
        ? 'approved'
        : evaluated.evaluation.status === 'review'
        ? 'evaluating'
        : 'rejected');
    return {
      shortlist: existing ?? {
        repoId: evaluated.repo.id,
        decision: synthesizedDecision,
        notes: '',
        addedAt: referenceDate,
      },
      evaluated,
    };
  });
}

export function filterSbomEntries(
  entries: SbomShortlistItem[],
  scope: SbomExportScope = 'all'
): SbomShortlistItem[] {
  if (scope === 'approved-only') {
    return entries.filter((item) => item.shortlist.decision === 'approved');
  }
  return entries;
}

export function classifySbomEntryRisk(
  item: SbomShortlistItem
): 'low-permissive' | 'moderate-weak-copyleft' | 'strong-copyleft' | 'source-available' | 'unverified' {
  const { repo, evaluation } = item.evaluated;
  const cat = evaluation.licenseCategory;
  if (cat === 'permissive') return 'low-permissive';
  if (cat === 'weak-copyleft') return 'moderate-weak-copyleft';
  if (cat === 'strong-copyleft') return 'strong-copyleft';
  if (cat === 'source-available') return 'source-available';
  if (!repo.licenseSpdx || repo.licenseSpdx === 'NOASSERTION' || cat === 'unknown') {
    return 'unverified';
  }
  return 'unverified';
}

export function matchesSbomLicenseRisk(
  item: SbomShortlistItem,
  riskFilter: SbomLicenseRiskFilter
): boolean {
  if (riskFilter === 'all') return true;
  const bucket = classifySbomEntryRisk(item);
  if (riskFilter === 'high-copyleft-restricted') {
    return (
      bucket === 'strong-copyleft' ||
      bucket === 'source-available' ||
      bucket === 'unverified'
    );
  }
  return bucket === riskFilter;
}

export function filterSbomComponents(
  entries: SbomShortlistItem[],
  filters?: Partial<SbomComponentFilters>
): SbomShortlistItem[] {
  const licenseRisk = filters?.licenseRisk ?? 'all';
  const language = filters?.language ?? 'all';

  return entries.filter((item) => {
    if (!matchesSbomLicenseRisk(item, licenseRisk)) return false;
    if (language !== 'all' && item.evaluated.repo.language.toLowerCase() !== language.toLowerCase()) {
      return false;
    }
    return true;
  });
}

export function extractSbomAvailableLanguages(
  entries: SbomShortlistItem[]
): Array<{ language: string; count: number }> {
  const counts = new Map<string, number>();
  for (const { evaluated } of entries) {
    const lang = evaluated.repo.language || 'Unknown';
    counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language));
}

export function summarizeSbomRiskBuckets(
  entries: SbomShortlistItem[]
): SbomRiskBucketCounts {
  const summary: SbomRiskBucketCounts = {
    all: entries.length,
    lowPermissive: 0,
    moderateWeakCopyleft: 0,
    highCopyleftRestricted: 0,
    strongCopyleft: 0,
    sourceAvailable: 0,
    unverified: 0,
  };

  for (const item of entries) {
    const tier = classifySbomEntryRisk(item);
    if (tier === 'low-permissive') summary.lowPermissive += 1;
    else if (tier === 'moderate-weak-copyleft') summary.moderateWeakCopyleft += 1;
    else if (tier === 'strong-copyleft') {
      summary.strongCopyleft += 1;
      summary.highCopyleftRestricted += 1;
    } else if (tier === 'source-available') {
      summary.sourceAvailable += 1;
      summary.highCopyleftRestricted += 1;
    } else {
      summary.unverified += 1;
      summary.highCopyleftRestricted += 1;
    }
  }

  return summary;
}

export function summarizeSbomCoverage(
  entries: SbomShortlistItem[],
  scope: SbomExportScope = 'all'
): SbomCoverageSummary {
  const scoped = filterSbomEntries(entries, scope);
  const licenseSet = new Set<string>();
  let permissiveCount = 0;
  let nonPermissiveCount = 0;
  let unverifiedLicenseCount = 0;

  for (const { evaluated } of scoped) {
    const spdx = evaluated.repo.licenseSpdx || 'NOASSERTION';
    licenseSet.add(spdx);
    if (evaluated.evaluation.licenseCategory === 'permissive') {
      permissiveCount += 1;
    } else {
      nonPermissiveCount += 1;
      if (evaluated.evaluation.licenseCategory === 'unknown' || spdx === 'NOASSERTION') {
        unverifiedLicenseCount += 1;
      }
    }
  }

  return {
    totalShortlisted: entries.length,
    includedCount: scoped.length,
    approvedCount: entries.filter((e) => e.shortlist.decision === 'approved').length,
    evaluatingCount: entries.filter((e) => e.shortlist.decision === 'evaluating').length,
    rejectedCount: entries.filter((e) => e.shortlist.decision === 'rejected').length,
    uniqueLicenses: Array.from(licenseSet).sort(),
    permissiveCount,
    nonPermissiveCount,
    unverifiedLicenseCount,
  };
}

export function buildCycloneDxSbom(
  entries: SbomShortlistItem[],
  options: SbomGenerationOptions
): CycloneDxDocument {
  const scope = options.scope ?? 'all';
  const includeCompliance = options.includeComplianceProperties ?? true;
  const includeNotes = options.includeReviewNotes ?? true;
  const scoped = filterSbomEntries(entries, scope);
  const timestamp = options.generatedAt ?? new Date().toISOString();
  const orgSlug = slugifyIdentifier(options.organizationName);
  const rootRef = `urn:oss-radar:shortlist:${orgSlug}`;
  const scopeLabel = options.datasetSource ?? scope;

  const seed = `${orgSlug}|${scopeLabel}|${timestamp.slice(0, 10)}|${scoped
    .map((e) => `${e.evaluated.repo.id}:${e.shortlist.decision}`)
    .sort()
    .join(',')}`;

  const components = scoped.map(({ shortlist, evaluated }) => {
    const { repo, evaluation } = evaluated;
    const purl = buildRepoPurl(repo);
    const licenseMeta = getLicenseMetadata(repo.licenseSpdx);
    const isAssertedSpdx =
      Boolean(licenseMeta.spdxId) && licenseMeta.spdxId !== 'NOASSERTION';

    const properties: Array<{ name: string; value: string }> = [
      { name: 'oss-radar:language', value: repo.language },
      { name: 'oss-radar:frameworks', value: repo.frameworks.join(', ') },
    ];

    if (includeCompliance) {
      properties.push(
        {
          name: 'oss-radar:license-category',
          value: LICENSE_CATEGORY_LABELS[evaluation.licenseCategory],
        },
        { name: 'oss-radar:policy-verdict', value: evaluation.status },
        { name: 'oss-radar:team-decision', value: shortlist.decision },
        { name: 'oss-radar:stars', value: String(repo.stars) },
        { name: 'oss-radar:open-issues', value: String(repo.openIssues) },
        {
          name: 'oss-radar:security-policy',
          value: repo.hasSecurityPolicy ? 'present' : 'absent',
        },
        { name: 'oss-radar:shortlisted-at', value: shortlist.addedAt }
      );
    }

    if (includeNotes && shortlist.notes.trim()) {
      properties.push({ name: 'oss-radar:review-notes', value: shortlist.notes.trim() });
    }

    return {
      type: 'library' as const,
      'bom-ref': purl,
      group: repo.owner,
      name: repo.name,
      version: 'main',
      description: repo.description,
      purl,
      licenses: [
        isAssertedSpdx
          ? { license: { id: licenseMeta.spdxId } }
          : { license: { name: 'NOASSERTION' } },
      ],
      externalReferences: [
        {
          type: 'vcs',
          url: repo.url,
        },
      ],
      properties,
    };
  });

  const metadataProps: Array<{ name: string; value: string }> = [
    { name: 'oss-radar:organization', value: options.organizationName },
    { name: 'oss-radar:export-scope', value: scopeLabel },
    { name: 'oss-radar:component-count', value: String(components.length) },
  ];

  if (options.appliedFilters) {
    if (options.appliedFilters.licenseRisk !== 'all') {
      metadataProps.push({
        name: 'oss-radar:filter-license-risk',
        value: options.appliedFilters.licenseRisk,
      });
    }
    if (options.appliedFilters.language !== 'all') {
      metadataProps.push({
        name: 'oss-radar:filter-language',
        value: options.appliedFilters.language,
      });
    }
  }

  if (options.policy && includeCompliance) {
    metadataProps.push(
      {
        name: 'oss-radar:policy-strong-copyleft',
        value: options.policy.licenseRules['strong-copyleft'],
      },
      {
        name: 'oss-radar:policy-weak-copyleft',
        value: options.policy.licenseRules['weak-copyleft'],
      },
      {
        name: 'oss-radar:policy-require-security-md',
        value: String(options.policy.requireSecurityPolicy),
      }
    );
  }

  return {
    $schema: 'http://cyclonedx.org/schema/bom-1.5.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: `urn:uuid:${deterministicUuidFromSeed(seed)}`,
    version: 1,
    metadata: {
      timestamp,
      tools: {
        components: [
          {
            type: 'application',
            name: 'OSS Radar',
            version: '1.0.0',
          },
        ],
      },
      component: {
        type: 'application',
        'bom-ref': rootRef,
        name: `${options.organizationName} Adoption Shortlist`,
        version: timestamp.slice(0, 10),
        description: `Compliance audit SBOM for ${options.organizationName} open-source inventory (${scopeLabel}).`,
      },
      properties: metadataProps,
    },
    components,
    dependencies: [
      {
        ref: rootRef,
        dependsOn: components.map((c) => c['bom-ref']),
      },
    ],
  };
}

export function buildSpdxSbom(
  entries: SbomShortlistItem[],
  options: SbomGenerationOptions
): SpdxDocument {
  const scope = options.scope ?? 'all';
  const includeCompliance = options.includeComplianceProperties ?? true;
  const includeNotes = options.includeReviewNotes ?? true;
  const scoped = filterSbomEntries(entries, scope);
  const created = options.generatedAt ?? new Date().toISOString();
  const orgSlug = slugifyIdentifier(options.organizationName);
  const scopeLabel = options.datasetSource ?? scope;
  const seed = `spdx|${orgSlug}|${scopeLabel}|${created.slice(0, 10)}|${scoped
    .map((e) => `${e.evaluated.repo.id}:${e.shortlist.decision}`)
    .sort()
    .join(',')}`;

  const usedSpdxIds = new Set<string>();
  const packages = scoped.map(({ shortlist, evaluated }) => {
    const { repo, evaluation } = evaluated;
    const baseId = `SPDXRef-Package-${toSpdxIdSegment(repo.owner)}-${toSpdxIdSegment(repo.name)}`;
    let spdxId = baseId;
    let suffix = 2;
    while (usedSpdxIds.has(spdxId)) {
      spdxId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedSpdxIds.add(spdxId);

    const licenseMeta = getLicenseMetadata(repo.licenseSpdx);
    const spdxLicense =
      licenseMeta.spdxId && licenseMeta.spdxId !== 'NOASSERTION'
        ? licenseMeta.spdxId
        : 'NOASSERTION';

    const purl = buildRepoPurl(repo);
    const commentParts: string[] = [];
    if (includeCompliance) {
      commentParts.push(
        `Policy verdict: ${evaluation.status.toUpperCase()}`,
        `Team decision: ${shortlist.decision.toUpperCase()}`,
        `License category: ${LICENSE_CATEGORY_LABELS[evaluation.licenseCategory]}`,
        `Stars: ${repo.stars}`,
        `Open issues: ${repo.openIssues}`
      );
    } else {
      commentParts.push(`Language: ${repo.language}`);
    }
    if (includeNotes && shortlist.notes.trim()) {
      commentParts.push(`Notes: ${shortlist.notes.trim()}`);
    }

    return {
      SPDXID: spdxId,
      name: repo.fullName,
      versionInfo: 'main',
      downloadLocation: repo.url,
      filesAnalyzed: false,
      supplier: `Organization: ${repo.maintainerOrg}`,
      homepage: repo.url,
      licenseConcluded: spdxLicense,
      licenseDeclared: spdxLicense,
      copyrightText: 'NOASSERTION',
      summary: repo.description,
      comment: commentParts.join(' | '),
      externalRefs: [
        {
          referenceCategory: 'PACKAGE-MANAGER' as const,
          referenceType: 'purl' as const,
          referenceLocator: purl,
        },
      ],
    };
  });

  const documentDescribes = packages.map((pkg) => pkg.SPDXID);

  return {
    spdxVersion: 'SPDX-2.3',
    dataLicense: 'CC0-1.0',
    SPDXID: 'SPDXRef-DOCUMENT',
    name: `${orgSlug}-oss-shortlist-sbom`,
    documentNamespace: `https://oss-radar.local/spdx/${orgSlug}-${deterministicUuidFromSeed(seed)}`,
    creationInfo: {
      created,
      creators: [
        'Tool: OSS Radar-1.0.0',
        `Organization: ${options.organizationName}`,
      ],
      licenseListVersion: '3.25',
    },
    documentDescribes,
    packages,
    relationships: packages.map((pkg) => ({
      spdxElementId: 'SPDXRef-DOCUMENT',
      relationshipType: 'DESCRIBES' as const,
      relatedSpdxElement: pkg.SPDXID,
    })),
  };
}

export function serializeSbomJson(
  format: SbomFormat,
  entries: SbomShortlistItem[],
  options: SbomGenerationOptions
): string {
  const doc =
    format === 'cyclonedx'
      ? buildCycloneDxSbom(entries, options)
      : buildSpdxSbom(entries, options);
  const pretty = options.prettyPrint ?? true;
  return pretty ? JSON.stringify(doc, null, 2) : JSON.stringify(doc);
}

export function buildSbomFilename(
  format: SbomFormat,
  scope: SbomExportScope,
  dateStr = new Date().toISOString().slice(0, 10)
): string {
  const scopePart = scope === 'approved-only' ? 'approved-' : '';
  if (format === 'cyclonedx') {
    return `oss-radar-sbom-${scopePart}cyclonedx-1.5-${dateStr}.cdx.json`;
  }
  return `oss-radar-sbom-${scopePart}spdx-2.3-${dateStr}.spdx.json`;
}

export function buildDatasetSbomFilename(
  format: SbomFormat,
  datasetSource: SbomDatasetSource,
  dateStr = new Date().toISOString().slice(0, 10),
  filters?: Partial<SbomComponentFilters>
): string {
  const filterParts: string[] = [];
  if (filters?.licenseRisk && filters.licenseRisk !== 'all') {
    filterParts.push(slugifyIdentifier(filters.licenseRisk));
  }
  if (filters?.language && filters.language !== 'all') {
    filterParts.push(slugifyIdentifier(filters.language));
  }
  const filterSuffix = filterParts.length > 0 ? `${filterParts.join('-')}-` : '';

  if (datasetSource === 'shortlist-all' && !filterSuffix) {
    return buildSbomFilename(format, 'all', dateStr);
  }
  if (datasetSource === 'shortlist-approved' && !filterSuffix) {
    return buildSbomFilename(format, 'approved-only', dateStr);
  }
  const datasetSegment =
    datasetSource === 'shortlist-all'
      ? ''
      : datasetSource === 'shortlist-approved'
      ? 'approved-'
      : datasetSource === 'catalog-adoptable'
      ? 'adoptable-catalog-'
      : 'full-catalog-';
  if (format === 'cyclonedx') {
    return `oss-radar-sbom-${datasetSegment}${filterSuffix}cyclonedx-1.5-${dateStr}.cdx.json`;
  }
  return `oss-radar-sbom-${datasetSegment}${filterSuffix}spdx-2.3-${dateStr}.spdx.json`;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function computeSbomPreviewDiagnostics(
  format: SbomFormat,
  jsonContent: string,
  entries: SbomShortlistItem[],
  options: SbomGenerationOptions
): SbomPreviewDiagnostics {
  const byteSize = new TextEncoder().encode(jsonContent).length;
  const lineCount = jsonContent ? jsonContent.split('\n').length : 0;

  if (format === 'cyclonedx') {
    const doc = buildCycloneDxSbom(entries, options);
    return {
      formatLabel: 'OWASP CycloneDX',
      specVersion: '1.5 (JSON)',
      schemaUri: doc.$schema,
      documentIdentifier: doc.serialNumber,
      lineCount,
      byteSize,
      formattedByteSize: formatByteSize(byteSize),
    };
  }

  const doc = buildSpdxSbom(entries, options);
  return {
    formatLabel: 'Linux Foundation SPDX',
    specVersion: 'SPDX-2.3 (ISO/IEC 5962)',
    schemaUri: 'https://spdx.github.io/spdx-spec/v2.3/',
    documentIdentifier: doc.documentNamespace,
    lineCount,
    byteSize,
    formattedByteSize: formatByteSize(byteSize),
  };
}
