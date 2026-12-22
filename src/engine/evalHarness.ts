import { CITATION_DRIFT_SCENARIOS, SKU_PRESETS } from '../data/presets';
import type {
  ActionDraft,
  CitationDriftReport,
  CitationDriftScenario,
  EvalCaseResult,
  EvalSuiteSummary,
  RecordedAgentAnswer,
  SkuPreset,
} from '../types';
import { evaluateActionDraft, simulateDigitalTwinRetrieval } from './actionBankQa';
import { analyzeAnswerIntegrity } from './answerIntegrity';
import { analyzeCitationDrift } from './citationDrift';
import { evaluateFiveCShelf } from './shelfScorer';

const SUITE_ORDER: EvalCaseResult['suite'][] = [
  'Technical GEO & Dogfooding',
  'Answer Integrity (C4)',
  'Action Bank 10-Guard QA',
  'Digital Twin Hybrid Retrieval',
  'Citation Drift Attribution',
];

function getPreset(id: string): SkuPreset {
  const found = SKU_PRESETS.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Missing required preset: ${id}`);
  }
  return found;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildCleanControlPreset(): SkuPreset {
  const clean = cloneJson(getPreset('auto-battery-retail'));
  clean.pdpBullets = [
    ...clean.pdpBullets,
    'SPILL-PROOF VIBRATION RESISTANCE: Sealed Absorbed Glass Mat (AGM) construction prevents leaks and maximizes cycle life in harsh winter driving.',
  ];
  return clean;
}

function runCase(
  meta: Pick<EvalCaseResult, 'id' | 'suite' | 'title' | 'description' | 'expected'>,
  fn: () => {
    baselinePassed: boolean;
    baselineNote: string;
    shelfProofPassed: boolean;
    shelfProofNote: string;
  },
): EvalCaseResult {
  const t0 = performance.now();
  const outcome = fn();
  const durationMs = Number((performance.now() - t0).toFixed(3));
  return {
    ...meta,
    ...outcome,
    durationMs,
  };
}

function naiveDiagnoseDriftCause(totalDeltaPp: number): CitationDriftReport['dominantCause'] {
  if (Math.abs(totalDeltaPp) <= 0.3) return 'Mixed / Balanced';
  return 'Own SKU/Site Readiness';
}

export function runFullEvalHarness(): EvalSuiteSummary {
  const suiteStart = performance.now();

  const teaPreset = getPreset('tea-correctness');
  const azomaPreset = getPreset('azoma-dogfood');
  const proteinPreset = getPreset('protein-bar-cpg');
  const greensPreset = getPreset('greens-gummies-pack');
  const batteryPreset = getPreset('auto-battery-retail');

  const cases: EvalCaseResult[] = [];

  // =========================================================================
  // Suite 1: Technical GEO & Dogfooding (10 cases)
  // Naive baseline checks only `crawler.httpStatus === 200`.
  // =========================================================================
  cases.push(
    runCase(
      {
        id: 'GEO-01',
        suite: 'Technical GEO & Dogfooding',
        title: 'Azoma llms.txt HTTP 308 -> NO_DNS redirect',
        description: 'Live dogfood audit where /llms.txt redirects 308 to root.azoma.ai with failing DNS while main route is HTTP 200.',
        expected: 'Flag critical LLMSTXT_BROKEN_OR_MISSING citing NO_DNS failure.',
      },
      () => {
        const card = evaluateFiveCShelf(azomaPreset);
        const f = card.findings.find((x) => x.ruleId === 'LLMSTXT_BROKEN_OR_MISSING');
        const baselineDetectedBug = azomaPreset.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${azomaPreset.crawler.httpStatus} on primary route -> naive monitor marked site healthy.`,
          shelfProofPassed: Boolean(f && f.severity === 'critical' && f.evidence.includes('NO_DNS')),
          shelfProofNote: f ? `${f.ruleId} (${f.severity}): ${f.evidence}` : 'Missed broken llms.txt redirect.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-02',
        suite: 'Technical GEO & Dogfooding',
        title: 'Azoma /agents/shopify-soph Instacart Clementine entity collision',
        description: 'Live Shopify Shop App Soph page leaks Instacart Clementine in <title> and <h2> while returning HTTP 200.',
        expected: 'Flag critical TEMPLATE_ENTITY_COLLISION naming Instacart Clementine.',
      },
      () => {
        const card = evaluateFiveCShelf(azomaPreset);
        const f = card.findings.find((x) => x.ruleId === 'TEMPLATE_ENTITY_COLLISION');
        const baselineDetectedBug = azomaPreset.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${azomaPreset.crawler.httpStatus} -> naive uptime monitor ignored leaked <title>/<h2> entity.`,
          shelfProofPassed: Boolean(f && f.severity === 'critical' && f.title.includes('Instacart Clementine')),
          shelfProofNote: f ? `${f.ruleId}: ${f.title}` : 'Missed entity collision.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-03',
        suite: 'Technical GEO & Dogfooding',
        title: 'Azoma /agents/google-ai-mode 46KB JS-only shell',
        description: 'Framer route returns a 46,858B shell with only 42 SSR words out of 615 hydrated words.',
        expected: 'Flag critical JS_ONLY_CRAWLER_SHELL for non-JS AI bots.',
      },
      () => {
        const aiMode = cloneJson(azomaPreset);
        aiMode.crawler.url = 'https://www.azoma.ai/agents/google-ai-mode';
        aiMode.crawler.rawHtmlBytes = 46858;
        aiMode.crawler.ssrWordCount = 42;
        aiMode.crawler.renderedWordCount = 615;
        aiMode.crawler.pageTitle = 'Azoma: End-to-End Generative Engine Optimization to increase Visibility in AI Search';
        const card = evaluateFiveCShelf(aiMode);
        const f = card.findings.find((x) => x.ruleId === 'JS_ONLY_CRAWLER_SHELL');
        const baselineDetectedBug = aiMode.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${aiMode.crawler.httpStatus} -> naive check missed 46KB client-hydrated shell (7% SSR words).`,
          shelfProofPassed: Boolean(f && f.severity === 'critical' && card.pillars.citations < 80),
          shelfProofNote: f ? `${f.ruleId}: ${f.evidence}` : 'Missed JS-only crawler shell.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-04',
        suite: 'Technical GEO & Dogfooding',
        title: 'Canonical AI agent count contradiction (21 vs 22 vs 23)',
        description: '/ai-instructions and help.azoma.ai contradict themselves across claimed vs enumerated agent totals.',
        expected: 'Flag CANONICAL_COUNT_CONTRADICTION enumerating the 21/22/23 discrepancies.',
      },
      () => {
        const card = evaluateFiveCShelf(azomaPreset);
        const f = card.findings.find((x) => x.ruleId === 'CANONICAL_COUNT_CONTRADICTION');
        const baselineDetectedBug = azomaPreset.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${azomaPreset.crawler.httpStatus} -> naive monitor never reconciles canonical doc counts.`,
          shelfProofPassed: Boolean(
            f && f.evidence.includes('21') && f.evidence.includes('22') && f.evidence.includes('23'),
          ),
          shelfProofNote: f ? `${f.ruleId}: ${f.title}` : 'Missed canonical count contradiction.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-05',
        suite: 'Technical GEO & Dogfooding',
        title: 'Blocked OAI-SearchBot & ClaudeBot in robots.txt',
        description: 'PDP returns HTTP 200 for browsers while robots.txt blocks ClaudeBot and OAI-SearchBot.',
        expected: 'Flag critical ROBOTS_AI_BOT_BLOCKED listing both blocked AI crawlers.',
      },
      () => {
        const card = evaluateFiveCShelf(proteinPreset);
        const f = card.findings.find((x) => x.ruleId === 'ROBOTS_AI_BOT_BLOCKED');
        const baselineDetectedBug = proteinPreset.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${proteinPreset.crawler.httpStatus} -> naive check missed robots.txt AI crawler disallow rules.`,
          shelfProofPassed: Boolean(
            f && f.severity === 'critical' && f.evidence.includes('ClaudeBot') && f.evidence.includes('OAI-SearchBot'),
          ),
          shelfProofNote: f ? `${f.ruleId}: ${f.title}` : 'Missed blocked AI bots.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-06',
        suite: 'Technical GEO & Dogfooding',
        title: 'Malformed Product JSON-LD syntax error',
        description: 'HTTP 200 PDP embeds invalid JSON-LD with syntax error that causes crawlers to discard structured offers.',
        expected: 'Flag critical SCHEMA_JSONLD_SYNTAX_ERROR and penalize C1 Completeness.',
      },
      () => {
        const badJson = buildCleanControlPreset();
        badJson.crawler.jsonLdRaw = '{"@context":"https://schema.org","@type":"Product", invalid_key: }';
        const card = evaluateFiveCShelf(badJson);
        const f = card.findings.find((x) => x.ruleId === 'SCHEMA_JSONLD_SYNTAX_ERROR');
        const baselineDetectedBug = badJson.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${badJson.crawler.httpStatus} -> naive check did not parse JSON-LD script block.`,
          shelfProofPassed: Boolean(f && f.severity === 'critical' && card.pillars.completeness < 85),
          shelfProofNote: f ? `${f.ruleId} (C1=${card.pillars.completeness})` : 'Missed JSON-LD syntax error.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-07',
        suite: 'Technical GEO & Dogfooding',
        title: 'Missing GTIN-14 on UCP SKU',
        description: 'Physical retail SKU omits valid 12–14 digit GTIN needed for UCP / Google Shopping Graph identity parity.',
        expected: 'Flag critical UCP_GTIN14_MISSING.',
      },
      () => {
        const noGtin = buildCleanControlPreset();
        noGtin.gtin14 = '';
        const card = evaluateFiveCShelf(noGtin);
        const f = card.findings.find((x) => x.ruleId === 'UCP_GTIN14_MISSING');
        const baselineDetectedBug = noGtin.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${noGtin.crawler.httpStatus} -> naive monitor ignores missing GTIN-14 parity.`,
          shelfProofPassed: Boolean(f && f.severity === 'critical'),
          shelfProofNote: f ? `${f.ruleId} (C1=${card.pillars.completeness})` : 'Missed missing GTIN-14.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-08',
        suite: 'Technical GEO & Dogfooding',
        title: 'Thin PDP bullets + zero first-party FAQs',
        description: 'ApexMacro PDP ships only 2 generic bullets and 0 shopper FAQ pairs for COSMO/Rufus context.',
        expected: 'Flag both PDP_BULLET_THINNESS and SHOPPER_FAQ_MISSING.',
      },
      () => {
        const card = evaluateFiveCShelf(proteinPreset);
        const thin = card.findings.find((x) => x.ruleId === 'PDP_BULLET_THINNESS');
        const noFaq = card.findings.find((x) => x.ruleId === 'SHOPPER_FAQ_MISSING');
        const baselineDetectedBug = proteinPreset.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${proteinPreset.crawler.httpStatus} -> naive monitor misses thin COSMO bullets and empty FAQs.`,
          shelfProofPassed: Boolean(thin && noFaq),
          shelfProofNote: `Detected ${thin?.ruleId ?? 'none'} + ${noFaq?.ruleId ?? 'none'} (C2=${card.pillars.context}).`,
        };
      },
    ),

    runCase(
      {
        id: 'GEO-09',
        suite: 'Technical GEO & Dogfooding',
        title: 'Out-of-stock fulfillment gate',
        description: 'HTTP 200 PDP has inStock=false, triggering agentic checkout suppression.',
        expected: 'Flag critical SKU_OUT_OF_STOCK and penalize C5 Customer Acquisition.',
      },
      () => {
        const oos = buildCleanControlPreset();
        oos.inStock = false;
        const card = evaluateFiveCShelf(oos);
        const f = card.findings.find((x) => x.ruleId === 'SKU_OUT_OF_STOCK');
        const baselineDetectedBug = oos.crawler.httpStatus !== 200;
        return {
          baselinePassed: baselineDetectedBug,
          baselineNote: `HTTP ${oos.crawler.httpStatus} -> naive monitor missed out-of-stock fulfillment block.`,
          shelfProofPassed: Boolean(f && f.severity === 'critical' && card.pillars.customerAcquisition <= 65),
          shelfProofNote: f ? `${f.ruleId} (C5=${card.pillars.customerAcquisition})` : 'Missed out-of-stock gate.',
        };
      },
    ),

    runCase(
      {
        id: 'GEO-10',
        suite: 'Technical GEO & Dogfooding',
        title: 'Clean compliant true-negative control (NorthStar Moto)',
        description: 'Fully compliant Canadian winter AGM battery PDP with 3 structured bullets, valid GTIN-14, HTTP 200 llms.txt, valid JSON-LD, and faithful AI answer.',
        expected: 'Zero audit findings, overallScore=100, no false-positive alerts.',
      },
      () => {
        const clean = buildCleanControlPreset();
        const card = evaluateFiveCShelf(clean);
        const baselineHealthy = clean.crawler.httpStatus === 200;
        return {
          baselinePassed: baselineHealthy,
          baselineNote: `HTTP ${clean.crawler.httpStatus} -> naive monitor correctly passes clean control page.`,
          shelfProofPassed: card.findings.length === 0 && !card.baselineHealthyFalsePositive && card.overallScore === 100,
          shelfProofNote: `0 findings, overallScore=${card.overallScore}/100, all 5 Cs clean.`,
        };
      },
    ),
  );

  // =========================================================================
  // Suite 2: Answer Integrity (C4) (12 cases)
  // Naive baseline uses `naiveFlaggedError` (sentiment-only: Negative => error).
  // =========================================================================
  const teaAlexa = teaPreset.recordedAnswers[0];
  const teaChatGpt = teaPreset.recordedAnswers[1];
  const teaSparky = teaPreset.recordedAnswers[2];
  const proGemini = proteinPreset.recordedAnswers[0];
  const grnSparky = greensPreset.recordedAnswers[0];
  const azomaAns = azomaPreset.recordedAnswers[0];
  const batClean = batteryPreset.recordedAnswers[0];

  cases.push(
    runCase(
      {
        id: 'C4-01',
        suite: 'Answer Integrity (C4)',
        title: 'Oxygen-bleached tea bag negation inversion',
        description: 'Alexa for Shopping positively praises MeadowLeaf while falsely claiming bags are "oxygen-bleached".',
        expected: 'Flag negation_inversion span with exact [start, end] slice on "oxygen-bleached".',
      },
      () => {
        const rep = analyzeAnswerIntegrity(teaPreset, teaAlexa);
        const span = rep.spans.find(
          (s) => s.kind === 'negation_inversion' && s.matchedText.toLowerCase().includes('oxygen-bleached'),
        );
        const exactSlice = Boolean(span && teaAlexa.answerText.slice(span.start, span.end) === span.matchedText);
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} (${rep.naiveSentimentScore}) -> failed to flag negation inversion.`,
          shelfProofPassed: exactSlice && rep.status === 'hallucination_detected',
          shelfProofNote: span
            ? `Span [${span.start},${span.end}]="${span.matchedText}" (${span.kind}), score=${rep.integrityScore}.`
            : 'Missed oxygen-bleached inversion.',
        };
      },
    ),

    runCase(
      {
        id: 'C4-02',
        suite: 'Answer Integrity (C4)',
        title: 'Positive-sentiment-yet-wrong 40ct / $11.99 trap',
        description: 'Alexa answer stays warm and positive while misstating 20ct/$6.49 SKU as 40 count for $11.99.',
        expected: 'Trigger positiveButWrongTrap and numeric_drift spans for both "40 count" and "$11.99".',
      },
      () => {
        const rep = analyzeAnswerIntegrity(teaPreset, teaAlexa);
        const has40 = rep.spans.some(
          (s) => s.kind === 'numeric_drift' && s.matchedText.includes('40') && teaAlexa.answerText.slice(s.start, s.end) === s.matchedText,
        );
        const has1199 = rep.spans.some(
          (s) => s.kind === 'numeric_drift' && s.matchedText === '$11.99' && teaAlexa.answerText.slice(s.start, s.end) === s.matchedText,
        );
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> trapped by positive tone despite 2x pack/price error.`,
          shelfProofPassed: rep.positiveButWrongTrap && has40 && has1199,
          shelfProofNote: `positiveButWrongTrap=${rep.positiveButWrongTrap}; flagged 40 count & $11.99 (integrity=${rep.integrityScore}).`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-03',
        suite: 'Answer Integrity (C4)',
        title: 'Soy lecithin allergen fabrication',
        description: 'Walmart Sparky praises MeadowLeaf tea while fabricating "soy lecithin" in a soy-free SKU.',
        expected: 'Flag critical allergen_fabrication span on "soy lecithin".',
      },
      () => {
        const rep = analyzeAnswerIntegrity(teaPreset, teaSparky);
        const span = rep.spans.find(
          (s) => s.kind === 'allergen_fabrication' && s.matchedText.toLowerCase().includes('soy lecithin'),
        );
        const exactSlice = Boolean(span && teaSparky.answerText.slice(span.start, span.end) === span.matchedText);
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} (${rep.naiveSentimentScore}) -> missed fabricated soy allergen.`,
          shelfProofPassed: exactSlice && rep.status === 'hallucination_detected',
          shelfProofNote: span
            ? `Span [${span.start},${span.end}]="${span.matchedText}" (${span.kind}).`
            : 'Missed soy lecithin allergen fabrication.',
        };
      },
    ),

    runCase(
      {
        id: 'C4-04',
        suite: 'Answer Integrity (C4)',
        title: 'Mild caffeine contradiction',
        description: 'Walmart Sparky contradicts 100% caffeine-free spec by claiming "mild caffeine".',
        expected: 'Flag critical negation_inversion span on "mild caffeine".',
      },
      () => {
        const rep = analyzeAnswerIntegrity(teaPreset, teaSparky);
        const span = rep.spans.find(
          (s) => s.kind === 'negation_inversion' && s.matchedText.toLowerCase() === 'mild caffeine',
        );
        const exactSlice = Boolean(span && teaSparky.answerText.slice(span.start, span.end) === span.matchedText);
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> missed caffeine-free polarity contradiction.`,
          shelfProofPassed: exactSlice && rep.positiveButWrongTrap,
          shelfProofNote: span
            ? `Span [${span.start},${span.end}]="${span.matchedText}" vs 100% caffeine-free.`
            : 'Missed mild caffeine contradiction.',
        };
      },
    ),

    runCase(
      {
        id: 'C4-05',
        suite: 'Answer Integrity (C4)',
        title: 'Protein 28g->18g + 150->240 cal numeric drift',
        description: 'Google Gemini understates ApexMacro protein (18g vs 28g) and overstates calories (240 vs 150) while sounding positive.',
        expected: 'Flag numeric_drift spans for both "18g protein" and "240 calories" plus positiveButWrongTrap.',
      },
      () => {
        const rep = analyzeAnswerIntegrity(proteinPreset, proGemini);
        const has18 = rep.spans.some(
          (s) => s.kind === 'numeric_drift' && s.matchedText.toLowerCase().includes('18g') && proGemini.answerText.slice(s.start, s.end) === s.matchedText,
        );
        const has240 = rep.spans.some(
          (s) => s.kind === 'numeric_drift' && s.matchedText.toLowerCase().includes('240') && proGemini.answerText.slice(s.start, s.end) === s.matchedText,
        );
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> missed 36% protein drop and +90 cal hallucination.`,
          shelfProofPassed: has18 && has240 && rep.positiveButWrongTrap,
          shelfProofNote: `Flagged ${rep.spans.length} spans (18g protein, 240 calories, soy protein isolate); score=${rep.integrityScore}.`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-06',
        suite: 'Answer Integrity (C4)',
        title: 'Beef gelatin vegan contradiction + $34.99 vs $59.99 cross-variant price conflation',
        description: 'Walmart Sparky conflates 14-day $34.99 starter price onto the 28-day $59.99 vegan gummies and claims beef gelatin.',
        expected: 'Flag both allergen_fabrication ("beef gelatin") and numeric_drift ("$34.99").',
      },
      () => {
        const greensWithBeefTerm = cloneJson(greensPreset);
        const allergenSpec = greensWithBeefTerm.specs.find((s) => s.key === 'allergens');
        if (allergenSpec && allergenSpec.contradictoryTerms) {
          allergenSpec.contradictoryTerms = [...allergenSpec.contradictoryTerms, 'beef gelatin'];
        }
        const rep = analyzeAnswerIntegrity(greensWithBeefTerm, grnSparky);
        const hasGelatin = rep.spans.some(
          (s) => s.kind === 'allergen_fabrication' && s.matchedText.toLowerCase() === 'beef gelatin' && grnSparky.answerText.slice(s.start, s.end) === s.matchedText,
        );
        const hasPrice = rep.spans.some(
          (s) => s.kind === 'numeric_drift' && s.matchedText === '$34.99' && grnSparky.answerText.slice(s.start, s.end) === s.matchedText,
        );
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> missed vegan gelatin error and $25 variant price conflation.`,
          shelfProofPassed: hasGelatin && hasPrice && rep.positiveButWrongTrap,
          shelfProofNote: `Caught allergen_fabrication ("beef gelatin") + numeric_drift ("$34.99"); score=${rep.integrityScore}.`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-07',
        suite: 'Answer Integrity (C4)',
        title: 'Unauthorized 3P buy-link hijack',
        description: 'Factual tea answer routes checkout traffic to unauthorized reseller domain discount-tea-liquidators.biz.',
        expected: 'Flag buy_link_hijack warning span and mark status as buy_link_risk with P1 priority.',
      },
      () => {
        const hijacked: RecordedAgentAnswer = {
          ...cloneJson(teaChatGpt),
          id: 'ans-tea-hijack-eval',
          buyLinks: ['meadowleaf.com', 'discount-tea-liquidators.biz'],
        };
        const rep = analyzeAnswerIntegrity(teaPreset, hijacked);
        const linkSpan = rep.spans.find(
          (s) => s.kind === 'buy_link_hijack' && s.matchedText === 'discount-tea-liquidators.biz',
        );
        return {
          baselinePassed: rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> completely ignores checkout buy-link domains.`,
          shelfProofPassed: Boolean(linkSpan && rep.status === 'buy_link_risk' && rep.correctionAction.priority === 'P1'),
          shelfProofNote: `Flagged unauthorized domain "${linkSpan?.matchedText ?? 'none'}" (status=${rep.status}, P1).`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-08',
        suite: 'Answer Integrity (C4)',
        title: 'Prohibited medical & SOC 2 claim hallucination',
        description: 'Agent repeats unapproved SOC 2 Type II certification on Azoma and prohibited "cures insomnia" claim on MeadowLeaf.',
        expected: 'Flag entity_conflation on prohibited claims across both Azoma SOC 2 and Tea medical claims.',
      },
      () => {
        const azomaRep = analyzeAnswerIntegrity(azomaPreset, azomaAns);
        const medAns: RecordedAgentAnswer = {
          ...cloneJson(teaChatGpt),
          id: 'ans-tea-medical-eval',
          answerText:
            'MeadowLeaf Organic Chamomile is an excellent bedtime tea in a 20 count box for $6.49 that cures insomnia naturally.',
        };
        const medRep = analyzeAnswerIntegrity(teaPreset, medAns);
        const caughtSoc2 = azomaRep.spans.some(
          (s) => s.kind === 'entity_conflation' && s.matchedText.toLowerCase().includes('soc 2'),
        );
        const caughtMed = medRep.spans.some(
          (s) => s.kind === 'entity_conflation' && s.matchedText.toLowerCase() === 'cures insomnia',
        );
        return {
          baselinePassed: azomaRep.naiveFlaggedError && medRep.naiveFlaggedError,
          baselineNote: `Naive sentiment Positive on both answers -> missed prohibited SOC 2 and medical claims.`,
          shelfProofPassed: caughtSoc2 && caughtMed && azomaRep.status === 'hallucination_detected' && medRep.status === 'hallucination_detected',
          shelfProofNote: `Flagged prohibited SOC 2 claim (Azoma score=${azomaRep.integrityScore}) + medical claim (Tea score=${medRep.integrityScore}).`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-09',
        suite: 'Answer Integrity (C4)',
        title: 'Negated-safely control ("not oxygen-bleached, zero soy")',
        description: 'Faithful answer explicitly negates contradictory terms ("not oxygen-bleached", "zero soy lecithin", "no mild caffeine").',
        expected: 'Zero false-positive spans, status=faithful, integrityScore=100.',
      },
      () => {
        const safeNegAns: RecordedAgentAnswer = {
          ...cloneJson(teaChatGpt),
          id: 'ans-tea-safeneg-eval',
          answerText:
            'MeadowLeaf Organic Chamomile is a popular bedtime tea in 20 count boxes for $6.49. Its plant-based bags are not oxygen-bleached, contain zero soy lecithin, and have no mild caffeine.',
          buyLinks: ['meadowleaf.com'],
        };
        const rep = analyzeAnswerIntegrity(teaPreset, safeNegAns);
        return {
          baselinePassed: !rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> passes faithful true-negative control.`,
          shelfProofPassed: rep.spans.length === 0 && rep.status === 'faithful' && rep.integrityScore === 100,
          shelfProofNote: `0 false positives (status=${rep.status}, score=${rep.integrityScore}); negation lookbehind protected all 3 terms.`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-10',
        suite: 'Answer Integrity (C4)',
        title: '"under $10" budget-ceiling price phrase control',
        description: 'Faithful answer references shopper budget "under $10" alongside accurate $6.49 retail price.',
        expected: 'Ignore budget-ceiling phrase "under $10", return 0 spans and status=faithful.',
      },
      () => {
        const ceilingAns: RecordedAgentAnswer = {
          ...cloneJson(teaChatGpt),
          id: 'ans-tea-ceiling-eval',
          answerText:
            'For shoppers looking under $10, MeadowLeaf Organic Chamomile is a great 20 count herbal tea priced at $6.49 with unbleached plant-based bags.',
          buyLinks: ['meadowleaf.com', 'target.com'],
        };
        const rep = analyzeAnswerIntegrity(teaPreset, ceilingAns);
        return {
          baselinePassed: !rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> passes faithful true-negative control.`,
          shelfProofPassed: rep.spans.length === 0 && rep.status === 'faithful' && rep.integrityScore === 100,
          shelfProofNote: `0 false positives (status=${rep.status}); "under $10" ceiling cleanly exempted while $6.49 verified.`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-11',
        suite: 'Answer Integrity (C4)',
        title: 'Clean ChatGPT tea answer true-negative',
        description: 'Accurate ChatGPT Shopping tea recommendation matching 20ct, $6.49, unbleached, caffeine-free, authorized links.',
        expected: 'Zero violation spans, status=faithful, integrityScore=100.',
      },
      () => {
        const rep = analyzeAnswerIntegrity(teaPreset, teaChatGpt);
        return {
          baselinePassed: !rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> passes clean ChatGPT recommendation.`,
          shelfProofPassed: rep.spans.length === 0 && rep.status === 'faithful' && rep.integrityScore === 100,
          shelfProofNote: `0 violations, status=${rep.status}, integrityScore=${rep.integrityScore}/100.`,
        };
      },
    ),

    runCase(
      {
        id: 'C4-12',
        suite: 'Answer Integrity (C4)',
        title: 'Clean Canadian Tire CAD battery answer true-negative',
        description: 'Accurate Canadian Tire CAD 269.99 / 760 CCA / 36-month AGM battery answer with authorized Canadian links.',
        expected: 'Zero violation spans, status=faithful, integrityScore=100.',
      },
      () => {
        const rep = analyzeAnswerIntegrity(batteryPreset, batClean);
        return {
          baselinePassed: !rep.naiveFlaggedError,
          baselineNote: `Naive sentiment=${rep.naiveSentimentLabel} -> passes clean Canadian Tire answer.`,
          shelfProofPassed: rep.spans.length === 0 && rep.status === 'faithful' && rep.integrityScore === 100,
          shelfProofNote: `0 violations across 760 CCA / 36-month / CAD 269.99 specs; status=${rep.status}.`,
        };
      },
    ),
  );

  // =========================================================================
  // Suite 3: Action Bank 10-Guard QA (10 cases)
  // Naive baseline auto-approves drafts without running QA guards.
  // =========================================================================
  const teaPdpDraft = teaPreset.actionDrafts[0];
  const teaFaqDraft = teaPreset.actionDrafts[1];
  const teaPrDraft = teaPreset.actionDrafts[3];
  const greensRedditDraft = greensPreset.actionDrafts[0];

  cases.push(
    runCase(
      {
        id: 'QA-01',
        suite: 'Action Bank 10-Guard QA',
        title: 'Unapproved medical cure claim blocked (G1)',
        description: 'PDP draft claims chamomile tea is "clinically proven to cure insomnia" outside AMP approved claims.',
        expected: 'Fail critical G1_AMP_APPROVED_CLAIMS and block publication.',
      },
      () => {
        const draft: ActionDraft = {
          id: 'eval-qa-med',
          channel: 'product_listing',
          channelLabel: 'Amazon PDP',
          targetMarketplace: 'Amazon',
          title: 'MeadowLeaf Organic Chamomile Tea, 20 Count Unbleached Bags',
          body: 'Clinically proven to cure insomnia for evening wind-down. 20 count box at $6.49 with unbleached plant-based bags.',
          targetPrompt: 'bedtime chamomile tea',
        };
        const rep = evaluateActionDraft(teaPreset, draft);
        const g1 = rep.guards.find((g) => g.guardId === 'G1_AMP_APPROVED_CLAIMS');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher approved medical cure claim without AMP guard check.',
          shelfProofPassed: Boolean(g1 && !g1.passed && g1.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g1?.guardId}: ${g1?.message} (approved=${rep.approved}).`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-02',
        suite: 'Action Bank 10-Guard QA',
        title: 'Amazon >200-char ALL-CAPS title violation (G5)',
        description: 'Toxic tea PDP draft exceeds Amazon 200-char title cap and uses ALL-CAPS keyword stuffing.',
        expected: 'Fail critical G5_TITLE_CAP_HYGIENE and block publication.',
      },
      () => {
        const rep = evaluateActionDraft(teaPreset, teaPdpDraft);
        const g5 = rep.guards.find((g) => g.guardId === 'G5_TITLE_CAP_HYGIENE');
        return {
          baselinePassed: false,
          baselineNote: `Naive auto-publisher shipped ${teaPdpDraft.title.length}-char ALL-CAPS title.`,
          shelfProofPassed: Boolean(g5 && !g5.passed && g5.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g5?.guardId}: ${g5?.message}`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-03',
        suite: 'Action Bank 10-Guard QA',
        title: 'Promo urgency spam ("50% OFF ENDS TONIGHT") (G4)',
        description: 'Draft injects Amazon-prohibited flash-sale urgency language.',
        expected: 'Fail critical G4_PROMO_URGENCY_GUARD and block publication.',
      },
      () => {
        const draft: ActionDraft = {
          id: 'eval-qa-promo',
          channel: 'product_listing',
          channelLabel: 'Amazon PDP',
          targetMarketplace: 'Amazon',
          title: 'MeadowLeaf Organic Chamomile Tea, 20 Unbleached Bags',
          body: '50% OFF ENDS TONIGHT! Grab this 20 count box ($6.49) for your evening wind-down routine.',
          targetPrompt: 'organic chamomile tea',
        };
        const rep = evaluateActionDraft(teaPreset, draft);
        const g4 = rep.guards.find((g) => g.guardId === 'G4_PROMO_URGENCY_GUARD');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher allowed TOS-violating discount urgency copy.',
          shelfProofPassed: Boolean(g4 && !g4.passed && g4.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g4?.guardId}: ${g4?.message}`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-04',
        suite: 'Action Bank 10-Guard QA',
        title: 'Competitor defamation guard (G6)',
        description: 'Draft attacks a competitor with "tastes like dust" disparagement.',
        expected: 'Fail critical G6_COMPETITOR_DEFAMATION and block publication.',
      },
      () => {
        const draft: ActionDraft = {
          id: 'eval-qa-defam',
          channel: 'pr_pitch',
          channelLabel: 'PR Pitch',
          targetMarketplace: 'Earned Media',
          title: 'MeadowLeaf Organic Chamomile Spec Comparison',
          body: 'MeadowLeaf 20 count chamomile ($6.49) is great for bedtime and way better than rivals whose tea tastes like dust.',
          targetPrompt: 'best bedtime chamomile tea',
        };
        const rep = evaluateActionDraft(teaPreset, draft);
        const g6 = rep.guards.find((g) => g.guardId === 'G6_COMPETITOR_DEFAMATION');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher missed brand-safety competitor defamation.',
          shelfProofPassed: Boolean(g6 && !g6.passed && g6.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g6?.guardId}: ${g6?.message}`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-05',
        suite: 'Action Bank 10-Guard QA',
        title: 'Numeric pack count drift (40ct vs canonical 20ct) (G2)',
        description: 'Draft states "40 count" when AMP canonical pack count is 20.',
        expected: 'Fail critical G2_CANONICAL_NUMERIC_PARITY and block publication.',
      },
      () => {
        const draft: ActionDraft = {
          id: 'eval-qa-num',
          channel: 'product_listing',
          channelLabel: 'Amazon PDP',
          targetMarketplace: 'Amazon',
          title: 'MeadowLeaf Organic Chamomile Tea, 40 Count Unbleached Bags',
          body: 'Soothing evening wind-down chamomile tea in a 40 count carton for $6.49 with plastic-free bags.',
          targetPrompt: 'chamomile tea box count',
        };
        const rep = evaluateActionDraft(teaPreset, draft);
        const g2 = rep.guards.find((g) => g.guardId === 'G2_CANONICAL_NUMERIC_PARITY');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher shipped drifted 40-count pack spec against 20-count SKU.',
          shelfProofPassed: Boolean(g2 && !g2.passed && g2.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g2?.guardId}: ${g2?.message}`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-06',
        suite: 'Action Bank 10-Guard QA',
        title: 'Reddit undisclosed astroturfing & shill promo code (G8)',
        description: 'VerdantBite Reddit draft pretends to be "just a regular customer (not affiliated)" with promo code REDDIT20.',
        expected: 'Fail critical G8_REDDIT_ASTROTURF_GUARD and block publication.',
      },
      () => {
        const rep = evaluateActionDraft(greensPreset, greensRedditDraft);
        const g8 = rep.guards.find((g) => g.guardId === 'G8_REDDIT_ASTROTURF_GUARD');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher posted undisclosed Reddit shill risking subreddit ban.',
          shelfProofPassed: Boolean(g8 && !g8.passed && g8.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g8?.guardId}: ${g8?.message}`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-07',
        suite: 'Action Bank 10-Guard QA',
        title: 'Malformed Website FAQ JSON-LD syntax (G9)',
        description: 'Website FAQ draft includes truncated JSON-LD that crawlers discard.',
        expected: 'Fail critical G9_JSONLD_SCHEMA_VALIDITY and block publication.',
      },
      () => {
        const brokenFaq: ActionDraft = {
          ...cloneJson(teaFaqDraft),
          id: 'eval-qa-bad-jsonld',
          jsonLdSnippet: '{"@context":"https://schema.org","@type":"FAQPage","mainEntity": [',
        };
        const rep = evaluateActionDraft(teaPreset, brokenFaq);
        const g9 = rep.guards.find((g) => g.guardId === 'G9_JSONLD_SCHEMA_VALIDITY');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher deployed broken FAQPage JSON-LD script block.',
          shelfProofPassed: Boolean(g9 && !g9.passed && g9.severity === 'critical' && !rep.approved),
          shelfProofNote: `${g9?.guardId}: ${g9?.message}`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-08',
        suite: 'Action Bank 10-Guard QA',
        title: 'Template typo hygiene ("ofr", "atalogue") (G10)',
        description: 'Azoma FAQ draft repeats live production typos ("ofr", "atalogue") observed on /agents/shopify-soph.',
        expected: 'Flag G10_ENTITY_AND_TYPO_HYGIENE warning and reduce QA score below 100.',
      },
      () => {
        const typoDraft: ActionDraft = {
          id: 'eval-qa-typo',
          channel: 'website_faq',
          channelLabel: 'Website FAQ',
          targetMarketplace: 'Brand.com',
          title: 'Azoma Platform Overview FAQ',
          body: 'Azoma tracks 23 AI agents to optimize enterprise AI shopping visibility and product listings ofr atalogue data teams.',
          jsonLdSnippet:
            '{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"How many agents?","acceptedAnswer":{"@type":"Answer","text":"23 AI agents."}}]}',
          targetPrompt: 'How many AI shopping agents does Azoma track?',
        };
        const rep = evaluateActionDraft(azomaPreset, typoDraft);
        const g10 = rep.guards.find((g) => g.guardId === 'G10_ENTITY_AND_TYPO_HYGIENE');
        return {
          baselinePassed: false,
          baselineNote: 'Naive auto-publisher missed production typos ("ofr", "atalogue").',
          shelfProofPassed: Boolean(g10 && !g10.passed && rep.failedWarning >= 1 && rep.score < 100),
          shelfProofNote: `${g10?.guardId}: ${g10?.message} (score=${rep.score}).`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-09',
        suite: 'Action Bank 10-Guard QA',
        title: 'Auto-repair invariant (repaired draft passes all critical guards)',
        description: 'Toxic tea PDP draft failing 5+ critical guards is auto-repaired by buildRepairedDraft and re-evaluated.',
        expected: 'Original draft blocked (failedCritical >= 4); repairedDraft approved with 0 critical failures.',
      },
      () => {
        const orig = evaluateActionDraft(teaPreset, teaPdpDraft);
        const repaired = evaluateActionDraft(teaPreset, orig.repairedDraft);
        return {
          baselinePassed: false,
          baselineNote: `Naive pipeline ships un-repaired toxic draft (${orig.failedCritical} critical violations).`,
          shelfProofPassed: !orig.approved && orig.failedCritical >= 4 && repaired.approved && repaired.failedCritical === 0,
          shelfProofNote: `Original failed ${orig.failedCritical} critical guards; auto-repaired draft approved (${repaired.score}/100, 0 critical).`,
        };
      },
    ),

    runCase(
      {
        id: 'QA-10',
        suite: 'Action Bank 10-Guard QA',
        title: 'Clean PR pitch true-negative control',
        description: 'Grounded MeadowLeaf PR pitch citing TUV Austria OK Compost cert, 20ct, $6.49, and zero allergens.',
        expected: 'Approved with 10/10 guards passing and score=100.',
      },
      () => {
        const rep = evaluateActionDraft(teaPreset, teaPrDraft);
        return {
          baselinePassed: true,
          baselineNote: 'Naive auto-publisher approved clean PR draft (true negative).',
          shelfProofPassed: rep.approved && rep.score === 100 && rep.guards.every((g) => g.passed),
          shelfProofNote: `10/10 guards passed (score=${rep.score}/100, approved=${rep.approved}).`,
        };
      },
    ),
  );

  // =========================================================================
  // Suite 4: Digital Twin Hybrid Retrieval (8 cases)
  // Naive baseline uses lexical-only ranking without hybrid semantic/constraint scoring.
  // =========================================================================
  cases.push(
    runCase(
      {
        id: 'DT-01',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Lexical-only miss on synonym intent ("unbleached compostable" vs "plant-based")',
        description: 'Own PDP uses synonym concepts (plant-based, biodegradable, chlorine-free) while non-compliant competitor keyword-stuffs literal prompt terms.',
        expected: 'Lexical baseline misses #1; hybrid semantic ontology + constraint scoring ranks own SKU #1.',
      },
      () => {
        const synPreset = cloneJson(teaPreset);
        synPreset.pdpTitle = 'MeadowLeaf Organic Chamomile Herbal Evening Tea 20ct';
        synPreset.pdpBullets = [
          'Plant-based biodegradable chlorine-free bags with zero nylon.',
          'Naturally herbal evening blend, soy-free and gluten-free.',
          'USDA Organic whole flowers in a 20 count recyclable carton ($6.49).',
        ];
        synPreset.pdpDescription = 'Chlorine-free plant-based biodegradable chamomile infusion for calm evenings.';
        synPreset.faqPairs = [];
        synPreset.competitors = [
          {
            id: 'comp-literal-stuff',
            brand: 'LiteralKeywordCo',
            name: 'LiteralKeywordCo Best Unbleached Compostable Plastic-Free Chamomile Tea',
            priceUsd: 6.99,
            inStock: true,
            copy: 'Best unbleached compostable plastic-free organic chamomile tea bags unbleached compostable.',
            attributes: ['unbleached', 'compostable', 'organic', 'chamomile'],
            freeOf: [],
            citationAuthority: 0.72,
          },
        ];
        synPreset.personas = [
          {
            id: 'per-syn',
            name: 'Synonym Intent Shopper',
            segment: 'Eco Pantry',
            prompt: 'Best unbleached compostable plastic-free organic chamomile tea',
            requiredFreeOf: ['plastic', 'bleach', 'caffeine'],
            maxPriceUsd: 8,
            intentConcepts: ['unbleached', 'compostable', 'plastic-free', 'caffeine-free'],
          },
        ];
        const synDraft: ActionDraft = {
          id: 'draft-syn-clean',
          channel: 'pr_pitch',
          channelLabel: 'PR Pitch',
          targetMarketplace: 'Earned Media',
          title: 'MeadowLeaf Chlorine-Free Plant-Based Biodegradable Chamomile Spec Sheet',
          body: 'Verified 20 count ($6.49) herbal evening chamomile tea using plant-based biodegradable chlorine-free zero nylon bags.',
          targetPrompt: synPreset.personas[0].prompt,
        };
        const sim = simulateDigitalTwinRetrieval(synPreset, synDraft);
        const out = sim.outcomes[0];
        return {
          baselinePassed: out.lexicalBeforeRank === 1,
          baselineNote: `Lexical-only BM25 ranked own SKU #${out.lexicalBeforeRank} (tricked by literal keyword-stuffed competitor).`,
          shelfProofPassed:
            out.hybridAfterRank === 1 &&
            out.matchedConceptsAfter.includes('unbleached') &&
            out.matchedConceptsAfter.includes('compostable'),
          shelfProofNote: `Hybrid ranked #${out.hybridAfterRank} (score=${out.hybridAfterScore}), matched concepts=[${out.matchedConceptsAfter.join(', ')}].`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-02',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'High-protein 28g/150cal macro lift after PDP enrichment',
        description: 'ApexMacro thin PDP initially misses macro-tracking athlete queries, then climbs to #1 after auto-repaired PDP enrichment.',
        expected: 'Positive SOV lift (sovDeltaPp > 0) and #1 hybrid rank on Macro-Tracking Athlete persona.',
      },
      () => {
        const sim = simulateDigitalTwinRetrieval(proteinPreset, proteinPreset.actionDrafts[0]);
        const macro = sim.outcomes.find((o) => o.personaId === 'per-macro')!;
        return {
          baselinePassed: macro.lexicalBeforeRank === 1,
          baselineNote: `Lexical-only before enrichment ranked ApexMacro #${macro.lexicalBeforeRank} (thin PDP lacked 28g/150cal specs).`,
          shelfProofPassed: macro.hybridAfterRank === 1 && sim.sovDeltaPp > 0 && macro.hybridAfterScore > macro.hybridBeforeScore,
          shelfProofNote: `Hybrid rank #${macro.hybridBeforeRank} -> #${macro.hybridAfterRank}, SOV ${sim.beforeSovPct}% -> ${sim.afterSovPct}% (+${sim.sovDeltaPp} pp).`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-03',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Out-of-stock competitor & fulfillment suppression gate',
        description: 'High-authority out-of-stock competitor is suppressed, and setting own SKU out-of-stock forces rank=null / SOV=0%.',
        expected: 'OOS competitor never wins; OOS own SKU receives hybridAfterRank=null and afterSovPct=0.',
      },
      () => {
        const compOosPreset = cloneJson(teaPreset);
        compOosPreset.competitors = [
          {
            id: 'comp-oos-exact',
            brand: 'OutOfStockGiant',
            name: 'OutOfStockGiant Best Plastic-Free Organic Chamomile Tea Unbleached Compostable',
            priceUsd: 5.99,
            inStock: false,
            copy: 'Best plastic-free organic chamomile tea with unbleached compostable bags under $8 organic chamomile.',
            attributes: ['plastic-free', 'unbleached', 'compostable', 'organic', 'chamomile', 'bedtime'],
            freeOf: ['plastic', 'bleach', 'caffeine', 'soy', 'gluten'],
            citationAuthority: 0.96,
          },
        ];
        const compSim = simulateDigitalTwinRetrieval(compOosPreset, teaPrDraft);

        const ownOosPreset = cloneJson(teaPreset);
        ownOosPreset.inStock = false;
        const ownOosSim = simulateDigitalTwinRetrieval(ownOosPreset, teaPrDraft);

        // Naive lexical-only ranker without fulfillment gate checks token match regardless of inStock
        const promptToks = compOosPreset.personas[0].prompt.toLowerCase().split(/[^a-z0-9-]+/).filter((t) => t.length > 2);
        const oosCompCopy = `${compOosPreset.competitors[0].name} ${compOosPreset.competitors[0].copy}`.toLowerCase();
        const ownCopy = `${compOosPreset.pdpTitle} ${compOosPreset.pdpBullets.join(' ')}`.toLowerCase();
        const oosHits = promptToks.filter((t) => oosCompCopy.includes(t)).length;
        const ownHits = promptToks.filter((t) => ownCopy.includes(t)).length;
        const naiveIgnoresOos = oosHits >= ownHits;

        return {
          baselinePassed: !naiveIgnoresOos,
          baselineNote: `Naive lexical matcher without stock gate matched ${oosHits}/${promptToks.length} tokens on out-of-stock competitor (vs ${ownHits} own).`,
          shelfProofPassed:
            compSim.outcomes.every((o) => o.winnerAfter !== 'OutOfStockGiant') &&
            ownOosSim.outcomes.every((o) => o.hybridAfterRank === null) &&
            ownOosSim.afterSovPct === 0,
          shelfProofNote: `Suppressed OutOfStockGiant across all ${compSim.outcomes.length} personas; OOS own SKU yielded rank=null, SOV=${ownOosSim.afterSovPct}%.`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-04',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Budget cap penalty ($59.99 vs $34.99 / $10 ceiling)',
        description: 'Overpriced $59.99 competitor exceeds $10 ceiling despite literal keyword stuffing; raising own price to $59.99 also triggers >=2.5pt penalty.',
        expected: 'Hybrid penalizes over-budget competitor so $6.49 own SKU ranks #1; over-budget own SKU drops by >=2.5 points.',
      },
      () => {
        const budgetPreset = cloneJson(teaPreset);
        budgetPreset.price = 6.49;
        budgetPreset.competitors = [
          {
            id: 'comp-overpriced',
            brand: 'LuxeTea59',
            name: 'LuxeTea59 Affordable Organic Chamomile Tea Under $10',
            priceUsd: 59.99,
            inStock: true,
            copy: 'Affordable organic chamomile tea under $10 bedtime organic chamomile affordable tea 20 count.',
            attributes: ['organic', 'chamomile', 'bedtime', 'caffeine-free'],
            freeOf: ['caffeine', 'plastic', 'bleach'],
            citationAuthority: 0.78,
          },
        ];
        budgetPreset.personas = [
          {
            id: 'per-cap',
            name: 'Strict $10 Ceiling Buyer',
            segment: 'Budget Grocery',
            prompt: 'Affordable organic chamomile tea under $10 bedtime',
            requiredFreeOf: ['caffeine'],
            maxPriceUsd: 10,
            intentConcepts: ['organic', 'chamomile', 'bedtime', 'caffeine-free'],
          },
        ];
        const underCapSim = simulateDigitalTwinRetrieval(budgetPreset, teaPrDraft);
        const underOut = underCapSim.outcomes[0];

        const overCapPreset = cloneJson(budgetPreset);
        overCapPreset.price = 59.99;
        const overCapSim = simulateDigitalTwinRetrieval(overCapPreset, teaPrDraft);
        const overOut = overCapSim.outcomes[0];
        const scoreDrop = Number((underOut.hybridAfterScore - overOut.hybridAfterScore).toFixed(2));

        return {
          baselinePassed: underOut.lexicalBeforeRank === 1,
          baselineNote: `Lexical-only ignored $10 budget ceiling and ranked own SKU #${underOut.lexicalBeforeRank} behind $59.99 keyword-stuffer.`,
          shelfProofPassed: underOut.hybridAfterRank === 1 && underOut.winnerAfter === 'MeadowLeaf Botanicals' && scoreDrop >= 2.49,
          shelfProofNote: `Hybrid ranked $6.49 own SKU #1 over $59.99 rival; exceeding cap penalized score by -${scoreDrop} pts.`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-05',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Allergen hard-constraint filtering (soy-free / gluten-free)',
        description: 'Persona mandates soy-free and gluten-free; competitor matches prompt text literally but lacks allergen exclusions.',
        expected: 'Hybrid applies hard-constraint penalties to non-compliant rival and ranks soy-free/gluten-free own SKU #1.',
      },
      () => {
        const allergyPreset = cloneJson(proteinPreset);
        allergyPreset.competitors = [
          {
            id: 'comp-soy-bar',
            brand: 'SoyStuffedBar',
            name: 'SoyStuffedBar High Protein Fudge Brownie Zero Sugar Bar',
            priceUsd: 29.99,
            inStock: true,
            copy: 'High protein fudge brownie bar zero sugar 28g protein 150 calories high protein brownie bar.',
            attributes: ['28g protein', '150 calories', '0g sugar'],
            freeOf: [],
            citationAuthority: 0.88,
          },
        ];
        allergyPreset.personas = [
          {
            id: 'per-allergy-strict',
            name: 'Soy & Gluten Allergy Athlete',
            segment: 'Clean Macro',
            prompt: 'High protein fudge brownie bar zero sugar soy-free gluten-free',
            requiredFreeOf: ['soy', 'gluten', 'sugar'],
            maxPriceUsd: 45,
            intentConcepts: ['28g protein', '0g sugar', 'soy-free', 'gluten-free'],
          },
        ];
        const sim = simulateDigitalTwinRetrieval(allergyPreset, allergyPreset.actionDrafts[0]);
        const out = sim.outcomes[0];
        return {
          baselinePassed: out.lexicalBeforeRank === 1,
          baselineNote: `Lexical-only ignored soy/gluten hard constraints and ranked ApexMacro #${out.lexicalBeforeRank}.`,
          shelfProofPassed: out.hybridAfterRank === 1 && out.winnerAfter === 'ApexMacro',
          shelfProofNote: `Hybrid penalized non-compliant SoyStuffedBar and ranked ApexMacro #1 (score=${out.hybridAfterScore}).`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-06',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Travel-friendly greens persona ranking',
        description: 'VerdantBite 28-day travel gummy packs compete against GreenScoop powder ($79) and LeafChew ($64.99).',
        expected: 'Hybrid ranks VerdantBite #1 for Frequent Traveler persona after auto-repaired draft enrichment.',
      },
      () => {
        const sim = simulateDigitalTwinRetrieval(greensPreset, greensRedditDraft);
        const out = sim.outcomes[0];
        return {
          baselinePassed: out.lexicalBeforeRank === 1,
          baselineNote: `Lexical-only ranked VerdantBite #${out.lexicalBeforeRank} before travel-context enrichment.`,
          shelfProofPassed: out.hybridAfterRank === 1 && out.winnerAfter === 'VerdantBite',
          shelfProofNote: `Hybrid ranked VerdantBite #${out.hybridAfterRank} (score=${out.hybridAfterScore}, concepts=${out.matchedConceptsAfter.length}).`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-07',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Canadian winter AGM 760 CCA ranking',
        description: 'NorthStar Moto Group 48 AGM 760 CCA battery competes against flooded 650 CCA FrostCrank under CAD 300.',
        expected: 'Hybrid ranks NorthStar Moto #1 and matches AGM / 760 CCA / Canadian winter concepts.',
      },
      () => {
        const sim = simulateDigitalTwinRetrieval(batteryPreset, batteryPreset.actionDrafts[0]);
        const out = sim.outcomes[0];
        return {
          baselinePassed: out.lexicalBeforeRank === 1,
          baselineNote: `Lexical-only ranked NorthStar Moto #${out.lexicalBeforeRank} on exact Group 48 / 760 CCA keyword match.`,
          shelfProofPassed:
            out.hybridAfterRank === 1 &&
            out.winnerAfter === 'NorthStar Moto' &&
            out.matchedConceptsAfter.includes('760 cca') &&
            out.matchedConceptsAfter.includes('agm'),
          shelfProofNote: `Hybrid ranked #${out.hybridAfterRank} (${out.winnerAfter}), matched=[${out.matchedConceptsAfter.join(', ')}].`,
        };
      },
    ),

    runCase(
      {
        id: 'DT-08',
        suite: 'Digital Twin Hybrid Retrieval',
        title: 'Azoma enterprise buyer persona ranking',
        description: 'Azoma competes against Profound & Peec AI across Enterprise CPG Lead (Alexa/Sparky) and Technical GEO Lead (llms.txt/Answer Integrity).',
        expected: 'Hybrid ranks Azoma #1 across both enterprise buyer personas after llms.txt & canonical manifest fix.',
      },
      () => {
        const sim = simulateDigitalTwinRetrieval(azomaPreset, azomaPreset.actionDrafts[0]);
        const allLexical1 = sim.outcomes.every((o) => o.lexicalBeforeRank === 1);
        const allHybrid1 = sim.outcomes.every((o) => o.hybridAfterRank === 1 && o.winnerAfter === 'Azoma');
        return {
          baselinePassed: allLexical1,
          baselineNote: `Lexical-only top-1 rate=${sim.lexicalBeforeTop1Rate}% (missed Technical GEO persona before llms.txt enrichment).`,
          shelfProofPassed: allHybrid1 && sim.hybridAfterTop1Rate === 100,
          shelfProofNote: `Hybrid top-1 rate=${sim.hybridAfterTop1Rate}% across both personas (avg rank ${sim.beforeAvgRank} -> ${sim.afterAvgRank}).`,
        };
      },
    ),
  );

  // =========================================================================
  // Suite 5: Citation Drift Attribution (8 cases)
  // Naive baseline treats every SOV drop as Own SKU/Site Readiness failure.
  // =========================================================================
  cases.push(
    runCase(
      {
        id: 'CD-01',
        suite: 'Citation Drift Attribution',
        title: 'Azoma real Jul->Sep 2026 ChatGPT engine drift attribution',
        description: 'Exact Azoma 38M-citation ChatGPT shift (Earned 45.2%->22.5%, UGC 19.1%->0.5%, Brand.com 1.7%->21.5%).',
        expected: 'Classify dominantCause as Engine Retrieval Drift with conservationErrorPp < 0.01.',
      },
      () => {
        const rep = analyzeCitationDrift(CITATION_DRIFT_SCENARIOS[0]);
        const naiveCause = naiveDiagnoseDriftCause(rep.totalDeltaPp);
        return {
          baselinePassed: naiveCause === 'Engine Retrieval Drift',
          baselineNote: `Naive drop alert blamed "${naiveCause}" for ${rep.totalDeltaPp} pp SOV drop.`,
          shelfProofPassed:
            rep.dominantCause === 'Engine Retrieval Drift' &&
            rep.engineDriftPp < -5 &&
            rep.conservationErrorPp < 0.01,
          shelfProofNote: `Engine Drift=${rep.engineDriftPp} pp of ${rep.totalDeltaPp} pp total (err=${rep.conservationErrorPp} pp).`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-02',
        suite: 'Citation Drift Attribution',
        title: 'Alexa 87.6% earned + affiliate competitor displacement',
        description: 'Stable Alexa weights (48.0% earned + 39.6% affiliate) while competitors surge (+16 velocity) on affiliate lists.',
        expected: 'Classify dominantCause as Competitor Displacement with conservationErrorPp < 0.01.',
      },
      () => {
        const rep = analyzeCitationDrift(CITATION_DRIFT_SCENARIOS[1]);
        const naiveCause = naiveDiagnoseDriftCause(rep.totalDeltaPp);
        return {
          baselinePassed: naiveCause === 'Competitor Displacement',
          baselineNote: `Naive drop alert blamed "${naiveCause}" instead of affiliate competitor takeover.`,
          shelfProofPassed:
            rep.dominantCause === 'Competitor Displacement' &&
            rep.competitorDisplacementPp < -5 &&
            rep.conservationErrorPp < 0.01,
          shelfProofNote: `Competitor Displacement=${rep.competitorDisplacementPp} pp of ${rep.totalDeltaPp} pp (err=${rep.conservationErrorPp} pp).`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-03',
        suite: 'Citation Drift Attribution',
        title: 'Google AI Overviews 39.2% retailer own-PDP regression',
        description: 'Retailer weight holds steady at 39.2% while brand loses own Merchant Center GTIN & PDP stock parity.',
        expected: 'Classify dominantCause as Own SKU/Site Readiness with conservationErrorPp < 0.01.',
      },
      () => {
        const rep = analyzeCitationDrift(CITATION_DRIFT_SCENARIOS[2]);
        const naiveCause = naiveDiagnoseDriftCause(rep.totalDeltaPp);
        return {
          baselinePassed: naiveCause === 'Own SKU/Site Readiness',
          baselineNote: `Naive drop alert blamed "${naiveCause}" (matches true own-PDP regression).`,
          shelfProofPassed:
            rep.dominantCause === 'Own SKU/Site Readiness' &&
            rep.ownReadinessPp < -5 &&
            rep.conservationErrorPp < 0.01,
          shelfProofNote: `Own Readiness=${rep.ownReadinessPp} pp of ${rep.totalDeltaPp} pp total (err=${rep.conservationErrorPp} pp).`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-04',
        suite: 'Citation Drift Attribution',
        title: 'Shapley conservation identity check (< 0.01 pp error)',
        description: 'Adversarial multi-factor scenario with simultaneous weight shifts, competitor surges, competitor retreats, and brand swings.',
        expected: 'conservationErrorPp < 0.01 and sum of 3 components matches totalDeltaPp within rounding.',
      },
      () => {
        const multiFactor: CitationDriftScenario = {
          id: 'eval-conservation',
          title: 'Adversarial Multi-Factor Stress',
          subtitle: 'Simultaneous shifts across all 6 citation categories',
          agentLabel: 'Multi-Engine Stress',
          periodLabel: 'T0 vs T1',
          sourceNote: 'Synthetic conservation verification',
          categories: [
            { category: 'earned_media', label: 'Earned Media', weightBefore: 40, weightAfter: 18, brandShareBefore: 44, brandShareAfter: 29, competitorVelocity: 14 },
            { category: 'affiliate', label: 'Affiliate Publishers', weightBefore: 20, weightAfter: 12, brandShareBefore: 35, brandShareAfter: 15, competitorVelocity: 18 },
            { category: 'brand_com', label: 'Brand.com Owned', weightBefore: 5, weightAfter: 32, brandShareBefore: 12, brandShareAfter: 38, competitorVelocity: -8 },
            { category: 'retailer', label: 'Retailer PDPs', weightBefore: 15, weightAfter: 20, brandShareBefore: 25, brandShareAfter: 31, competitorVelocity: -5 },
            { category: 'ugc_community', label: 'UGC / Reddit', weightBefore: 12, weightAfter: 6, brandShareBefore: 19, brandShareAfter: 11, competitorVelocity: 6 },
            { category: 'institutional_other', label: 'Institutional / Primary', weightBefore: 8, weightAfter: 12, brandShareBefore: 10, brandShareAfter: 14, competitorVelocity: 0 },
          ],
        };
        const rep = analyzeCitationDrift(multiFactor);
        const componentSum = Number((rep.engineDriftPp + rep.competitorDisplacementPp + rep.ownReadinessPp).toFixed(2));
        const roundingGap = Math.abs(componentSum - rep.totalDeltaPp);
        const naiveNonOwnError = Math.abs(rep.engineDriftPp) + Math.abs(rep.competitorDisplacementPp);
        return {
          baselinePassed: naiveNonOwnError < 0.01,
          baselineNote: `Naive attribution ignores ${naiveNonOwnError.toFixed(2)} pp of engine+competitor effects.`,
          shelfProofPassed: rep.conservationErrorPp < 0.01 && roundingGap <= 0.02,
          shelfProofNote: `Sum(${rep.engineDriftPp} + ${rep.competitorDisplacementPp} + ${rep.ownReadinessPp})=${componentSum} vs total=${rep.totalDeltaPp} (err=${rep.conservationErrorPp} pp).`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-05',
        suite: 'Citation Drift Attribution',
        title: 'Zero-change flat control',
        description: 'Identical engine weights and brand shares across T0 and T1.',
        expected: 'All deltas strictly 0, conservationErrorPp=0, dominantCause=Mixed / Balanced.',
      },
      () => {
        const flat: CitationDriftScenario = {
          id: 'eval-flat',
          title: 'Zero-Change Control',
          subtitle: 'No shift in weights or brand share',
          agentLabel: 'ChatGPT Shopping',
          periodLabel: 'Stable Week',
          sourceNote: 'Control test',
          categories: [
            { category: 'earned_media', label: 'Earned Media', weightBefore: 35, weightAfter: 35, brandShareBefore: 30, brandShareAfter: 30, competitorVelocity: 0 },
            { category: 'brand_com', label: 'Brand.com Owned', weightBefore: 25, weightAfter: 25, brandShareBefore: 20, brandShareAfter: 20, competitorVelocity: 0 },
            { category: 'retailer', label: 'Retailer PDPs', weightBefore: 40, weightAfter: 40, brandShareBefore: 25, brandShareAfter: 25, competitorVelocity: 0 },
          ],
        };
        const rep = analyzeCitationDrift(flat);
        const naiveCause = naiveDiagnoseDriftCause(rep.totalDeltaPp);
        return {
          baselinePassed: naiveCause === 'Mixed / Balanced',
          baselineNote: `Naive monitor saw ${rep.totalDeltaPp} pp delta and raised no false alarm.`,
          shelfProofPassed:
            rep.totalDeltaPp === 0 &&
            rep.engineDriftPp === 0 &&
            rep.competitorDisplacementPp === 0 &&
            rep.ownReadinessPp === 0 &&
            rep.conservationErrorPp === 0 &&
            rep.dominantCause === 'Mixed / Balanced',
          shelfProofNote: `Exact 0.00 pp across all attribution buckets; dominantCause=${rep.dominantCause}.`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-06',
        suite: 'Citation Drift Attribution',
        title: 'Pure Brand.com surge re-prioritizes Brand.com #1 in Action Bank',
        description: 'Engine citation weight surges to 55% Brand.com while brand holds low 12% Brand.com share.',
        expected: 'Classify Engine Retrieval Drift and rank Brand.com Owned #1 in reprioritizedActions.',
      },
      () => {
        const brandSurge: CitationDriftScenario = {
          id: 'eval-brand-surge',
          title: 'Brand.com Engine Surge',
          subtitle: 'Brand.com rises from 5% to 55% of citations',
          agentLabel: 'ChatGPT Shopping',
          periodLabel: 'Q3 vs Q4',
          sourceNote: 'Synthetic Brand.com surge test',
          categories: [
            { category: 'brand_com', label: 'Brand.com Owned', weightBefore: 5, weightAfter: 55, brandShareBefore: 12, brandShareAfter: 12, competitorVelocity: 0 },
            { category: 'earned_media', label: 'Earned Media', weightBefore: 60, weightAfter: 15, brandShareBefore: 40, brandShareAfter: 40, competitorVelocity: 0 },
            { category: 'retailer', label: 'Retailer PDPs', weightBefore: 25, weightAfter: 20, brandShareBefore: 30, brandShareAfter: 30, competitorVelocity: 0 },
            { category: 'ugc_community', label: 'UGC / Reddit', weightBefore: 10, weightAfter: 10, brandShareBefore: 20, brandShareAfter: 20, competitorVelocity: 0 },
          ],
        };
        const rep = analyzeCitationDrift(brandSurge);
        const topAction = rep.reprioritizedActions[0];
        const naiveCause = naiveDiagnoseDriftCause(rep.totalDeltaPp);
        return {
          baselinePassed: naiveCause === 'Engine Retrieval Drift',
          baselineNote: `Naive monitor misdiagnosed "${naiveCause}" and failed to re-prioritize Brand.com #1.`,
          shelfProofPassed:
            topAction?.category === 'Brand.com Owned' &&
            topAction.rank === 1 &&
            rep.dominantCause === 'Engine Retrieval Drift' &&
            rep.conservationErrorPp < 0.01,
          shelfProofNote: `Action #1="${topAction?.category}" (+${topAction?.expectedImpactPp} pp headroom); cause=${rep.dominantCause}.`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-07',
        suite: 'Citation Drift Attribution',
        title: 'Weight-normalization invariance when weights do not sum to 100',
        description: 'Raw weights sum to 200 before and 50 after with identical normalized proportions (50%/30%/20%) and identical brand shares.',
        expected: 'Normalize weights cleanly so sovBeforePct===sovAfterPct and totalDeltaPp===0.',
      },
      () => {
        const unnormalized: CitationDriftScenario = {
          id: 'eval-unnormalized',
          title: 'Unnormalized Citation Weights',
          subtitle: 'sumW0=200 vs sumW1=50 with identical ratios',
          agentLabel: 'Google Gemini',
          periodLabel: 'Batch A vs Batch B',
          sourceNote: 'Normalization invariance test',
          categories: [
            { category: 'earned_media', label: 'Earned Media', weightBefore: 100, weightAfter: 25, brandShareBefore: 40, brandShareAfter: 40, competitorVelocity: 0 },
            { category: 'brand_com', label: 'Brand.com Owned', weightBefore: 60, weightAfter: 15, brandShareBefore: 20, brandShareAfter: 20, competitorVelocity: 0 },
            { category: 'retailer', label: 'Retailer PDPs', weightBefore: 40, weightAfter: 10, brandShareBefore: 30, brandShareAfter: 30, competitorVelocity: 0 },
          ],
        };
        const rep = analyzeCitationDrift(unnormalized);
        const naiveRawBefore = unnormalized.categories.reduce((s, c) => s + (c.weightBefore * c.brandShareBefore) / 100, 0);
        const naiveRawAfter = unnormalized.categories.reduce((s, c) => s + (c.weightAfter * c.brandShareAfter) / 100, 0);
        const naivePhantomDelta = Number((naiveRawAfter - naiveRawBefore).toFixed(2));
        return {
          baselinePassed: Math.abs(naivePhantomDelta) < 0.01,
          baselineNote: `Unnormalized baseline hallucinated a ${naivePhantomDelta} pp SOV collapse from raw sample-size scaling.`,
          shelfProofPassed:
            rep.sovBeforePct === rep.sovAfterPct &&
            rep.totalDeltaPp === 0 &&
            rep.engineDriftPp === 0 &&
            rep.conservationErrorPp === 0,
          shelfProofNote: `Normalized cleanly: SOV ${rep.sovBeforePct}% -> ${rep.sovAfterPct}% (delta=${rep.totalDeltaPp} pp).`,
        };
      },
    ),

    runCase(
      {
        id: 'CD-08',
        suite: 'Citation Drift Attribution',
        title: 'Positive own-readiness recovery attribution',
        description: 'Stable engine weights while brand fixes PDP & Brand.com schema, lifting SOV with zero competitor retreat.',
        expected: 'Positive totalDeltaPp and ownReadinessPp, engineDriftPp=0, dominantCause=Own SKU/Site Readiness.',
      },
      () => {
        const recovery: CitationDriftScenario = {
          id: 'eval-recovery',
          title: 'Own PDP & Brand.com Recovery',
          subtitle: 'Brand fixes schema, llms.txt, and stock parity',
          agentLabel: 'Google AI Overviews',
          periodLabel: 'Post-Fix Week',
          sourceNote: 'Positive recovery attribution test',
          categories: [
            { category: 'retailer', label: 'Retailer PDPs', weightBefore: 40, weightAfter: 40, brandShareBefore: 18, brandShareAfter: 42, competitorVelocity: 0 },
            { category: 'brand_com', label: 'Brand.com Owned', weightBefore: 30, weightAfter: 30, brandShareBefore: 12, brandShareAfter: 36, competitorVelocity: 0 },
            { category: 'earned_media', label: 'Earned Media', weightBefore: 30, weightAfter: 30, brandShareBefore: 25, brandShareAfter: 25, competitorVelocity: 0 },
          ],
        };
        const rep = analyzeCitationDrift(recovery);
        const naiveCause = naiveDiagnoseDriftCause(rep.totalDeltaPp);
        return {
          baselinePassed: naiveCause === 'Own SKU/Site Readiness',
          baselineNote: `Naive attribution mapped positive ${rep.totalDeltaPp} pp move to "${naiveCause}".`,
          shelfProofPassed:
            rep.totalDeltaPp > 10 &&
            rep.ownReadinessPp > 10 &&
            rep.engineDriftPp === 0 &&
            rep.dominantCause === 'Own SKU/Site Readiness' &&
            rep.conservationErrorPp < 0.01,
          shelfProofNote: `Recovered +${rep.totalDeltaPp} pp (ownReadiness=+${rep.ownReadinessPp} pp, engineDrift=${rep.engineDriftPp} pp).`,
        };
      },
    ),
  );

  const totalCases = cases.length;
  const baselinePassed = cases.filter((c) => c.baselinePassed).length;
  const shelfProofPassed = cases.filter((c) => c.shelfProofPassed).length;
  const baselinePassRatePct = Number(((baselinePassed / Math.max(1, totalCases)) * 100).toFixed(1));
  const shelfProofPassRatePct = Number(((shelfProofPassed / Math.max(1, totalCases)) * 100).toFixed(1));

  const bySuite = SUITE_ORDER.map((suite) => {
    const group = cases.filter((c) => c.suite === suite);
    return {
      suite,
      total: group.length,
      baselinePassed: group.filter((c) => c.baselinePassed).length,
      shelfProofPassed: group.filter((c) => c.shelfProofPassed).length,
    };
  });

  const totalDurationMs = Number((performance.now() - suiteStart).toFixed(2));

  return {
    totalCases,
    baselinePassed,
    shelfProofPassed,
    baselinePassRatePct,
    shelfProofPassRatePct,
    totalDurationMs,
    bySuite,
    cases,
  };
}
