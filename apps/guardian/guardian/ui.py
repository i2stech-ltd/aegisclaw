"""Dependency-free Mission Control UI served by the Guardian.

This is intentionally a thin read-over-HTTP dashboard, not a replacement for a
product-grade Next.js app. It visualises the authoritative Guardian APIs and
never embeds a token: the operator pastes the appropriate scoped token at runtime.
"""

from __future__ import annotations

HTML = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AEGIS Mission Control</title>
<style>
  :root { color-scheme: dark; --bg:#0b1020; --panel:#151d33; --ink:#e7ecff; --muted:#9aa7c7; --ok:#63e6a8; --bad:#ff7b7b; --warn:#ffd166; }
  body { margin:0; font:14px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace; background:var(--bg); color:var(--ink); }
  header { padding:18px 24px; border-bottom:1px solid #263252; display:flex; gap:16px; align-items:center; flex-wrap:wrap; }
  h1 { font-size:18px; margin:0; letter-spacing:.04em; }
  input { background:#0d1428; color:var(--ink); border:1px solid #33446f; border-radius:6px; padding:8px 10px; min-width:280px; }
  main { padding:20px 24px; display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:16px; }
  section { background:var(--panel); border:1px solid #263252; border-radius:10px; padding:16px; min-height:120px; }
  h2 { font-size:13px; text-transform:uppercase; letter-spacing:.1em; color:var(--muted); margin:0 0 12px; }
  .row { border-top:1px solid #263252; padding:8px 0; }
  .row:first-of-type { border-top:0; }
  .mono { word-break:break-all; }
  .ok { color:var(--ok); } .bad { color:var(--bad); } .warn { color:var(--warn); }
  button { cursor:pointer; background:#24345d; color:var(--ink); border:1px solid #3a4f83; border-radius:5px; padding:5px 9px; font:inherit; }
  button.danger { background:#4a2230; border-color:#7b344a; }
  .pill { display:inline-block; padding:1px 7px; border-radius:999px; border:1px solid #33446f; margin-right:6px; }
  #status { color:var(--muted); }
</style>
</head>
<body>
<header>
  <h1>AEGIS · MISSION CONTROL</h1>
  <input id="token" type="password" autocomplete="off" placeholder="Guardian read token (approver token to decide)">
  <span id="status">not loaded</span>
</header>
<main>
  <section><h2>Service</h2><div id="service"></div></section>
  <section><h2>Ledger &amp; anchors</h2><div id="ledger"></div></section>
  <section><h2>Pending approvals</h2><div id="approvals"></div></section>
  <section><h2>Missions</h2><div id="missions"></div></section>
  <section><h2>Recent runs</h2><div id="runs"></div></section>
  <section><h2>Providers</h2><div id="providers"></div></section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const api = async (path, options = {}) => {
  const token = $('token').value.trim();
  const headers = { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { ...options, headers });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { error: text.slice(0, 200) }; }
  if (!response.ok) throw new Error(body.reason || body.error || response.statusText);
  return body;
};
const el = (tag, text) => { const node = document.createElement(tag); node.textContent = text ?? ''; return node; };
const row = (...children) => { const r = document.createElement('div'); r.className = 'row'; children.forEach((c) => r.append(c)); return r; };
const verdict = (ok) => { const s = el('span', ok ? 'OK' : 'FAIL'); s.className = ok ? 'ok' : 'bad'; return s; };
const render = (id, nodes) => { const target = $(id); target.replaceChildren(...(nodes.length ? nodes : [row(el('span', 'none'))])); };

async function decide(intentHash, decision) {
  try {
    await api('/approvals', { method: 'POST', body: JSON.stringify({ intent_hash: intentHash, decision, approver: 'mission-control' }) });
    $('status').textContent = `approval ${decision} recorded`;
    await refresh();
  } catch (error) { $('status').textContent = `decision failed: ${error.message}`; }
}

async function replay(runId) {
  try {
    const result = await api(`/runs/${encodeURIComponent(runId)}/replay`);
    $('status').textContent = `replay ${runId}: ${result.reason} · ${result.trace_hash?.slice(0, 12)}`;
  } catch (error) { $('status').textContent = `replay failed: ${error.message}`; }
}

async function refresh() {
  try {
    const state = await api('/mission-control/state');
    $('status').textContent = `live · ${new Date().toLocaleTimeString()}`;
    const h = state.health;
    render('service', [row(el('span', `${h.service} ${h.version}`)), row(el('span', 'providers '), el('span', String(h.providers))), row(el('span', 'tokens scoped '), verdict(h.tokens_scoped))]);
    render('ledger', [row(el('span', 'ledger '), verdict(state.ledger.ok), el('span', ` ${state.ledger.length} entries · ${state.ledger.head?.slice(0, 12)}`)), row(el('span', 'anchors '), verdict(state.anchors.ok), el('span', ` ${state.anchors.mode ?? 'disabled'} · ${state.anchors.count ?? 0}`))]);
    render('approvals', state.pending_approvals.map((p) => {
      const approve = el('button', 'Approve'); approve.onclick = () => decide(p.intent_hash, 'approved');
      const decline = el('button', 'Decline'); decline.className = 'danger'; decline.onclick = () => decide(p.intent_hash, 'declined');
      return row(el('span', `${p.tool} · ${p.risk}`), el('span', ` ${p.target}`), el('div', `hash ${p.intent_hash.slice(0, 16)}`), el('div', approve, document.createTextNode(' '), decline));
    }));
    render('missions', state.missions.map((m) => row(el('span', `${m.name} (${m.id})`), el('span', ` · ${m.graph.nodes.length} nodes`))));
    render('runs', state.runs.map((r) => {
      const button = el('button', 'Replay'); button.onclick = () => replay(r.id);
      return row(el('span', `${r.id} · `), el('span', r.status), el('span', ` · ${r.intent_hash.slice(0, 12)} `), button);
    }));
    render('providers', state.providers.map((p) => row(el('span', p.id), el('span', ` · ${p.type ?? 'adapter'}`))));
  } catch (error) { $('status').textContent = `offline: ${error.message}`; }
}
$('token').addEventListener('change', refresh);
refresh();
setInterval(refresh, 5000);
</script>
</body>
</html>
"""

__all__ = ["HTML"]
