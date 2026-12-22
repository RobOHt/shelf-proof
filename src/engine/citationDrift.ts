import type { CitationCategoryAttribution, CitationDriftReport, CitationDriftScenario } from '../types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const ACTION_RECOMMENDATIONS: Record<string, string> = {
  brand_com: 'Publish canonical Product + FAQPage JSON-LD, fix /llms.txt, and expand SSR shopper Q&A hubs on brand.com.',
  earned_media: 'Publish verified third-party lab spec sheets & PR wire pitches targeting high-reach editorial publications.',
  affiliate: 'Audit top commerce-affiliate comparison lists and supply updated AMP spec sheets & authorized buy links.',
  retailer: 'Enrich Amazon/Walmart PDP attributes, GTIN-14 parity, and in-stock Merchant Center / UCP feeds.',
  ugc_community: 'Publish transparent brand-disclosed spec clarifications in relevant product communities without promotional links.',
  institutional_other: 'Ensure authoritative standards, certifications, and encyclopedic brand facts match AMP canonical values.',
};

/**
 * Symmetric Shapley / Oaxaca-Blinder shift-share decomposition:
 *   SOV = sum_c (w_c * s_c) / 100
 *   Delta_c = w1*s1 - w0*s0 = (w1 - w0) * ((s0 + s1)/2)  [Engine Retrieval Drift]
 *                           + (s1 - s0) * ((w0 + w1)/2)  [Brand Share Change]
 * Guarantees exact conservation: sum(engineDrift + competitor + ownReadiness) === totalDeltaPp.
 */
export function analyzeCitationDrift(scenario: CitationDriftScenario): CitationDriftReport {
  const sumW0 = scenario.categories.reduce((acc, c) => acc + c.weightBefore, 0) || 100;
  const sumW1 = scenario.categories.reduce((acc, c) => acc + c.weightAfter, 0) || 100;

  let rawSovBefore = 0;
  let rawSovAfter = 0;
  let rawEngineDrift = 0;
  let rawCompetitor = 0;
  let rawOwnReadiness = 0;

  const categoryBreakdown: CitationCategoryAttribution[] = scenario.categories.map((cat) => {
    const w0 = (cat.weightBefore / sumW0) * 100;
    const w1 = (cat.weightAfter / sumW1) * 100;
    const s0 = cat.brandShareBefore;
    const s1 = cat.brandShareAfter;

    const contrib0 = (w0 * s0) / 100;
    const contrib1 = (w1 * s1) / 100;
    const totalDelta = contrib1 - contrib0;

    // Exact symmetric Shapley split
    const engineDrift = ((w1 - w0) * ((s0 + s1) / 2)) / 100;
    const brandEffect = ((s1 - s0) * ((w0 + w1) / 2)) / 100;

    // Partition brandEffect into competitor displacement vs own SKU/site readiness
    let competitorEffect = 0;
    let ownReadinessEffect = 0;
    if (brandEffect < 0) {
      const compPressure = Math.max(0, cat.competitorVelocity);
      const compShare = compPressure > 0 ? Math.min(0.88, compPressure / (compPressure + 4)) : 0;
      competitorEffect = brandEffect * compShare;
      ownReadinessEffect = brandEffect - competitorEffect;
    } else if (brandEffect > 0) {
      const compTail = Math.max(0, -cat.competitorVelocity);
      const compShare = compTail > 0 ? Math.min(0.75, compTail / (compTail + 4)) : 0;
      competitorEffect = brandEffect * compShare;
      ownReadinessEffect = brandEffect - competitorEffect;
    }

    rawSovBefore += contrib0;
    rawSovAfter += contrib1;
    rawEngineDrift += engineDrift;
    rawCompetitor += competitorEffect;
    rawOwnReadiness += ownReadinessEffect;

    return {
      category: cat.category,
      label: cat.label,
      sovBeforeContribution: round2(contrib0),
      sovAfterContribution: round2(contrib1),
      totalDeltaPp: round2(totalDelta),
      engineDriftPp: round2(engineDrift),
      brandEffectPp: round2(brandEffect),
      competitorEffectPp: round2(competitorEffect),
      ownReadinessEffectPp: round2(ownReadinessEffect),
    };
  });

  const totalDeltaRaw = rawSovAfter - rawSovBefore;
  const reconstructed = rawEngineDrift + rawCompetitor + rawOwnReadiness;
  const conservationErrorPp = round2(Math.abs(totalDeltaRaw - reconstructed));

  const absEng = Math.abs(rawEngineDrift);
  const absComp = Math.abs(rawCompetitor);
  const absOwn = Math.abs(rawOwnReadiness);
  const maxAbs = Math.max(absEng, absComp, absOwn);

  let dominantCause: CitationDriftReport['dominantCause'] = 'Mixed / Balanced';
  if (maxAbs > 0.3) {
    if (absEng >= maxAbs * 0.99 && absEng > (absComp + absOwn) * 0.85) {
      dominantCause = 'Engine Retrieval Drift';
    } else if (absComp >= maxAbs * 0.99 && absComp > (absEng + absOwn) * 0.85) {
      dominantCause = 'Competitor Displacement';
    } else if (absOwn >= maxAbs * 0.99 && absOwn > (absEng + absComp) * 0.85) {
      dominantCause = 'Own SKU/Site Readiness';
    }
  }

  let naiveMisdiagnosis = 'A raw SOV chart flags a drop without distinguishing algorithm shifts from PDP regressions.';
  if (dominantCause === 'Engine Retrieval Drift') {
    naiveMisdiagnosis = `Naive dashboard blames brand content for the ${round2(totalDeltaRaw)} pp SOV drop, even though ${round2(rawEngineDrift)} pp came purely from engine-side citation re-weighting.`;
  } else if (dominantCause === 'Competitor Displacement') {
    naiveMisdiagnosis = `Naive alert treats the ${round2(totalDeltaRaw)} pp drop as generic algorithm noise, missing ${round2(rawCompetitor)} pp of direct competitor displacement on high-weight sources.`;
  } else if (dominantCause === 'Own SKU/Site Readiness') {
    naiveMisdiagnosis = `Naive monitor blames AI volatility, hiding ${round2(rawOwnReadiness)} pp caused by own PDP/schema/stock readiness regression.`;
  }

  // Re-prioritize Action Bank by marginal SOV headroom: weightAfter * (100 - brandShareAfter)
  const reprioritizedActions = scenario.categories
    .map((cat) => {
      const w1 = (cat.weightAfter / sumW1) * 100;
      // Estimate realistic +15pp category share lift weighted by new engine citation weight
      const achievableLift = Math.min(18, Math.max(0, 60 - cat.brandShareAfter) * 0.35);
      const expectedImpactPp = round2((w1 * achievableLift) / 100);
      return {
        category: cat.label,
        action: ACTION_RECOMMENDATIONS[cat.category] ?? 'Optimize canonical data for this citation source.',
        expectedImpactPp,
      };
    })
    .sort((a, b) => b.expectedImpactPp - a.expectedImpactPp)
    .slice(0, 4)
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  return {
    sovBeforePct: round2(rawSovBefore),
    sovAfterPct: round2(rawSovAfter),
    totalDeltaPp: round2(totalDeltaRaw),
    engineDriftPp: round2(rawEngineDrift),
    competitorDisplacementPp: round2(rawCompetitor),
    ownReadinessPp: round2(rawOwnReadiness),
    conservationErrorPp,
    dominantCause,
    naiveMisdiagnosis,
    categoryBreakdown,
    reprioritizedActions,
  };
}
