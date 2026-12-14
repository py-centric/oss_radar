import type {
  CompatibilityEvaluation,
  CompatibilityStatus,
  Repository,
  ShortlistEntry,
} from '../types/repo';

export type ComplianceBadgeStyle = 'flat' | 'rounded' | 'compact';
export type ComplianceBadgeFormat = 'markdown' | 'html' | 'both';

export interface ComplianceBadgeOptions {
  style: ComplianceBadgeStyle;
  includeLicense: boolean;
  includeShortlistDecision: boolean;
  includeOrganization: boolean;
  organizationName?: string;
}

export interface ComplianceBadgeResult {
  statusLabel: string;
  statusColorHex: string;
  labelSegment: string;
  valueSegment: string;
  altText: string;
  targetUrl: string;
  shieldsUrl: string;
  svgMarkup: string;
  svgDataUri: string;
  markdownSnippet: string;
  htmlSnippet: string;
}

const STATUS_META: Record<
  CompatibilityStatus,
  { text: string; shortText: string; hex: string }
> = {
  adopt: {
    text: 'Ready to Adopt',
    shortText: 'Adopt',
    hex: '#16A34A',
  },
  review: {
    text: 'Legal Review',
    shortText: 'Review',
    hex: '#D97706',
  },
  restricted: {
    text: 'Restricted',
    shortText: 'Restricted',
    hex: '#DC2626',
  },
};

const DECISION_LABELS: Record<'approved' | 'evaluating' | 'rejected', string> = {
  approved: 'Approved',
  evaluating: 'Evaluating',
  rejected: 'Rejected',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeMarkdownText(value: string): string {
  return value.replace(/[[\]()]/g, (ch) => `\\${ch}`);
}

function encodeShieldsSegment(value: string): string {
  return encodeURIComponent(value.replace(/-/g, '--').replace(/_/g, '__').replace(/ /g, '_'));
}

function estimateTextWidthPx(text: string): number {
  let width = 0;
  for (const ch of text) {
    if ('ilI.,:;!|'.includes(ch)) width += 3.6;
    else if ('mwMW@#%'.includes(ch)) width += 8.6;
    else if (ch >= 'A' && ch <= 'Z') width += 7.2;
    else if (ch === ' ') width += 3.8;
    else width += 6.2;
  }
  return Math.ceil(width);
}

/**
 * Generates deterministic README compliance badge metadata, inline SVG markup,
 * data URI, Shields.io URL, and copy-ready Markdown + HTML snippets for any tracked repository.
 */
export function buildComplianceBadge(
  repo: Repository,
  evaluation: CompatibilityEvaluation,
  options: ComplianceBadgeOptions,
  shortlistEntry?: ShortlistEntry
): ComplianceBadgeResult {
  const statusMeta = STATUS_META[evaluation.status];
  const org = options.organizationName?.trim();

  const labelSegment =
    options.includeOrganization && org
      ? `OSS Radar · ${org}`
      : options.style === 'compact'
      ? 'OSS Radar'
      : 'OSS Radar Policy';

  const statusPart = options.style === 'compact' ? statusMeta.shortText : statusMeta.text;
  const parts: string[] = [statusPart];

  if (options.includeLicense) {
    parts.push(repo.licenseSpdx);
  }
  if (options.includeShortlistDecision && shortlistEntry) {
    parts.push(DECISION_LABELS[shortlistEntry.decision]);
  }

  const valueSegment = parts.join(' · ');
  const altText = `OSS Radar Compliance: ${repo.fullName} - ${valueSegment}`;
  const targetUrl = repo.url || `https://github.com/${repo.fullName}`;

  const shieldsColor = statusMeta.hex.replace('#', '');
  const shieldsStyleParam = options.style === 'rounded' ? 'for-the-badge' : 'flat-square';
  const shieldsUrl = `https://img.shields.io/badge/${encodeShieldsSegment(
    labelSegment
  )}-${encodeShieldsSegment(valueSegment)}-${shieldsColor}?style=${shieldsStyleParam}`;

  const padX = options.style === 'compact' ? 8 : 10;
  const height = options.style === 'rounded' ? 24 : 22;
  const radius = options.style === 'rounded' ? 6 : 3;
  const leftWidth = estimateTextWidthPx(labelSegment) + padX * 2;
  const rightWidth = estimateTextWidthPx(valueSegment) + padX * 2;
  const totalWidth = leftWidth + rightWidth;
  const textY = Math.round(height * 0.68);

  const safeLabel = escapeXml(labelSegment);
  const safeValue = escapeXml(valueSegment);
  const safeAlt = escapeXml(altText);
  const clipId = `badge-clip-${repo.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${height}" role="img" aria-label="${safeAlt}">`,
    `<title>${safeAlt}</title>`,
    `<clipPath id="${clipId}"><rect width="${totalWidth}" height="${height}" rx="${radius}" fill="#fff"/></clipPath>`,
    `<g clip-path="url(#${clipId})">`,
    `<rect width="${leftWidth}" height="${height}" fill="#1E293B"/>`,
    `<rect x="${leftWidth}" width="${rightWidth}" height="${height}" fill="${statusMeta.hex}"/>`,
    `<rect width="${totalWidth}" height="${height}" fill="rgba(255,255,255,0.04)"/>`,
    `</g>`,
    `<g fill="#FFFFFF" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" font-weight="600">`,
    `<text x="${Math.round(leftWidth / 2)}" y="${textY}">${safeLabel}</text>`,
    `<text x="${Math.round(leftWidth + rightWidth / 2)}" y="${textY}">${safeValue}</text>`,
    `</g>`,
    `</svg>`,
  ].join('');

  const svgDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;

  const mdAlt = escapeMarkdownText(altText);
  const markdownSnippet = `[![${mdAlt}](${shieldsUrl})](${targetUrl})`;

  const htmlSnippet = `<a href="${escapeXml(
    targetUrl
  )}" target="_blank" rel="noopener noreferrer">\n  <img src="${escapeXml(
    shieldsUrl
  )}" alt="${safeAlt}" />\n</a>`;

  return {
    statusLabel: statusMeta.text,
    statusColorHex: statusMeta.hex,
    labelSegment,
    valueSegment,
    altText,
    targetUrl,
    shieldsUrl,
    svgMarkup,
    svgDataUri,
    markdownSnippet,
    htmlSnippet,
  };
}
