import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { CITATION_DRIFT_SCENARIOS } from '../data/presets';
import { analyzeCitationDrift } from '../engine/citationDrift';
import type { CitationCategoryMetrics } from '../types';

function signedPp(val: number): string {
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(2)} pp`;
}

function ppTone(val: number): 'emerald' | 'rose' | 'neutral' {
  if (val > 0.15) return 'emerald';
  if (val < -0.15) return 'rose';
  return 'neutral';
}

export function CitationDriftView() {
  const [scenarioId, setScenarioId] = useState<string>(CITATION_DRIFT_SCENARIOS[0].id);
  const [overrides, setOverrides] = useState<Record<string, CitationCategoryMetrics[]>>({});

  const baseScenario = useMemo(
    () => CITATION_DRIFT_SCENARIOS.find((s) => s.id === scenarioId) ?? CITATION_DRIFT_SCENARIOS[0],
    [scenarioId],
  );

  const categories = overrides[baseScenario.id] ?? baseScenario.categories;
  const isModified = Boolean(overrides[baseScenario.id]);

  const report = useMemo(
    () =>
      analyzeCitationDrift({
        ...baseScenario,
        categories,
      }),
    [baseScenario, categories],
  );

  const totalWeightAfter = useMemo(
    () => categories.reduce((sum, c) => sum + c.weightAfter, 0),
    [categories],
  );

  const updateCategory = (
    idx: number,
    field: 'weightAfter' | 'brandShareAfter' | 'competitorVelocity',
    value: number,
  ) => {
    const safeVal = Number.isNaN(value) ? 0 : value;
    const clamped =
      field === 'competitorVelocity'
        ? Math.max(-20, Math.min(20, safeVal))
        : Math.max(0, Math.min(100, safeVal));

    const next = categories.map((c, i) => (i === idx ? { ...c, [field]: clamped } : c));
    setOverrides((prev) => ({
      ...prev,
      [baseScenario.id]: next,
    }));
  };

  const handleReset = () => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[baseScenario.id];
      return next;
    });
  };

  const attributionBars = [
    {
      label: 'Engine Retrieval Drift',
      value: report.engineDriftPp,
      color: '#6d4aff',
      isDominant: report.dominantCause === 'Engine Retrieval Drift',
    },
    {
      label: 'Competitor Displacement',
      value: report.competitorDisplacementPp,
      color: '#d97706',
      isDominant: report.dominantCause === 'Competitor Displacement',
    },
    {
      label: 'Own SKU / Site Readiness',
      value: report.ownReadinessPp,
      color: '#059669',
      isDominant: report.dominantCause === 'Own SKU/Site Readiness',
    },
  ];
  const maxAttrMag = Math.max(1, ...attributionBars.map((b) => Math.abs(b.value)));

  return (
    <>
      <div className="view-header">
        <div>
          <h1 className="view-title">Citation Drift Attribution Lab (Oaxaca-Blinder / Shapley)</h1>
          <p className="view-subtitle">
            Decompose AI Share-of-Voice swings into Engine Retrieval Drift vs Competitor Displacement vs Own SKU Readiness with zero residual error
          </p>
        </div>
        <span className="badge badge-emerald mono">
          <CheckCircle2 size={12} /> Conservation Error: {report.conservationErrorPp.toFixed(2)} pp
        </span>
      </div>

      {/* Scenario Switcher */}
      <div className="scenario-grid" role="tablist" aria-label="Citation Drift Scenarios">
        {CITATION_DRIFT_SCENARIOS.map((sc) => {
          const active = sc.id === baseScenario.id;
          return (
            <button
              key={sc.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`scenario-card ${active ? 'active' : ''}`}
              onClick={() => setScenarioId(sc.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className={`badge ${active ? 'badge-purple' : 'badge-neutral'}`}>{sc.agentLabel}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sc.periodLabel}</span>
              </div>
              <div className="scenario-title">{sc.title}</div>
              <div className="scenario-sub">{sc.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Oaxaca-Blinder Attribution KPI Summary */}
      <div className="kpi-grid-5">
        <div className="kpi-card">
          <span className="kpi-label">Total SOV Delta</span>
          <div className="kpi-value-row">
            <span className={`kpi-value ${report.totalDeltaPp >= 0 ? 'emerald' : 'rose'}`}>
              {signedPp(report.totalDeltaPp)}
            </span>
          </div>
          <span className="kpi-meta tabular">
            {report.sovBeforePct.toFixed(2)}% -&gt; {report.sovAfterPct.toFixed(2)}%
          </span>
        </div>

        <div className={`kpi-card ${report.dominantCause === 'Engine Retrieval Drift' ? 'highlight-purple' : ''}`}>
          <span className="kpi-label">Engine Retrieval Drift</span>
          <div className="kpi-value-row">
            <span className={`kpi-value ${report.engineDriftPp >= 0 ? 'emerald' : 'rose'}`}>
              {signedPp(report.engineDriftPp)}
            </span>
          </div>
          <span className="kpi-meta">Weight shift Δw · avg(s)</span>
        </div>

        <div className={`kpi-card ${report.dominantCause === 'Competitor Displacement' ? 'highlight-rose' : ''}`}>
          <span className="kpi-label">Competitor Displacement</span>
          <div className="kpi-value-row">
            <span className={`kpi-value ${report.competitorDisplacementPp >= 0 ? 'emerald' : 'rose'}`}>
              {signedPp(report.competitorDisplacementPp)}
            </span>
          </div>
          <span className="kpi-meta">Rival velocity pressure</span>
        </div>

        <div className={`kpi-card ${report.dominantCause === 'Own SKU/Site Readiness' ? 'highlight-rose' : ''}`}>
          <span className="kpi-label">Own SKU / Site Readiness</span>
          <div className="kpi-value-row">
            <span className={`kpi-value ${report.ownReadinessPp >= 0 ? 'emerald' : 'rose'}`}>
              {signedPp(report.ownReadinessPp)}
            </span>
          </div>
          <span className="kpi-meta">First-party PDP/schema delta</span>
        </div>

        <div className="kpi-card highlight-emerald">
          <span className="kpi-label">Conservation Error</span>
          <div className="kpi-value-row">
            <span className="kpi-value emerald">{report.conservationErrorPp.toFixed(2)} pp</span>
          </div>
          <span className="kpi-meta">Exact Shapley identity</span>
        </div>
      </div>

      {/* Dominant Cause + Naive Misdiagnosis Callout + Decomposition Bars */}
      <div className="grid-2-weighted">
        <div className="banner banner-amber" style={{ alignItems: 'flex-start' }}>
          <div className="banner-content">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                <span className="badge badge-purple">Dominant Cause: {report.dominantCause}</span>
                <span className="badge badge-amber">Naive Dashboard Misdiagnosis</span>
              </div>
              <div className="banner-title">{report.naiveMisdiagnosis}</div>
              <div className="banner-desc" style={{ marginTop: 6 }}>
                <strong>Data Source:</strong> {baseScenario.sourceNote}
              </div>
            </div>
          </div>
        </div>

        <section className="card">
          <div className="card-header" style={{ padding: '11px 16px' }}>
            <div className="card-title-group">
              <GitBranch size={15} color="var(--primary)" />
              <h2 className="card-title">Shapley Factor Magnitude</h2>
            </div>
            <span className="meta-chip mono">Σ = {signedPp(report.totalDeltaPp)}</span>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {attributionBars.map((bar) => {
              const pct = Math.min(100, (Math.abs(bar.value) / maxAttrMag) * 100);
              return (
                <div key={bar.label} className="pillar-row">
                  <div className="pillar-row-head">
                    <span className="pillar-name">
                      {bar.label}{' '}
                      {bar.isDominant && (
                        <span className="badge badge-purple" style={{ marginLeft: 4 }}>
                          Dominant
                        </span>
                      )}
                    </span>
                    <span
                      className="pillar-score mono"
                      style={{ color: bar.value >= 0 ? 'var(--emerald)' : 'var(--rose)' }}
                    >
                      {signedPp(bar.value)}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${pct}%`,
                        background: bar.value < 0 ? 'var(--rose)' : bar.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Interactive Category Sliders & Attribution Table */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <SlidersHorizontal size={15} color="var(--primary)" />
            <div>
              <h2 className="card-title">Interactive Source-Category Drift Simulator &amp; Attribution Table</h2>
              <p className="card-subtitle">
                Adjust Weight After %, Brand Share After %, or Competitor Velocity (weights auto-normalize to 100%)
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="meta-chip mono tabular">Raw Weight After Sum: {totalWeightAfter.toFixed(1)}%</span>
            <button type="button" className="btn btn-sm" onClick={handleReset} disabled={!isModified}>
              <RotateCcw size={13} />
              <span>Reset Scenario</span>
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Citation Source Category</th>
                <th className="num">Wt Before</th>
                <th>Weight After %</th>
                <th className="num">Share Before</th>
                <th>Brand Share After %</th>
                <th>Comp Velocity</th>
                <th className="num">Engine Drift</th>
                <th className="num">Comp. Disp.</th>
                <th className="num">Own Read.</th>
                <th className="num">Total Δ</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat, idx) => {
                const row = report.categoryBreakdown[idx];
                return (
                  <tr key={cat.category}>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{cat.label}</td>
                    <td className="num mono">{cat.weightBefore.toFixed(1)}%</td>
                    <td>
                      <div className="slider-cell">
                        <input
                          type="range"
                          min={0}
                          max={70}
                          step={0.5}
                          aria-label={`${cat.label} Weight After`}
                          value={cat.weightAfter}
                          onChange={(e) => updateCategory(idx, 'weightAfter', Number(e.target.value))}
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          className="mini-num-input"
                          aria-label={`${cat.label} Weight After number`}
                          value={cat.weightAfter}
                          onChange={(e) => updateCategory(idx, 'weightAfter', Number(e.target.value))}
                        />
                      </div>
                    </td>
                    <td className="num mono">{cat.brandShareBefore.toFixed(1)}%</td>
                    <td>
                      <div className="slider-cell">
                        <input
                          type="range"
                          min={0}
                          max={80}
                          step={0.5}
                          aria-label={`${cat.label} Brand Share After`}
                          value={cat.brandShareAfter}
                          onChange={(e) => updateCategory(idx, 'brandShareAfter', Number(e.target.value))}
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          className="mini-num-input"
                          aria-label={`${cat.label} Brand Share After number`}
                          value={cat.brandShareAfter}
                          onChange={(e) => updateCategory(idx, 'brandShareAfter', Number(e.target.value))}
                        />
                      </div>
                    </td>
                    <td>
                      <div className="slider-cell" style={{ minWidth: 120 }}>
                        <input
                          type="range"
                          min={-20}
                          max={20}
                          step={1}
                          aria-label={`${cat.label} Competitor Velocity`}
                          value={cat.competitorVelocity}
                          onChange={(e) => updateCategory(idx, 'competitorVelocity', Number(e.target.value))}
                        />
                        <input
                          type="number"
                          min={-20}
                          max={20}
                          step={1}
                          className="mini-num-input"
                          style={{ width: 48 }}
                          aria-label={`${cat.label} Competitor Velocity number`}
                          value={cat.competitorVelocity}
                          onChange={(e) => updateCategory(idx, 'competitorVelocity', Number(e.target.value))}
                        />
                      </div>
                    </td>
                    <td className="num mono">
                      <span className={`badge badge-${ppTone(row.engineDriftPp)}`}>{signedPp(row.engineDriftPp)}</span>
                    </td>
                    <td className="num mono">
                      <span className={`badge badge-${ppTone(row.competitorEffectPp)}`}>
                        {signedPp(row.competitorEffectPp)}
                      </span>
                    </td>
                    <td className="num mono">
                      <span className={`badge badge-${ppTone(row.ownReadinessEffectPp)}`}>
                        {signedPp(row.ownReadinessEffectPp)}
                      </span>
                    </td>
                    <td className="num mono" style={{ fontWeight: 700 }}>
                      {signedPp(row.totalDeltaPp)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dynamic Re-Prioritized Action Bank */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <TrendingUp size={16} color="var(--primary)" />
            <div>
              <h2 className="card-title">Dynamic Re-Prioritized Action Bank</h2>
              <p className="card-subtitle">
                Automatically re-ranked by marginal expected SOV headroom under the new engine citation mix
              </p>
            </div>
          </div>
          <span className="badge badge-purple">Ranked by Expected SOV Lift</span>
        </div>
        <div className="card-body">
          <div className="grid-2">
            {report.reprioritizedActions.map((item) => (
              <div
                key={item.category}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '13px 15px',
                  background: item.rank === 1 ? '#faf8ff' : '#ffffff',
                  borderColor: item.rank === 1 ? 'var(--primary-border)' : 'var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className={`badge ${item.rank === 1 ? 'badge-purple' : 'badge-neutral'} tabular`}>
                      #{item.rank} Priority
                    </span>
                    <strong style={{ fontSize: 13.5 }}>{item.category}</strong>
                  </div>
                  <span className="badge badge-emerald mono">+{item.expectedImpactPp.toFixed(2)} pp est.</span>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>{item.action}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
