import { jsPDF } from 'jspdf';
import { getLicenseMetadata, LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type { EcosystemPolicy, LicenseCategory } from '../types/repo';
import { formatCompactNumber } from './ecosystem';
import { getRepoPlatform, PLATFORM_META } from './platforms';
import {
  buildRepoPurl,
  computeSbomPreviewDiagnostics,
  formatByteSize,
  type SbomDatasetSource,
  type SbomFormat,
  type SbomShortlistItem,
} from './sbom';

export interface SbomPdfExportOptions {
  format: SbomFormat;
  datasetSource: SbomDatasetSource;
  organizationName: string;
  policy: EcosystemPolicy;
  generatedAt?: string;
  includeReviewNotes?: boolean;
  includeCopyleftPolicySummary?: boolean;
  includeJsonAttestation?: boolean;
}

export interface SbomPdfComponentAuditRow {
  index: number;
  repoId: string;
  fullName: string;
  platformLabel: string;
  language: string;
  purl: string;
  spdxId: string;
  category: LicenseCategory;
  categoryLabel: string;
  copyleftCondition: string;
  commercialImpact: string;
  policyVerdict: 'adopt' | 'review' | 'restricted';
  teamDecision: 'approved' | 'evaluating' | 'rejected';
  starsLabel: string;
  hasSecurityPolicy: boolean;
  reviewNotes: string;
}

export interface SbomCompliancePdfModel {
  title: string;
  organizationName: string;
  generatedAtIso: string;
  generatedAtDisplay: string;
  format: SbomFormat;
  formatLabel: string;
  specVersion: string;
  datasetLabel: string;
  schemaUri: string;
  documentIdentifier: string;
  jsonLineCount: number;
  jsonByteSizeLabel: string;
  jsonFingerprint: string;
  posture: {
    totalComponents: number;
    permissiveCount: number;
    weakCopyleftCount: number;
    strongCopyleftCount: number;
    sourceAvailableCount: number;
    unverifiedCount: number;
    adoptCount: number;
    reviewCount: number;
    restrictedCount: number;
    permissiveRatioLabel: string;
    uniqueLicenses: string[];
  };
  policyBaseline: {
    allowedClasses: string[];
    reviewClasses: string[];
    blockedClasses: string[];
    minStars: number;
    maxDaysSinceCommit: number;
    requireSecurityPolicy: boolean;
  };
  components: SbomPdfComponentAuditRow[];
}

export interface GeneratedSbomPdfResult {
  pdfBytes: Uint8Array;
  pageCount: number;
  filename: string;
  byteSizeLabel: string;
  model: SbomCompliancePdfModel;
}

function slugify(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'organization'
  );
}

export function computeDeterministicFingerprint(content: string): string {
  const blocks = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < content.length; i += 1) {
    const code = content.charCodeAt(i);
    for (let b = 0; b < blocks.length; b += 1) {
      let h = blocks[b] ^ (code + b * 31);
      h = Math.imul(h, 0x01000193);
      blocks[b] = h >>> 0;
    }
  }
  return blocks.map((b) => b.toString(16).padStart(8, '0')).join('').toUpperCase();
}

export function formatSbomDatasetLabel(datasetSource: SbomDatasetSource): string {
  switch (datasetSource) {
    case 'shortlist-all':
      return 'Adoption Shortlist (All Entries)';
    case 'shortlist-approved':
      return 'Adoption Shortlist (Approved Only)';
    case 'catalog-adoptable':
      return 'Tracked Catalog (Policy Adoptable)';
    case 'catalog-all':
      return 'Tracked Catalog (Full Inventory)';
  }
}

