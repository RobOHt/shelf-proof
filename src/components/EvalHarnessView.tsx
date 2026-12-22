import { Fragment, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FlaskConical,
  Play,
  XCircle,
} from 'lucide-react';
import { runFullEvalHarness } from '../engine/evalHarness';
import type { EvalCaseResult, EvalSuiteSummary } from '../types';

type StatusFilter = 'ALL' | 'BASELINE_MISSED' | 'FAILED';

export function EvalHarnessView() {
  const [summary, setSummary] = useState<EvalSuiteSummary>(() => runFullEvalHarness());
  const [runCount, setRunCount] = useState<number>(1);
  const [suiteFilter, setSuiteFilter] = useState<'ALL' | EvalCaseResult['suite']>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const handleRerun = () => {
    setSummary(runFullEvalHarness());
    setRunCount((c) => c + 1);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredCases = useMemo(
    () =>
      summary.cases.filter((c) => {
        if (suiteFilter !== 'ALL' && c.suite !== suiteFilter) return false;
        if (statusFilter === 'BASELINE_MISSED' && c.baselinePassed) return false;
        if (statusFilter === 'FAILED' && c.shelfProofPassed) return false;
        return true;
      }),
    [summary.cases, suiteFilter, statusFilter],
  );

  const baselineMissedCount = useMemo(
    () => summary.cases.filter((c) => !c.baselinePassed).length,
    [summary.cases],
  );

  const shelfProofFailedCount = useMemo(
    () => summary.cases.filter((c) => !c.shelfProofPassed).length,
    [summary.cases],
  );

  return (
    <>
      <div className="view-header">
        <div>
          <h1 className="view-title">48-Case Deterministic Eval Harness</h1>
          <p className="view-subtitle">
            Reproducible benchmark comparing Naive Baselines (HTTP-200, Sentiment, Lexical-Only) against ShelfProof across 5 suites
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="meta-chip mono tabular">Run #{runCount}</span>
          <button type="button" className="btn btn-primary" onClick={handleRerun}>
            <Play size={14} />
            <span>Re-run 48-Case Suite</span>
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="kpi-grid-4">
        <div className="kpi-card">
          <span className="kpi-label">Total Benchmark Cases</span>
          <div className="kpi-value-row">
            <span className="kpi-value">{summary.totalCases}</span>
            <span className="kpi-meta">across {summary.bySuite.length} suites</span>
          </div>
          <span className="kpi-meta">Zero external LLM flakiness</span>
        </div>

        <div className="kpi-card highlight-rose">
          <span className="kpi-label">Naive Baseline Pass Rate</span>
          <div className="kpi-value-row">
            <span className="kpi-value rose">{summary.baselinePassRatePct}%</span>
            <span className="kpi-meta tabular">
              ({summary.baselinePassed}/{summary.totalCases})
            </span>
          </div>
          <span className="kpi-meta">{baselineMissedCount} defects silently missed</span>
        </div>

        <div className="kpi-card highlight-emerald">
          <span className="kpi-label">ShelfProof Engine Pass Rate</span>
          <div className="kpi-value-row">
            <span className="kpi-value emerald">{summary.shelfProofPassRatePct}%</span>
            <span className="kpi-meta tabular">
              ({summary.shelfProofPassed}/{summary.totalCases})
            </span>
          </div>
          <span className="kpi-meta">
            +{(summary.shelfProofPassRatePct - summary.baselinePassRatePct).toFixed(1)} pp vs naive baseline
          </span>
        </div>

        <div className="kpi-card highlight-purple">
          <span className="kpi-label">Suite Execution Latency</span>
          <div className="kpi-value-row">
            <span className="kpi-value purple">{summary.totalDurationMs} ms</span>
            <Clock size={16} color="var(--primary)" />
          </div>
          <span className="kpi-meta">In-browser deterministic run</span>
        </div>
      </div>

      {/* Per-Suite Breakdown Bars */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <FlaskConical size={16} color="var(--primary)" />
            <div>
              <h2 className="card-title">Per-Suite Pass Rate Comparison</h2>
              <p className="card-subtitle">Naive Baseline (slate) vs ShelfProof Engine (Azoma purple / emerald)</p>
            </div>
          </div>
          <div className="meta-chips">
            <span className="badge badge-neutral">Naive Baseline</span>
            <span className="badge badge-purple">ShelfProof Engine</span>
          </div>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {summary.bySuite.map((s) => {
            const basePct = Math.round((s.baselinePassed / Math.max(1, s.total)) * 100);
            const spPct = Math.round((s.shelfProofPassed / Math.max(1, s.total)) * 100);
            return (
              <div key={s.suite} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setSuiteFilter((cur) => (cur === s.suite ? 'ALL' : s.suite))}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      fontWeight: 600,
                      fontSize: 13,
                      color: suiteFilter === s.suite ? 'var(--primary)' : 'var(--text-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    {s.suite}
                  </button>
                  <div className="meta-chips tabular">
                    <span className="meta-chip">
                      Baseline: <strong>{s.baselinePassed}/{s.total}</strong> ({basePct}%)
                    </span>
                    <span className="badge badge-emerald">
                      ShelfProof: {s.shelfProofPassed}/{s.total} ({spPct}%)
                    </span>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div className="progress-track" title={`Naive Baseline: ${basePct}%`}>
                    <div className="progress-fill slate" style={{ width: `${basePct}%` }} />
                  </div>
                  <div className="progress-track" title={`ShelfProof: ${spPct}%`}>
                    <div
                      className={`progress-fill ${spPct === 100 ? 'emerald' : 'purple'}`}
                      style={{ width: `${spPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Filterable Case Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Eval Case Ledger ({filteredCases.length} / {summary.totalCases})
            </h2>
            <p className="card-subtitle">Click any row to inspect expected behavior, baseline failure mode, and ShelfProof evidence</p>
          </div>
          <div className="tab-strip">
            <button
              type="button"
              className={`tab-pill ${statusFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ALL')}
            >
              All ({summary.totalCases})
            </button>
            <button
              type="button"
              className={`tab-pill ${statusFilter === 'BASELINE_MISSED' ? 'active' : ''}`}
              onClick={() => setStatusFilter('BASELINE_MISSED')}
            >
              Baseline Missed ({baselineMissedCount})
            </button>
            <button
              type="button"
              className={`tab-pill ${statusFilter === 'FAILED' ? 'active' : ''}`}
              onClick={() => setStatusFilter('FAILED')}
            >
              Failed ({shelfProofFailedCount})
            </button>
          </div>
        </div>

        <div className="card-body" style={{ padding: '10px 18px', borderBottom: '1px solid var(--border)', background: 'var(--bg-subtle)' }}>
          <div className="tab-strip">
            <button
              type="button"
              className={`btn btn-sm ${suiteFilter === 'ALL' ? 'btn-primary' : ''}`}
              onClick={() => setSuiteFilter('ALL')}
            >
              All Suites
            </button>
            {summary.bySuite.map((s) => (
              <button
                key={s.suite}
                type="button"
                className={`btn btn-sm ${suiteFilter === s.suite ? 'btn-primary' : ''}`}
                onClick={() => setSuiteFilter(s.suite)}
              >
                {s.suite} ({s.total})
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 34 }} />
                <th>ID</th>
                <th>Suite</th>
                <th>Case Title</th>
                <th>Naive Baseline</th>
                <th>ShelfProof</th>
                <th className="num">Latency</th>
              </tr>
            </thead>
            <tbody>
              {filteredCases.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No eval cases match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredCases.map((c) => {
                  const isOpen = expandedIds.has(c.id);
                  return (
                    <Fragment key={c.id}>
                      <tr onClick={() => toggleExpand(c.id)} style={{ cursor: 'pointer' }}>
                        <td>
                          {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </td>
                        <td className="mono" style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {c.id}
                        </td>
                        <td>
                          <span className="meta-chip">{c.suite}</span>
                        </td>
                        <td style={{ fontWeight: 500 }}>{c.title}</td>
                        <td>
                          {c.baselinePassed ? (
                            <span className="badge badge-neutral">Pass</span>
                          ) : (
                            <span className="badge badge-rose">
                              <XCircle size={12} /> Missed
                            </span>
                          )}
                        </td>
                        <td>
                          {c.shelfProofPassed ? (
                            <span className="badge badge-emerald">
                              <CheckCircle2 size={12} /> Pass
                            </span>
                          ) : (
                            <span className="badge badge-rose">
                              <XCircle size={12} /> Fail
                            </span>
                          )}
                        </td>
                        <td className="num mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {c.durationMs.toFixed(2)} ms
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={7} className="expand-detail-cell">
                            <div className="grid-2" style={{ gap: 12 }}>
                              <div className="spec-row">
                                <span className="kpi-label">Scenario Description</span>
                                <span style={{ fontSize: 12.5 }}>{c.description}</span>
                              </div>
                              <div className="spec-row">
                                <span className="kpi-label">Expected Behavior</span>
                                <span style={{ fontSize: 12.5 }}>{c.expected}</span>
                              </div>
                              <div
                                className="spec-row"
                                style={{
                                  borderColor: c.baselinePassed ? 'var(--border)' : 'var(--rose-border)',
                                  background: c.baselinePassed ? 'var(--bg-subtle)' : '#fff8f8',
                                }}
                              >
                                <span className="kpi-label">Naive Baseline Observation</span>
                                <span className="mono" style={{ fontSize: 12 }}>
                                  {c.baselineNote}
                                </span>
                              </div>
                              <div
                                className="spec-row"
                                style={{
                                  borderColor: c.shelfProofPassed ? 'var(--emerald-border)' : 'var(--rose-border)',
                                  background: c.shelfProofPassed ? 'var(--emerald-bg)' : '#fff8f8',
                                }}
                              >
                                <span className="kpi-label">ShelfProof Engine Verification</span>
                                <span className="mono" style={{ fontSize: 12 }}>
                                  {c.shelfProofNote}
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
