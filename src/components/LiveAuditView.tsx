import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Maximize2,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { LIVE_AUDIT_RECEIPTS } from '../data/presets';
import type { LiveAuditReceipt } from '../types';

interface LiveAuditViewProps {
  onJumpToAzomaPreset: () => void;
}

function getHttpTraceLines(receiptId: string): Array<{ kind: 'cmd' | 'err' | 'warn' | 'info'; text: string }> {
  if (receiptId === 'receipt-2') {
    return [
      { kind: 'cmd', text: '$ curl -i https://www.azoma.ai/llms.txt' },
      { kind: 'warn', text: 'HTTP/2 308 Permanent Redirect' },
      { kind: 'info', text: 'location: https://root.azoma.ai/llms.txt' },
      { kind: 'err', text: 'DNS lookup root.azoma.ai -> ENOTFOUND (NO_DNS)' },
      { kind: 'err', text: 'GET https://www.azoma.ai/llms-full.txt -> HTTP/2 404 Not Found' },
    ];
  }
  return [
    { kind: 'cmd', text: '$ curl -s https://www.azoma.ai/agents/google-ai-mode | wc -c' },
    { kind: 'warn', text: 'Raw HTML payload: 46,858 bytes (vs 870–1,120 KB on peer SSR routes)' },
    { kind: 'err', text: '<title>: Generic fallback "Azoma: End-to-End Generative Engine Optimization..."' },
    { kind: 'info', text: 'Non-JS AI crawlers receive hydrated shell without page-specific SSR copy.' },
  ];
}

export function LiveAuditView({ onJumpToAzomaPreset }: LiveAuditViewProps) {
  const [lightbox, setLightbox] = useState<LiveAuditReceipt | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const criticalCount = LIVE_AUDIT_RECEIPTS.filter((r) => r.severity === 'critical').length;
  const warningCount = LIVE_AUDIT_RECEIPTS.filter((r) => r.severity === 'warning').length;

  return (
    <>
      <div className="view-header">
        <div>
          <h1 className="view-title">Live Azoma Dogfooding Audit Receipts (Dec 21–22, 2026)</h1>
          <p className="view-subtitle">
            Six verified production findings captured hands-on across app.azoma.ai, demo.azoma.ai, ecomtent.ai, azoma.ai/llms.txt, /agents/*, help.azoma.ai &amp; /changelog
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onJumpToAzomaPreset}>
          <Sparkles size={14} />
          <span>Open Azoma Live Dogfooding Preset in 5C Preflight</span>
          <ArrowUpRight size={14} />
        </button>
      </div>

      {/* Audit Summary Banner */}
      <div className="banner banner-purple">
        <div className="banner-content">
          <Camera size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="banner-title">
              Reproducible Live Evidence: {criticalCount} Critical + {warningCount} Warning Findings Verified
            </div>
            <div className="banner-desc">
              Every receipt below was captured directly from public Azoma surfaces and Auth0 sign-up flows on Dec 21–22, 2026. Click any screenshot to inspect full-resolution evidence, or reproduce HTTP checks locally via <span className="mono">npm run audit:live</span>.
            </div>
          </div>
        </div>
        <div className="cli-hint" style={{ background: '#ffffff' }}>
          <Terminal size={12} />
          <span>$</span> npm run audit:live
        </div>
      </div>

      {/* 6 Verified Findings Grid */}
      <div className="receipt-grid">
        {LIVE_AUDIT_RECEIPTS.map((receipt, index) => {
          const imgSrc = receipt.screenshotFile ? `./${receipt.screenshotFile}` : null;
          return (
            <article key={receipt.id} className="receipt-card">
              <div className="card-header">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div className="finding-badges">
                      <span className={`badge ${receipt.severity === 'critical' ? 'badge-rose' : 'badge-amber'}`}>
                        <ShieldAlert size={11} />
                        {receipt.severity === 'critical' ? 'Critical' : 'Warning'}
                      </span>
                      <span className="badge badge-purple">{receipt.pillar}</span>
                    </div>
                    <span className="meta-chip mono">
                      #{index + 1} · {receipt.capturedDate}
                    </span>
                  </div>
                  <h2 className="card-title" style={{ marginTop: 2 }}>
                    {receipt.title}
                  </h2>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--primary)', wordBreak: 'break-all' }}>
                    {receipt.surface}
                  </div>
                </div>
              </div>

              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                <div className="spec-row" style={{ background: '#fff9f9', borderColor: 'var(--rose-border)' }}>
                  <span className="kpi-label" style={{ color: 'var(--rose)' }}>
                    Observed Live
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{receipt.observed}</span>
                </div>

                <div className="spec-row" style={{ background: 'var(--emerald-bg)', borderColor: 'var(--emerald-border)' }}>
                  <span className="kpi-label" style={{ color: 'var(--emerald)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={12} /> Expected Canonical Standard
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{receipt.expected}</span>
                </div>
              </div>

              {imgSrc ? (
                <div
                  className="receipt-media"
                  role="button"
                  tabIndex={0}
                  aria-label={`Zoom screenshot for ${receipt.title}`}
                  onClick={() => setLightbox(receipt)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setLightbox(receipt);
                    }
                  }}
                >
                  <img src={imgSrc} alt={receipt.title} loading="lazy" />
                  <span className="receipt-zoom-chip">
                    <Maximize2 size={11} /> Click to zoom
                  </span>
                </div>
              ) : (
                <div className="http-trace-card" aria-label="Verified HTTP trace">
                  {getHttpTraceLines(receipt.id).map((line, i) => (
                    <div
                      key={i}
                      className={
                        line.kind === 'cmd'
                          ? 'trace-cmd'
                          : line.kind === 'err'
                            ? 'trace-err'
                            : line.kind === 'warn'
                              ? 'trace-warn'
                              : ''
                      }
                    >
                      {line.text}
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Lightbox Modal */}
      {lightbox && lightbox.screenshotFile && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={() => setLightbox(null)}
        >
          <div className="lightbox-panel" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className={`badge ${lightbox.severity === 'critical' ? 'badge-rose' : 'badge-amber'}`}>
                    {lightbox.severity === 'critical' ? 'Critical' : 'Warning'}
                  </span>
                  <h3 className="card-title">{lightbox.title}</h3>
                </div>
                <p className="card-subtitle mono" style={{ marginTop: 3 }}>
                  {lightbox.surface} · Captured {lightbox.capturedDate}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setLightbox(null)}
                aria-label="Close screenshot modal"
              >
                <X size={14} />
                <span>Close</span>
              </button>
            </div>
            <div className="lightbox-img-wrap">
              <img src={`./${lightbox.screenshotFile}`} alt={lightbox.title} />
            </div>
            <div className="card-body" style={{ padding: '12px 18px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <strong>Verified Finding:</strong> {lightbox.observed}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