export function describeSpdxCopyleftAndCommercialImpact(spdxRaw: string): {
  copyleftCondition: string;
  commercialImpact: string;
} {
  const meta = getLicenseMetadata(spdxRaw);
  const spdx = meta.spdxId;

  if (meta.category === 'permissive') {
    if (spdx === 'Unlicense') {
      return {
        copyleftCondition: 'None (Public domain dedication)',
        commercialImpact: 'Cleared for SaaS, binary, and OEM distribution',
      };
    }
    if (spdx === 'Apache-2.0') {
      return {
        copyleftCondition: 'None (Explicit patent grant + NOTICE preservation)',
        commercialImpact: 'Cleared for SaaS, binary, and OEM; retain NOTICE',
      };
    }
    return {
      copyleftCondition: 'None (Copyright & permission notice only)',
      commercialImpact: 'Cleared for SaaS, binary, and OEM distribution',
    };
  }

  if (spdx === 'MPL-2.0') {
    return {
      copyleftCondition: 'Weak Copyleft: File-level source disclosure (MPL-2.0 Sec. 3.1)',
      commercialImpact: 'SaaS OK; Binary/SDK allowed if MPL files remain isolated',
    };
  }

  if (spdx === 'LGPL-3.0') {
    return {
      copyleftCondition: 'Weak Copyleft: Library relinking & source mandate (LGPL-3.0 Sec. 4)',
      commercialImpact: 'SaaS OK; Proprietary binary requires dynamic linking (.so/.dll)',
    };
  }

  if (spdx === 'AGPL-3.0') {
    return {
      copyleftCondition: 'Strong Network Copyleft: SaaS remote interaction disclosure (Sec. 13)',
      commercialImpact: 'Prohibited in proprietary SaaS, binary, and OEM products',
    };
  }

  if (meta.category === 'strong-copyleft') {
    return {
      copyleftCondition: `Strong Derivative Copyleft: Full combined work source (${spdx})`,
      commercialImpact: 'Internal server guardrail only; prohibited in shipped binaries/SDKs',
    };
  }

  if (meta.category === 'source-available') {
    if (spdx === 'SSPL-1.0') {
      return {
        copyleftCondition: 'Service-Stack Copyleft: Full management stack disclosure (Sec. 13)',
        commercialImpact: 'Prohibited in commercial SaaS or OEM without enterprise license',
      };
    }
    return {
      copyleftCondition: `Source-Available Restriction: Non-competing field-of-use (${spdx})`,
      commercialImpact: 'Internal back-end review; managed SaaS & OEM distribution blocked',
    };
  }

  return {
    copyleftCondition: 'Unverified SPDX: No explicit license grant asserted',
    commercialImpact: 'Legal hold - requires upstream maintainer clarification',
  };
}

export function buildSbomPdfFilename(
  format: SbomFormat,
  datasetSource: SbomDatasetSource,
  organizationName: string,
  dateStr = new Date().toISOString().slice(0, 10)
): string {
  const orgSlug = slugify(organizationName);
  const specPart = format === 'cyclonedx' ? 'cyclonedx-1.5' : 'spdx-2.3';
  const scopePart =
    datasetSource === 'shortlist-approved'
      ? 'approved'
      : datasetSource === 'shortlist-all'
      ? 'shortlist'
      : datasetSource === 'catalog-adoptable'
      ? 'adoptable-catalog'
      : 'full-catalog';
  return `oss-radar-sbom-compliance-audit-${orgSlug}-${scopePart}-${specPart}-${dateStr}.pdf`;
}

