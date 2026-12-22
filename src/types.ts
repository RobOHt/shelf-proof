export type Severity = 'critical' | 'warning' | 'pass';

export type ShoppingAgentId =
  | 'alexa_for_shopping'
  | 'walmart_sparky'
  | 'chatgpt_shopping'
  | 'google_gemini'
  | 'google_ai_overviews'
  | 'meta_muse';

export type CitationSourceCategory =
  | 'earned_media'
  | 'affiliate'
  | 'brand_com'
  | 'retailer'
  | 'ugc_community'
  | 'institutional_other';

export interface CanonicalSpecAttribute {
  key: string;
  label: string;
  numericValue?: number;
  unit?: string;
  textValue: string;
  polarity?: 'positive' | 'free_of';
  freeOfTerms?: string[];
  contradictoryTerms?: string[];
  requiredForProtocols?: Array<'ACP' | 'UCP' | 'AMP' | 'COSMO'>;
}

export interface ApprovedClaim {
  id: string;
  text: string;
  evidenceSource: string;
}

export interface CanonicalDocCountCheck {
  page: string;
  label: string;
  claimedTotal: number;
  enumeratedItems: number;
  omittedItems: string[];
}

export interface CrawlerSnapshot {
  url: string;
  httpStatus: number;
  llmsTxtUrl: string;
  llmsTxtHttpStatus: number;
  llmsTxtRedirectTarget?: string;
  llmsTxtDnsResolves: boolean;
  robotsAllowedBots: string[];
  robotsBlockedBots: string[];
  rawHtmlBytes: number;
  ssrWordCount: number;
  renderedWordCount: number;
  pageTitle: string;
  h2Headings: string[];
  expectedEntity: string;
  competingEntities: string[];
  hasProductJsonLd: boolean;
  hasFaqJsonLd: boolean;
  jsonLdRaw: string;
  knownTyposDetected?: string[];
  canonicalDocChecks?: CanonicalDocCountCheck[];
}

export interface RecordedAgentAnswer {
  id: string;
  agent: ShoppingAgentId;
  agentLabel: string;
  prompt: string;
  capturedAt: string;
  answerText: string;
  citedDomains: Array<{ domain: string; category: CitationSourceCategory }>;
  buyLinks: string[];
  recommendedPosition: number | null;
}

export type ActionChannel = 'product_listing' | 'website_faq' | 'reddit' | 'pr_pitch';

export interface ActionDraft {
  id: string;
  channel: ActionChannel;
  channelLabel: string;
  targetMarketplace: 'Amazon' | 'Walmart' | 'Brand.com' | 'Reddit' | 'Earned Media';
  title: string;
  body: string;
  jsonLdSnippet?: string;
  targetPrompt: string;
}

export interface CompetitorSku {
  id: string;
  brand: string;
  name: string;
  priceUsd: number;
  inStock: boolean;
  copy: string;
  attributes: string[];
  freeOf: string[];
  citationAuthority: number; // 0 to 1
}

export interface DigitalTwinPersona {
  id: string;
  name: string;
  segment: string;
  prompt: string;
  requiredFreeOf?: string[];
  maxPriceUsd?: number;
  intentConcepts: string[];
}

export interface SkuPreset {
  id: string;
  label: string;
  subtitle: string;
  isLiveAudit?: boolean;
  skuId: string;
  brand: string;
  name: string;
  category: string;
  marketplace: 'Amazon' | 'Walmart' | 'Shopify' | 'Web / SaaS';
  gtin14: string;
  price: number;
  currency: 'USD' | 'CAD';
  inStock: boolean;
  packCount: number;
  specs: CanonicalSpecAttribute[];
  approvedClaims: ApprovedClaim[];
  prohibitedClaims: string[];
  useCases: string[];
  authorizedRetailers: string[];
  pdpTitle: string;
  pdpBullets: string[];
  pdpDescription: string;
  faqPairs: Array<{ q: string; a: string }>;
  crawler: CrawlerSnapshot;
  recordedAnswers: RecordedAgentAnswer[];
  actionDrafts: ActionDraft[];
  competitors: CompetitorSku[];
  personas: DigitalTwinPersona[];
}

export interface GeoAuditFinding {
  id: string;
  cPillar: 'C1 Completeness' | 'C2 Context' | 'C3 Citations' | 'C4 Correctness' | 'C5 Customer Acquisition';
  ruleId: string;
  severity: Severity;
  title: string;
  evidence: string;
  fixRecommendation: string;
  baselineCaught: boolean;
}

export interface FiveCScorecard {
  overallScore: number;
  pillars: {
    completeness: number;
    context: number;
    citations: number;
    correctness: number;
    customerAcquisition: number;
  };
  agentReadiness: Array<{
    agent: string;
    protocol: string;
    score: number;
    topBlocker: string;
  }>;
  findings: GeoAuditFinding[];
  baselineHealthyFalsePositive: boolean;
  baselineMissedCount: number;
  ampManifestJson: string;
}

