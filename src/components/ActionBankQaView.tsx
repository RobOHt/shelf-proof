import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react';
import {
  buildRepairedDraft,
  evaluateActionDraft,
  simulateDigitalTwinRetrieval,
} from '../engine/actionBankQa';
import type { ActionChannel, ActionDraft, SkuPreset } from '../types';

interface ActionBankQaViewProps {
  preset: SkuPreset;
}

const CHANNEL_CATALOG: Array<{
  channel: ActionChannel;
  label: string;
  marketplace: ActionDraft['targetMarketplace'];
}> = [
  { channel: 'product_listing', label: 'Product Listing', marketplace: 'Amazon' },
  { channel: 'website_faq', label: 'Website FAQ + JSON-LD', marketplace: 'Brand.com' },
  { channel: 'reddit', label: 'Reddit Community', marketplace: 'Reddit' },
  { channel: 'pr_pitch', label: 'PR / Earned Media Pitch', marketplace: 'Earned Media' },
];

function createStarterDraft(preset: SkuPreset, channel: ActionChannel): ActionDraft {
  const meta = CHANNEL_CATALOG.find((c) => c.channel === channel) ?? CHANNEL_CATALOG[0];
  const base: ActionDraft = {
    id: `custom-${preset.id}-${channel}`,
    channel,
    channelLabel: meta.label,
    targetMarketplace: channel === 'product_listing' && preset.marketplace === 'Walmart' ? 'Walmart' : meta.marketplace,
    title: '',
    body: '',
    targetPrompt: preset.personas[0]?.prompt ?? `Best ${preset.category} option from ${preset.brand}`,
  };
  return buildRepairedDraft(preset, base);
}

function formatRank(rank: number | null): string {
  return rank === null ? 'Suppressed' : `#${rank}`;
}