export function buildSbomCompliancePdfModel(
  entries: SbomShortlistItem[],
  sbomJson: string,
  options: SbomPdfExportOptions
): SbomCompliancePdfModel {
  const generatedAtIso = options.generatedAt || new Date().toISOString();
  const generatedAtDisplay = `${generatedAtIso.slice(0, 10)} ${generatedAtIso.slice(11, 19)} UTC`;
  const diagnostics = computeSbomPreviewDiagnostics(options.format, sbomJson, entries, {
    organizationName: options.organizationName,
    policy: options.policy,
    datasetSource: options.datasetSource,
    generatedAt: generatedAtIso,
  });

  let permissiveCount = 0;
  let weakCopyleftCount = 0;
  let strongCopyleftCount = 0;
  let sourceAvailableCount = 0;
  let unverifiedCount = 0;
  let adoptCount = 0;
  let reviewCount = 0;
  let restrictedCount = 0;
  const licenseSet = new Set<string>();

  const components: SbomPdfComponentAuditRow[] = entries.map(({ shortlist, evaluated }, idx) => {
    const { repo, evaluation } = evaluated;
    const cat = evaluation.licenseCategory;
    const spdx = repo.licenseSpdx || 'NOASSERTION';
    licenseSet.add(spdx);

    if (cat === 'permissive') permissiveCount += 1;
    else if (cat === 'weak-copyleft') weakCopyleftCount += 1;
    else if (cat === 'strong-copyleft') strongCopyleftCount += 1;
    else if (cat === 'source-available') sourceAvailableCount += 1;
    else unverifiedCount += 1;

    if (evaluation.status === 'adopt') adoptCount += 1;
    else if (evaluation.status === 'review') reviewCount += 1;
    else restrictedCount += 1;

    const { copyleftCondition, commercialImpact } =
      describeSpdxCopyleftAndCommercialImpact(spdx);

    return {
      index: idx + 1,
      repoId: repo.id,
      fullName: repo.fullName,
      platformLabel: PLATFORM_META[getRepoPlatform(repo)].label,
      language: repo.language,
      purl: buildRepoPurl(repo),
      spdxId: spdx,
      category: cat,
      categoryLabel: LICENSE_CATEGORY_LABELS[cat],
      copyleftCondition,
      commercialImpact,
      policyVerdict: evaluation.status,
      teamDecision: shortlist.decision,
      starsLabel: formatCompactNumber(repo.stars),
      hasSecurityPolicy: repo.hasSecurityPolicy,
      reviewNotes:
        (options.includeReviewNotes ?? true) && shortlist.notes.trim()
          ? shortlist.notes.trim()
          : '',
    };
  });

  const copyleftTotal = weakCopyleftCount + strongCopyleftCount;
  const permissiveRatioLabel =
    copyleftTotal === 0
      ? `${permissiveCount} : 0 (100% Non-Copyleft)`
      : `${(permissiveCount / copyleftTotal).toFixed(1)} : 1`;

  const allCategories: LicenseCategory[] = [
    'permissive',
    'weak-copyleft',
    'strong-copyleft',
    'source-available',
    'unknown',
  ];

  const allowedClasses = allCategories
    .filter((c) => options.policy.licenseRules[c] === 'allow')
    .map((c) => LICENSE_CATEGORY_LABELS[c]);
  const reviewClasses = allCategories
    .filter((c) => options.policy.licenseRules[c] === 'review')
    .map((c) => LICENSE_CATEGORY_LABELS[c]);
  const blockedClasses = allCategories
    .filter((c) => options.policy.licenseRules[c] === 'block')
    .map((c) => LICENSE_CATEGORY_LABELS[c]);

  return {
    title: 'SBOM Compliance & License Audit Dossier',
    organizationName: options.organizationName,
    generatedAtIso,
    generatedAtDisplay,
    format: options.format,
    formatLabel: diagnostics.formatLabel,
    specVersion: diagnostics.specVersion,
    datasetLabel: formatSbomDatasetLabel(options.datasetSource),
    schemaUri: diagnostics.schemaUri,
    documentIdentifier: diagnostics.documentIdentifier,
    jsonLineCount: diagnostics.lineCount,
    jsonByteSizeLabel: diagnostics.formattedByteSize,
    jsonFingerprint: computeDeterministicFingerprint(sbomJson),
    posture: {
      totalComponents: components.length,
      permissiveCount,
      weakCopyleftCount,
      strongCopyleftCount,
      sourceAvailableCount,
      unverifiedCount,
      adoptCount,
      reviewCount,
      restrictedCount,
      permissiveRatioLabel,
      uniqueLicenses: Array.from(licenseSet).sort(),
    },
    policyBaseline: {
      allowedClasses,
      reviewClasses,
      blockedClasses,
      minStars: options.policy.minStars,
      maxDaysSinceCommit: options.policy.maxDaysSinceCommit,
      requireSecurityPolicy: options.policy.requireSecurityPolicy,
    },
    components,
  };
}

function sanitizePdfAscii(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, '');
}

