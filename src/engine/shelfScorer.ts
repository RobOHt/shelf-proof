import type { FiveCScorecard, GeoAuditFinding, SkuPreset } from '../types';
import { analyzeAllAnswers } from './answerIntegrity';

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function evaluateFiveCShelf(preset: SkuPreset): FiveCScorecard {
  const findings: GeoAuditFinding[] = [];
  const c = preset.crawler;

  // --- C1: Completeness (Structured product data, GTIN, JSON-LD, AMP/ACP/UCP) ---
  let c1 = 100;
  const isSaas = preset.marketplace === 'Web / SaaS';

  if (!isSaas && !/^\d{12,14}$/.test(preset.gtin14)) {
    c1 -= 18;
    findings.push({
      id: 'c1-gtin',
      cPillar: 'C1 Completeness',
      ruleId: 'UCP_GTIN14_MISSING',
      severity: 'critical',
      title: 'Missing or invalid GTIN-14 identifier',
      evidence: `gtin14="${preset.gtin14 || '(empty)'}"`,
      fixRecommendation: 'Populate a valid 12–14 digit GTIN in Product JSON-LD and Merchant Center / UCP feed.',
      baselineCaught: false,
    });
  }

  if (preset.pdpBullets.length < 3 && !isSaas) {
    c1 -= 16;
    findings.push({
      id: 'c1-bullets',
      cPillar: 'C1 Completeness',
      ruleId: 'PDP_BULLET_THINNESS',
      severity: 'warning',
      title: `Thin PDP feature bullets (${preset.pdpBullets.length} bullets)`,
      evidence: `Title="${preset.pdpTitle}" has only ${preset.pdpBullets.length} bullets.`,
      fixRecommendation: 'Expand to 3–5 structured noun-phrase bullets covering specs, ingredients/materials, and use cases for Amazon COSMO & Sparky.',
      baselineCaught: false,
    });
  }

  if (!c.hasProductJsonLd && !isSaas) {
    c1 -= 22;
    findings.push({
      id: 'c1-product-jsonld',
      cPillar: 'C1 Completeness',
      ruleId: 'SCHEMA_PRODUCT_MISSING',
      severity: 'critical',
      title: 'Missing Schema.org Product JSON-LD',
      evidence: 'hasProductJsonLd=false',
      fixRecommendation: 'Embed valid Product + Offer JSON-LD with brand, gtin14, price, priceCurrency, and availability.',
      baselineCaught: false,
    });
  } else if (c.hasProductJsonLd && c.jsonLdRaw) {
    try {
      const parsed = JSON.parse(c.jsonLdRaw) as Record<string, unknown>;
      const offers = parsed.offers as Record<string, unknown> | undefined;
      if (!offers || !offers.price || !offers.availability) {
        c1 -= 18;
        findings.push({
          id: 'c1-jsonld-offers',
          cPillar: 'C1 Completeness',
          ruleId: 'ACP_OFFER_FIELDS_INCOMPLETE',
          severity: 'warning',
          title: 'Product JSON-LD missing Offer price or availability',
          evidence: `jsonLdRaw=${c.jsonLdRaw.slice(0, 120)}`,
          fixRecommendation: 'Add Offer.price, Offer.priceCurrency, and Offer.availability (InStock/OutOfStock) for ACP & UCP checkout readiness.',
          baselineCaught: false,
        });
      }
    } catch {
      c1 -= 24;
      findings.push({
        id: 'c1-jsonld-parse',
        cPillar: 'C1 Completeness',
        ruleId: 'SCHEMA_JSONLD_SYNTAX_ERROR',
        severity: 'critical',
        title: 'Malformed JSON-LD fails parser validation',
        evidence: c.jsonLdRaw.slice(0, 120),
        fixRecommendation: 'Repair invalid JSON syntax inside <script type="application/ld+json"> so crawlers do not discard the entire block.',
        baselineCaught: false,
      });
    }
  } else if (isSaas && !c.hasProductJsonLd && !c.hasFaqJsonLd) {
    c1 -= 20;
    findings.push({
      id: 'c1-saas-schema',
      cPillar: 'C1 Completeness',
      ruleId: 'SAAS_STRUCTURED_DATA_MISSING',
      severity: 'warning',
      title: 'No SoftwareApplication or FAQPage JSON-LD detected on route',
      evidence: `${c.url} hasProductJsonLd=false, hasFaqJsonLd=false`,
      fixRecommendation: 'Publish canonical SoftwareApplication + FAQPage JSON-LD synced from a single AMP metadata manifest.',
      baselineCaught: false,
    });
  }

  // --- C2: Context (Use cases, FAQ coverage, COSMO noun-phrase attributes) ---
  let c2 = 100;
  const combinedCopy = `${preset.pdpTitle} ${preset.pdpBullets.join(' ')} ${preset.pdpDescription} ${preset.faqPairs.map((f) => `${f.q} ${f.a}`).join(' ')}`.toLowerCase();

  let coveredUseCases = 0;
  for (const uc of preset.useCases) {
    const tokens = uc.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
    const hits = tokens.filter((t) => combinedCopy.includes(t)).length;
    if (tokens.length > 0 && hits / tokens.length >= 0.4) {
      coveredUseCases += 1;
    }
  }
  const useCaseRatio = preset.useCases.length > 0 ? coveredUseCases / preset.useCases.length : 1;
  if (useCaseRatio < 0.7) {
    c2 -= Math.round((1 - useCaseRatio) * 40);
    findings.push({
      id: 'c2-usecase-gap',
      cPillar: 'C2 Context',
      ruleId: 'COSMO_USE_CASE_GAP',
      severity: 'warning',
      title: `PDP copy covers only ${coveredUseCases}/${preset.useCases.length} target shopper use cases`,
      evidence: `Missing intent signals for: ${preset.useCases.join('; ')}`,
      fixRecommendation: 'Add explicit shopper-context noun phrases (who it is for, occasion, dietary/compatibility constraints) into bullets and Q&A.',
      baselineCaught: false,
    });
  }

  if (preset.faqPairs.length === 0) {
    c2 -= 25;
    findings.push({
      id: 'c2-faq-missing',
      cPillar: 'C2 Context',
      ruleId: 'SHOPPER_FAQ_MISSING',
      severity: 'warning',
      title: 'Zero first-party shopper Q&A / FAQ pairs published',
      evidence: 'faqPairs.length=0',
      fixRecommendation: 'Publish grounded FAQ answers addressing top allergen, sizing, compatibility, and usage questions with FAQPage JSON-LD.',
      baselineCaught: false,
    });
  }

  const missingSpecInCopy = preset.specs.filter((s) => {
    if (s.numericValue !== undefined) {
      return !combinedCopy.includes(String(s.numericValue));
    }
    return false;
  });
  if (missingSpecInCopy.length > 0) {
    c2 -= missingSpecInCopy.length * 10;
    findings.push({
      id: 'c2-spec-omitted',
      cPillar: 'C2 Context',
      ruleId: 'CANONICAL_SPEC_OMITTED_FROM_PDP',
      severity: 'warning',
      title: `${missingSpecInCopy.length} canonical numeric spec(s) missing from visible PDP copy`,
      evidence: missingSpecInCopy.map((s) => `${s.label}: ${s.textValue}`).join(' | '),
      fixRecommendation: 'Surface exact numeric specs (protein grams, calories, pack count, CCA, warranty) in the title and top two bullets.',
      baselineCaught: false,
    });
  }

  // --- C3: Citations & Technical GEO Crawlability ---
  let c3 = 100;

  if (c.llmsTxtHttpStatus !== 200 || !c.llmsTxtDnsResolves) {
    c3 -= 32;
    const detail = !c.llmsTxtDnsResolves
      ? `HTTP ${c.llmsTxtHttpStatus} -> ${c.llmsTxtRedirectTarget ?? '(unknown)'} fails DNS lookup (NO_DNS)`
      : `GET ${c.llmsTxtUrl} returned HTTP ${c.llmsTxtHttpStatus}`;
    findings.push({
      id: 'c3-llmstxt',
      cPillar: 'C3 Citations',
      ruleId: 'LLMSTXT_BROKEN_OR_MISSING',
      severity: 'critical',
      title: !c.llmsTxtDnsResolves ? 'llms.txt redirects to non-resolving host (NO_DNS)' : `llms.txt unavailable (HTTP ${c.llmsTxtHttpStatus})`,
      evidence: detail,
      fixRecommendation: 'Serve a canonical HTTP 200 /llms.txt directly from the primary domain without redirecting to an unconfigured host.',
      baselineCaught: false,
    });
  }

  if (c.robotsBlockedBots.length > 0) {
    c3 -= Math.min(30, c.robotsBlockedBots.length * 12);
    findings.push({
      id: 'c3-robots-blocked',
      cPillar: 'C3 Citations',
      ruleId: 'ROBOTS_AI_BOT_BLOCKED',
      severity: 'critical',
      title: `robots.txt blocks ${c.robotsBlockedBots.length} AI crawler(s): ${c.robotsBlockedBots.join(', ')}`,
      evidence: `Blocked: ${c.robotsBlockedBots.join(', ')} | Allowed: ${c.robotsAllowedBots.join(', ')}`,
      fixRecommendation: 'Allow OAI-SearchBot, GPTBot, ClaudeBot, PerplexityBot, and Google-Extended on public product & FAQ routes.',
      baselineCaught: false,
    });
  }

  const ssrRatio = c.renderedWordCount > 0 ? c.ssrWordCount / c.renderedWordCount : 1;
  if (c.rawHtmlBytes < 80_000 || ssrRatio < 0.25) {
    c3 -= 28;
    findings.push({
      id: 'c3-js-shell',
      cPillar: 'C3 Citations',
      ruleId: 'JS_ONLY_CRAWLER_SHELL',
      severity: 'critical',
      title: 'JS-only crawler shell: raw HTML lacks rendered copy',
      evidence: `rawHtmlBytes=${c.rawHtmlBytes.toLocaleString()}B, SSR words=${c.ssrWordCount} vs hydrated words=${c.renderedWordCount} (${Math.round(ssrRatio * 100)}% SSR visibility)`,
      fixRecommendation: 'Pre-render (SSR/SSG) product specs, headings, and FAQ text in the initial HTML payload so non-JS AI bots can parse it.',
      baselineCaught: false,
    });
  }

  // --- C4: Correctness (Entity collisions, canonical counts, typos, live AI answers) ---
  let c4 = 100;
  const titleAndH2 = `${c.pageTitle} ${c.h2Headings.join(' ')}`.toLowerCase();
  const leakedEntities = c.competingEntities.filter((ent) => titleAndH2.includes(ent.toLowerCase()));
  if (leakedEntities.length > 0) {
    c4 -= 30;
    findings.push({
      id: 'c4-entity-collision',
      cPillar: 'C4 Correctness',
      ruleId: 'TEMPLATE_ENTITY_COLLISION',
      severity: 'critical',
      title: `Template entity collision: "${leakedEntities.join(', ')}" leaked into ${c.expectedEntity} page`,
      evidence: `<title>="${c.pageTitle}" | H2s=${JSON.stringify(c.h2Headings)}`,
      fixRecommendation: `Remove leaked "${leakedEntities[0]}" metadata from <title> and <h2> tags and assert route-to-entity parity in CI.`,
      baselineCaught: false,
    });
  }

  if (c.canonicalDocChecks && c.canonicalDocChecks.length > 0) {
    const mismatched = c.canonicalDocChecks.filter((d) => d.claimedTotal !== d.enumeratedItems);
    if (mismatched.length > 0) {
      c4 -= Math.min(28, mismatched.length * 10);
      findings.push({
        id: 'c4-canonical-count',
        cPillar: 'C4 Correctness',
        ruleId: 'CANONICAL_COUNT_CONTRADICTION',
        severity: 'warning',
        title: `${mismatched.length} canonical documentation count contradiction(s) detected`,
        evidence: mismatched
          .map((m) => `${m.page}: claims ${m.claimedTotal}, enumerates ${m.enumeratedItems} (omitted: ${m.omittedItems.join(', ')})`)
          .join(' || '),
        fixRecommendation: 'Generate /ai-instructions, Help Center lists, and llms.txt from a single typed JSON registry.',
        baselineCaught: false,
      });
    }
  }

  if (c.knownTyposDetected && c.knownTyposDetected.length > 0) {
    c4 -= 10;
    findings.push({
      id: 'c4-typos',
      cPillar: 'C4 Correctness',
      ruleId: 'COPY_TYPO_HYGIENE',
      severity: 'warning',
      title: `${c.knownTyposDetected.length} unedited copy typo(s) hurting entity parsing`,
      evidence: `Observed tokens: ${c.knownTyposDetected.join(', ')}`,
      fixRecommendation: 'Add automated spellcheck and brand-name casing lint (e.g., Alexa for Shopping, Instacart, Walmart Sparky, Boots AI).',
      baselineCaught: false,
    });
  }

  const answerReports = analyzeAllAnswers(preset);
  const hallucinatedAnswers = answerReports.filter((r) => r.status === 'hallucination_detected');
  if (hallucinatedAnswers.length > 0) {
    c4 -= Math.min(40, hallucinatedAnswers.length * 22);
    findings.push({
      id: 'c4-ai-hallucinations',
      cPillar: 'C4 Correctness',
      ruleId: 'LIVE_AGENT_HALLUCINATIONS',
      severity: 'critical',
      title: `${hallucinatedAnswers.length}/${answerReports.length} recorded AI answers contradict canonical SKU specs`,
      evidence: hallucinatedAnswers
        .map((r) => `${r.agentLabel}: ${r.spans.map((s) => `${s.kind} ("${s.matchedText}")`).join(', ')}`)
        .join(' | '),
      fixRecommendation: 'Open the Answer Integrity (C4) tab to inspect exact conflicting spans and dispatch source-mapped corrections.',
      baselineCaught: false,
    });
  }

  // --- C5: Customer Acquisition (Stock, buy-link integrity, average rank) ---
  let c5 = 100;
  if (!preset.inStock) {
    c5 -= 35;
    findings.push({
      id: 'c5-oos',
      cPillar: 'C5 Customer Acquisition',
      ruleId: 'SKU_OUT_OF_STOCK',
      severity: 'critical',
      title: 'SKU is currently out of stock (agentic fulfillment gate will suppress recommendation)',
      evidence: 'inStock=false',
      fixRecommendation: 'Restore inventory feed parity before spending on off-site citations.',
      baselineCaught: false,
    });
  }

  const buyLinkHijacks = answerReports.flatMap((r) => r.spans.filter((s) => s.kind === 'buy_link_hijack'));
  if (buyLinkHijacks.length > 0) {
    c5 -= 24;
    findings.push({
      id: 'c5-buylink',
      cPillar: 'C5 Customer Acquisition',
      ruleId: 'UNAUTHORIZED_BUY_LINK',
      severity: 'critical',
      title: `AI answers route shoppers to ${buyLinkHijacks.length} unauthorized buy-link domain(s)`,
      evidence: buyLinkHijacks.map((b) => b.matchedText).join(', '),
      fixRecommendation: 'Audit Merchant Center / affiliate feeds and publish canonical authorized retailer links in Offer JSON-LD.',
      baselineCaught: false,
    });
  }

  const ranked = preset.recordedAnswers.filter((a) => a.recommendedPosition !== null);
  if (ranked.length > 0) {
    const avgPos = ranked.reduce((sum, a) => sum + (a.recommendedPosition ?? 5), 0) / ranked.length;
    if (avgPos > 2.2) {
      c5 -= Math.min(24, Math.round((avgPos - 1) * 8));
    }
  }

  const pillars = {
    completeness: clamp(c1),
    context: clamp(c2),
    citations: clamp(c3),
    correctness: clamp(c4),
    customerAcquisition: clamp(c5),
  };

  const overallScore = clamp(
    pillars.completeness * 0.22 +
      pillars.context * 0.2 +
      pillars.citations * 0.2 +
      pillars.correctness * 0.23 +
      pillars.customerAcquisition * 0.15,
  );

  const agentReadiness = [
    {
      agent: 'Alexa for Shopping (Amazon)',
      protocol: 'COSMO / Rufus 11-Pt',
      score: clamp(pillars.completeness * 0.3 + pillars.context * 0.3 + pillars.correctness * 0.25 + pillars.customerAcquisition * 0.15),
      topBlocker:
        hallucinatedAnswers.some((a) => a.agent === 'alexa_for_shopping')
          ? 'Active claim hallucination or unauthorized buy link'
          : preset.pdpBullets.length < 3
            ? 'Thin COSMO use-case bullets'
            : 'Ready for affiliate/earned media lift',
    },
    {
      agent: 'Walmart Sparky',
      protocol: 'Retail PDP + UCP',
      score: clamp(pillars.completeness * 0.35 + pillars.correctness * 0.35 + pillars.context * 0.2 + pillars.customerAcquisition * 0.1),
      topBlocker: hallucinatedAnswers.some((a) => a.agent === 'walmart_sparky')
        ? 'Allergen/price hallucination in Sparky answer'
        : !isSaas && !/^\d{12,14}$/.test(preset.gtin14)
          ? 'Missing GTIN-14 parity'
          : 'Healthy PDP & UCP parity',
    },
    {
      agent: 'ChatGPT Shopping',
      protocol: 'ACP + Brand.com / llms.txt',
      score: clamp(pillars.citations * 0.35 + pillars.completeness * 0.25 + pillars.correctness * 0.25 + pillars.context * 0.15),
      topBlocker:
        c.llmsTxtHttpStatus !== 200 || !c.llmsTxtDnsResolves
          ? 'Broken llms.txt or JS-only crawler shell'
          : c.robotsBlockedBots.includes('OAI-SearchBot') || c.robotsBlockedBots.includes('GPTBot')
            ? 'OpenAI crawler blocked in robots.txt'
            : 'Strong brand.com crawlability',
    },
    {
      agent: 'Google Gemini / AI Mode',
      protocol: 'UCP + Shopping Graph',
      score: clamp(pillars.completeness * 0.3 + pillars.citations * 0.3 + pillars.correctness * 0.25 + pillars.customerAcquisition * 0.15),
      topBlocker:
        c.rawHtmlBytes < 80_000 || ssrRatio < 0.25
          ? 'Low SSR HTML text ratio for non-JS crawler'
          : !c.hasFaqJsonLd
            ? 'Missing FAQPage structured data'
            : 'Clean Shopping Graph signals',
    },
  ];

  // Naive baseline only checks HTTP 200 on the page URL
  const criticalOrWarn = findings.filter((f) => f.severity !== 'pass');
  const baselineHealthyFalsePositive = c.httpStatus === 200 && criticalOrWarn.length > 0;
  const baselineMissedCount = criticalOrWarn.filter((f) => !f.baselineCaught).length;

  const ampManifestJson = JSON.stringify(
    {
      protocol: 'AMP/1.0-draft',
      sku_id: preset.skuId,
      brand: preset.brand,
      name: preset.name,
      gtin14: preset.gtin14,
      price: { amount: preset.price, currency: preset.currency, availability: preset.inStock ? 'InStock' : 'OutOfStock' },
      authorized_retailers: preset.authorizedRetailers,
      canonical_specs: preset.specs.map((s) => ({
        key: s.key,
        value: s.numericValue ?? s.textValue,
        unit: s.unit ?? null,
        polarity: s.polarity ?? 'positive',
      })),
      approved_claims: preset.approvedClaims,
      prohibited_claims: preset.prohibitedClaims,
      agentic_shelf_score: overallScore,
    },
    null,
    2,
  );

  return {
    overallScore,
    pillars,
    agentReadiness,
    findings,
    baselineHealthyFalsePositive,
    baselineMissedCount,
    ampManifestJson,
  };
}
