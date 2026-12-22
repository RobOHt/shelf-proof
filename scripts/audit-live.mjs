#!/usr/bin/env node
/**
 * ShelfProof Live Technical GEO & Dogfooding CLI Auditor
 * Runs non-destructive HTTP/HTML checks against public pages (defaults to azoma.ai)
 * to reproduce llms.txt redirect/DNS failures, JS-only shells, and title/H2 entity collisions.
 *
 * Usage:
 *   node scripts/audit-live.mjs
 *   node scripts/audit-live.mjs --base https://www.azoma.ai
 */

import dns from 'node:dns/promises';

const args = process.argv.slice(2);
const baseIdx = args.indexOf('--base');
const baseUrl = (baseIdx >= 0 && args[baseIdx + 1] ? args[baseIdx + 1] : 'https://www.azoma.ai').replace(/\/$/, '');

async function fetchRaw(url) {
  const start = Date.now();
  const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': 'ShelfProof-Audit/1.0' } });
  const body = await res.text();
  return {
    url,
    status: res.status,
    location: res.headers.get('location'),
    bytes: Buffer.byteLength(body, 'utf8'),
    elapsedMs: Date.now() - start,
    body,
  };
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '(none)';
}

async function checkLlmsTxt(base) {
  const url = `${base}/llms.txt`;
  const r = await fetchRaw(url);
  let targetDnsOk = null;
  if (r.location) {
    try {
      const host = new URL(r.location, base).hostname;
      await dns.lookup(host);
      targetDnsOk = true;
    } catch {
      targetDnsOk = false;
    }
  }
  const pass = r.status === 200 && r.bytes > 40;
  return {
    check: 'llms.txt',
    url,
    status: r.status,
    redirectTarget: r.location,
    targetDnsOk,
    pass,
    summary: pass
      ? `PASS: HTTP 200 (${r.bytes} bytes)`
      : `FAIL: HTTP ${r.status}${r.location ? ` -> ${r.location} (DNS=${targetDnsOk ? 'OK' : 'NO_DNS'})` : ''}`,
  };
}

async function checkPage(url, expectedSubstring, forbiddenSubstring, emptyMarker = null) {
  const r = await fetchRaw(url);
  const title = extractTitle(r.body);
  const hasExpected = expectedSubstring ? title.toLowerCase().includes(expectedSubstring.toLowerCase()) : true;
  const hasForbidden = forbiddenSubstring ? r.body.toLowerCase().includes(forbiddenSubstring.toLowerCase()) : false;
  const hasEmptyMarker = emptyMarker ? r.body.toLowerCase().includes(emptyMarker.toLowerCase()) : false;
  const jsShellSuspect = r.bytes < 100_000;
  const pass = r.status === 200 && hasExpected && !hasForbidden && !hasEmptyMarker && !jsShellSuspect;
  return {
    check: new URL(url).pathname,
    url,
    status: r.status,
    bytes: r.bytes,
    title,
    jsShellSuspect,
    hasForbidden,
    pass,
    summary: pass
      ? `PASS: HTTP 200, ${r.bytes}B SSR, title="${title}"`
      : `FAIL: HTTP ${r.status}, ${r.bytes}B, title="${title}"${jsShellSuspect ? ' [JS-shell suspect]' : ''}${hasForbidden ? ` [leaked entity: ${forbiddenSubstring}]` : ''}${hasEmptyMarker ? ` [empty CMS collection: "${emptyMarker}"]` : ''}`,
  };
}

async function main() {
  console.log(`\nShelfProof Live Technical GEO Audit -> ${baseUrl}\n${'='.repeat(64)}`);
  const results = [];
  results.push(await checkLlmsTxt(baseUrl));
  if (baseUrl.includes('azoma.ai')) {
    results.push(await checkPage(`${baseUrl}/agents/shopify-soph`, 'Soph', 'Instacart Clementine'));
    results.push(await checkPage(`${baseUrl}/agents/google-ai-mode`, 'AI Mode', null));
    results.push(await checkPage(`${baseUrl}/changelog`, 'changelog', null, 'No items'));
  } else {
    results.push(await checkPage(baseUrl, null, null));
  }

  for (const r of results) {
    console.log(`[${r.pass ? 'PASS' : 'FAIL'}] ${r.check.padEnd(26)} ${r.summary}`);
  }
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\nSummary: ${results.length - failed}/${results.length} checks passed, ${failed} issue(s) found.\n`);
}

main().catch((err) => {
  console.error('Audit error:', err);
  process.exit(1);
});