export function generateSbomCompliancePdf(
  entries: SbomShortlistItem[],
  sbomJson: string,
  options: SbomPdfExportOptions
): GeneratedSbomPdfResult {
  const model = buildSbomCompliancePdfModel(entries, sbomJson, options);
  const includeCopyleftSummary = options.includeCopyleftPolicySummary ?? true;
  const includeJsonAttestation = options.includeJsonAttestation ?? true;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 48;

  let y = 38;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight <= bottomLimit) return;
    doc.addPage();
    // Continuation header bar on subsequent pages
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(0, 34, pageWidth, 34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      sanitizePdfAscii(`${model.title} | ${model.organizationName}`),
      marginX,
      21
    );
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfAscii(`${model.formatLabel} ${model.specVersion}`),
      pageWidth - marginX,
      21,
      { align: 'right' }
    );
    y = 52;
  };

  // Page 1 Top Executive Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentWidth, 74, 6, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(sanitizePdfAscii(model.title), marginX + 16, y + 25);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    sanitizePdfAscii(
      `Organization: ${model.organizationName}  |  Scope: ${model.datasetLabel}`
    ),
    marginX + 16,
    y + 43
  );
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    sanitizePdfAscii(
      `Specification: ${model.formatLabel} ${model.specVersion}  |  Generated: ${model.generatedAtDisplay}`
    ),
    marginX + 16,
    y + 59
  );

  y += 90;

  // Section 1: 4-Card Executive Posture Strip
  const cardGap = 10;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardHeight = 56;

  const kpiCards = [
    {
      label: 'AUDITED COMPONENTS',
      value: String(model.posture.totalComponents),
      sub: `${model.posture.uniqueLicenses.length} unique SPDX IDs`,
      valueColor: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'PERMISSIVE : COPYLEFT',
      value: model.posture.permissiveRatioLabel.split(' ')[0] +
        (model.posture.permissiveRatioLabel.includes(':')
          ? ' : ' + model.posture.permissiveRatioLabel.split(':')[1].trim().split(' ')[0]
          : ''),
      sub: `${model.posture.permissiveCount} perm | ${
        model.posture.weakCopyleftCount + model.posture.strongCopyleftCount
      } copyleft`,
      valueColor: [4, 120, 87] as [number, number, number],
    },
    {
      label: 'POLICY VERDICTS',
      value: `${model.posture.adoptCount} Adopt`,
      sub: `${model.posture.reviewCount} review | ${model.posture.restrictedCount} blocked`,
      valueColor: [29, 78, 216] as [number, number, number],
    },
    {
      label: 'RESTRICTED / REVIEW',
      value: `${
        model.posture.strongCopyleftCount +
        model.posture.sourceAvailableCount +
        model.posture.unverifiedCount
      } High-Watch`,
      sub: `${model.posture.weakCopyleftCount} weak copyleft`,
      valueColor:
        model.posture.strongCopyleftCount + model.posture.sourceAvailableCount > 0
          ? ([185, 28, 28] as [number, number, number])
          : ([4, 120, 87] as [number, number, number]),
    },
  ];

  kpiCards.forEach((card, index) => {
    const x = marginX + index * (cardWidth + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardWidth, cardHeight, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfAscii(card.label), x + 10, y + 15);

    doc.setFont('courier', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...card.valueColor);
    doc.text(sanitizePdfAscii(card.value), x + 10, y + 33);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfAscii(card.sub), x + 10, y + 47);
  });

  y += cardHeight + 16;

  // Section 2: JSON Attestation & Active Policy Baseline
  if (includeJsonAttestation) {
    ensureSpace(78);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentWidth, 68, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('SBOM Artifact Attestation & Active Enterprise Policy Baseline', marginX + 12, y + 16);

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    const idLine = `Document ID: ${model.documentIdentifier}  |  Payload: ${model.jsonByteSizeLabel} (${model.jsonLineCount} lines)`;
    doc.text(sanitizePdfAscii(idLine).slice(0, 108), marginX + 12, y + 31);
    doc.text(
      sanitizePdfAscii(`Deterministic Checksum: ${model.jsonFingerprint}  |  Schema: ${model.schemaUri}`).slice(0, 108),
      marginX + 12,
      y + 43
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const policyLine = `Org Rules -> Allow: ${
      model.policyBaseline.allowedClasses.join(', ') || 'None'
    }  |  Review: ${model.policyBaseline.reviewClasses.join(', ') || 'None'}  |  Block: ${
      model.policyBaseline.blockedClasses.join(', ') || 'None'
    }  |  SECURITY.md Req: ${model.policyBaseline.requireSecurityPolicy ? 'Yes' : 'No'}`;
    doc.text(sanitizePdfAscii(policyLine).slice(0, 115), marginX + 12, y + 57);

    y += 82;
  }

  // Section 3: Copyleft & Commercial Enterprise Policy Matrix Summary
  if (includeCopyleftSummary) {
    ensureSpace(84);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentWidth, 74, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      'SPDX Copyleft & Commercial Enterprise Adoption Summary',
      marginX + 12,
      y + 16
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(
      sanitizePdfAscii(
        `- Permissive (${model.posture.permissiveCount}): Approved for SaaS, distributed commercial binaries, and embedded OEM SDKs with notice retention.`
      ),
      marginX + 12,
      y + 32
    );
    doc.text(
      sanitizePdfAscii(
        `- Weak Copyleft (${model.posture.weakCopyleftCount}): Cleared for SaaS; commercial binaries require MPL-2.0 file isolation or LGPL-3.0 dynamic linking.`
      ),
      marginX + 12,
      y + 46
    );
    doc.text(
      sanitizePdfAscii(
        `- Strong Copyleft & Source-Available (${
          model.posture.strongCopyleftCount + model.posture.sourceAvailableCount
        }): Blocked for proprietary binary/SDK distribution; AGPL-3.0 & SSPL-1.0 blocked for SaaS.`
      ),
      marginX + 12,
      y + 60
    );

    y += 88;
  }

  // Section 4: Component Inventory Header
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    sanitizePdfAscii(`Audited SBOM Components (${model.components.length})`),
    marginX,
    y + 10
  );
  y += 20;

  if (model.components.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No components present in the selected SBOM inventory scope.', marginX, y + 14);
  } else {
    for (const comp of model.components) {
      const hasNotes = Boolean(comp.reviewNotes);
      const boxHeight = hasNotes ? 74 : 60;
      ensureSpace(boxHeight + 8);

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(marginX, y, contentWidth, boxHeight, 4, 4, 'FD');

      // Row 1: Index + Repo Name + Platform/Lang on left; Verdict + Decision on right
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      const titleLeft = sanitizePdfAscii(`${comp.index}. ${comp.fullName}`);
      doc.text(titleLeft, marginX + 10, y + 15);

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      const verdictColor: [number, number, number] =
        comp.policyVerdict === 'adopt'
          ? [4, 120, 87]
          : comp.policyVerdict === 'review'
          ? [180, 83, 9]
          : [185, 28, 28];
      doc.setTextColor(...verdictColor);
      doc.text(
        sanitizePdfAscii(
          `[${comp.spdxId}] ${comp.policyVerdict.toUpperCase()} | ${comp.teamDecision.toUpperCase()}`
        ),
        pageWidth - marginX - 10,
        y + 15,
        { align: 'right' }
      );

      // Row 2: PURL + Platform + Stars + Security Policy
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        sanitizePdfAscii(
          `${comp.purl}  |  ${comp.platformLabel}  |  ${comp.language}  |  ${comp.starsLabel} stars  |  SECURITY.md: ${
            comp.hasSecurityPolicy ? 'Yes' : 'No'
          }`
        ).slice(0, 110),
        marginX + 10,
        y + 29
      );

      // Row 3: Copyleft Condition & Enterprise Policy Impact
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(51, 65, 85);
      doc.text(
        sanitizePdfAscii(`${comp.copyleftCondition} -> ${comp.commercialImpact}`).slice(0, 114),
        marginX + 10,
        y + 42
      );

      // Row 4: Optional Review Notes
      if (hasNotes) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          sanitizePdfAscii(`Audit Notes: ${comp.reviewNotes}`).slice(0, 114),
          marginX + 10,
          y + 56
        );
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(148, 163, 184);
        doc.text(
          sanitizePdfAscii(`License Class: ${comp.categoryLabel}`),
          marginX + 10,
          y + 53
        );
      }

      y += boxHeight + 7;
    }
  }

  // Stamp page footers across all generated pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 32, pageWidth - marginX, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfAscii(
        `OSS Radar SBOM Compliance Audit  |  ${model.organizationName}  |  Checksum ${model.jsonFingerprint.slice(0, 12)}`
      ),
      marginX,
      pageHeight - 18
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 18, {
      align: 'right',
    });
  }

  const arrayBuffer = doc.output('arraybuffer');
  const pdfBytes = new Uint8Array(arrayBuffer);
  const filename = buildSbomPdfFilename(
    options.format,
    options.datasetSource,
    options.organizationName,
    generatedAtIsoSlice(model.generatedAtIso)
  );

  return {
    pdfBytes,
    pageCount: totalPages,
    filename,
    byteSizeLabel: formatByteSize(pdfBytes.byteLength),
    model,
  };
}

function generatedAtIsoSlice(iso: string): string {
  return iso && iso.length >= 10 ? iso.slice(0, 10) : new Date().toISOString().slice(0, 10);
}
