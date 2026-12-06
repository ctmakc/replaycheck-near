// HTML + JSON report. report.json is what gets hashed on-chain at delivery, so it is written
// first and the HTML is derived from it.
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256hex } from './near.js';
import { fmtNear, txUrl, accountUrl } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Writes report.json and returns its sha256. Call before delivery; add `onchain` later with writeHtml. */
export function writeReportJson(outDir, run) {
  const path = join(outDir, 'report.json');
  writeFileSync(path, JSON.stringify(run, null, 2));
  return sha256hex(readFileSync(path));
}

const CSS_FILE = new URL('../public/report.css', import.meta.url);
export const reportCss = () => readFileSync(CSS_FILE, 'utf8');

/**
 * Brings a report page to the current layout: current styles, a link bar back to the site, tables in a
 * scroll box (the long hashes wrap), screenshot sizes reserved, and the demo button on phones.
 * Idempotent; the server runs it on every report page, so reports written by older versions look the same.
 */
export function decorateReport(html) {
  let h = html.replace(/<style>[\s\S]*?<\/style>/, () => `<style>${reportCss()}</style>`);
  if (!/<html[\s>]/i.test(h)) h = h.replace(/^<!doctype html>/i, '<!doctype html><html lang="en">');
  if (!h.includes('class="rbar"')) h = h.replace('<h1>', '<header class="rbar"><a class="home" href="/">ReplayCheck on NEAR</a><a href="/how-it-works/">How it works</a><a href="https://github.com/ctmakc/replaycheck-near">Code</a></header>\n<h1>');
  if (!h.includes('class="tw"')) {
    h = h.replace(/<table>(\s*<tr><th>What<\/th>)/g, '<p class="hint">Swipe the table sideways for the memo and the transaction.</p><div class="tw"><table class="grid">$1')
      .replace(/<table>/g, '<div class="tw"><table class="kv">')
      .replace(/<\/table>/g, '</table></div>');
  }
  h = h.replace(/<img (?![^>]*\bwidth=)/g, '<img width="1280" height="800" loading="lazy" ');
  if (!h.includes('class="sticky"')) h += `
<div class="sticky" id="sticky"><a href="/">Run the paid demo <small>0.05 Ⓝ · testnet</small></a></div>
<script>(()=>{const b=document.getElementById('sticky');const f=()=>b.classList.toggle('on',scrollY>innerHeight*.6);addEventListener('scroll',f,{passive:true});f();})();</script>`;
  return h;
}

export function writeHtml(outDir, run, onchain = {}) {
  const total = run.receipts.reduce((a, r) => a + BigInt(r.amount), 0n);
  const rows = run.results.map((r) => `
  <section class="task ${r.status}">
    <h2><span class="badge">${r.status.toUpperCase()}</span> ${esc(r.name)}</h2>
    <p class="meta">${esc(r.startUrl)} → ${esc(r.final?.url || '')}</p>
    ${r.error ? `<p class="err">${esc(r.error)}</p>` : ''}
    <ul>${r.checks.map((c) => `<li class="${c.pass ? 'ok' : 'bad'}">${c.pass ? '✓' : '✗'} ${esc(c.type)}: ${esc(c.value)}${c.reason ? ` <em>— ${esc(c.reason)}</em>` : ''}</li>`).join('')}</ul>
    <div class="shots">${r.screenshots.map((s) => `<img src="${esc(r.id)}/${esc(s)}" alt="${esc(s)}" width="1280" height="800" loading="lazy">`).join('')}</div>
  </section>`).join('');
  const rec = run.receipts.map((r) => `<tr><td>${esc(r.label)}</td><td><a href="${esc(accountUrl(r.payTo))}">${esc(r.payTo)}</a></td><td>${esc(r.near)} Ⓝ</td><td><code>${esc(r.memo)}</code></td><td><a href="${esc(r.explorer)}">${esc(r.txHash.slice(0, 10))}…</a></td></tr>`).join('');
  const chain = onchain.jobId != null ? `
<h2 style="margin-top:28px;font-size:17px">On-chain job #${esc(onchain.jobId)}</h2>
<table>
<tr><th>Customer</th><td><a href="${esc(accountUrl(onchain.customer))}">${esc(onchain.customer)}</a></td></tr>
<tr><th>Escrow deposit</th><td>${esc(fmtNear(onchain.deposit || 0, 6))} Ⓝ</td></tr>
<tr><th>Task spec hash</th><td><code>${esc(onchain.specHash)}</code></td></tr>
<tr><th>Report hash (sha256 of report.json)</th><td><code>${esc(onchain.reportHash)}</code></td></tr>
${onchain.acceptTx ? `<tr><th>accept_job</th><td><a href="${esc(txUrl(onchain.acceptTx))}">${esc(onchain.acceptTx)}</a></td></tr>` : ''}
${onchain.deliverTx ? `<tr><th>deliver (pays the agent)</th><td><a href="${esc(txUrl(onchain.deliverTx))}">${esc(onchain.deliverTx)}</a></td></tr>` : ''}
</table>` : '';
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ReplayCheck report</title>
<style>${reportCss()}</style>
<h1>ReplayCheck · ${run.results.filter((r) => r.status === 'pass').length}/${run.results.length} tasks passed</h1>
<p class="meta">Run ${esc(run.runId)} · NEAR ${esc(run.network)} · agent <a href="${esc(accountUrl(run.agent))}">${esc(run.agent)}</a> · market <a href="${esc(accountUrl(run.contract))}">${esc(run.contract)}</a></p>
${rows}
<h2 style="margin-top:28px;font-size:17px">What the agent bought for this run (near402) · total ${esc(fmtNear(total, 6))} Ⓝ</h2>
<table><tr><th>What</th><th>From</th><th>Price</th><th>Memo</th><th>Payment tx</th></tr>${rec}</table>
${chain}`;
  writeFileSync(join(outDir, 'index.html'), decorateReport(html));
  return join(outDir, 'index.html');
}
