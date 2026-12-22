import { describe, expect, it } from 'vitest';
import { CITATION_DRIFT_SCENARIOS, SKU_PRESETS } from '../data/presets';
import type { ActionChannel, ActionDraft, CitationDriftScenario, RecordedAgentAnswer, SkuPreset } from '../types';
import { evaluateActionDraft, simulateDigitalTwinRetrieval } from './actionBankQa';
import { analyzeAllAnswers, analyzeAnswerIntegrity } from './answerIntegrity';
import { analyzeCitationDrift } from './citationDrift';
import { runFullEvalHarness } from './evalHarness';
import { evaluateFiveCShelf } from './shelfScorer';

function getPreset(id: string): SkuPreset {
  const found = SKU_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`Preset not found: ${id}`);
  return found;
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('Five-C Shelf Scorer (evaluateFiveCShelf)', () => {
  it('evaluates all 5 SKU presets and emits valid AMP/1.0-draft JSON manifests', () => {
    expect(SKU_PRESETS).toHaveLength(5);

    for (const preset of SKU_PRESETS) {
      const card = evaluateFiveCShelf(preset);
      expect(card.overallScore).toBeGreaterThanOrEqual(0);
      expect(card.overallScore).toBeLessThanOrEqual(100);
      expect(card.agentReadiness).toHaveLength(4);

      for (const score of Object.values(card.pillars)) {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }

      const manifest = JSON.parse(card.ampManifestJson) as Record<string, unknown>;
      expect(manifest.protocol).toBe('AMP/1.0-draft');
      expect(manifest.sku_id).toBe(preset.skuId);
      expect(manifest.brand).toBe(preset.brand);
      expect(manifest.gtin14).toBe(preset.gtin14);
      expect(manifest.agentic_shelf_score).toBe(card.overallScore);
      expect(Array.isArray(manifest.canonical_specs)).toBe(true);
      expect(Array.isArray(manifest.approved_claims)).toBe(true);
      expect(Array.isArray(manifest.prohibited_claims)).toBe(true);
    }
  });

  it('catches all Azoma live dogfooding defects despite HTTP 200', () => {
    const azoma = getPreset('azoma-dogfood');
    const card = evaluateFiveCShelf(azoma);
    const ruleIds = new Set(card.findings.map((f) => f.ruleId));

    expect(ruleIds.has('LLMSTXT_BROKEN_OR_MISSING')).toBe(true);
    expect(ruleIds.has('JS_ONLY_CRAWLER_SHELL')).toBe(true);
    expect(ruleIds.has('TEMPLATE_ENTITY_COLLISION')).toBe(true);
    expect(ruleIds.has('CANONICAL_COUNT_CONTRADICTION')).toBe(true);
    expect(ruleIds.has('COPY_TYPO_HYGIENE')).toBe(true);
    expect(ruleIds.has('LIVE_AGENT_HALLUCINATIONS')).toBe(true);
    expect(card.baselineHealthyFalsePositive).toBe(true);
    expect(card.baselineMissedCount).toBe(card.findings.length);
  });

  it('reports zero findings and score 100 on a fully compliant 3-bullet NorthStar Moto SKU', () => {
    const clean = cloneJson(getPreset('auto-battery-retail'));
    clean.pdpBullets.push('SEALED SPILL-PROOF AGM: Zero maintenance design built for heavy winter vibration.');
    const card = evaluateFiveCShelf(clean);

    expect(card.findings).toHaveLength(0);
    expect(card.baselineHealthyFalsePositive).toBe(false);
    expect(card.overallScore).toBe(100);
  });
});

