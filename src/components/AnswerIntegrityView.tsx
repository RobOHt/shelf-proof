import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Link2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { analyzeAllAnswers, analyzeAnswerIntegrity } from '../engine/answerIntegrity';
import type {
  AnswerIntegrityReport,
  ClaimViolationSpan,
  RecordedAgentAnswer,
  ShoppingAgentId,
  SkuPreset,
} from '../types';

interface AnswerIntegrityViewProps {
  preset: SkuPreset;
}

const AGENT_OPTIONS: Array<{ id: ShoppingAgentId; label: string }> = [
  { id: 'alexa_for_shopping', label: 'Alexa for Shopping (Amazon)' },
  { id: 'walmart_sparky', label: 'Walmart Sparky' },
  { id: 'chatgpt_shopping', label: 'ChatGPT Shopping' },
  { id: 'google_gemini', label: 'Google Gemini / AI Mode' },
  { id: 'google_ai_overviews', label: 'Google AI Overviews' },
];

const KIND_LABELS: Record<ClaimViolationSpan['kind'], string> = {
  numeric_drift: 'Numeric Drift',
  negation_inversion: 'Negation Inversion',
  allergen_fabrication: 'Allergen Fabrication',
  buy_link_hijack: 'Unauthorized Buy Link',
  entity_conflation: 'Prohibited / Unverified Claim',
  canonical_count_mismatch: 'Canonical Count Mismatch',
};

function renderHighlightedText(
  text: string,
  spans: ClaimViolationSpan[],
  activeSpanIdx: number | null,
  onSelectSpan: (idx: number) => void,
): ReactNode {
  const inlineSpans = spans
    .map((span, originalIdx) => ({ span, originalIdx }))
    .filter(({ span }) => span.start >= 0 && span.end > span.start && span.end <= text.length)
    .sort((a, b) => a.span.start - b.span.start || b.span.end - a.span.end);

  if (inlineSpans.length === 0) {
    return text;
  }

  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (const { span, originalIdx } of inlineSpans) {
    if (span.start < cursor) {
      // Skip overlapping duplicate slice
      continue;
    }
    if (span.start > cursor) {
      nodes.push(<span key={`txt-${cursor}`}>{text.slice(cursor, span.start)}</span>);
    }
    nodes.push(
      <mark
        key={`mark-${span.start}-${span.end}-${originalIdx}`}
        className={`violation-mark ${span.severity === 'warning' ? 'warning' : ''} ${activeSpanIdx === originalIdx ? 'active' : ''}`}
        title={`${KIND_LABELS[span.kind]}: "${span.matchedText}" -> ${span.canonicalTruth}`}
        onClick={() => onSelectSpan(originalIdx)}
      >
        {text.slice(span.start, span.end)}
      </mark>,
    );
    cursor = span.end;
  }

  if (cursor < text.length) {
    nodes.push(<span key={`tail-${cursor}`}>{text.slice(cursor)}</span>);
  }

  return nodes;
}

function buildStarterCustomText(preset: SkuPreset): string {
  const first = preset.recordedAnswers[0];
  if (first) return first.answerText;
  return `${preset.name} is a popular, well-reviewed choice priced at ${preset.currency} ${preset.price}.`;
}