export interface ClaimViolationSpan {
  start: number;
  end: number;
  matchedText: string;
  kind: 'numeric_drift' | 'negation_inversion' | 'allergen_fabrication' | 'buy_link_hijack' | 'entity_conflation' | 'canonical_count_mismatch';
  severity: 'critical' | 'warning';
  canonicalTruth: string;
  explanation: string;
}

export interface AnswerIntegrityReport {
  answerId: string;
  agent: ShoppingAgentId;
  agentLabel: string;
  prompt: string;
  naiveSentimentLabel: 'Positive' | 'Neutral' | 'Negative';
  naiveSentimentScore: number; // -1 to 1
  naiveFlaggedError: boolean;
  integrityScore: number; // 0 to 100
  status: 'faithful' | 'hallucination_detected' | 'buy_link_risk';
  spans: ClaimViolationSpan[];
  clauseCount: number;
  positiveButWrongTrap: boolean;
  correctionAction: {
    priority: 'P0' | 'P1' | 'P2';
    targetChannel: string;
    rationale: string;
    recommendedFix: string;
  };
}

export interface QaGuardResult {
  guardId: string;
  name: string;
  passed: boolean;
  severity: Severity;
  message: string;
  evidence?: string;
}

export interface ActionQaReport {
  draftId: string;
  channel: ActionChannel;
  approved: boolean;
  score: number;
  guards: QaGuardResult[];
  failedCritical: number;
  failedWarning: number;
  repairedDraft: ActionDraft;
}

export interface PersonaRetrievalOutcome {
  personaId: string;
  personaName: string;
  prompt: string;
  lexicalBeforeRank: number | null;
  hybridBeforeRank: number | null;
  hybridAfterRank: number | null;
  hybridBeforeScore: number;
  hybridAfterScore: number;
  matchedConceptsAfter: string[];
  winnerAfter: string;
}

export interface DigitalTwinSimulation {
  beforeSovPct: number;
  afterSovPct: number;
  sovDeltaPp: number;
  beforeAvgRank: number;
  afterAvgRank: number;
  lexicalBeforeTop1Rate: number;
  hybridAfterTop1Rate: number;
  outcomes: PersonaRetrievalOutcome[];
}

export interface CitationCategoryMetrics {
  category: CitationSourceCategory;
  label: string;
  weightBefore: number; // 0..100 (% of engine citations)
  weightAfter: number; // 0..100
  brandShareBefore: number; // 0..100 (% brand presence inside this category)
  brandShareAfter: number; // 0..100
  competitorVelocity: number; // -20..+20 (competitor citation gain pressure)
}

export interface CitationDriftScenario {
  id: string;
  title: string;
  subtitle: string;
  agentLabel: string;
  periodLabel: string;
  sourceNote: string;
  categories: CitationCategoryMetrics[];
}

export interface CitationCategoryAttribution {
  category: CitationSourceCategory;
  label: string;
  sovBeforeContribution: number;
  sovAfterContribution: number;
  totalDeltaPp: number;
  engineDriftPp: number;
  brandEffectPp: number;
  competitorEffectPp: number;
  ownReadinessEffectPp: number;
}

export interface CitationDriftReport {
  sovBeforePct: number;
  sovAfterPct: number;
  totalDeltaPp: number;
  engineDriftPp: number;
  competitorDisplacementPp: number;
  ownReadinessPp: number;
  conservationErrorPp: number;
  dominantCause: 'Engine Retrieval Drift' | 'Competitor Displacement' | 'Own SKU/Site Readiness' | 'Mixed / Balanced';
  naiveMisdiagnosis: string;
  categoryBreakdown: CitationCategoryAttribution[];
  reprioritizedActions: Array<{
    rank: number;
    category: string;
    action: string;
    expectedImpactPp: number;
  }>;
}

export interface EvalCaseResult {
  id: string;
  suite: 'Technical GEO & Dogfooding' | 'Answer Integrity (C4)' | 'Action Bank 10-Guard QA' | 'Digital Twin Hybrid Retrieval' | 'Citation Drift Attribution';
  title: string;
  description: string;
  expected: string;
  baselinePassed: boolean;
  baselineNote: string;
  shelfProofPassed: boolean;
  shelfProofNote: string;
  durationMs: number;
}

export interface EvalSuiteSummary {
  totalCases: number;
  baselinePassed: number;
  shelfProofPassed: number;
  baselinePassRatePct: number;
  shelfProofPassRatePct: number;
  totalDurationMs: number;
  bySuite: Array<{
    suite: EvalCaseResult['suite'];
    total: number;
    baselinePassed: number;
    shelfProofPassed: number;
  }>;
  cases: EvalCaseResult[];
}

export interface LiveAuditReceipt {
  id: string;
  title: string;
  surface: string;
  capturedDate: string;
  severity: 'critical' | 'warning';
  observed: string;
  expected: string;
  screenshotFile?: string;
  pillar: string;
}
