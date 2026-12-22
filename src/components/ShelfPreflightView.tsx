import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import type { FiveCScorecard, SkuPreset } from '../types';

interface ShelfPreflightViewProps {
  preset: SkuPreset;
  scorecard: FiveCScorecard;
  isModified: boolean;
  onUpdatePreset: (next: SkuPreset) => void;
  onResetPreset: () => void;
  onJumpToIntegrity: () => void;
}

function toneForScore(score: number): 'emerald' | 'amber' | 'rose' {
  if (score >= 80) return 'emerald';
  if (score >= 55) return 'amber';
  return 'rose';
}

function strokeForScore(score: number): string {
  if (score >= 80) return '#059669';
  if (score >= 55) return '#d97706';
  return '#dc2626';
}

export function ShelfPreflightView({
  preset,
  scorecard,
  isModified,
  onUpdatePreset,
  onResetPreset,
  onJumpToIntegrity,
}: ShelfPreflightViewProps) {
  const [manifestOpen, setManifestOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - scorecard.overallScore / 100);

  const pillars: Array<{ label: string; score: number; hint: string }> = [
    { label: 'C1 Completeness', score: scorecard.pillars.completeness, hint: 'GTIN, JSON-LD, ACP/UCP offers' },
    { label: 'C2 Context', score: scorecard.pillars.context, hint: 'COSMO use-cases, FAQ, spec copy' },
    { label: 'C3 Citations', score: scorecard.pillars.citations, hint: 'llms.txt, robots.txt, SSR ratio' },
    { label: 'C4 Correctness', score: scorecard.pillars.correctness, hint: 'Entity parity, counts, AI answers' },
    { label: 'C5 Customer Acquisition', score: scorecard.pillars.customerAcquisition, hint: 'Stock gate, buy-link integrity' },
  ];

  const handlePriceChange = (raw: string) => {
    const num = Number(raw);
    if (Number.isNaN(num) || num < 0) return;
    const nextSpecs = preset.specs.map((s) =>
      s.key === 'price'
        ? {
            ...s,
            numericValue: num,
            textValue: preset.currency === 'CAD' ? `CAD ${num.toFixed(2)}` : `$${num.toFixed(2)}`,
          }
        : s,
    );
    onUpdatePreset({
      ...preset,
      price: num,
      specs: nextSpecs,
    });
  };

  const handleStockToggle = () => {
    onUpdatePreset({
      ...preset,
      inStock: !preset.inStock,
    });
  };

  const handlePdpTitleChange = (title: string) => {
    onUpdatePreset({
      ...preset,
      pdpTitle: title,
    });
  };

  const handleLlmsStatusChange = (status: number) => {
    onUpdatePreset({
      ...preset,
      crawler: {
        ...preset.crawler,
        llmsTxtHttpStatus: status,
        llmsTxtDnsResolves: status === 200 ? true : preset.crawler.llmsTxtDnsResolves,
      },
    });
  };

  const handleLlmsDnsToggle = () => {
    onUpdatePreset({
      ...preset,
      crawler: {
        ...preset.crawler,
        llmsTxtDnsResolves: !preset.crawler.llmsTxtDnsResolves,
      },
    });
  };

  const handleSsrWordCountChange = (words: number) => {
    const safeWords = Math.max(0, Math.min(2000, words));
    const rendered = Math.max(1, preset.crawler.renderedWordCount);
    const ratio = safeWords / rendered;
    const nextBytes =
      ratio >= 0.25 ? Math.max(preset.crawler.rawHtmlBytes, 195_000) : Math.min(preset.crawler.rawHtmlBytes, 46_858);

    onUpdatePreset({
      ...preset,
      crawler: {
        ...preset.crawler,
        ssrWordCount: safeWords,
        rawHtmlBytes: nextBytes,
      },
    });
  };

  const handlePageTitleChange = (pageTitle: string) => {
    onUpdatePreset({
      ...preset,
      crawler: {
        ...preset.crawler,
        pageTitle,
      },
    });
  };

  const hasH2EntityLeak = preset.crawler.competingEntities.some((ent) =>
    preset.crawler.h2Headings.some((h) => h.toLowerCase().includes(ent.toLowerCase())),
  );

  const handleScrubH2Leaks = () => {
    const cleaned = preset.crawler.h2Headings.map((h) => {
      let out = h;
      for (const comp of preset.crawler.competingEntities) {
        if (out.toLowerCase().includes(comp.toLowerCase())) {
          out = out.replace(new RegExp(comp, 'gi'), preset.crawler.expectedEntity);
        }
      }
      return out;
    });
    onUpdatePreset({
      ...preset,
      crawler: {
        ...preset.crawler,
        h2Headings: cleaned,
      },
    });
  };

  const handleCopyManifest = async () => {
    try {
      await navigator.clipboard.writeText(scorecard.ampManifestJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const ssrPct =
    preset.crawler.renderedWordCount > 0
      ? Math.round((preset.crawler.ssrWordCount / preset.crawler.renderedWordCount) * 100)
      : 100;

  return (
    <>
      <div className="view-header">
        <div>
          <h1 className="view-title">5C Agentic Shelf &amp; Technical GEO Preflight</h1>
          <p className="view-subtitle">{preset.subtitle}</p>
        </div>
        <div className="meta-chips">
          <span className="meta-chip mono">{preset.skuId}</span>
          <span className="meta-chip">{preset.marketplace}</span>
          <span className="meta-chip">{preset.category}</span>
          {preset.isLiveAudit && <span className="badge badge-purple">Live Verified Dec 21–22</span>}
        </div>
      </div>

      {scorecard.baselineHealthyFalsePositive ? (
        <div className="banner banner-rose" role="status">
          <div className="banner-content">
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div className="banner-title">
                Naive check sees HTTP {preset.crawler.httpStatus} -&gt; Healthy; ShelfProof caught{' '}
                {scorecard.baselineMissedCount} hidden blocker{scorecard.baselineMissedCount === 1 ? '' : 's'}
              </div>
              <div className="banner-desc">
                Standard uptime &amp; HTTP-200 monitors report green while AI shopping crawlers and LLM agents hit
                broken <span className="mono">llms.txt</span>, JS-only shells, entity collisions, or factual drift.
              </div>
            </div>
          </div>
          <div className="meta-chips">
            <span className="badge badge-neutral">Naive HTTP-200: Healthy (False Positive)</span>
            <span className="badge badge-rose">ShelfProof: {scorecard.findings.length} Findings</span>
          </div>
        </div>
      ) : (
        <div className="banner banner-emerald" role="status">
          <div className="banner-content">
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div className="banner-title">
                HTTP {preset.crawler.httpStatus} verified — ShelfProof detected 0 hidden 5C blockers
              </div>
              <div className="banner-desc">
                Canonical AMP specs, crawlability, structured data, and recorded multi-agent answers are aligned.
              </div>
            </div>
          </div>
          <span className="badge badge-emerald">All 5 Pillars Ready</span>
        </div>
      )}

      <div className="grid-2-weighted">
        {/* Left: Overall Score Ring + 5C Pillars */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <h2 className="card-title">Agentic Shelf Score &amp; 5C Pillar Breakdown</h2>
            </div>
            <span className={`badge badge-${toneForScore(scorecard.overallScore)} tabular`}>
              {scorecard.overallScore >= 80
                ? 'Shelf Ready'
                : scorecard.overallScore >= 55
                  ? 'Needs Remediation'
                  : 'At Risk'}
            </span>
          </div>
          <div className="card-body">
            <div className="score-hero">
              <div className="ring-wrap" aria-label={`Overall score ${scorecard.overallScore} out of 100`}>
                <svg width="132" height="132" viewBox="0 0 132 132">
                  <circle cx="66" cy="66" r={radius} fill="none" stroke="#eceff6" strokeWidth="11" />
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke={strokeForScore(scorecard.overallScore)}
                    strokeWidth="11"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 66 66)"
                    style={{ transition: 'stroke-dashoffset 0.3s ease, stroke 0.25s ease' }}
                  />
                </svg>
                <div className="ring-center">
                  <span className="ring-number" style={{ color: strokeForScore(scorecard.overallScore) }}>
                    {scorecard.overallScore}
                  </span>
                  <span className="ring-label">5C SCORE</span>
                </div>
              </div>

              <div className="pillar-list">
                {pillars.map((pillar) => {
                  const tone = toneForScore(pillar.score);
                  return (
                    <div key={pillar.label} className="pillar-row">
                      <div className="pillar-row-head">
                        <span className="pillar-name">
                          {pillar.label}{' '}
                          <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: 11.5 }}>
                            · {pillar.hint}
                          </span>
                        </span>
                        <span
                          className="pillar-score"
                          style={{ color: strokeForScore(pillar.score) }}
                        >
                          {pillar.score}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className={`progress-fill ${tone}`} style={{ width: `${pillar.score}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="meta-chips" style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <span className="meta-chip">
                Brand: <strong>{preset.brand}</strong>
              </span>
              <span className="meta-chip tabular">
                Price:{' '}
                <strong>
                  {preset.currency} {preset.price.toFixed(2)}
                </strong>
              </span>
              <span className="meta-chip mono">GTIN-14: {preset.gtin14}</span>
              <span className={`badge ${preset.inStock ? 'badge-emerald' : 'badge-rose'}`}>
                {preset.inStock ? 'In Stock' : 'Out of Stock'}
              </span>
            </div>
          </div>
        </section>

        {/* Right: Live Interactive Tweaks */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <SlidersHorizontal size={15} color="var(--primary)" />
              <div>
                <h2 className="card-title">Live Preflight Sandbox Controls</h2>
                <p className="card-subtitle">Edit SKU or crawler signals to see 5C scores &amp; blockers update live</p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onResetPreset}
              disabled={!isModified}
              title="Restore original preset values"
            >
              <RotateCcw size={13} />
              <span>Reset Preset</span>
            </button>
          </div>
          <div className="card-body">
            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="sim-price">
                  SKU Price ({preset.currency})
                </label>
                <input
                  id="sim-price"
                  type="number"
                  step="0.50"
                  min="0"
                  className="input tabular"
                  value={preset.price}
                  onChange={(e) => handlePriceChange(e.target.value)}
                />
              </div>

              <div className="field">
                <span className="field-label">Inventory Fulfillment Gate (C5)</span>
                <button
                  type="button"
                  className={`toggle-btn ${preset.inStock ? 'on' : 'off'}`}
                  onClick={handleStockToggle}
                >
                  <span>{preset.inStock ? 'In Stock (Eligible)' : 'Out of Stock (Suppressed)'}</span>
                  <span>{preset.inStock ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div className="field span-2">
                <label className="field-label" htmlFor="sim-pdp-title">
                  <span>PDP Title (C2 Context)</span>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {preset.pdpTitle.length} chars
                  </span>
                </label>
                <input
                  id="sim-pdp-title"
                  type="text"
                  className="input"
                  value={preset.pdpTitle}
                  onChange={(e) => handlePdpTitleChange(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="sim-llms-status">
                  llms.txt HTTP Status (C3)
                </label>
                <select
                  id="sim-llms-status"
                  className="select"
                  value={preset.crawler.llmsTxtHttpStatus}
                  onChange={(e) => handleLlmsStatusChange(Number(e.target.value))}
                >
                  <option value={200}>200 OK (Served Cleanly)</option>
                  <option value={308}>308 Permanent Redirect</option>
                  <option value={404}>404 Not Found</option>
                  <option value={500}>500 Server Error</option>
                </select>
              </div>

              <div className="field">
                <span className="field-label">llms.txt Target DNS</span>
                <button
                  type="button"
                  className={`toggle-btn ${preset.crawler.llmsTxtDnsResolves ? 'on' : 'off'}`}
                  onClick={handleLlmsDnsToggle}
                >
                  <span>{preset.crawler.llmsTxtDnsResolves ? 'DNS Resolves' : 'NO_DNS Failure'}</span>
                  <span>{preset.crawler.llmsTxtDnsResolves ? 'OK' : 'FAIL'}</span>
                </button>
              </div>

              <div className="field span-2">
                <label className="field-label" htmlFor="sim-ssr-words">
                  <span>SSR Raw HTML Word Count (C3 Crawler Readability)</span>
                  <span className="mono tabular" style={{ fontSize: 11.5 }}>
                    {preset.crawler.ssrWordCount} / {preset.crawler.renderedWordCount} words ({ssrPct}% SSR)
                  </span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    id="sim-ssr-words"
                    type="range"
                    min={0}
                    max={Math.max(800, preset.crawler.renderedWordCount)}
                    step={10}
                    style={{ flex: 1 }}
                    value={preset.crawler.ssrWordCount}
                    onChange={(e) => handleSsrWordCountChange(Number(e.target.value))}
                  />
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    className="mini-num-input"
                    aria-label="SSR word count numeric"
                    value={preset.crawler.ssrWordCount}
                    onChange={(e) => handleSsrWordCountChange(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="field span-2">
                <label className="field-label" htmlFor="sim-page-title">
                  <span>Raw HTML &lt;title&gt; Tag (C4 Entity Parity)</span>
                  {hasH2EntityLeak && (
                    <button
                      type="button"
                      className="btn btn-soft-purple btn-sm"
                      onClick={handleScrubH2Leaks}
                    >
                      Scrub Leaked H2 Heading
                    </button>
                  )}
                </label>
                <input
                  id="sim-page-title"
                  type="text"
                  className="input mono"
                  style={{ fontSize: 12 }}
                  value={preset.crawler.pageTitle}
                  onChange={(e) => handlePageTitleChange(e.target.value)}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Per-Agent Readiness Table */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <h2 className="card-title">Multi-Agent Protocol Readiness Matrix</h2>
          </div>
          <span className="badge badge-neutral">4 Primary Shopping Protocols</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Shopping Agent</th>
                <th>Protocol / Surface</th>
                <th style={{ width: 210 }}>Readiness Score</th>
                <th>Top Blocker / Next Priority</th>
              </tr>
            </thead>
            <tbody>
              {scorecard.agentReadiness.map((row) => {
                const tone = toneForScore(row.score);
                return (
                  <tr key={row.agent}>
                    <td style={{ fontWeight: 600 }}>{row.agent}</td>
                    <td>
                      <span className="meta-chip mono">{row.protocol}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className="progress-track" style={{ flex: 1 }}>
                          <div className={`progress-fill ${tone}`} style={{ width: `${row.score}%` }} />
                        </div>
                        <span
                          className="tabular"
                          style={{ fontWeight: 700, width: 36, textAlign: 'right', color: strokeForScore(row.score) }}
                        >
                          {row.score}
                        </span>
                      </div>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{row.topBlocker}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Findings List */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <AlertTriangle size={15} color={scorecard.findings.length > 0 ? 'var(--rose)' : 'var(--emerald)'} />
            <div>
              <h2 className="card-title">5C Diagnostic Findings ({scorecard.findings.length})</h2>
              <p className="card-subtitle">Deterministic rule checks with raw evidence and remediation steps</p>
            </div>
          </div>
          {scorecard.findings.some((f) => f.ruleId === 'LIVE_AGENT_HALLUCINATIONS') && (
            <button type="button" className="btn btn-soft-purple btn-sm" onClick={onJumpToIntegrity}>
              <span>Inspect Hallucination Spans (C4)</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>
        <div className="card-body">
          {scorecard.findings.length === 0 ? (
            <div className="banner banner-emerald">
              <div className="banner-content">
                <CheckCircle2 size={18} />
                <div>
                  <div className="banner-title">Zero active 5C findings</div>
                  <div className="banner-desc">
                    Try toggling stock off, breaking llms.txt, or dropping SSR words above to test real-time detection.
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="findings-list">
              {scorecard.findings.map((finding) => (
                <article key={finding.id} className={`finding-item ${finding.severity}`}>
                  <div className="finding-top">
                    <div className="finding-badges">
                      <span className={`badge ${finding.severity === 'critical' ? 'badge-rose' : 'badge-amber'}`}>
                        {finding.severity === 'critical' ? 'Critical' : 'Warning'}
                      </span>
                      <span className="badge badge-purple">{finding.cPillar}</span>
                      <span className="meta-chip mono">{finding.ruleId}</span>
                    </div>
                    {!finding.baselineCaught && (
                      <span className="badge badge-neutral">Missed by HTTP-200 Baseline</span>
                    )}
                  </div>
                  <div className="finding-title">{finding.title}</div>
                  <div className="evidence-box">{finding.evidence}</div>
                  <div className="fix-line">
                    <strong>Recommended Fix:</strong> {finding.fixRecommendation}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Collapsible AMP Canonical JSON Manifest */}
      <section className="card">
        <div className="card-header">
          <button
            type="button"
            onClick={() => setManifestOpen((o) => !o)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            {manifestOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            <Code2 size={16} color="var(--primary)" />
            <span className="card-title">AMP Canonical JSON Manifest (AMP/1.0-draft)</span>
          </button>

          <button type="button" className="btn btn-sm" onClick={handleCopyManifest}>
            {copied ? <Check size={13} color="var(--emerald)" /> : <Copy size={13} />}
            <span>{copied ? 'Copied JSON' : 'Copy Manifest'}</span>
          </button>
        </div>
        {manifestOpen && (
          <div className="card-body">
            <pre className="code-block">
              <code>{scorecard.ampManifestJson}</code>
            </pre>
          </div>
        )}
      </section>
    </>
  );
}