function AnswerReportCard({
  preset,
  answer,
  report,
  badgeLabel,
}: {
  preset: SkuPreset;
  answer: RecordedAgentAnswer;
  report: AnswerIntegrityReport;
  badgeLabel?: string;
}) {
  const [activeSpanIdx, setActiveSpanIdx] = useState<number | null>(null);

  const statusBadge =
    report.status === 'hallucination_detected' ? (
      <span className="badge badge-rose">
        <AlertOctagon size={12} /> Hallucination Detected
      </span>
    ) : report.status === 'buy_link_risk' ? (
      <span className="badge badge-amber">
        <Link2 size={12} /> Buy-Link Risk
      </span>
    ) : (
      <span className="badge badge-emerald">
        <CheckCircle2 size={12} /> Factually Faithful
      </span>
    );

  const authorizedSet = new Set(preset.authorizedRetailers.map((d) => d.toLowerCase().replace(/^www\./, '')));

  return (
    <article className="card">
      <div className="card-header">
        <div className="card-title-group">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 className="card-title">{answer.agentLabel}</h3>
              {badgeLabel && <span className="badge badge-purple">{badgeLabel}</span>}
              {answer.recommendedPosition !== null && (
                <span className="meta-chip tabular">Rank #{answer.recommendedPosition}</span>
              )}
              <span className="meta-chip">{answer.capturedAt}</span>
            </div>
            <p className="card-subtitle">Prompt: “{answer.prompt}”</p>
          </div>
        </div>
        <div className="meta-chips">
          {statusBadge}
          <span
            className={`badge tabular ${
              report.integrityScore >= 85 ? 'badge-emerald' : report.integrityScore >= 55 ? 'badge-amber' : 'badge-rose'
            }`}
          >
            Integrity {report.integrityScore}/100
          </span>
        </div>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Positive-Sentiment-Yet-Wrong Trap Highlight */}
        {report.positiveButWrongTrap ? (
          <div className="banner banner-rose" style={{ padding: '10px 13px' }}>
            <div className="banner-content">
              <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div className="banner-title">
                  “Positive Sentiment Yet Factually Wrong” Trap Caught
                </div>
                <div className="banner-desc">
                  Naive sentiment sees <strong>{report.naiveSentimentLabel}</strong> ({report.naiveSentimentScore >= 0 ? '+' : ''}
                  {report.naiveSentimentScore}) and marks this answer safe — while ShelfProof caught{' '}
                  <strong>{report.spans.filter((s) => s.severity === 'critical').length} critical factual contradiction(s)</strong>.
                </div>
              </div>
            </div>
            <div className="meta-chips">
              <span className="badge badge-emerald">Naive Sentiment: {report.naiveSentimentLabel}</span>
              <span className="badge badge-rose">ShelfProof C4: Hallucination</span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div className="meta-chips">
              <span className="meta-chip">
                Naive Sentiment:{' '}
                <strong>
                  {report.naiveSentimentLabel} ({report.naiveSentimentScore >= 0 ? '+' : ''}
                  {report.naiveSentimentScore})
                </strong>
              </span>
              <span className="meta-chip tabular">Atomic Clauses Parsed: {report.clauseCount}</span>
            </div>
            <span className="meta-chip">
              {report.spans.length === 0 ? '0 conflicting spans' : `${report.spans.length} flagged span(s)`}
            </span>
          </div>
        )}

        {/* Inline Highlighted AI Response */}
        <div className="answer-bubble">
          {renderHighlightedText(answer.answerText, report.spans, activeSpanIdx, (idx) =>
            setActiveSpanIdx((cur) => (cur === idx ? null : idx)),
          )}
        </div>

        {/* Exact Violation Spans Legend */}
        {report.spans.length > 0 && (
          <div className="violation-legend">
            {report.spans.map((span, idx) => (
              <div
                key={`${span.kind}-${span.start}-${span.matchedText}-${idx}`}
                className={`violation-row ${span.severity === 'warning' ? 'warning' : ''} ${activeSpanIdx === idx ? 'active' : ''}`}
                onMouseEnter={() => setActiveSpanIdx(idx)}
                onMouseLeave={() => setActiveSpanIdx(null)}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div className="violation-diff">
                    <span className={`badge ${span.severity === 'critical' ? 'badge-rose' : 'badge-amber'}`}>
                      {KIND_LABELS[span.kind]}
                    </span>
                    <span className="diff-bad">{span.matchedText}</span>
                    <ArrowRight size={13} color="var(--text-muted)" />
                    <span className="diff-good">{span.canonicalTruth}</span>
                  </div>
                  {span.start >= 0 && (
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      offset [{span.start}, {span.end}]
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{span.explanation}</div>
              </div>
            ))}
          </div>
        )}

        {/* Buy Links & Citations Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div className="meta-chips">
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>Buy Links:</span>
            {answer.buyLinks.length === 0 ? (
              <span className="meta-chip">None</span>
            ) : (
              answer.buyLinks.map((domain) => {
                const norm = domain.toLowerCase().replace(/^www\./, '');
                const ok = Array.from(authorizedSet).some((a) => norm === a || norm.endsWith(`.${a}`));
                return (
                  <span key={domain} className={`badge mono ${ok ? 'badge-emerald' : 'badge-rose'}`}>
                    {domain} {ok ? '✓' : '✕ Unauthorized'}
                  </span>
                );
              })
            )}
          </div>

          {answer.citedDomains.length > 0 && (
            <div className="meta-chips">
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>Cited:</span>
              {answer.citedDomains.map((c) => (
                <span key={`${c.domain}-${c.category}`} className="meta-chip mono">
                  {c.domain} ({c.category})
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Source-Mapped Correction Action Card */}
        <div className="correction-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className={`badge ${
                  report.correctionAction.priority === 'P0'
                    ? 'badge-rose'
                    : report.correctionAction.priority === 'P1'
                      ? 'badge-amber'
                      : 'badge-emerald'
                }`}
              >
                {report.correctionAction.priority} Source-Mapped Action
              </span>
              <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                {report.correctionAction.targetChannel}
              </strong>
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{report.correctionAction.recommendedFix}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            <strong>38M-Citation Engine Rationale:</strong> {report.correctionAction.rationale}
          </div>
        </div>
      </div>
    </article>
  );
}

export function AnswerIntegrityView({ preset }: AnswerIntegrityViewProps) {
  const reports = useMemo(() => analyzeAllAnswers(preset), [preset]);

  const [customAgent, setCustomAgent] = useState<ShoppingAgentId>(
    preset.recordedAnswers[0]?.agent ?? 'alexa_for_shopping',
  );
  const [customText, setCustomText] = useState<string>(() => buildStarterCustomText(preset));
  const [customBuyLinks, setCustomBuyLinks] = useState<string>(
    () => (preset.recordedAnswers[0]?.buyLinks ?? preset.authorizedRetailers.slice(0, 1)).join(', '),
  );

  useEffect(() => {
    setCustomAgent(preset.recordedAnswers[0]?.agent ?? 'alexa_for_shopping');
    setCustomText(buildStarterCustomText(preset));
    setCustomBuyLinks((preset.recordedAnswers[0]?.buyLinks ?? preset.authorizedRetailers.slice(0, 1)).join(', '));
  }, [preset.id]);

  const customAnswer: RecordedAgentAnswer = useMemo(() => {
    const agentObj = AGENT_OPTIONS.find((a) => a.id === customAgent) ?? AGENT_OPTIONS[0];
    return {
      id: 'custom-live-test',
      agent: customAgent,
      agentLabel: agentObj.label,
      prompt: 'Live custom AI answer verification test',
      capturedAt: 'Live Sandbox',
      answerText: customText,
      citedDomains: [],
      buyLinks: customBuyLinks
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      recommendedPosition: 1,
    };
  }, [customAgent, customText, customBuyLinks]);

  const customReport = useMemo(() => analyzeAnswerIntegrity(preset, customAnswer), [preset, customAnswer]);

  const hallucinatedCount = reports.filter((r) => r.status === 'hallucination_detected').length;
  const trapCount = reports.filter((r) => r.positiveButWrongTrap).length;
  const avgIntegrity =
    reports.length > 0
      ? Math.round(reports.reduce((acc, r) => acc + r.integrityScore, 0) / reports.length)
      : 100;

  return (
    <>
      <div className="view-header">
        <div>
          <h1 className="view-title">Answer Integrity (C4 Correctness)</h1>
          <p className="view-subtitle">
            Deterministic clause-level verification of multi-agent AI answers against canonical AMP product truth
          </p>
        </div>
        <span className="badge badge-purple">Exact Offset Span Detection</span>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid-4">
        <div className="kpi-card">
          <span className="kpi-label">Recorded Agent Answers</span>
          <div className="kpi-value-row">
            <span className="kpi-value">{reports.length}</span>
            <span className="kpi-meta">multi-agent snapshots</span>
          </div>
        </div>

        <div className={`kpi-card ${hallucinatedCount > 0 ? 'highlight-rose' : 'highlight-emerald'}`}>
          <span className="kpi-label">Hallucinations Caught</span>
          <div className="kpi-value-row">
            <span className={`kpi-value ${hallucinatedCount > 0 ? 'rose' : 'emerald'}`}>{hallucinatedCount}</span>
            <span className="kpi-meta">critical contradictions</span>
          </div>
        </div>

        <div className={`kpi-card ${trapCount > 0 ? 'highlight-rose' : ''}`}>
          <span className="kpi-label">Positive-Yet-Wrong Traps</span>
          <div className="kpi-value-row">
            <span className={`kpi-value ${trapCount > 0 ? 'rose' : 'emerald'}`}>{trapCount}</span>
            <span className="kpi-meta">missed by naive sentiment</span>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Avg Answer Integrity</span>
          <div className="kpi-value-row">
            <span
              className={`kpi-value ${avgIntegrity >= 80 ? 'emerald' : avgIntegrity >= 55 ? 'amber' : 'rose'}`}
            >
              {avgIntegrity}/100
            </span>
            <span className="kpi-meta">across recorded agents</span>
          </div>
        </div>
      </div>

      {/* Side-by-Side Canonical Truth + Recorded Answers */}
      <div className="grid-sidebar-split">
        {/* Left: Canonical AMP Truth */}
        <aside className="card sticky-col">
          <div className="card-header">
            <div className="card-title-group">
              <ShieldCheck size={16} color="var(--primary)" />
              <div>
                <h2 className="card-title">Canonical AMP Truth</h2>
                <p className="card-subtitle">{preset.brand} · Ground-Truth Spec Manifest</p>
              </div>
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{preset.name}</div>
              <div className="meta-chips" style={{ marginTop: 8 }}>
                <span className="meta-chip tabular">
                  Price: <strong>{preset.currency} {preset.price.toFixed(2)}</strong>
                </span>
                <span className="meta-chip tabular">Pack: {preset.packCount}</span>
                <span className="meta-chip mono">{preset.gtin14}</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div className="nav-section-label" style={{ padding: 0 }}>
                Verified Specs ({preset.specs.length})
              </div>
              {preset.specs.map((spec) => (
                <div key={spec.key} className="spec-row">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>{spec.label}</span>
                    {spec.polarity === 'free_of' && <span className="badge badge-emerald">FREE-OF</span>}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{spec.textValue}</div>
                  {spec.contradictoryTerms && spec.contradictoryTerms.length > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--rose)' }}>
                      Blocks: <span className="mono">{spec.contradictoryTerms.slice(0, 3).join(', ')}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div>
              <div className="nav-section-label" style={{ padding: '0 0 6px' }}>
                Authorized Retailers (Buy-Link Whitelist)
              </div>
              <div className="meta-chips">
                {preset.authorizedRetailers.map((r) => (
                  <span key={r} className="badge badge-emerald mono">
                    {r}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <div className="nav-section-label" style={{ padding: '0 0 6px' }}>
                Prohibited / Unapproved Claims
              </div>
              <div className="meta-chips">
                {preset.prohibitedClaims.map((claim) => (
                  <span key={claim} className="badge badge-rose">
                    {claim}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Right: Recorded Answers + Live Tester */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {preset.recordedAnswers.map((ans, idx) => (
            <AnswerReportCard key={ans.id} preset={preset} answer={ans} report={reports[idx]} />
          ))}

          {/* Interactive Custom AI Answer Tester */}
          <section className="card" style={{ borderColor: 'var(--primary-border)' }}>
            <div className="card-header" style={{ background: '#faf8ff' }}>
              <div className="card-title-group">
                <FlaskConical size={16} color="var(--primary)" />
                <div>
                  <h2 className="card-title">Interactive Custom AI Answer Tester</h2>
                  <p className="card-subtitle">
                    Edit or paste any shopping agent response &amp; buy links to re-run <span className="mono">analyzeAnswerIntegrity</span> live
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-soft-purple btn-sm"
                onClick={() => {
                  setCustomText(buildStarterCustomText(preset));
                  setCustomBuyLinks(
                    (preset.recordedAnswers[0]?.buyLinks ?? [...preset.authorizedRetailers.slice(0, 1), 'unauthorized-deals.biz']).join(', '),
                  );
                }}
              >
                <Sparkles size={13} />
                <span>Load Preset Sample</span>
              </button>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="tester-agent">
                    Simulated Shopping Agent
                  </label>
                  <select
                    id="tester-agent"
                    className="select"
                    value={customAgent}
                    onChange={(e) => setCustomAgent(e.target.value as ShoppingAgentId)}
                  >
                    {AGENT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="tester-links">
                    Buy Link Domains (comma-separated)
                  </label>
                  <input
                    id="tester-links"
                    type="text"
                    className="input mono"
                    style={{ fontSize: 12 }}
                    value={customBuyLinks}
                    onChange={(e) => setCustomBuyLinks(e.target.value)}
                    placeholder="amazon.com, discount-reseller.biz"
                  />
                </div>

                <div className="field span-2">
                  <label className="field-label" htmlFor="tester-answer">
                    AI Answer Text (try editing numbers, allergens, negations, or prohibited claims)
                  </label>
                  <textarea
                    id="tester-answer"
                    className="textarea"
                    rows={4}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                  />
                </div>
              </div>

              <AnswerReportCard
                preset={preset}
                answer={customAnswer}
                report={customReport}
                badgeLabel="Live Tester Result"
              />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
