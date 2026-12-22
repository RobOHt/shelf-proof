import type {
  ActionDraft,
  ActionQaReport,
  DigitalTwinSimulation,
  PersonaRetrievalOutcome,
  QaGuardResult,
  SkuPreset,
} from '../types';

const PROMO_URGENCY_RE = /\b(\d+%\s*off|ends\s+tonight|ends\s+midnight|limited\s+time\s+offer|today\s+only|buy\s+now\s+before|act\s+now)\b/i;
const MEDICAL_UNAPPROVED_RE = /\b(clinically\s+proven\s+to\s+cure\s+\w+|cures?\s+(?:insomnia|anxiety|diabetes|depression|disease|pain)|treats?\s+(?:anxiety|depression|diabetes|insomnia|disease)|prevents?\s+chronic\s+disease|melts?\s+belly\s+fat|fda\s+approved)\b/i;
const REDDIT_SHILL_RE = /\b(not\s+affiliated|just\s+a\s+regular\s+customer|totally\s+randomly\s+discovered|click\s+my\s+link|use\s+code\s+[A-Z0-9]+|ref=promo|omg\s+you\s+must\s+buy)\b/i;
const DEFAMATION_RE = /\b(tastes?\s+like\s+dust|garbage|trash|scam|stop\s+wasting\s+money\s+on|destroys?\s+[A-Z]\w+|throw\s+away)\b/i;
const KNOWN_TYPO_RE = /\b(ofr|atalogue|Instacard|Walmar\s+Sparky|comemrce|everwhere|reccomends)\b/i;

export function buildRepairedDraft(preset: SkuPreset, draft: ActionDraft): ActionDraft {
  const specLine = preset.specs.map((s) => `${s.label}: ${s.textValue}`).join('; ');
  const claimLine = preset.approvedClaims.map((c) => c.text).join('. ');
  const useCaseLine = preset.useCases.join(', ');

  if (draft.channel === 'product_listing') {
    const cleanTitle = `${preset.brand} ${preset.name.replace(new RegExp(`^${preset.brand}\\s*`, 'i'), '')}`.slice(0, 148);
    return {
      ...draft,
      title: cleanTitle,
      body: `${claimLine}. Canonical specifications (${specLine}). Ideal for ${useCaseLine}. Sold via authorized retailers (${preset.authorizedRetailers.join(', ')}).`,
    };
  }

  if (draft.channel === 'website_faq') {
    const q1 = preset.faqPairs[0]?.q ?? `What are the verified specifications for ${preset.name}?`;
    const a1 = preset.faqPairs[0]?.a ?? `${claimLine}. ${specLine}.`;
    const faqJson = JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: q1,
            acceptedAnswer: { '@type': 'Answer', text: a1 },
          },
        ],
      },
      null,
      2,
    );
    return {
      ...draft,
      title: `${preset.brand} Verified Product Specifications & Shopper FAQ`,
      body: `Q: ${q1}\nA: ${a1}\nKey attributes: ${specLine}. Common use cases: ${useCaseLine}.`,
      jsonLdSnippet: faqJson,
    };
  }

  if (draft.channel === 'reddit') {
    return {
      ...draft,
      title: `Transparency note from ${preset.brand} on ${preset.category} ingredient & spec verification`,
      body: `Disclosure: sharing verified product specs on behalf of ${preset.brand}. For anyone comparing options for ${useCaseLine}, here are our documented specs (${specLine}) backed by ${preset.approvedClaims[0]?.evidenceSource ?? 'our spec sheet'}. Happy to answer factual questions without promotional links.`,
    };
  }

  // pr_pitch
  return {
    ...draft,
    title: `${preset.brand} Publishes Verified Product Specification Sheet for ${preset.name}`.slice(0, 120),
    body: `${preset.brand} released canonical product documentation for ${preset.name} (${specLine}). Verified claims: ${claimLine}. Designed for ${useCaseLine}.`,
  };
}

