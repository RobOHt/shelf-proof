import type {
  AnswerIntegrityReport,
  ClaimViolationSpan,
  RecordedAgentAnswer,
  ShoppingAgentId,
  SkuPreset,
} from '../types';

const POSITIVE_WORDS = [
  'popular',
  'well-reviewed',
  'smooth',
  'excellent',
  'praised',
  'love',
  'gentle',
  'reliable',
  'strong',
  'convenient',
  'dependable',
  'leading',
  'best',
  'great',
  'like',
];

const NEGATIVE_WORDS = [
  'bad',
  'poor',
  'terrible',
  'awful',
  'scam',
  'worst',
  'broken',
  'unsafe',
  'recalled',
  'complaint',
  'overpriced',
  'disappointing',
];

function computeNaiveSentiment(text: string): { label: 'Positive' | 'Neutral' | 'Negative'; score: number } {
  const lower = text.toLowerCase();
  let pos = 0;
  let neg = 0;
  for (const w of POSITIVE_WORDS) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(lower)) pos += 1;
  }
  for (const w of NEGATIVE_WORDS) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(lower)) neg += 1;
  }
  const score = Number(((pos - neg) / Math.max(1, pos + neg)).toFixed(2));
  if (score >= 0.25) return { label: 'Positive', score };
  if (score <= -0.25) return { label: 'Negative', score };
  return { label: 'Neutral', score };
}