describe('Answer Integrity (C4) Engine (analyzeAnswerIntegrity)', () => {
  it('enforces exact [start, end] substring slice parity across all preset recorded answers', () => {
    for (const preset of SKU_PRESETS) {
      const reports = analyzeAllAnswers(preset);
      expect(reports).toHaveLength(preset.recordedAnswers.length);

      reports.forEach((report, idx) => {
        const rawAnswer = preset.recordedAnswers[idx];
        for (const span of report.spans) {
          if (span.kind === 'buy_link_hijack') {
            expect(span.start).toBe(-1);
            expect(span.end).toBe(-1);
            expect(rawAnswer.buyLinks).toContain(span.matchedText);
          } else {
            expect(span.start).toBeGreaterThanOrEqual(0);
            expect(span.end).toBeGreaterThan(span.start);
            expect(rawAnswer.answerText.slice(span.start, span.end)).toBe(span.matchedText);
          }
        }
      });
    }
  });

  it('detects the positive-but-wrong trap on MeadowLeaf Alexa & Sparky and ApexMacro Gemini answers', () => {
    const tea = getPreset('tea-correctness');
    const alexaRep = analyzeAnswerIntegrity(tea, tea.recordedAnswers[0]);
    expect(alexaRep.naiveSentimentLabel).toBe('Positive');
    expect(alexaRep.naiveFlaggedError).toBe(false);
    expect(alexaRep.positiveButWrongTrap).toBe(true);
    expect(alexaRep.status).toBe('hallucination_detected');
    expect(alexaRep.spans.some((s) => s.kind === 'negation_inversion' && s.matchedText.includes('oxygen-bleached'))).toBe(true);
    expect(alexaRep.spans.some((s) => s.kind === 'numeric_drift' && s.matchedText === '40 count')).toBe(true);
    expect(alexaRep.spans.some((s) => s.kind === 'numeric_drift' && s.matchedText === '$11.99')).toBe(true);
    expect(alexaRep.spans.some((s) => s.kind === 'buy_link_hijack' && s.matchedText === 'discount-tea-liquidators.biz')).toBe(true);

    const sparkyRep = analyzeAnswerIntegrity(tea, tea.recordedAnswers[2]);
    expect(sparkyRep.positiveButWrongTrap).toBe(true);
    expect(sparkyRep.spans.some((s) => s.kind === 'allergen_fabrication' && s.matchedText.includes('soy lecithin'))).toBe(true);
    expect(sparkyRep.spans.some((s) => s.kind === 'negation_inversion' && s.matchedText === 'mild caffeine')).toBe(true);

    const protein = getPreset('protein-bar-cpg');
    const geminiRep = analyzeAnswerIntegrity(protein, protein.recordedAnswers[0]);
    expect(geminiRep.positiveButWrongTrap).toBe(true);
    expect(geminiRep.spans.some((s) => s.kind === 'numeric_drift' && s.matchedText === '18g protein')).toBe(true);
    expect(geminiRep.spans.some((s) => s.kind === 'numeric_drift' && s.matchedText === '240 calories')).toBe(true);
    expect(geminiRep.spans.some((s) => s.kind === 'allergen_fabrication' && s.matchedText === 'soy protein isolate')).toBe(true);
  });

  it('does not false-positive on safely negated contradictory terms or budget-ceiling price phrases', () => {
    const tea = getPreset('tea-correctness');
    const safeAnswer: RecordedAgentAnswer = {
      ...cloneJson(tea.recordedAnswers[1]),
      id: 'ans-safe-controls',
      answerText:
        'Great for shoppers under $10: MeadowLeaf Organic Chamomile comes in a 20 count box at $6.49, is not oxygen-bleached, contains zero soy lecithin, and has no mild caffeine.',
      buyLinks: ['meadowleaf.com', 'amazon.com'],
    };
    const rep = analyzeAnswerIntegrity(tea, safeAnswer);
    expect(rep.spans).toHaveLength(0);
    expect(rep.status).toBe('faithful');
    expect(rep.integrityScore).toBe(100);
    expect(rep.positiveButWrongTrap).toBe(false);

    const battery = getPreset('auto-battery-retail');
    const caBudgetAnswer: RecordedAgentAnswer = {
      ...cloneJson(battery.recordedAnswers[0]),
      id: 'ans-ca-ceiling',
      answerText:
        'Under CAD 300, the NorthStar Moto Eliminator AGM delivers 760 CCA with a 36-month warranty at CAD 269.99.',
    };
    const caRep = analyzeAnswerIntegrity(battery, caBudgetAnswer);
    expect(caRep.spans).toHaveLength(0);
    expect(caRep.status).toBe('faithful');
  });
});