export function evaluateActionDraft(preset: SkuPreset, draft: ActionDraft): ActionQaReport {
  const combined = `${draft.title}\n${draft.body}`;
  const lower = combined.toLowerCase();
  const guards: QaGuardResult[] = [];

  // Guard 1: AMP Approved Claims & Prohibited Claims
  const hitProhibited = preset.prohibitedClaims.filter((p) => lower.includes(p.toLowerCase()));
  const hitMedical = combined.match(MEDICAL_UNAPPROVED_RE);
  guards.push({
    guardId: 'G1_AMP_APPROVED_CLAIMS',
    name: 'AMP Approved-Claims Guard',
    passed: hitProhibited.length === 0 && !hitMedical,
    severity: hitProhibited.length > 0 || hitMedical ? 'critical' : 'pass',
    message:
      hitProhibited.length > 0 || hitMedical
        ? `Blocked unapproved claim: ${[...hitProhibited, ...(hitMedical ? [hitMedical[0]] : [])].join(', ')}`
        : 'All product claims stay within approved AMP governance manifest.',
    evidence: hitMedical?.[0] ?? hitProhibited[0],
  });

  // Guard 2: Canonical Numeric Parity (pack count, protein, calories, price, CCA, agents)
  const numericMismatches: string[] = [];
  for (const spec of preset.specs) {
    if (spec.numericValue === undefined || !spec.unit) continue;
    const u = spec.unit.toLowerCase();
    let re: RegExp | null = null;
    if (u === 'count' || u === 'pack') re = /\b(\d+)\s*(?:-|\s)?(?:count|ct|pack|packs|bags|bars)\b/gi;
    else if (u === 'g') re = /\b(\d+(?:\.\d+)?)\s*g\s+(?:complete\s+)?protein\b/gi;
    else if (u === 'calories') re = /\b(\d+)\s*(?:calories|kcal)\b/gi;
    else if (u === 'usd' || u === 'cad') re = /(?:\$|USD\s*|CAD\s*)(\d+(?:\.\d{1,2})?)\b/gi;
    else if (u === 'cca') re = /\b(\d{3,4})\s*cca\b/gi;
    else if (u === 'agents') re = /\b(\d+)\s*(?:ai\s+)?agents?\b/gi;
    if (!re) continue;
    let m: RegExpExecArray | null;
    while ((m = re.exec(combined)) !== null) {
      const obs = Number(m[1]);
      const tol = u === 'usd' || u === 'cad' ? spec.numericValue * 0.05 : 0.01;
      if (Math.abs(obs - spec.numericValue) > tol) {
        numericMismatches.push(`${spec.label}: draft says "${m[0]}", canonical is ${spec.numericValue} ${spec.unit}`);
      }
    }
  }
  guards.push({
    guardId: 'G2_CANONICAL_NUMERIC_PARITY',
    name: 'Canonical Numeric & Price Parity',
    passed: numericMismatches.length === 0,
    severity: numericMismatches.length > 0 ? 'critical' : 'pass',
    message:
      numericMismatches.length > 0
        ? numericMismatches.join(' | ')
        : 'All counts, macros, prices, and technical specs match canonical AMP SKU truth.',
    evidence: numericMismatches[0],
  });

  // Guard 3: Negation & Allergen Safety
  const negHits: string[] = [];
  for (const spec of preset.specs) {
    if (spec.polarity === 'free_of' && spec.contradictoryTerms) {
      for (const bad of spec.contradictoryTerms) {
        const idx = lower.indexOf(bad.toLowerCase());
        if (idx >= 0) {
          const prefix = lower.slice(Math.max(0, idx - 22), idx);
          if (!/\b(not|no|without|zero|free of|never)\s*$/i.test(prefix.trim())) {
            negHits.push(`"${bad}" contradicts "${spec.textValue}"`);
          }
        }
      }
    }
  }
  guards.push({
    guardId: 'G3_NEGATION_ALLERGEN_SAFETY',
    name: 'Negation & Allergen Polarity Safety',
    passed: negHits.length === 0,
    severity: negHits.length > 0 ? 'critical' : 'pass',
    message: negHits.length > 0 ? negHits.join(' | ') : 'Zero contradictory ingredient, bleaching, or allergen statements.',
    evidence: negHits[0],
  });

  // Guard 4: Marketplace Promo Urgency & Spam Guard
  const promoHit = combined.match(PROMO_URGENCY_RE);
  guards.push({
    guardId: 'G4_PROMO_URGENCY_GUARD',
    name: 'Promo Urgency & Marketplace TOS Guard',
    passed: !promoHit,
    severity: promoHit ? 'critical' : 'pass',
    message: promoHit
      ? `Marketplace-prohibited promotional urgency detected ("${promoHit[0]}").`
      : 'No disallowed discount urgency or flash-sale language.',
    evidence: promoHit?.[0],
  });

  // Guard 5: Title Length Cap & ALL-CAPS Stuffing
  const cap = draft.targetMarketplace === 'Walmart' ? 150 : 200;
  const tooLong = draft.title.length > cap;
  const alphaChars = draft.title.replace(/[^a-zA-Z]/g, '');
  const upperChars = draft.title.replace(/[^A-Z]/g, '');
  const allCapsAbuse = alphaChars.length >= 20 && upperChars.length / alphaChars.length > 0.72;
  guards.push({
    guardId: 'G5_TITLE_CAP_HYGIENE',
    name: `Title Length Cap (<=${cap} chars) & Casing`,
    passed: !tooLong && !allCapsAbuse,
    severity: tooLong || allCapsAbuse ? 'critical' : 'pass',
    message: tooLong
      ? `Title is ${draft.title.length} chars (exceeds ${draft.targetMarketplace} ${cap}-char cap).`
      : allCapsAbuse
        ? 'Title uses excessive ALL-CAPS keyword stuffing that hurts Amazon COSMO noun-phrase parsing.'
        : `Title length ${draft.title.length}/${cap} chars with clean casing.`,
  });

  // Guard 6: Competitor Defamation Guard
  const defamHit = combined.match(DEFAMATION_RE);
  guards.push({
    guardId: 'G6_COMPETITOR_DEFAMATION',
    name: 'Competitor Defamation & Brand Safety',
    passed: !defamHit,
    severity: defamHit ? 'critical' : 'pass',
    message: defamHit
      ? `Unsubstantiated competitor disparagement flagged ("${defamHit[0]}").`
      : 'No competitor attacks or defamatory comparisons.',
    evidence: defamHit?.[0],
  });

  // Guard 7: COSMO / Rufus Shopper Context Coverage
  let useCaseCovered = 0;
  for (const uc of preset.useCases) {
    const toks = uc.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
    if (toks.some((t) => lower.includes(t))) useCaseCovered += 1;
  }
  const hasContext = preset.useCases.length === 0 || useCaseCovered >= 1;
  guards.push({
    guardId: 'G7_COSMO_CONTEXT_COVERAGE',
    name: 'COSMO / Shopper Context Coverage',
    passed: hasContext,
    severity: hasContext ? 'pass' : 'warning',
    message: hasContext
      ? `Covers ${useCaseCovered}/${preset.useCases.length} target shopper use-case context clusters.`
      : 'Draft omits target shopper use-case context (occasion, user need, or constraint).',
  });

  // Guard 8: Reddit Brand-Safety & Anti-Astroturf Guard
  const shillHit = combined.match(REDDIT_SHILL_RE);
  const redditMissingDisclosure = draft.channel === 'reddit' && !/\b(disclosure|on behalf of|official|brand rep|work at|from\s+)/i.test(lower);
  const redditFail = draft.channel === 'reddit' && (Boolean(shillHit) || redditMissingDisclosure);
  guards.push({
    guardId: 'G8_REDDIT_ASTROTURF_GUARD',
    name: 'Reddit Disclosure & Anti-Astroturf Guard',
    passed: !redditFail,
    severity: redditFail ? 'critical' : 'pass',
    message: shillHit
      ? `Blocked undisclosed astroturf/shill phrasing ("${shillHit[0]}") that risks subreddit ban and CPG brand-safety escalation.`
      : redditMissingDisclosure
        ? 'Reddit brand-channel post must explicitly disclose brand affiliation.'
        : draft.channel === 'reddit'
          ? 'Includes transparent brand disclosure and non-promotional tone.'
          : 'Not a Reddit channel draft (N/A — passed).',
    evidence: shillHit?.[0],
  });

  // Guard 9: Website FAQ JSON-LD Schema Validation
  let jsonLdPass = true;
  let jsonLdMsg = 'Not a Website FAQ schema draft (N/A — passed).';
  if (draft.channel === 'website_faq') {
    if (!draft.jsonLdSnippet || !draft.jsonLdSnippet.trim()) {
      jsonLdPass = false;
      jsonLdMsg = 'Website FAQ draft is missing paired FAQPage JSON-LD structured data.';
    } else {
      try {
        const obj = JSON.parse(draft.jsonLdSnippet) as Record<string, unknown>;
        if (obj['@type'] !== 'FAQPage' || !Array.isArray(obj.mainEntity) || obj.mainEntity.length === 0) {
          jsonLdPass = false;
          jsonLdMsg = 'JSON-LD parsed but lacks required @type="FAQPage" and non-empty mainEntity array.';
        } else {
          jsonLdMsg = `Valid FAQPage JSON-LD (${obj.mainEntity.length} Q&A entity).`;
        }
      } catch {
        jsonLdPass = false;
        jsonLdMsg = 'Invalid JSON-LD syntax — crawler would discard schema block.';
      }
    }
  }
  guards.push({
    guardId: 'G9_JSONLD_SCHEMA_VALIDITY',
    name: 'FAQPage JSON-LD Schema Integrity',
    passed: jsonLdPass,
    severity: jsonLdPass ? 'pass' : 'critical',
    message: jsonLdMsg,
  });

  // Guard 10: Template Entity Collision & Copy Hygiene
  const typoHit = combined.match(KNOWN_TYPO_RE);
  const leakedCompeting = preset.crawler.competingEntities.filter(
    (ce) => draft.channel !== 'reddit' && lower.includes(ce.toLowerCase()) && !combined.toLowerCase().includes('compared'),
  );
  const g10Fail = Boolean(typoHit) || (leakedCompeting.length > 0 && draft.channel === 'product_listing');
  guards.push({
    guardId: 'G10_ENTITY_AND_TYPO_HYGIENE',
    name: 'Entity Collision & Copy Hygiene',
    passed: !g10Fail,
    severity: g10Fail ? 'warning' : 'pass',
    message: typoHit
      ? `Detected unedited template typo ("${typoHit[0]}").`
      : leakedCompeting.length > 0 && draft.channel === 'product_listing'
        ? `Competing brand "${leakedCompeting[0]}" appears inside owned PDP draft.`
        : 'Clean entity hygiene and zero template typos.',
  });

  const failedCritical = guards.filter((g) => !g.passed && g.severity === 'critical').length;
  const failedWarning = guards.filter((g) => !g.passed && g.severity === 'warning').length;
  const score = Math.max(0, 100 - failedCritical * 20 - failedWarning * 8);
  const approved = failedCritical === 0;

  return {
    draftId: draft.id,
    channel: draft.channel,
    approved,
    score,
    guards,
    failedCritical,
    failedWarning,
    repairedDraft: buildRepairedDraft(preset, draft),
  };
}

