export type LicenseCategory =
  | 'permissive'
  | 'weak-copyleft'
  | 'strong-copyleft'
  | 'source-available'
  | 'unknown';

export type PolicyRuleAction = 'allow' | 'review' | 'block';

export type AiPolicyStatus =
  | 'ai-friendly'
  | 'disclosure-required'
  | 'human-only'
  | 'no-training'
  | 'unspecified';

export interface RepoAiPolicy {
  status: AiPolicyStatus;
  summary: string;
  policyUrl?: string;
  allowsAiPrs: boolean | null;
  allowsModelTraining: boolean | null;
  verifiedAt?: string;
}

export type CompatibilityStatus = 'adopt' | 'review' | 'restricted';

export type TrendingWindow = 'daily' | 'weekly' | 'monthly';

export type SortField =
  | 'trending'
  | 'stars'
  | 'activity'
  | 'compatibility'
  | 'commit-velocity'
  | 'star-growth-pct';

export type ShortlistDecision = 'evaluating' | 'approved' | 'rejected';

export type WorkspaceView =
  | 'radar'
  | 'analytics'
  | 'matrix'
  | 'enterprise-matrix'
  | 'policy'
  | 'shortlist'
  | 'webhooks'
  | 'map';

export interface LicenseMetadata {
  spdxId: string;
  name: string;
  category: LicenseCategory;
  summary: string;
  commercialUse: boolean;
  modification: boolean;
  distribution: boolean;
  patentGrant: boolean;
  discloseSource: 'none' | 'file' | 'derivative' | 'network';
  attributionRequired: boolean;
}

export type GitPlatform = 'github' | 'gitlab' | 'bitbucket' | 'codeberg';

export type GovernanceModel =
  | 'bdfl'
  | 'foundation'
  | 'corporate'
  | 'committee'
  | 'single-maintainer';

export interface BdflInfo {
  name: string;
  handle?: string;
  role: string;
  status: 'active' | 'emeritus';
  sinceYear?: number;
  note?: string;
}

export interface RepoGovernance {
  model: GovernanceModel;
  bdfl?: BdflInfo;
  busFactor: number;
  topMaintainerSharePct: number;
  activeContributors90d: number;
  summary?: string;
}

export interface Repository {
  id: string;
  fullName: string;
  owner: string;
  name: string;
  description: string;
  url: string;
  platform?: GitPlatform;
  language: string;
  frameworks: string[];
  topics: string[];
  licenseSpdx: string;
  stars: number;
  forks: number;
  openIssues: number;
  starsDaily: number;
  starsWeekly: number;
  starsMonthly: number;
  daysSinceLastCommit: number;
  hasSecurityPolicy: boolean;
  isArchived: boolean;
  maintainerOrg: string;
  hubSearchQuery: string;
  source: 'curated' | 'github-live' | 'gitlab-live' | 'bitbucket-live' | 'codeberg-live';
  governance?: RepoGovernance;
  aiPolicy?: RepoAiPolicy;
}

export type AutoTriageAction = 'shortlist' | 'reject';
export type TriageStarMetric = 'starGrowth30dPct' | 'starsMonthly';
export type TriageStarOperator = 'gte' | 'lte' | 'any';

export interface AutoTriageRule {
  id: string;
  name: string;
  enabled: boolean;
  action: AutoTriageAction;
  shortlistDecision?: 'evaluating' | 'approved';
  licenseCategories: LicenseCategory[];
  starGrowthMetric: TriageStarMetric;
  starGrowthOperator: TriageStarOperator;
  starGrowthThreshold: number;
  noteTemplate: string;
}

export interface EcosystemPolicy {
  organizationName: string;
  preferredLanguages: string[];
  preferredFrameworks: string[];
  licenseRules: Record<LicenseCategory, PolicyRuleAction>;
  minStars: number;
  maxDaysSinceCommit: number;
  requireSecurityPolicy: boolean;
  aiPolicyRules?: Record<AiPolicyStatus, PolicyRuleAction>;
  aiPolicyStatement?: string;
  autoTriageRules?: AutoTriageRule[];
}

export interface CompatibilityCheck {
  label: string;
  passed: boolean;
  severity: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface CompatibilityEvaluation {
  status: CompatibilityStatus;
  licenseCategory: LicenseCategory;
  licenseRule: PolicyRuleAction;
  aiPolicyStatus: AiPolicyStatus;
  aiPolicyRule: PolicyRuleAction;
  matchesLanguage: boolean;
  matchesFramework: boolean;
  checks: CompatibilityCheck[];
  summary: string;
}

export type QuickFilterPresetId =
  | 'prod-frontend'
  | 'permissive-backend'
  | 'zero-open-issues'
  | 'ai-llm'
  | 'license-risk';

export interface RepoFilterState {
  search: string;
  platform?: GitPlatform | 'all';
  language: string;
  framework: string;
  licenseSpdx: string;
  licenseCategory: LicenseCategory | 'all';
  aiPolicy?: AiPolicyStatus | 'all';
  compatibility: CompatibilityStatus | 'all';
  trendingWindow: TrendingWindow;
  sortBy: SortField;
  onlyEcosystemMatch: boolean;
  zeroOpenIssuesOnly: boolean;
  activePreset: QuickFilterPresetId | null;
  customTags: string[];
  minCommitVelocity: number;
  minStarGrowth30dPct: number;
}

export interface ShortlistEntry {
  repoId: string;
  decision: ShortlistDecision;
  notes: string;
  addedAt: string;
}

export type RiskToleranceLevel = 'conservative' | 'balanced' | 'permissive';

export interface AuditLicenseFinding {
  category: LicenseCategory;
  currentAction: PolicyRuleAction;
  status: 'aligned' | 'caution' | 'exposure';
  assessment: string;
}

export interface PolicyHardeningPatch {
  licenseRules?: Partial<Record<LicenseCategory, PolicyRuleAction>>;
  minStars?: number;
  maxDaysSinceCommit?: number;
  requireSecurityPolicy?: boolean;
}

export interface PolicyHardeningRecommendation {
  id: string;
  title: string;
  priority: 'high' | 'medium' | 'low';
  rationale: string;
  impactSummary: string;
  patch: PolicyHardeningPatch;
}

export interface PolicyAuditReport {
  overallRiskLevel: 'low' | 'moderate' | 'elevated' | 'high';
  hardeningScore: number;
  executiveSummary: string;
  licenseFindings: AuditLicenseFinding[];
  recommendations: PolicyHardeningRecommendation[];
  auditedAt: string;
  model: string;
}