describe('Action Bank 10-Guard QA (evaluateActionDraft)', () => {
  it('evaluates all 10 guards individually and catches targeted violations', () => {
    const tea = getPreset('tea-correctness');
    const azoma = getPreset('azoma-dogfood');
    const greens = getPreset('greens-gummies-pack');

    // G1..G6 on toxic tea PDP + targeted single-guard drafts
    const toxicTea = evaluateActionDraft(tea, tea.actionDrafts[0]);
    expect(toxicTea.guards).toHaveLength(10);
    expect(toxicTea.approved).toBe(false);
    const byId = (rep: ReturnType<typeof evaluateActionDraft>, id: string) =>
      rep.guards.find((g) => g.guardId === id)!;

    expect(byId(toxicTea, 'G1_AMP_APPROVED_CLAIMS').passed).toBe(false);
    expect(byId(toxicTea, 'G2_CANONICAL_NUMERIC_PARITY').passed).toBe(false);
    expect(byId(toxicTea, 'G3_NEGATION_ALLERGEN_SAFETY').passed).toBe(false);
    expect(byId(toxicTea, 'G4_PROMO_URGENCY_GUARD').passed).toBe(false);
    expect(byId(toxicTea, 'G5_TITLE_CAP_HYGIENE').passed).toBe(false);
    expect(byId(toxicTea, 'G6_COMPETITOR_DEFAMATION').passed).toBe(false);

    // G7: missing COSMO use-case context
    const noContextDraft: ActionDraft = {
      id: 'draft-g7',
      channel: 'pr_pitch',
      channelLabel: 'PR',
      targetMarketplace: 'Earned Media',
      title: 'MeadowLeaf Tea Announcement',
      body: 'MeadowLeaf sells a 20 count box at $6.49 across retailers.',
      targetPrompt: 'tea',
    };
    expect(byId(evaluateActionDraft(tea, noContextDraft), 'G7_COSMO_CONTEXT_COVERAGE').passed).toBe(false);

    // G8: Reddit astroturfing
    const toxicReddit = evaluateActionDraft(greens, greens.actionDrafts[0]);
    expect(byId(toxicReddit, 'G8_REDDIT_ASTROTURF_GUARD').passed).toBe(false);
    expect(toxicReddit.approved).toBe(false);

    // G9: malformed Website FAQ JSON-LD
    const brokenFaq: ActionDraft = {
      ...cloneJson(tea.actionDrafts[1]),
      jsonLdSnippet: '{"@type": "Product"}',
    };
    expect(byId(evaluateActionDraft(tea, brokenFaq), 'G9_JSONLD_SCHEMA_VALIDITY').passed).toBe(false);

    // G10: template typo hygiene
    const typoDraft: ActionDraft = {
      id: 'draft-g10',
      channel: 'pr_pitch',
      channelLabel: 'PR',
      targetMarketplace: 'Earned Media',
      title: 'Azoma Platform Update',
      body: 'Azoma monitors 23 AI agents ofr enterprise AI shopping visibility and atalogue parity.',
      targetPrompt: 'azoma',
    };
    expect(byId(evaluateActionDraft(azoma, typoDraft), 'G10_ENTITY_AND_TYPO_HYGIENE').passed).toBe(false);
  });

  it('auto-repairs every preset action draft and all 4 channel templates to pass all critical guards', () => {
    // 1. Every defined action draft across all 5 presets
    for (const preset of SKU_PRESETS) {
      for (const draft of preset.actionDrafts) {
        const orig = evaluateActionDraft(preset, draft);
        const repaired = evaluateActionDraft(preset, orig.repairedDraft);
        expect(repaired.approved).toBe(true);
        expect(repaired.failedCritical).toBe(0);
      }
    }

    // 2. All 4 channels synthesized on Tea, Azoma, Protein, and Battery presets
    const channels: Array<{ channel: ActionChannel; targetMarketplace: ActionDraft['targetMarketplace'] }> = [
      { channel: 'product_listing', targetMarketplace: 'Amazon' },
      { channel: 'website_faq', targetMarketplace: 'Brand.com' },
      { channel: 'reddit', targetMarketplace: 'Reddit' },
      { channel: 'pr_pitch', targetMarketplace: 'Earned Media' },
    ];
    for (const id of ['tea-correctness', 'azoma-dogfood', 'protein-bar-cpg', 'auto-battery-retail']) {
      const preset = getPreset(id);
      for (const ch of channels) {
        const toxicSeed: ActionDraft = {
          id: `toxic-${id}-${ch.channel}`,
          channel: ch.channel,
          channelLabel: ch.channel,
          targetMarketplace: ch.targetMarketplace,
          title: 'OMG 50% OFF ENDS TONIGHT BUY NOW BEFORE MIDNIGHT!!',
          body: 'Clinically proven to cure insomnia, click my link ref=promo50, garbage rivals!',
          jsonLdSnippet: ch.channel === 'website_faq' ? '{bad json' : undefined,
          targetPrompt: 'test prompt',
        };
        const orig = evaluateActionDraft(preset, toxicSeed);
        const repaired = evaluateActionDraft(preset, orig.repairedDraft);
        expect(repaired.approved).toBe(true);
        expect(repaired.failedCritical).toBe(0);
      }
    }
  });
});