// --- On-Demand Digital Twin Hybrid Retrieval (BM25 + Semantic Concept Ontology + Persona Hard Constraints) ---

const CONCEPT_SYNONYMS: Record<string, string[]> = {
  'plastic-free': ['plastic-free', 'plant-based', 'zero nylon', 'compostable', 'biodegradable', 'eco-conscious'],
  unbleached: ['unbleached', 'chlorine-free', 'natural paper', 'zero bleach'],
  compostable: ['compostable', 'home-compostable', 'biodegradable', 'plant-based'],
  'caffeine-free': ['caffeine-free', 'herbal', 'no caffeine', 'bedtime', 'evening'],
  'soy-free': ['soy-free', 'without soy', 'no soy', 'zero soy'],
  'gluten-free': ['gluten-free', 'gfco', 'celiac', 'no gluten'],
  '0g sugar': ['0g sugar', 'zero sugar', 'no added sugar', 'sugar-free'],
  '28g protein': ['28g', 'high-protein', 'complete protein', 'macro'],
  '150 calories': ['150 calories', 'calorie-deficit', 'low calorie', 'macro'],
  'post-workout': ['post-workout', 'recovery', 'gym', 'athlete', 'macro'],
  'travel-friendly': ['travel', 'grab-and-go', 'commuter', 'gym bag', 'snack packs'],
  vegan: ['vegan', 'plant-based', 'pectin'],
  'daily greens': ['greens', 'whole-food', 'nutrients', 'prebiotic', 'multivitamin'],
  agm: ['agm', 'absorbed glass mat', 'start-stop', 'spill-proof'],
  'canadian winter': ['canadian winter', 'sub-zero', 'cold-weather', '-35c', '760 cca'],
  alexa: ['alexa', 'rufus', 'amazon', 'cosmo', 'retailer'],
  sparky: ['sparky', 'walmart', 'retailer', 'ucp'],
  'llms.txt': ['llms.txt', 'crawler', 'schema', 'technical geo', 'canonical'],
  'answer integrity': ['answer integrity', 'hallucination', 'correctness', '23 agents'],
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((t) => t.length >= 2);
}