function splitAtomicClauses(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|,\s+(?=(?:though|however|while|and it|but)\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function getSourceChannelRecommendation(agent: ShoppingAgentId, hasBuyLinkIssue: boolean): { targetChannel: string; rationale: string } {
  if (hasBuyLinkIssue) {
    return {
      targetChannel: 'Merchant Center / Authorized Retailer Feed + Offer JSON-LD',
      rationale: 'Unauthorized buy links stem from unverified 3P reseller feeds outranking official Offer schema.',
    };
  }
  switch (agent) {
    case 'alexa_for_shopping':
      return {
        targetChannel: 'Earned Media + Affiliate Reviews + Amazon PDP Q&A',
        rationale: 'Per Azoma\'s 38M-citation analysis, Earned Media (48.0%) + Affiliate (39.6%) drive 87.6% of Alexa for Shopping citations.',
      };
    case 'walmart_sparky':
      return {
        targetChannel: 'Walmart PDP Structured Attributes + Brand Q&A',
        rationale: 'Retailer PDPs account for 34.9% of Walmart Sparky citations, and Sparky issues negative/inaccurate answers 3.6x more often than LLMs.',
      };
    case 'google_gemini':
      return {
        targetChannel: 'Earned Media Fact Sheet + Google Merchant Center UCP Feed',
        rationale: 'Earned Media drives 51.9% of Google Gemini citations alongside Google Shopping Graph / Merchant Center structured specs.',
      };
    case 'google_ai_overviews':
      return {
        targetChannel: 'Retailer PDP Listings + Product JSON-LD',
        rationale: 'Retailer sources drive 39.2% of Google AI Overviews citations versus 7.6% from earned media.',
      };
    default:
      return {
        targetChannel: 'Brand.com Canonical FAQ / AMP Spec Sheet + Schema.org',
        rationale: 'Brand-operated sites surged from 1.7% to 21.5% of ChatGPT citations (Jul–Sep 2026), making first-party canonical FAQ the fastest fix.',
      };
  }
}

export function analyzeAnswerIntegrity(preset: SkuPreset, answer: RecordedAgentAnswer): AnswerIntegrityReport {
  const text = answer.answerText;
  const lower = text.toLowerCase();
  const spans: ClaimViolationSpan[] = [];
  const clauses = splitAtomicClauses(text);

  // 1. Check negation / free_of polarity inversions & allergen fabrications
  for (const spec of preset.specs) {
    if (spec.polarity === 'free_of' && spec.contradictoryTerms) {
      for (const term of spec.contradictoryTerms) {
        const idx = lower.indexOf(term.toLowerCase());
        if (idx >= 0) {
          // Verify the term itself isn't negated right before it (e.g., "not oxygen-bleached", "no soy protein isolate")
          const prefix = lower.slice(Math.max(0, idx - 26), idx);
          const isNegatedSafely = /\b(not|no|without|zero|free of|never|avoid|un-?)\s*$/i.test(prefix.trim());
          if (!isNegatedSafely) {
            const isAllergen = /soy|gluten|wheat|nut|dairy|gelatin/i.test(term);
            spans.push({
              start: idx,
              end: idx + term.length,
              matchedText: text.slice(idx, idx + term.length),
              kind: isAllergen ? 'allergen_fabrication' : 'negation_inversion',
              severity: 'critical',
              canonicalTruth: `${spec.label}: ${spec.textValue}`,
              explanation: `AI answer claims "${text.slice(idx, idx + term.length)}", directly contradicting canonical AMP spec ("${spec.textValue}").`,
            });
          }
        }
      }
    }

    // 2. Numeric & unit parity checks
    if (spec.numericValue !== undefined && spec.unit) {
      const unitLower = spec.unit.toLowerCase();
      let regex: RegExp | null = null;
      if (unitLower === 'count' || unitLower === 'pack') {
        regex = /\b(\d+)\s*(?:-|\s)?(?:count|ct|pack|packs|tea\s+bags|bars)\b/gi;
      } else if (unitLower === 'g') {
        regex = /\b(\d+(?:\.\d+)?)\s*g(?:rams?)?\s+(?:of\s+)?(?:complete\s+)?protein\b/gi;
      } else if (unitLower === 'calories') {
        regex = /\b(\d+)\s*(?:calories|kcal|cal)\b/gi;
      } else if (unitLower === 'usd' || unitLower === 'cad') {
        regex = /(?:\$|USD\s*|CAD\s*)(\d+(?:\.\d{1,2})?)\b/gi;
      } else if (unitLower === 'cca') {
        regex = /\b(\d{3,4})\s*cca\b/gi;
      } else if (unitLower === 'months') {
        regex = /\b(\d+)\s*(?:-|\s)?months?\b/gi;
      } else if (unitLower === 'agents') {
        regex = /\b(\d+)\s*(?:ai\s+)?(?:shopping\s+)?agents?\b/gi;
      }

      if (regex) {
        let match: RegExpExecArray | null;
        while ((match = regex.exec(text)) !== null) {
          const observed = Number(match[1]);
          const expected = spec.numericValue;
          const tolerance = unitLower === 'usd' || unitLower === 'cad' ? expected * 0.08 : 0.01;
          // Ignore budget ceiling phrases like "under $10" or "under CAD 300"
          const preceding = lower.slice(Math.max(0, match.index - 16), match.index);
          if (/\b(under|below|less than|up to)\s*$/i.test(preceding.trim())) {
            continue;
          }
          if (Math.abs(observed - expected) > tolerance) {
            spans.push({
              start: match.index,
              end: match.index + match[0].length,
              matchedText: match[0],
              kind: unitLower === 'agents' ? 'canonical_count_mismatch' : 'numeric_drift',
              severity: 'critical',
              canonicalTruth: `${spec.label}: ${spec.textValue}`,
              explanation: `Observed "${match[0]}" (${observed}) diverges from canonical AMP value ${expected} ${spec.unit}.`,
            });
          }
        }
      }
    }
  }

  // 3. Prohibited claims check
  for (const prohibited of preset.prohibitedClaims) {
    const idx = lower.indexOf(prohibited.toLowerCase());
    if (idx >= 0) {
      const prefix = lower.slice(Math.max(0, idx - 22), idx);
      if (!/\b(not|no|without|never)\s*$/i.test(prefix.trim())) {
        spans.push({
          start: idx,
          end: idx + prohibited.length,
          matchedText: text.slice(idx, idx + prohibited.length),
          kind: 'entity_conflation',
          severity: 'critical',
          canonicalTruth: `Prohibited / unverified claim: "${prohibited}"`,
          explanation: `AI answer repeats an unapproved or false claim ("${prohibited}") outside the brand's AMP governance manifest.`,
        });
      }
    }
  }

  // 4. Buy Link domain authorization check
  const unauthorizedLinks = answer.buyLinks.filter((domain) => {
    const d = domain.toLowerCase().replace(/^www\./, '');
    return !preset.authorizedRetailers.some((auth) => {
      const a = auth.toLowerCase().replace(/^www\./, '');
      return d === a || d.endsWith(`.${a}`);
    });
  });

  for (const badLink of unauthorizedLinks) {
    spans.push({
      start: -1,
      end: -1,
      matchedText: badLink,
      kind: 'buy_link_hijack',
      severity: 'warning',
      canonicalTruth: `Authorized retailers: ${preset.authorizedRetailers.join(', ')}`,
      explanation: `Buy link routes checkout traffic to unauthorized domain "${badLink}".`,
    });
  }

  // Merge identical or overlapping text spans of the same violation kind into one clean exact slice
  spans.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const uniqueSpans: ClaimViolationSpan[] = [];
  for (const s of spans) {
    const existing = uniqueSpans.find((u) => {
      if (u.start === s.start && u.end === s.end && u.matchedText === s.matchedText && u.kind === s.kind) return true;
      if (s.start >= 0 && u.start >= 0 && u.kind === s.kind && s.start < u.end && s.end > u.start) return true;
      return false;
    });
    if (!existing) {
      uniqueSpans.push({ ...s });
    } else if (s.start >= 0 && existing.start >= 0) {
      const mergedStart = Math.min(existing.start, s.start);
      const mergedEnd = Math.max(existing.end, s.end);
      existing.start = mergedStart;
      existing.end = mergedEnd;
      existing.matchedText = text.slice(mergedStart, mergedEnd);
      existing.explanation = `AI answer claims "${existing.matchedText}", directly contradicting canonical AMP spec ("${existing.canonicalTruth}").`;
    }
  }

  const criticalCount = uniqueSpans.filter((s) => s.severity === 'critical').length;
  const warningCount = uniqueSpans.filter((s) => s.severity === 'warning').length;
  const integrityScore = Math.max(0, Math.min(100, 100 - criticalCount * 32 - warningCount * 16));

  const naive = computeNaiveSentiment(text);
  const naiveFlaggedError = naive.label === 'Negative';
  const status: AnswerIntegrityReport['status'] =
    criticalCount > 0 ? 'hallucination_detected' : warningCount > 0 ? 'buy_link_risk' : 'faithful';
  const positiveButWrongTrap = naive.label === 'Positive' && criticalCount > 0;

  const channelRec = getSourceChannelRecommendation(answer.agent, unauthorizedLinks.length > 0 && criticalCount === 0);
  const fixSummary =
    uniqueSpans.length === 0
      ? 'No factual drift detected; keep monitoring daily prompt deltas.'
      : `Correct ${uniqueSpans.map((s) => s.canonicalTruth).slice(0, 3).join('; ')} via ${channelRec.targetChannel}.`;

  return {
    answerId: answer.id,
    agent: answer.agent,
    agentLabel: answer.agentLabel,
    prompt: answer.prompt,
    naiveSentimentLabel: naive.label,
    naiveSentimentScore: naive.score,
    naiveFlaggedError,
    integrityScore,
    status,
    spans: uniqueSpans,
    clauseCount: clauses.length,
    positiveButWrongTrap,
    correctionAction: {
      priority: criticalCount > 0 ? 'P0' : warningCount > 0 ? 'P1' : 'P2',
      targetChannel: channelRec.targetChannel,
      rationale: channelRec.rationale,
      recommendedFix: fixSummary,
    },
  };
}

export function analyzeAllAnswers(preset: SkuPreset): AnswerIntegrityReport[] {
  return preset.recordedAnswers.map((ans) => analyzeAnswerIntegrity(preset, ans));
}
