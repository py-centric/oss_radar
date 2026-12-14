import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  CompatibilityStatus,
  EcosystemPolicy,
  ShortlistDecision,
} from '../types/repo';
import {
  computeEcosystemHealthScore,
  computeLicenseRiskBreakdown,
  scoreRepoHealth,
} from './analytics';
import {
  computeContributorAndPrMetrics,
  GOVERNANCE_MODEL_LABELS,
} from './contributorMetrics';
import { formatCompactNumber, getCommitVelocity } from './ecosystem';
import { getRepoPlatform, PLATFORM_META } from './platforms';
import type { ShortlistTableItem } from './shortlistFilter';

export type AuditPdfScope = 'filtered' | 'all' | 'approved-only';

export interface AuditPdfOptions {
  scope: AuditPdfScope;
  includePolicyRules: boolean;
  includeGovernanceRisk: boolean;
  generatedAt?: string;
}

export interface AuditRepoSummaryRow {
  repoId: string;
  fullName: string;
  platformLabel: string;
  language: string;
  frameworks: string;
  licenseSpdx: string;
  licenseCategoryLabel: string;
  complianceStatus: CompatibilityStatus;
  complianceSummary: string;
  passedChecks: number;
  totalChecks: number;
  teamDecision: ShortlistDecision;
  healthScore: number;
  maintainerRiskScore: number;
  maintainerRiskLabel: string;
  busFactor: number;
  governanceLabel: string;
  bdflName: string | null;
  starsLabel: string;
  weeklyCommits: number;
  openIssues: number;
  addedAt: string;
  notes: string;
  failedOrWarnChecks: string[];
}

export interface ShortlistAuditReportData {
  organizationName: string;
  generatedAt: string;
  scopeLabel: string;
  totalRepos: number;
  ecosystemHealthScore: number;
  ecosystemGrade: string;
  licenseRiskLabel: string;
  permissiveToCopyleftRatio: string;
  counts: {
    adopt: number;
    review: number;
    restricted: number;
    approved: number;
    evaluating: number;
    rejected: number;
    highMaintainerRisk: number;
  };
  policySnapshot: {
    preferredLanguages: string;
    preferredFrameworks: string;
    minStars: number;
    maxDaysSinceCommit: number;
    requireSecurityPolicy: boolean;
    licenseRuleLines: string[];
  };
  rows: AuditRepoSummaryRow[];
}

/**
 * Selects entries according to export scope and builds structured audit data
 * containing compliance status, health & maintainer risk scores, governance,
 * and architectural notes.
 */