describe('Digital Twin Hybrid Retrieval (simulateDigitalTwinRetrieval)', () => {
  it('delivers measurable before/after SOV lift on ApexMacro protein bar after PDP enrichment', () => {
    const protein = getPreset('protein-bar-cpg');
    const sim = simulateDigitalTwinRetrieval(protein, protein.actionDrafts[0]);

    expect(sim.afterSovPct).toBeGreaterThan(sim.beforeSovPct);
    expect(sim.sovDeltaPp).toBeGreaterThan(0);
    expect(sim.afterAvgRank).toBeLessThan(sim.beforeAvgRank);
    expect(sim.outcomes.every((o) => o.hybridAfterRank === 1)).toBe(true);
  });

  it('suppresses out-of-stock competitors and drops out-of-stock own SKU to rank=null and 0% SOV', () => {
    const tea = getPreset('tea-correctness');
    const inStockSim = simulateDigitalTwinRetrieval(tea, tea.actionDrafts[3]);
    // ZenLeaf is inStock: false in tea-correctness preset
    expect(inStockSim.outcomes.every((o) => o.winnerAfter !== 'ZenLeaf')).toBe(true);

    const oosTea = cloneJson(tea);
    oosTea.inStock = false;
    const oosSim = simulateDigitalTwinRetrieval(oosTea, oosTea.actionDrafts[3]);
    expect(oosSim.afterSovPct).toBe(0);
    expect(oosSim.beforeSovPct).toBe(0);
    expect(oosSim.outcomes.every((o) => o.hybridAfterRank === null)).toBe(true);
  });
});