export function ActionBankQaView({ preset }: ActionBankQaViewProps) {
  const [drafts, setDrafts] = useState<ActionDraft[]>(() => preset.actionDrafts.map((d) => ({ ...d })));
  const [selectedId, setSelectedId] = useState<string>(() => preset.actionDrafts[0]?.id ?? '');

  useEffect(() => {
    const cloned = preset.actionDrafts.map((d) => ({ ...d }));
    setDrafts(cloned);
    setSelectedId(cloned[0]?.id ?? '');
  }, [preset.id]);

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === selectedId) ?? drafts[0] ?? createStarterDraft(preset, 'product_listing'),
    [drafts, selectedId, preset],
  );

  const originalDraft = useMemo(
    () => preset.actionDrafts.find((d) => d.id === activeDraft.id),
    [preset.actionDrafts, activeDraft.id],
  );

  const qa = useMemo(() => evaluateActionDraft(preset, activeDraft), [preset, activeDraft]);
  const simulation = useMemo(
    () => simulateDigitalTwinRetrieval(preset, activeDraft),
    [preset, activeDraft],
  );

  const draftStatuses = useMemo(
    () =>
      new Map(
        drafts.map((d) => {
          const rep = evaluateActionDraft(preset, d);
          return [d.id, rep] as const;
        }),
      ),
    [drafts, preset],
  );

  const presentChannels = new Set(drafts.map((d) => d.channel));
  const missingChannels = CHANNEL_CATALOG.filter((c) => !presentChannels.has(c.channel));

  const updateActiveDraft = (patch: Partial<ActionDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === activeDraft.id ? { ...d, ...patch } : d)));
  };

  const handleAutoRepair = () => {
    updateActiveDraft({
      title: qa.repairedDraft.title,
      body: qa.repairedDraft.body,
      jsonLdSnippet: qa.repairedDraft.jsonLdSnippet,
    });
  };

  const handleResetDraft = () => {
    if (!originalDraft) return;
    updateActiveDraft({ ...originalDraft });
  };

  const handleAddChannel = (channel: ActionChannel) => {
    const fresh = createStarterDraft(preset, channel);
    setDrafts((prev) => [...prev, fresh]);
    setSelectedId(fresh.id);
  };

  const titleCap = activeDraft.targetMarketplace === 'Walmart' ? 150 : 200;
  const passedGuards = qa.guards.filter((g) => g.passed).length;

  return (
    <>
      <div className="view-header">
        <div>
          <h1 className="view-title">Action Bank 10-Guard QA &amp; Digital Twin Re-Run</h1>
          <p className="view-subtitle">
            Pre-publish compliance &amp; spec-parity verification across channels, paired with on-demand hybrid retrieval simulation
          </p>
        </div>
        <div className="meta-chips">
          <span className={`badge ${qa.approved ? 'badge-emerald' : 'badge-rose'}`}>
            {qa.approved ? 'Ready to Publish' : `Blocked (${qa.failedCritical} Critical)`}
          </span>
          <span className="badge badge-purple tabular">QA Score {qa.score}/100</span>
        </div>
      </div>

      {/* Channel Switcher Bar */}
      <div className="card">
        <div className="card-body" style={{ padding: '12px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div className="tab-strip" role="tablist" aria-label="Action Bank Channels">
              {drafts.map((d) => {
                const rep = draftStatuses.get(d.id);
                const isActive = d.id === activeDraft.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`tab-pill ${isActive ? 'active' : ''}`}
                    onClick={() => setSelectedId(d.id)}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: rep?.approved ? 'var(--emerald)' : 'var(--rose)',
                      }}
                    />
                    <span>{d.channelLabel}</span>
                  </button>
                );
              })}
            </div>

            {missingChannels.length > 0 && (
              <div className="meta-chips">
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>Add channel:</span>
                {missingChannels.map((mc) => (
                  <button
                    key={mc.channel}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleAddChannel(mc.channel)}
                  >
                    <Plus size={12} />
                    <span>{mc.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Editor + 10-Guard QA Matrix */}
      <div className="grid-2">
        {/* Left: Live Draft Editor */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{activeDraft.channelLabel}</h2>
              <p className="card-subtitle">
                Surface: <strong>{activeDraft.targetMarketplace}</strong> · Target Prompt: “{activeDraft.targetPrompt}”
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {originalDraft && (
                <button type="button" className="btn btn-sm" onClick={handleResetDraft}>
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleAutoRepair}
              >
                <Wand2 size={13} />
                <span>Auto-Repair Draft</span>
              </button>
            </div>
          </div>

          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            {!qa.approved && (
              <div className="banner banner-rose" style={{ padding: '10px 13px' }}>
                <div className="banner-content">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div className="banner-title">
                      Draft blocked by {qa.failedCritical} critical guard{qa.failedCritical === 1 ? '' : 's'}
                    </div>
                    <div className="banner-desc">
                      Click <strong>Auto-Repair Draft</strong> to synthesize an AMP-compliant version and flip all 10 guards green.
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="field">
              <label className="field-label" htmlFor="action-draft-title">
                <span>Draft Title / Headline</span>
                <span
                  className="mono tabular"
                  style={{
                    fontSize: 11.5,
                    color: activeDraft.title.length > titleCap ? 'var(--rose)' : 'var(--text-muted)',
                    fontWeight: activeDraft.title.length > titleCap ? 700 : 500,
                  }}
                >
                  {activeDraft.title.length} / {titleCap} chars
                </span>
              </label>
              <input
                id="action-draft-title"
                type="text"
                className="input"
                value={activeDraft.title}
                onChange={(e) => updateActiveDraft({ title: e.target.value })}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="action-draft-body">
                <span>Draft Body Copy</span>
                <span className="mono tabular" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {activeDraft.body.length} chars
                </span>
              </label>
              <textarea
                id="action-draft-body"
                className="textarea"
                rows={7}
                value={activeDraft.body}
                onChange={(e) => updateActiveDraft({ body: e.target.value })}
              />
            </div>

            {activeDraft.channel === 'website_faq' && (
              <div className="field">
                <label className="field-label" htmlFor="action-draft-jsonld">
                  <span>Paired FAQPage JSON-LD Schema</span>
                  <span className="meta-chip mono">application/ld+json</span>
                </label>
                <textarea
                  id="action-draft-jsonld"
                  className="textarea mono-input"
                  rows={6}
                  value={activeDraft.jsonLdSnippet ?? ''}
                  onChange={(e) => updateActiveDraft({ jsonLdSnippet: e.target.value })}
                  placeholder='{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[...]}'
                />
              </div>
            )}
          </div>
        </section>

        {/* Right: 10-Guard QA Matrix */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <ShieldCheck size={16} color={qa.approved ? 'var(--emerald)' : 'var(--rose)'} />
              <div>
                <h2 className="card-title">10-Guard Deterministic QA Matrix</h2>
                <p className="card-subtitle">
                  {passedGuards}/10 guards passing · {qa.failedCritical} critical · {qa.failedWarning} warning
                </p>
              </div>
            </div>
            <span className={`badge tabular ${qa.approved ? 'badge-emerald' : 'badge-rose'}`}>
              {passedGuards}/10 Passed
            </span>
          </div>
          <div className="card-body">
            <div className="guard-list">
              {qa.guards.map((g) => (
                <div
                  key={g.guardId}
                  className={`guard-row ${!g.passed ? (g.severity === 'critical' ? 'fail-critical' : 'fail-warning') : ''}`}
                >
                  {g.passed ? (
                    <CheckCircle2 size={16} color="var(--emerald)" style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : g.severity === 'critical' ? (
                    <XCircle size={16} color="var(--rose)" style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : (
                    <AlertTriangle size={16} color="var(--amber)" style={{ flexShrink: 0, marginTop: 1 }} />
                  )}
                  <div className="guard-body">
                    <div className="guard-name">
                      <span>{g.name}</span>
                      <span
                        className={`badge ${
                          g.passed ? 'badge-emerald' : g.severity === 'critical' ? 'badge-rose' : 'badge-amber'
                        }`}
                      >
                        {g.passed ? 'Pass' : g.severity === 'critical' ? 'Blocked' : 'Warn'}
                      </span>
                    </div>
                    <div className="guard-msg">{g.message}</div>
                    {g.evidence && (
                      <div style={{ marginTop: 4 }}>
                        <span className="meta-chip mono" style={{ color: 'var(--rose)', borderColor: 'var(--rose-border)' }}>
                          Evidence: {g.evidence}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* On-Demand Digital Twin Hybrid-Retrieval Simulator */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <Cpu size={16} color="var(--primary)" />
            <div>
              <h2 className="card-title">On-Demand Digital Twin Hybrid-Retrieval Simulator</h2>
              <p className="card-subtitle">
                BM25 lexical + semantic concept ontology + hard persona gates (in-stock, free-of, max price) vs {preset.competitors.length} category competitor(s)
              </p>
            </div>
          </div>
          <span className="badge badge-purple">
            <Sparkles size={12} /> {qa.approved ? 'Simulating Live Draft' : 'Simulating Auto-Repaired Draft'}
          </span>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Before vs After KPI Strip */}
          <div className="kpi-grid-4">
            <div className={`kpi-card ${simulation.sovDeltaPp > 0 ? 'highlight-emerald' : 'highlight-purple'}`}>
              <span className="kpi-label">Simulated SOV (Before -&gt; After)</span>
              <div className="kpi-value-row">
                <span className="kpi-value">
                  {simulation.beforeSovPct}% -&gt; {simulation.afterSovPct}%
                </span>
                <span className={`badge tabular ${simulation.sovDeltaPp >= 0 ? 'badge-emerald' : 'badge-rose'}`}>
                  {simulation.sovDeltaPp >= 0 ? '+' : ''}
                  {simulation.sovDeltaPp} pp
                </span>
              </div>
              <span className="kpi-meta">Hybrid ranking visibility share</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Avg Hybrid Rank</span>
              <div className="kpi-value-row">
                <span className="kpi-value">
                  #{simulation.beforeAvgRank} -&gt; #{simulation.afterAvgRank}
                </span>
              </div>
              <span className="kpi-meta">Lower rank = higher shelf placement</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Lexical-Only Top-1 Rate</span>
              <div className="kpi-value-row">
                <span className="kpi-value">{simulation.lexicalBeforeTop1Rate}%</span>
              </div>
              <span className="kpi-meta">Naive keyword-only baseline</span>
            </div>

            <div className="kpi-card highlight-purple">
              <span className="kpi-label">Hybrid After Top-1 Rate</span>
              <div className="kpi-value-row">
                <span className="kpi-value purple">{simulation.hybridAfterTop1Rate}%</span>
              </div>
              <span className="kpi-meta">Post-Action Bank semantic + constraint rank</span>
            </div>
          </div>

          {/* Per-Persona Table */}
          <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 10 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Digital Twin Persona</th>
                  <th>Shopper Prompt</th>
                  <th className="num">Lexical Before</th>
                  <th className="num">Hybrid Before</th>
                  <th className="num">Hybrid After</th>
                  <th>Matched Semantic Concepts</th>
                  <th>Winning Brand</th>
                </tr>
              </thead>
              <tbody>
                {simulation.outcomes.map((o) => {
                  const improved =
                    o.hybridBeforeRank !== null &&
                    o.hybridAfterRank !== null &&
                    o.hybridAfterRank < o.hybridBeforeRank;
                  const won = o.winnerAfter === preset.brand;
                  return (
                    <tr key={o.personaId}>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{o.personaName}</td>
                      <td style={{ color: 'var(--text-secondary)', minWidth: 220 }}>{o.prompt}</td>
                      <td className="num">
                        <span className="meta-chip mono">{formatRank(o.lexicalBeforeRank)}</span>
                      </td>
                      <td className="num">
                        <span className="meta-chip mono">{formatRank(o.hybridBeforeRank)}</span>
                      </td>
                      <td className="num">
                        <span
                          className={`badge mono ${
                            o.hybridAfterRank === 1
                              ? 'badge-emerald'
                              : improved
                                ? 'badge-purple'
                                : 'badge-neutral'
                          }`}
                        >
                          {formatRank(o.hybridAfterRank)}
                          {improved && (
                            <>
                              {' '}
                              <ArrowRight size={10} /> Up
                            </>
                          )}
                        </span>
                      </td>
                      <td>
                        <div className="meta-chips">
                          {o.matchedConceptsAfter.length === 0 ? (
                            <span className="meta-chip">None</span>
                          ) : (
                            o.matchedConceptsAfter.map((c) => (
                              <span key={c} className="badge badge-purple">
                                {c}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${won ? 'badge-emerald' : 'badge-neutral'}`}>
                          {o.winnerAfter}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