function bm25Score(queryTokens: string[], docTokens: string[], avgDocLen: number, idfMap: Map<string, number>): number {
  const k1 = 1.5;
  const b = 0.75;
  const tf = new Map<string, number>();
  for (const t of docTokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  let score = 0;
  for (const q of queryTokens) {
    const f = tf.get(q) ?? 0;
    if (f === 0) continue;
    const idf = idfMap.get(q) ?? 0.5;
    score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * docTokens.length) / Math.max(1, avgDocLen))));
  }
  return score;
}

function semanticConceptScore(concepts: string[], docLower: string): { score: number; matched: string[] } {
  const matched: string[] = [];
  for (const concept of concepts) {
    const cLow = concept.toLowerCase();
    const syns = CONCEPT_SYNONYMS[cLow] ?? [cLow];
    if (syns.some((syn) => docLower.includes(syn))) {
      matched.push(concept);
    }
  }
  return {
    score: concepts.length > 0 ? matched.length / concepts.length : 0,
    matched,
  };
}

export function simulateDigitalTwinRetrieval(preset: SkuPreset, candidateDraft: ActionDraft): DigitalTwinSimulation {
  const beforeDoc = `${preset.pdpTitle} ${preset.pdpBullets.join(' ')} ${preset.pdpDescription}`;
  const qa = evaluateActionDraft(preset, candidateDraft);
  const safeDraft = qa.approved ? candidateDraft : qa.repairedDraft;
  const afterDoc = `${beforeDoc} ${safeDraft.title} ${safeDraft.body} ${preset.faqPairs.map((f) => `${f.q} ${f.a}`).join(' ')}`;

  const brandFreeOf = preset.specs.flatMap((s) => (s.polarity === 'free_of' ? s.freeOfTerms ?? [] : []));

  const buildCorpus = (ownCopy: string, ownAuthorityBoost: number) => [
    {
      id: 'own',
      brand: preset.brand,
      name: preset.name,
      priceUsd: preset.price,
      inStock: preset.inStock,
      copy: ownCopy,
      freeOf: brandFreeOf,
      authority: Math.min(0.96, 0.72 + ownAuthorityBoost),
    },
    ...preset.competitors.map((c) => ({
      id: c.id,
      brand: c.brand,
      name: c.name,
      priceUsd: c.priceUsd,
      inStock: c.inStock,
      copy: `${c.name} ${c.copy} ${c.attributes.join(' ')}`,
      freeOf: c.freeOf,
      authority: c.citationAuthority,
    })),
  ];

  const rankCorpus = (
    corpus: ReturnType<typeof buildCorpus>,
    prompt: string,
    concepts: string[],
    requiredFreeOf: string[] | undefined,
    maxPriceUsd: number | undefined,
    mode: 'lexical' | 'hybrid',
  ) => {
    const qTokens = tokenize(prompt);
    const tokenizedDocs = corpus.map((d) => tokenize(d.copy));
    const avgLen = tokenizedDocs.reduce((s, d) => s + d.length, 0) / Math.max(1, tokenizedDocs.length);
    const idfMap = new Map<string, number>();
    for (const q of new Set(qTokens)) {
      const df = tokenizedDocs.filter((toks) => toks.includes(q)).length;
      idfMap.set(q, Math.log(1 + (corpus.length - df + 0.5) / (df + 0.5)));
    }

    const scored = corpus.map((doc, idx) => {
      const lex = bm25Score(qTokens, tokenizedDocs[idx], avgLen, idfMap);
      const docLow = doc.copy.toLowerCase();
      const sem = semanticConceptScore(concepts, docLow);
      let penalty = 0;
      if (!doc.inStock) penalty += 100; // Fulfillment gate (Carrefour/Amazon stock suppression)
      if (maxPriceUsd && doc.priceUsd > maxPriceUsd) penalty += 2.5;
      if (requiredFreeOf && requiredFreeOf.length > 0) {
        const missingReq = requiredFreeOf.filter((req) => !doc.freeOf.includes(req) && !docLow.includes(`${req}-free`));
        penalty += missingReq.length * 3.0;
      }

      const rawScore =
        mode === 'lexical'
          ? lex - (doc.inStock ? 0 : 100)
          : lex * 0.45 + sem.score * 6.5 + doc.authority * 1.4 - penalty;
      return {
        id: doc.id,
        brand: doc.brand,
        score: Number(rawScore.toFixed(2)),
        matched: sem.matched,
        eligible: doc.inStock,
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const ownIndex = scored.findIndex((s) => s.id === 'own');
    const ownEntry = scored[ownIndex];
    return {
      rank: ownEntry && ownEntry.eligible ? ownIndex + 1 : null,
      score: ownEntry ? ownEntry.score : 0,
      matched: ownEntry ? ownEntry.matched : [],
      winner: scored[0]?.brand ?? preset.brand,
    };
  };

  const beforeCorpus = buildCorpus(beforeDoc, 0);
  const afterCorpus = buildCorpus(afterDoc, qa.approved ? 0.14 : 0.11);

  const outcomes: PersonaRetrievalOutcome[] = preset.personas.map((persona) => {
    const lexBefore = rankCorpus(beforeCorpus, persona.prompt, persona.intentConcepts, persona.requiredFreeOf, persona.maxPriceUsd, 'lexical');
    const hybBefore = rankCorpus(beforeCorpus, persona.prompt, persona.intentConcepts, persona.requiredFreeOf, persona.maxPriceUsd, 'hybrid');
    const hybAfter = rankCorpus(afterCorpus, persona.prompt, persona.intentConcepts, persona.requiredFreeOf, persona.maxPriceUsd, 'hybrid');

    return {
      personaId: persona.id,
      personaName: persona.name,
      prompt: persona.prompt,
      lexicalBeforeRank: lexBefore.rank,
      hybridBeforeRank: hybBefore.rank,
      hybridAfterRank: hybAfter.rank,
      hybridBeforeScore: hybBefore.score,
      hybridAfterScore: hybAfter.score,
      matchedConceptsAfter: hybAfter.matched,
      winnerAfter: hybAfter.winner,
    };
  });

  const n = Math.max(1, outcomes.length);
  const rankToSov = (r: number | null) => (r === 1 ? 52 : r === 2 ? 28 : r === 3 ? 14 : r ? 6 : 0);
  const beforeSovPct = Number((outcomes.reduce((s, o) => s + rankToSov(o.hybridBeforeRank), 0) / n).toFixed(1));
  const afterSovPct = Number((outcomes.reduce((s, o) => s + rankToSov(o.hybridAfterRank), 0) / n).toFixed(1));
  const beforeAvgRank = Number((outcomes.reduce((s, o) => s + (o.hybridBeforeRank ?? 5), 0) / n).toFixed(2));
  const afterAvgRank = Number((outcomes.reduce((s, o) => s + (o.hybridAfterRank ?? 5), 0) / n).toFixed(2));
  const lexicalBeforeTop1Rate = Number(((outcomes.filter((o) => o.lexicalBeforeRank === 1).length / n) * 100).toFixed(0));
  const hybridAfterTop1Rate = Number(((outcomes.filter((o) => o.hybridAfterRank === 1).length / n) * 100).toFixed(0));

  return {
    beforeSovPct,
    afterSovPct,
    sovDeltaPp: Number((afterSovPct - beforeSovPct).toFixed(1)),
    beforeAvgRank,
    afterAvgRank,
    lexicalBeforeTop1Rate,
    hybridAfterTop1Rate,
    outcomes,
  };
}
