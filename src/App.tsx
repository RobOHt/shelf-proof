import { useMemo, useState } from 'react';
import {
  Activity,
  Camera,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  GitBranch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { LIVE_AUDIT_RECEIPTS, SKU_PRESETS } from './data/presets';
import { evaluateFiveCShelf } from './engine/shelfScorer';
import { analyzeAllAnswers } from './engine/answerIntegrity';
import type { SkuPreset } from './types';
import { ShelfPreflightView } from './components/ShelfPreflightView';
import { AnswerIntegrityView } from './components/AnswerIntegrityView';
import { CitationDriftView } from './components/CitationDriftView';
import { ActionBankQaView } from './components/ActionBankQaView';
import { EvalHarnessView } from './components/EvalHarnessView';
import { LiveAuditView } from './components/LiveAuditView';

export type TabId = 'preflight' | 'integrity' | 'drift' | 'action-bank' | 'evals' | 'audit';

function scoreTone(score: number): 'emerald' | 'amber' | 'rose' {
  if (score >= 80) return 'emerald';
  if (score >= 55) return 'amber';
  return 'rose';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('preflight');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SKU_PRESETS[0].id);
  const [presetOverrides, setPresetOverrides] = useState<Record<string, SkuPreset>>({});

  const basePreset = useMemo(
    () => SKU_PRESETS.find((p) => p.id === selectedPresetId) ?? SKU_PRESETS[0],
    [selectedPresetId],
  );

  const activePreset = presetOverrides[basePreset.id] ?? basePreset;
  const isModified = Boolean(presetOverrides[basePreset.id]);

  const scorecard = useMemo(() => evaluateFiveCShelf(activePreset), [activePreset]);
  const answerReports = useMemo(() => analyzeAllAnswers(activePreset), [activePreset]);

  const hallucinationCount = useMemo(
    () => answerReports.filter((r) => r.status === 'hallucination_detected').length,
    [answerReports],
  );

  const handleUpdatePreset = (next: SkuPreset) => {
    setPresetOverrides((prev) => ({
      ...prev,
      [next.id]: next,
    }));
  };

  const handleResetPreset = () => {
    setPresetOverrides((prev) => {
      const next = { ...prev };
      delete next[basePreset.id];
      return next;
    });
  };

  const jumpToAzomaDogfood = () => {
    setSelectedPresetId('azoma-dogfood');
    setActiveTab('preflight');
  };

  const pillTone = scoreTone(scorecard.overallScore);

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary Navigation">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <ShieldCheck size={18} strokeWidth={2.25} />
          </div>
          <div className="brand-text">
            <div className="brand-title-row">
              <span className="brand-name">ShelfProof</span>
              <span className="brand-for-tag">for Azoma</span>
            </div>
            <span className="brand-sub">5C Agentic Shelf &amp; Eval Studio</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section">
            <div className="nav-section-label">Shopping Agent Insights</div>
            <button
              type="button"
              className={`nav-item ${activeTab === 'preflight' ? 'active' : ''}`}
              onClick={() => setActiveTab('preflight')}
            >
              <Activity size={16} />
              <span className="nav-item-label">5C Shelf &amp; GEO Preflight</span>
              {scorecard.findings.length > 0 && (
                <span className={`nav-badge ${scorecard.overallScore < 65 ? 'rose' : 'neutral'}`}>
                  {scorecard.findings.length}
                </span>
              )}
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === 'integrity' ? 'active' : ''}`}
              onClick={() => setActiveTab('integrity')}
            >
              <ShieldAlert size={16} />
              <span className="nav-item-label">Answer Integrity (C4)</span>
              {hallucinationCount > 0 && <span className="nav-badge rose">{hallucinationCount}</span>}
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === 'drift' ? 'active' : ''}`}
              onClick={() => setActiveTab('drift')}
            >
              <GitBranch size={16} />
              <span className="nav-item-label">Citation Drift Lab</span>
            </button>
          </div>

          <div className="nav-section">
            <div className="nav-section-label">Agentic Modules</div>
            <button
              type="button"
              className={`nav-item ${activeTab === 'action-bank' ? 'active' : ''}`}
              onClick={() => setActiveTab('action-bank')}
            >
              <Wrench size={16} />
              <span className="nav-item-label">Action Bank QA &amp; Re-Run</span>
            </button>
          </div>

          <div className="nav-section">
            <div className="nav-section-label">Evaluation &amp; Receipts</div>
            <button
              type="button"
              className={`nav-item ${activeTab === 'evals' ? 'active' : ''}`}
              onClick={() => setActiveTab('evals')}
            >
              <FlaskConical size={16} />
              <span className="nav-item-label">48-Case Eval Harness</span>
              <span className="nav-badge purple">48</span>
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === 'audit' ? 'active' : ''}`}
              onClick={() => setActiveTab('audit')}
            >
              <Camera size={16} />
              <span className="nav-item-label">Live Azoma Audit (Dec 21–22)</span>
              <span className="nav-badge neutral">{LIVE_AUDIT_RECEIPTS.length}</span>
            </button>
          </div>
        </nav>

        <div className="sidebar-footer">
          <a
            className="footer-link"
            href="https://github.com/RobOHt/shelf-proof"
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={13} />
            <span>github.com/RobOHt/shelf-proof</span>
          </a>
          <div className="cli-hint" title="Run live non-destructive crawler & header verification">
            <Terminal size={12} />
            <span>$</span> npm run audit:live
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <label htmlFor="global-preset-select" className="preset-label">
              Active SKU / Scenario
            </label>
            <select
              id="global-preset-select"
              className="preset-select"
              value={selectedPresetId}
              onChange={(e) => setSelectedPresetId(e.target.value)}
            >
              {SKU_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
            {isModified && <span className="badge badge-purple">Live Edits</span>}
          </div>

          <div className="topbar-right">
            <div
              className={`score-pill ${pillTone} tabular`}
              title="Live 5C Agentic Shelf Score computed from active SKU state"
            >
              <span className="score-dot" />
              <span>Agentic Shelf Score: {scorecard.overallScore}/100</span>
            </div>

            <button
              type="button"
              className={`btn ${selectedPresetId === 'azoma-dogfood' && activeTab === 'preflight' ? 'btn-primary' : 'btn-soft-purple'}`}
              onClick={jumpToAzomaDogfood}
            >
              {selectedPresetId === 'azoma-dogfood' ? <CheckCircle2 size={14} /> : <Sparkles size={14} />}
              <span>Azoma Live Dogfooding Audit</span>
            </button>
          </div>
        </header>

        <main className="workspace-content">
          {activeTab === 'preflight' && (
            <ShelfPreflightView
              preset={activePreset}
              scorecard={scorecard}
              isModified={isModified}
              onUpdatePreset={handleUpdatePreset}
              onResetPreset={handleResetPreset}
              onJumpToIntegrity={() => setActiveTab('integrity')}
            />
          )}

          {activeTab === 'integrity' && <AnswerIntegrityView preset={activePreset} />}

          {activeTab === 'drift' && <CitationDriftView />}

          {activeTab === 'action-bank' && <ActionBankQaView preset={activePreset} />}

          {activeTab === 'evals' && <EvalHarnessView />}

          {activeTab === 'audit' && <LiveAuditView onJumpToAzomaPreset={jumpToAzomaDogfood} />}
        </main>
      </div>
    </div>
  );
}