export function buildShortlistAuditData(
  allEntries: ShortlistTableItem[],
  filteredEntries: ShortlistTableItem[],
  policy: EcosystemPolicy,
  options: AuditPdfOptions
): ShortlistAuditReportData {
  const generatedAt = options.generatedAt ?? new Date().toISOString();

  let targetEntries: ShortlistTableItem[];
  let scopeLabel: string;
  if (options.scope === 'approved-only') {
    targetEntries = allEntries.filter((e) => e.shortlist.decision === 'approved');
    scopeLabel = 'Approved Shortlist Repositories Only';
  } else if (options.scope === 'filtered') {
    targetEntries = filteredEntries;
    scopeLabel =
      filteredEntries.length === allEntries.length
        ? 'Full Adoption Shortlist'
        : `Filtered Shortlist (${filteredEntries.length} of ${allEntries.length})`;
  } else {
    targetEntries = allEntries;
    scopeLabel = 'Full Adoption Shortlist';
  }

  const evaluatedList = targetEntries.map((e) => e.evaluated);
  const health = computeEcosystemHealthScore(evaluatedList);
  const licenseRisk = computeLicenseRiskBreakdown(evaluatedList);

  const rows: AuditRepoSummaryRow[] = targetEntries.map(({ shortlist, evaluated }) => {
    const { repo, evaluation } = evaluated;
    const repoHealth = scoreRepoHealth(evaluated);
    const contrib = computeContributorAndPrMetrics(repo);
    const platformMeta = PLATFORM_META[getRepoPlatform(repo)];
    const passedChecks = evaluation.checks.filter((c) => c.passed).length;
    const failedOrWarnChecks = evaluation.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.label}: ${c.detail}`);

    return {
      repoId: repo.id,
      fullName: repo.fullName,
      platformLabel: platformMeta.label,
      language: repo.language,
      frameworks: repo.frameworks.join(', ') || 'General',
      licenseSpdx: repo.licenseSpdx,
      licenseCategoryLabel: LICENSE_CATEGORY_LABELS[evaluation.licenseCategory],
      complianceStatus: evaluation.status,
      complianceSummary: evaluation.summary,
      passedChecks,
      totalChecks: evaluation.checks.length,
      teamDecision: shortlist.decision,
      healthScore: repoHealth.healthScore,
      maintainerRiskScore: contrib.riskScore,
      maintainerRiskLabel: contrib.riskLabel,
      busFactor: contrib.governance.busFactor,
      governanceLabel: GOVERNANCE_MODEL_LABELS[contrib.governance.model],
      bdflName:
        contrib.governance.bdfl?.status === 'active'
          ? contrib.governance.bdfl.name
          : null,
      starsLabel: formatCompactNumber(repo.stars),
      weeklyCommits: getCommitVelocity(repo),
      openIssues: repo.openIssues,
      addedAt: shortlist.addedAt || generatedAt.slice(0, 10),
      notes: shortlist.notes.trim(),
      failedOrWarnChecks,
    };
  });

  const licenseRuleLines = (
    Object.entries(policy.licenseRules) as Array<[keyof typeof LICENSE_CATEGORY_LABELS, string]>
  ).map(([cat, action]) => `${LICENSE_CATEGORY_LABELS[cat]}: ${action.toUpperCase()}`);

  return {
    organizationName: policy.organizationName,
    generatedAt,
    scopeLabel,
    totalRepos: rows.length,
    ecosystemHealthScore: health.overallScore,
    ecosystemGrade: health.grade,
    licenseRiskLabel: licenseRisk.riskLabel,
    permissiveToCopyleftRatio: licenseRisk.ratioLabel,
    counts: {
      adopt: rows.filter((r) => r.complianceStatus === 'adopt').length,
      review: rows.filter((r) => r.complianceStatus === 'review').length,
      restricted: rows.filter((r) => r.complianceStatus === 'restricted').length,
      approved: rows.filter((r) => r.teamDecision === 'approved').length,
      evaluating: rows.filter((r) => r.teamDecision === 'evaluating').length,
      rejected: rows.filter((r) => r.teamDecision === 'rejected').length,
      highMaintainerRisk: rows.filter((r) => r.maintainerRiskScore >= 65).length,
    },
    policySnapshot: {
      preferredLanguages: policy.preferredLanguages.join(', ') || 'Any',
      preferredFrameworks: policy.preferredFrameworks.join(', ') || 'Any',
      minStars: policy.minStars,
      maxDaysSinceCommit: policy.maxDaysSinceCommit,
      requireSecurityPolicy: policy.requireSecurityPolicy,
      licenseRuleLines,
    },
    rows,
  };
}

export function buildAuditPdfFilename(
  organizationName: string,
  scope: AuditPdfScope,
  dateStr = new Date().toISOString().slice(0, 10)
): string {
  const orgSlug =
    organizationName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'oss-radar';
  const scopeSlug =
    scope === 'approved-only'
      ? 'approved'
      : scope === 'filtered'
      ? 'filtered'
      : 'full';
  return `oss-radar-audit-${orgSlug}-${scopeSlug}-${dateStr}.pdf`;
}

/**
 * Normalizes text to safe printable WinAnsi ASCII for standard PDF Type 1 fonts
 * and escapes PDF string literal special characters.
 */
function toPdfSafeText(input: string): string {
  const normalized = input
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022|\u00B7/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfPageBuilder {
  commands: string[];
  cursorY: number;
}

/**
 * Generates a standards-compliant multi-page PDF 1.4 document (US Letter 612x792pt)
 * using built-in Helvetica, Helvetica-Bold, and Courier fonts.
 */
export function generateAuditReportPdfBytes(
  data: ShortlistAuditReportData,
  options: Pick<AuditPdfOptions, 'includePolicyRules' | 'includeGovernanceRisk'>
): Uint8Array {
  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 44;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const BOTTOM_LIMIT = 56;

  const pages: PdfPageBuilder[] = [];

  const startPage = (): PdfPageBuilder => {
    const page: PdfPageBuilder = { commands: [], cursorY: PAGE_H - 48 };
    pages.push(page);
    return page;
  };

  let page = startPage();

  const ensureSpace = (neededHeight: number) => {
    if (page.cursorY - neededHeight < BOTTOM_LIMIT) {
      page = startPage();
    }
  };

  const drawRect = (
    x: number,
    yTop: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number]
  ) => {
    const yBottom = yTop - h;
    const parts: string[] = ['q'];
    if (fillRgb) parts.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
    if (strokeRgb) {
      parts.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG`);
      parts.push('0.6 w');
    }
    parts.push(`${x.toFixed(1)} ${yBottom.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`);
    parts.push(fillRgb && strokeRgb ? 'B' : fillRgb ? 'f' : 'S');
    parts.push('Q');
    page.commands.push(parts.join(' '));
  };

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number] = [0.85, 0.88, 0.92],
    width = 0.75
  ) => {
    page.commands.push(
      `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${width} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`
    );
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    font: 'F1' | 'F2' | 'F3',
    size: number,
    rgb: [number, number, number] = [0.06, 0.09, 0.16]
  ) => {
    const safe = toPdfSafeText(text);
    page.commands.push(
      `BT /${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`
    );
  };

  // --- Title Banner ---
  drawRect(MARGIN_X, page.cursorY, CONTENT_W, 66, [0.06, 0.09, 0.16]);
  drawText('OSS RADAR | OPEN SOURCE COMPLIANCE AUDIT REPORT', MARGIN_X + 16, page.cursorY - 24, 'F2', 13, [1, 1, 1]);
  drawText(
    `Organization: ${data.organizationName}  |  Scope: ${data.scopeLabel}`,
    MARGIN_X + 16,
    page.cursorY - 42,
    'F1',
    9.5,
    [0.82, 0.87, 0.94]
  );
  drawText(
    `Generated: ${data.generatedAt.replace('T', ' ').slice(0, 19)} UTC`,
    MARGIN_X + 16,
    page.cursorY - 56,
    'F3',
    8.5,
    [0.64, 0.72, 0.82]
  );
  page.cursorY -= 82;

  // --- Executive Summary KPI Strip (4 boxes) ---
  const boxW = (CONTENT_W - 18) / 4;
  const kpiCards: Array<{ label: string; value: string; sub: string; accent: [number, number, number] }> = [
    {
      label: 'AUDITED REPOS',
      value: String(data.totalRepos),
      sub: `${data.counts.approved} approved | ${data.counts.evaluating} eval`,
      accent: [0.06, 0.09, 0.16],
    },
    {
      label: 'HEALTH SCORE',
      value: `${data.ecosystemHealthScore}/100 (${data.ecosystemGrade})`,
      sub: `${data.counts.adopt} adopt | ${data.counts.review} review`,
      accent: [0.05, 0.48, 0.3],
    },
    {
      label: 'LICENSE POSTURE',
      value: data.permissiveToCopyleftRatio,
      sub: data.licenseRiskLabel,
      accent: [0.15, 0.39, 0.92],
    },
    {
      label: 'RISK WATCH',
      value: `${data.counts.restricted} blocked`,
      sub: `${data.counts.highMaintainerRisk} high bus-factor risk`,
      accent: data.counts.restricted > 0 || data.counts.highMaintainerRisk > 0 ? [0.75, 0.12, 0.12] : [0.05, 0.48, 0.3],
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = MARGIN_X + idx * (boxW + 6);
    drawRect(x, page.cursorY, boxW, 54, [0.97, 0.98, 0.99], [0.85, 0.88, 0.92]);
    drawText(card.label, x + 8, page.cursorY - 14, 'F2', 7.5, [0.39, 0.45, 0.54]);
    drawText(card.value, x + 8, page.cursorY - 31, 'F2', 12, card.accent);
    drawText(card.sub, x + 8, page.cursorY - 45, 'F1', 7.5, [0.39, 0.45, 0.54]);
  });
  page.cursorY -= 70;

  // --- Policy Baseline Snapshot (Optional) ---
  if (options.includePolicyRules) {
    ensureSpace(84);
    drawText('ACTIVE ECOSYSTEM POLICY BASELINE', MARGIN_X, page.cursorY, 'F2', 9.5, [0.06, 0.09, 0.16]);
    page.cursorY -= 6;
    drawLine(MARGIN_X, page.cursorY, MARGIN_X + CONTENT_W, page.cursorY);
    page.cursorY -= 14;

    const policyLines = [
      `Target Stack: ${data.policySnapshot.preferredLanguages}  |  Frameworks: ${data.policySnapshot.preferredFrameworks}`,
      `Thresholds: Min ${data.policySnapshot.minStars.toLocaleString()} stars  |  Max ${data.policySnapshot.maxDaysSinceCommit}d commit staleness  |  SECURITY.md required: ${data.policySnapshot.requireSecurityPolicy ? 'Yes' : 'No'}`,
      `License Rules: ${data.policySnapshot.licenseRuleLines.join('  |  ')}`,
    ];
    for (const line of policyLines) {
      for (const wrapped of wrapText(line, 102)) {
        drawText(wrapped, MARGIN_X, page.cursorY, 'F1', 8.5, [0.22, 0.28, 0.38]);
        page.cursorY -= 12;
      }
    }
    page.cursorY -= 10;
  }

  // --- Repository Audit Table Header ---
  ensureSpace(46);
  drawText('SHORTLIST REPOSITORY COMPLIANCE & RISK AUDIT', MARGIN_X, page.cursorY, 'F2', 9.5, [0.06, 0.09, 0.16]);
  page.cursorY -= 6;
  drawLine(MARGIN_X, page.cursorY, MARGIN_X + CONTENT_W, page.cursorY);
  page.cursorY -= 14;

  if (data.rows.length === 0) {
    drawText('No repositories matched the selected audit report scope.', MARGIN_X, page.cursorY, 'F1', 9.5, [0.39, 0.45, 0.54]);
    page.cursorY -= 18;
  }

  for (let i = 0; i < data.rows.length; i++) {
    const row = data.rows[i];
    const noteText = row.notes || 'No architectural or legal review notes recorded yet.';
    const wrappedNotes = wrapText(`Architectural & Review Notes: ${noteText}`, 94);
    const wrappedChecks = row.failedOrWarnChecks.flatMap((c) => wrapText(`! ${c}`, 94));

    const estimatedHeight =
      62 +
      (options.includeGovernanceRisk ? 16 : 0) +
      wrappedNotes.length * 11 +
      wrappedChecks.length * 11 +
      16;

    ensureSpace(estimatedHeight);

    const cardTop = page.cursorY;
    const cardHeight = estimatedHeight - 8;
    drawRect(MARGIN_X, cardTop, CONTENT_W, cardHeight, [1, 1, 1], [0.85, 0.88, 0.92]);

    // Header band inside card
    drawRect(MARGIN_X, cardTop, CONTENT_W, 24, [0.96, 0.97, 0.99], [0.85, 0.88, 0.92]);
    drawText(
      `${i + 1}. ${row.fullName}  (${row.platformLabel})`,
      MARGIN_X + 10,
      cardTop - 15.5,
      'F2',
      10,
      [0.06, 0.09, 0.16]
    );

    const statusRgb: [number, number, number] =
      row.complianceStatus === 'adopt'
        ? [0.05, 0.48, 0.3]
        : row.complianceStatus === 'review'
        ? [0.7, 0.4, 0.03]
        : [0.75, 0.12, 0.12];
    const rightBadgeText = `STATUS: ${row.complianceStatus.toUpperCase()}  |  DECISION: ${row.teamDecision.toUpperCase()}`;
    drawText(rightBadgeText, MARGIN_X + CONTENT_W - 220, cardTop - 15.5, 'F2', 8, statusRgb);

    let y = cardTop - 38;
    drawText(
      `License: ${row.licenseSpdx} (${row.licenseCategoryLabel})   |   Stack: ${row.language} (${row.frameworks})   |   Stars: ${row.starsLabel}   |   Velocity: ${row.weeklyCommits} c/wk`,
      MARGIN_X + 10,
      y,
      'F1',
      8.5,
      [0.22, 0.28, 0.38]
    );
    y -= 14;

    drawText(
      `Health Score: ${row.healthScore}/100   |   Policy Checks: ${row.passedChecks}/${row.totalChecks} passed   |   Open Issues: ${row.openIssues}   |   Added: ${row.addedAt}`,
      MARGIN_X + 10,
      y,
      'F3',
      8,
      [0.15, 0.23, 0.34]
    );
    y -= 14;

    if (options.includeGovernanceRisk) {
      const bdflPart = row.bdflName ? `   |   BDFL: ${row.bdflName} (Active)` : '';
      const riskRgb: [number, number, number] =
        row.maintainerRiskScore >= 65
          ? [0.75, 0.12, 0.12]
          : row.maintainerRiskScore >= 38
          ? [0.7, 0.4, 0.03]
          : [0.05, 0.48, 0.3];
      drawText(
        `Maintainer Dependency Risk: ${row.maintainerRiskScore}/100 (${row.maintainerRiskLabel})   |   Bus Factor: ${row.busFactor}   |   Governance: ${row.governanceLabel}${bdflPart}`,
        MARGIN_X + 10,
        y,
        'F2',
        8,
        riskRgb
      );
      y -= 15;
    }

    for (const checkLine of wrappedChecks) {
      drawText(checkLine, MARGIN_X + 10, y, 'F1', 8, [0.7, 0.32, 0.05]);
      y -= 11;
    }

    for (const noteLine of wrappedNotes) {
      drawText(noteLine, MARGIN_X + 10, y, 'F1', 8.5, [0.12, 0.16, 0.23]);
      y -= 11;
    }

    page.cursorY -= estimatedHeight;
  }

  // Add footers with page numbers
  pages.forEach((p, idx) => {
    const footerY = 30;
    p.commands.push(
      `q 0.85 0.88 0.92 RG 0.5 w ${MARGIN_X} 42 m ${PAGE_W - MARGIN_X} 42 l S Q`
    );
    const leftFooter = toPdfSafeText(
      `OSS Radar Compliance Audit Report | ${data.organizationName}`
    );
    const rightFooter = toPdfSafeText(`Page ${idx + 1} of ${pages.length}`);
    p.commands.push(
      `BT /F1 8 Tf 0.45 0.5 0.58 rg 1 0 0 1 ${MARGIN_X} ${footerY} Tm (${leftFooter}) Tj ET`
    );
    p.commands.push(
      `BT /F3 8 Tf 0.45 0.5 0.58 rg 1 0 0 1 ${PAGE_W - MARGIN_X - 58} ${footerY} Tm (${rightFooter}) Tj ET`
    );
  });

  // --- Assemble PDF 1.4 binary structure ---
  // Object IDs:
  // 1: Catalog
  // 2: Pages
  // 3: Font F1 (Helvetica)
  // 4: Font F2 (Helvetica-Bold)
  // 5: Font F3 (Courier)
  // 6..: Pairs of (Page obj, Content stream obj)
  const objects: string[] = [];
  const pageObjIds: number[] = [];

  const firstPageObjId = 6;
  pages.forEach((_, idx) => {
    pageObjIds.push(firstPageObjId + idx * 2);
  });

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  objects.push(
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n'
  );

  pages.forEach((p, idx) => {
    const pageId = firstPageObjId + idx * 2;
    const contentId = pageId + 1;
    const streamData = p.commands.join('\n');
    const byteLen = new TextEncoder().encode(streamData).length;

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${byteLen} >>\nstream\n${streamData}\nendstream\nendobj\n`
    );
  });

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteOffset = 0;

  const pushStr = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    byteOffset += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (const objStr of objects) {
    offsets.push(byteOffset);
    pushStr(objStr);
  }

  const xrefStart = byteOffset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    const padded = String(offsets[i]).padStart(10, '0');
    pushStr(`${padded} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  return result;
}