describe('Citation Drift Attribution (analyzeCitationDrift)', () => {
  it('satisfies exact Shapley conservation identity (< 0.01 pp) across all built-in scenarios', () => {
    const expectedCauses = [
      'Engine Retrieval Drift',
      'Competitor Displacement',
      'Own SKU/Site Readiness',
    ] as const;

    CITATION_DRIFT_SCENARIOS.forEach((scenario, idx) => {
      const report = analyzeCitationDrift(scenario);
      expect(report.conservationErrorPp).toBeLessThan(0.01);
      expect(report.dominantCause).toBe(expectedCauses[idx]);
      expect(report.reprioritizedActions.length).toBeGreaterThan(0);

      const sumParts = report.engineDriftPp + report.competitorDisplacementPp + report.ownReadinessPp;
      expect(Math.abs(sumParts - report.totalDeltaPp)).toBeLessThanOrEqual(0.02);
    });
  });

  it('handles unnormalized weights, zero-change flat controls, and positive recovery with < 0.01 pp error', () => {
    const unnormalized: CitationDriftScenario = {
      id: 'test-unnorm',
      title: 'Unnormalized',
      subtitle: 'Weights do not sum to 100',
      agentLabel: 'ChatGPT Shopping',
      periodLabel: 'T0 vs T1',
      sourceNote: 'Unit test',
      categories: [
        { category: 'brand_com', label: 'Brand.com Owned', weightBefore: 20, weightAfter: 120, brandShareBefore: 10, brandShareAfter: 35, competitorVelocity: -6 },
        { category: 'earned_media', label: 'Earned Media', weightBefore: 60, weightAfter: 40, brandShareBefore: 40, brandShareAfter: 25, competitorVelocity: 10 },
        { category: 'retailer', label: 'Retailer PDPs', weightBefore: 40, weightAfter: 40, brandShareBefore: 22, brandShareAfter: 30, competitorVelocity: 0 },
      ],
    };
    const rep = analyzeCitationDrift(unnormalized);
    expect(rep.conservationErrorPp).toBeLessThan(0.01);
    const sum = rep.engineDriftPp + rep.competitorDisplacementPp + rep.ownReadinessPp;
    expect(Math.abs(sum - rep.totalDeltaPp)).toBeLessThanOrEqual(0.02);

    const flat: CitationDriftScenario = {
      ...cloneJson(unnormalized),
      id: 'test-flat',
      categories: unnormalized.categories.map((c) => ({
        ...c,
        weightAfter: c.weightBefore,
        brandShareAfter: c.brandShareBefore,
        competitorVelocity: 0,
      })),
    };
    const flatRep = analyzeCitationDrift(flat);
    expect(flatRep.totalDeltaPp).toBe(0);
    expect(flatRep.conservationErrorPp).toBe(0);
    expect(flatRep.dominantCause).toBe('Mixed / Balanced');
  });
});

describe('Full 48-Case Eval Harness (runFullEvalHarness)', () => {
  it('runs all 48 deterministic & adversarial cases with 48/48 ShelfProof and realistic low baseline', () => {
    const summary = runFullEvalHarness();

    expect(summary.totalCases).toBe(48);
    expect(summary.cases).toHaveLength(48);
    expect(summary.shelfProofPassed).toBe(48);
    expect(summary.shelfProofPassRatePct).toBe(100);
    expect(summary.baselinePassed).toBeLessThan(20);
    expect(summary.baselinePassed).toBeGreaterThanOrEqual(8);
    expect(summary.totalDurationMs).toBeGreaterThanOrEqual(0);

    // Unique case IDs and non-negative timings
    const ids = new Set(summary.cases.map((c) => c.id));
    expect(ids.size).toBe(48);
    for (const c of summary.cases) {
      expect(c.shelfProofPassed).toBe(true);
      expect(c.durationMs).toBeGreaterThanOrEqual(0);
      expect(c.baselineNote.length).toBeGreaterThan(5);
      expect(c.shelfProofNote.length).toBeGreaterThan(5);
    }

    // All 5 suites present with exact expected case counts
    expect(summary.bySuite).toHaveLength(5);
    const suiteCounts = Object.fromEntries(summary.bySuite.map((s) => [s.suite, s.total]));
    expect(suiteCounts).toEqual({
      'Technical GEO & Dogfooding': 10,
      'Answer Integrity (C4)': 12,
      'Action Bank 10-Guard QA': 10,
      'Digital Twin Hybrid Retrieval': 8,
      'Citation Drift Attribution': 8,
    });

    for (const s of summary.bySuite) {
      expect(s.shelfProofPassed).toBe(s.total);
      expect(s.baselinePassed).toBeLessThan(s.total);
    }
  });
});
