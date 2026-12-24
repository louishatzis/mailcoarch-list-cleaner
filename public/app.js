import { analyse, plan, groupOf, parseDomains, isFailed, toCsv, applyPrior, tagsFor, suppressible, parseCsv, inspectCsv, buildSubscribers } from './logic.js';
const $ = (id) => document.getElementById(id);
let pw = sessionStorage.getItem('pw') || '', items = [], listName = '', reacherOn = true, reacherServer = true, stopFlag = false;

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'x-app-password': pw, 'content-type': 'application/json' } });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}
const show = (id, on = true) => $(id).classList.toggle('hide', !on);
const opts = () => ({ domInclude: parseDomains($('domInc').value), domExclude: parseDomains($('domExc').value), reacher: reacherOn, includeUnknown: $('oUnknown').checked, includeRisky: $('oRisky').checked, includeRole: $('oRole').checked, shuffle: false, batches: 1 });

function applyReacher() {
  reacherOn = reacherServer && !$('skipReach').checked;
  $('run').disabled = !reacherServer; show('skipRow', reacherServer);
  $('reachNote').textContent = !reacherServer ? 'No Reacher server is set up (REACHER_URL), so only the local checks are used: format, duplicates, typos, disposable and role addresses. Everything else on this page works.' : $('skipReach').checked ? 'Mailbox check skipped. Only the local checks are used.' : '';
}
$('skipReach').onchange = () => { applyReacher(); if (items.length) render(); };
async function start() {
  try { const { lists } = await api('/api/lists'); sessionStorage.setItem('pw', pw);
    $('lists').innerHTML = lists.map((l) => `<option value="${l.uuid}" data-name="${l.name.replace(/"/g, '&quot;')}">${l.name}${l.count != null ? ` (${l.count})` : ''}</option>`).join('');
    try { reacherServer = (await api('/api/config')).reacher; } catch { reacherServer = false; }
    applyReacher(); show('login', false); show('s1'); show('conf'); show('uns'); }
  catch (e) { $('loginErr').textContent = e.status === 401 ? 'Wrong password.' : e.message; show('login'); }
}
$('go').onclick = () => { pw = $('pw').value.trim(); start(); };
$('pw').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('go').click(); });
$('showpw').onchange = () => { $('pw').type = $('showpw').checked ? 'text' : 'password'; };
if (pw) start();

let mode = 'list', csvRows = [], mapCols = [];
const ROLES = [['ignore', 'Ignore (don’t import)'], ['email', 'Email'], ['first', 'First name'], ['last', 'Last name'], ['tag', 'Tag from values']];
function renderMap() {
  const info = inspectCsv(csvRows, $('hasHeader').checked); mapCols = info.cols;
  $('mapRows').innerHTML = mapCols.map((c, i) => `<tr><td><b>${esc(c.name)}</b></td><td class="msg">${c.sample.map(esc).join('<br>') || '<i>empty</i>'}</td><td>${c.distinct}</td>
    <td><select data-i="${i}" class="role">${ROLES.map(([v, l]) => `<option value="${v}"${c.role === v ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><label class="${c.role === 'tag' ? '' : 'hide'}" id="pf${i}" style="margin:0"><input type="checkbox" data-i="${i}" class="pfx" ${c.prefix ? 'checked' : ''}>start the tag with “${esc(c.name)}:”</label></td></tr>`).join('');
  $('mapRows').querySelectorAll('.role').forEach((el) => (el.onchange = () => { mapCols[+el.dataset.i].role = el.value; $('pf' + el.dataset.i).classList.toggle('hide', el.value !== 'tag'); mapNote(); }));
  $('mapRows').querySelectorAll('.pfx').forEach((el) => (el.onchange = () => { mapCols[+el.dataset.i].prefix = el.checked; mapNote(); }));
  mapNote();
}
function mapNote() {
  const info = inspectCsv(csvRows, $('hasHeader').checked), map = mapCols.map((c) => ({ index: c.index, role: c.role, prefix: c.prefix, name: c.name }));
  const emails = map.filter((m) => m.role === 'email').length, dup = ['first', 'last'].some((r) => map.filter((m) => m.role === r).length > 1);
  const msgEl = $('mapMsg'); msgEl.className = 'msg err'; $('mapOk').disabled = true;
  if (emails !== 1) { msgEl.textContent = emails ? 'Only one column can be the email.' : 'Choose which column holds the email addresses.'; return; }
  if (dup) { msgEl.textContent = 'Only one column can be the first name, and one the last name.'; return; }
  const subs = buildSubscribers(info.body, map), tags = new Set(subs.flatMap((s) => s.csvTags));
  msgEl.className = 'msg'; $('mapOk').disabled = false;
  msgEl.textContent = `${subs.length} rows. ${tags.size ? `This will create ${tags.size} different tags${tags.size > 50 ? ' — that is a lot, check the tag columns' : ''}: ${[...tags].slice(0, 6).join(', ')}${tags.size > 6 ? ', …' : ''}` : 'No tags from columns.'}`;
}
$('hasHeader').onchange = renderMap;
document.querySelectorAll('input[name=mode]').forEach((r) => (r.onchange = () => {
  mode = r.value; const csv = mode === 'csv'; if (!csv) { show('map', false); show('prev', false); }
  show('csvBox', csv); show('addNew', csv); show('apply', !csv); show('suppress', !csv);
  $('listLabel').textContent = csv ? 'Add the cleaned addresses to this Mailcoach list' : 'Mailcoach list';
  $('load').textContent = csv ? 'Read CSV' : 'Load subscribers'; $('fresh').parentElement.classList.toggle('hide', csv);
}));
async function fetchAll(path, key, first) { let out = [], cursor = ''; do { const j = await api(cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : first); out = out.concat(j[key]); cursor = j.next || ''; } while (cursor); return out; }

$('load').onclick = async () => {
  const sel = $('lists'); const uuid = sel.value; listName = sel.selectedOptions[0].dataset.name; let all = [], cursor = '';
  $('load').disabled = true; $('loadMsg').className = 'msg'; $('loadMsg').textContent = 'Loading…';
  try {
    if (mode === 'csv') {
      const f = $('csvfile').files[0]; if (!f) throw new Error('Choose a CSV file first.');
      csvRows = parseCsv(await f.text()); if (!csvRows.length) throw new Error('The file is empty.');
      const hdr = inspectCsv(csvRows); $('hasHeader').checked = hdr.hasHeader; renderMap(); show('map'); show('prev', false); show('s2', false); show('s3', false); show('s4', false);
      $('loadMsg').textContent = `${csvRows.length} lines read. Check the columns below.`; $('map').scrollIntoView({ behavior: 'smooth' });
    } else {
    do { const j = await api(`/api/subscribers?${cursor ? 'cursor=' + encodeURIComponent(cursor) : 'list=' + uuid}`); all = all.concat(j.subscribers); cursor = j.next || ''; $('loadMsg').textContent = `Loaded ${all.length}…`; } while (cursor);
    picked.clear(); existingSet = blockedSet = null; items = analyse(all); const cached = JSON.parse(sessionStorage.getItem('cache:' + uuid) || '{}');
    for (const it of items) if (cached[it.email_clean]) { Object.assign(it, cached[it.email_clean]); it.failed = Boolean(it.reach) && isFailed(it.why); }
    const reused = applyPrior(items, +$('fresh').value);
    window.__uuid = uuid;
    $('loadMsg').textContent = `${all.length} subscribed contacts loaded from “${listName}”.` + (reused ? ` ${reused} were checked recently and will be skipped.` : ''); show('s2'); show('s3'); render(); }
  } catch (e) { $('loadMsg').textContent = e.message; $('loadMsg').className = 'msg err'; }
  $('load').disabled = false;
};

function stat(n, label, cls = '') { return `<div class="stat ${cls}"><b>${n}</b><span>${label}</span></div>`; }
function render() {
  { const n = {}; for (const i of items) { if (i.hard || !i.email_clean) continue; const d = i.email_clean.slice(i.email_clean.lastIndexOf('@') + 1); n[d] = (n[d] || 0) + 1; }
    const top = Object.entries(n).sort((x, y) => y[1] - x[1]).slice(0, 8); $('topDom').textContent = top.length ? `Most common domains: ${top.map(([d, k]) => `${d} ${k}`).join(', ')}. ${Object.keys(n).length} domains in total.` : ''; }
  { const n = {}; for (const i of items) if (i.catchAll) { const d = i.email_clean.slice(i.email_clean.lastIndexOf('@') + 1); n[d] = (n[d] || 0) + 1; }
    const e = Object.entries(n).sort((x, y) => y[1] - x[1]); $('catchDom').textContent = e.length ? `Catch-all domains found (the server accepts every address, so a mailbox cannot be confirmed): ${e.slice(0, 12).map(([d, k]) => `${d} ${k}`).join(', ')}${e.length > 12 ? `, and ${e.length - 12} more` : ''}. These addresses are treated like “unknown”.` : ''; }
  const o = opts(), c = (f) => items.filter(f).length; const failedN = c((i) => i.failed), checked = c((i) => i.reach && !i.failed);
  $('stats').innerHTML = stat(items.length, 'contacts') + stat(c((i) => i.hard === 'invalid format'), 'invalid format', 'bad') + stat(c((i) => i.hard === 'duplicate'), 'duplicates', 'bad') +
    stat(c((i) => i.suggestion), 'possible typos', 'warn') + stat(c((i) => i.role), 'role addresses', 'warn') + stat(checked, 'checked with Reacher', 'ok') +
    stat(c((i) => i.reach === 'invalid'), 'mailbox not found', 'bad') + (failedN ? stat(failedN, 'no answer, will be retried', 'warn') : '');
  const p = plan(items, { ...o, shuffle: false });
  $('planStats').innerHTML = stat(p.batches[0].length, 'ready to use', 'ok') + stat(p.review.length, 'to review', 'warn') + stat(p.exclude.length, 'excluded', 'bad') + (p.unchecked.length ? stat(p.unchecked.length, 'not checked yet', 'warn') : '');
  renderReview(o);
}
let picked = new Set(), existingSet = null, blockedSet = null;
const natural = (it, o) => groupOf({ ...it, decision: '' }, o);
const why = (it) => it.hard || (!it.decision && parseDomains($('domExc').value).has(it.email_clean.slice(it.email_clean.lastIndexOf('@') + 1)) && 'excluded by your domain rule') || reason(it) || (it.fixed ? 'typo fixed by you' : 'chosen by you');
function reviewRows(o) { return items.map((it, k) => ({ it, k })).filter(({ it }) => ['review', 'exclude'].includes(natural(it, o)) || it.decision); }
function renderReview(o) {
  const all = reviewRows(o); show('s4', all.length > 0); if (!all.length) return;
  const counts = {}; for (const { it } of all) counts[why(it)] = (counts[why(it)] || 0) + 1;
  const cur = $('revFilter').value || ''; $('revFilter').innerHTML = `<option value="">Everything (${all.length})</option>` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([r, n]) => `<option value="${esc(r)}"${r === cur ? ' selected' : ''}>${esc(r)} (${n})</option>`).join('');
  const f = $('revFilter').value, q = $('revSearch').value.trim().toLowerCase();
  const rows = all.filter(({ it }) => (!f || why(it) === f) && (!q || (it.email_clean || it.email || '').includes(q))); const shown = rows.slice(0, 600);
  const stateOf = (it) => (it.hard ? 'excluded, cannot be included' : it.decision === 'include' ? 'Included' : it.decision === 'exclude' ? 'Excluded' : natural(it, o) === 'exclude' ? 'Excluded' : 'Undecided');
  $('rev').innerHTML = shown.map(({ it, k }) => { const st = stateOf(it), c = it.hard ? 'x' : it.decision === 'include' ? 'i' : it.decision === 'exclude' || natural(it, o) === 'exclude' ? 'x' : '';
    return `<tr ${it.hard ? '' : `data-k="${k}"`} class="${picked.has(k) ? 'row-sel' : ''}"><td>${it.hard ? '' : `<input type="checkbox" class="rsel" data-k="${k}" ${picked.has(k) ? 'checked' : ''} aria-label="Select ${esc(it.email_clean || it.email)}">`}</td><td>${esc(it.email_clean || it.email)}</td><td><span class="why">${esc(why(it))}</span></td><td class="fixtxt">${esc(it.suggestion)}</td><td><span class="st ${c}">${esc(st)}</span></td></tr>`; }).join('');
  updateSel();
  $('revMore').textContent = rows.length > shown.length ? `Showing ${shown.length} of ${rows.length}. Use the filter or the search to narrow it down.` : `${rows.length} addresses shown.`;
  $('revIntro').textContent = `${all.length} addresses need a decision or were left out. Only the ones you include are used. “Undecided” addresses are left out.${mode === 'list' ? '' : ' Typos can be fixed with “Use suggested fix”.'}`;
}
function decide(keys, action) {
  const o = opts();
  for (const k of keys) { const it = items[k]; if (!it || it.hard) continue;
    if (action === 'fix') { if (mode !== 'csv' || !it.suggestion) continue; fixAddress(it); }
    else it.decision = action === 'reset' ? '' : action; }
  render();
}
function fixAddress(it) {
  it.email = it.suggestion; it.email_clean = it.suggestion; it.suggestion = ''; it.fixed = true; it.decision = 'include';
  if (items.some((x) => x !== it && !x.hard && x.email_clean === it.email_clean)) it.hard = 'duplicate';
  else if (existingSet && existingSet.has(it.email_clean)) it.hard = 'already in this list (any status, e.g. unsubscribed)';
  else if (blockedSet && blockedSet.has(it.email_clean)) it.hard = 'on Mailcoach suppression list';
}
const selected = () => [...document.querySelectorAll('.rsel:checked')].map((e) => +e.dataset.k);
function updateSel() {
  const all = [...document.querySelectorAll('.rsel')], n = all.filter((c) => c.checked).length;
  $('selCnt').textContent = `${n} selected`; $('selAll').checked = all.length > 0 && n === all.length; $('selAll').disabled = !all.length;
  document.querySelectorAll('#rev tr[data-k]').forEach((r) => r.classList.toggle('row-sel', picked.has(+r.dataset.k)));
}
$('rev').onclick = (e) => {
  const tr = e.target.closest('tr[data-k]'); if (!tr) return; const k = +tr.dataset.k, c = tr.querySelector('.rsel');
  if (e.target !== c) c.checked = !c.checked;
  c.checked ? picked.add(k) : picked.delete(k); $('actMsg').textContent = ''; updateSel();
};
$('selAll').onchange = () => { const v = $('selAll').checked; document.querySelectorAll('.rsel').forEach((c) => { c.checked = v; v ? picked.add(+c.dataset.k) : picked.delete(+c.dataset.k); }); updateSel(); };
$('selNone').onclick = () => { picked.clear(); document.querySelectorAll('.rsel').forEach((c) => (c.checked = false)); $('actMsg').textContent = ''; updateSel(); };
$('actGo').onclick = () => {
  const ks = selected(), a = $('actSel').value, m = $('actMsg');
  if (!ks.length) { m.textContent = 'Select at least one address first.'; return; }
  if (!a) { m.textContent = 'Choose an action first.'; return; }
  if (a === 'fix' && mode !== 'csv') { m.textContent = 'Typos can only be fixed when you work from a CSV file.'; return; }
  if (a === 'exclude' && ks.length > 20 && !confirm(`Exclude ${ks.length} addresses?`)) return;
  m.textContent = ''; ks.forEach((k) => picked.delete(k)); $('actSel').value = ''; decide(ks, a);
};
$('domInc').oninput = $('domExc').oninput = () => render();
$('revFilter').onchange = () => renderReview(opts()); $('revSearch').oninput = () => renderReview(opts());
const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const reason = (i) => (i.reach === 'invalid' ? 'mailbox not found' : [i.role ? 'role address' : '', i.suggestion ? 'possible typo' : '', i.why].filter(Boolean).join(', ') || i.reach);
['oUnknown', 'oRisky', 'oRole'].forEach((id) => ($(id).onchange = render));

$('stop').onclick = () => { stopFlag = true; };
$('run').onclick = async () => {
  { const sk = parseDomains($('skipDom').value); if (sk.size) for (const i of items) if (!i.hard && (!i.reach || i.failed) && sk.has(i.email_clean.slice(i.email_clean.lastIndexOf('@') + 1))) { i.reach = 'unknown'; i.why = 'not mailbox-checked (you chose to skip this domain)'; i.failed = false; i.skipped = true; } }
  let todo = items.filter((i) => !i.hard && (!i.reach || i.failed)); if (!todo.length) { $('runMsg').textContent = 'Everything is already checked.'; return; }
  stopFlag = false; $('run').disabled = true; $('stop').disabled = false; let done = 0, idx = 0; const total = todo.length; const cacheKey = 'cache:' + window.__uuid;
  const cache = JSON.parse(sessionStorage.getItem(cacheKey) || '{}'); let firstErr = '', skipped = 0, consec = 0;
  const dom = (i) => i.email_clean.slice(i.email_clean.lastIndexOf('@') + 1), deadVotes = {}, deadDomains = new Set(), counts = {}, probes = [], others = [];
  for (const i of todo) { const d = dom(i); counts[d] = (counts[d] || 0) + 1; (counts[d] <= 2 ? probes : others).push(i); }
  const spread = (list) => { const g = {}; for (const i of list) (g[dom(i)] = g[dom(i)] || []).push(i); const q = Object.values(g), out = []; for (let n = 0; q.some((x) => x.length > n); n++) for (const x of q) if (x[n]) out.push(x[n]); return out; };
  todo = [...spread(probes), ...spread(others)]; const t0 = Date.now();
  const failedNow = () => todo.filter((i) => i.failed).length;
  async function worker() { while (!stopFlag && idx < todo.length) { const it = todo[idx++];
      if (deadDomains.has(dom(it))) { it.reach = 'invalid'; it.why = 'domain cannot receive mail (found on other addresses of this domain, not checked)'; cache[it.email_clean] = { reach: it.reach, why: it.why }; skipped++; done++; $('prog').style.width = (100 * done) / total + '%'; continue; }
      try { const r = await api('/api/verify', { method: 'POST', body: JSON.stringify({ email: it.email_clean, timeout: +$('giveup').value }) });
        if (r.configured === false) { reacherOn = false; stopFlag = true; reacherServer = false; applyReacher(); firstErr = 'Reacher is not set up on the server (REACHER_URL). Local checks only.'; break; }
        it.reach = r.reach; it.why = r.why || ''; it.catchAll = Boolean(r.catchAll); it.failed = Boolean(r.failed); cache[it.email_clean] = { reach: it.reach, why: it.why, catchAll: it.catchAll, failed: it.failed };
        if (r.deadDomain && (deadVotes[dom(it)] = (deadVotes[dom(it)] || 0) + 1) >= 2) deadDomains.add(dom(it)); }
      catch (e) { if (e.status === 401) { stopFlag = true; firstErr = 'Signed out. Reload and sign in again.'; break; } it.reach = 'unknown'; it.why = 'check failed'; it.failed = true; }
      consec = it.failed ? consec + 1 : 0;
      if (consec >= 6 && !stopFlag) { stopFlag = true; firstErr = 'Stopped: 6 checks in a row got no answer, so Reacher seems stuck. Nothing is lost. On the server run “docker restart reacher”, then press Check again to continue.'; }
      done++; $('prog').style.width = (100 * done) / total + '%'; { const mins = (Date.now() - t0) / 60000, rate = mins > 0.15 ? Math.round(done / mins) : 0, left = rate ? Math.max(1, Math.ceil((total - done) / rate)) : 0;
        $('runMsg').textContent = `${done} of ${total} checked` + (rate ? `, about ${rate} per minute, roughly ${left} min left` : ''); }
      if (done % 10 === 0) { sessionStorage.setItem(cacheKey, JSON.stringify(cache)); render(); } } }
  await Promise.all(Array.from({ length: +$('conc').value }, worker));
  sessionStorage.setItem(cacheKey, JSON.stringify(cache)); render();
  $('runMsg').textContent = firstErr || (stopFlag ? `Paused at ${done} of ${total}. Press check again to continue.` : `Done. ${done - skipped - failedNow()} checked${failedNow() ? `, ${failedNow()} got no answer (press Check again to retry them)` : ''}${skipped ? `, ${skipped} skipped because their domain cannot receive mail` : ''}.`);
  $('run').disabled = false; $('stop').disabled = true;
};

function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = name; a.click(); }
const cols = ['email', 'email_clean', 'first_name', 'last_name', 'group', 'reason', 'suggestion'];
const row = (i, g) => ({ ...i, group: g, reason: (i.hard || reason(i)) + (i.decision ? ` (you chose to ${i.decision})` : '') });
$('csvAll').onclick = () => { const o = opts(); download('list-report.csv', toCsv(items.map((i) => row(i, groupOf(i, o))), cols)); };
$('csvReview').onclick = () => { const o = opts(); download('list-review.csv', toCsv(items.filter((i) => ['review', 'exclude'].includes(groupOf(i, o))).map((i) => row(i, groupOf(i, o))), cols)); };

let pending = null;
$('apply').onclick = () => {
  const o = opts(), p = plan(items, o);
  if (p.unchecked.length && !confirm(`${p.unchecked.length} contacts are not checked with Reacher yet. They will be left untagged. Continue?`)) return;
  pending = [{ group: 'send', label: 'ready to use (hygiene-ok or the check result)', list: p.batches[0] }, { group: 'review', label: 'hygiene-review', list: p.review }, { group: 'exclude', label: 'hygiene-exclude', list: p.exclude }].filter((g) => g.list.length);
  $('dlgBody').innerHTML = `<p>List: <b>${esc(listName)}</b></p><ul>${pending.map((g) => `<li><b>${esc(g.label)}</b>: ${g.list.length} contacts</li>`).join('')}</ul>`; $('dlg').showModal();
};
$('no').onclick = () => $('dlg').close();
$('yes').onclick = async () => {
  $('dlg').close(); const jobs = pending.flatMap((g) => g.list.map((i) => ({ uuid: i.uuid, ...tagsFor(i, g.group) }))); let done = 0, failed = 0, idx = 0;
  $('apply').disabled = true;
  async function worker() { while (idx < jobs.length) { const j = jobs[idx++]; try { await api('/api/tag', { method: 'POST', body: JSON.stringify({ uuid: j.uuid, tags: j.add, remove: j.remove }) }); } catch { failed++; }
      done++; $('prog2').style.width = (100 * done) / jobs.length + '%'; $('applyMsg').textContent = `Updated ${done} of ${jobs.length}${failed ? `, ${failed} failed` : ''}`; } }
  await Promise.all(Array.from({ length: 3 }, worker));
  $('applyMsg').textContent = failed ? `Done, but ${failed} could not be updated. Run it again to retry.` : `Done. ${jobs.length} contacts updated in Mailcoach.`; $('apply').disabled = false;
};

let toBlock = [];
$('suppress').onclick = () => {
  toBlock = items.filter(suppressible); if (!toBlock.length) { $('applyMsg').textContent = 'No “mailbox not found” addresses to block.'; return; }
  $('dlg2Body').innerHTML = `<p><b>${toBlock.length}</b> addresses from “${esc(listName)}”:</p><p class="msg">${toBlock.slice(0, 8).map((i) => esc(i.email_clean)).join('<br>')}${toBlock.length > 8 ? `<br>… and ${toBlock.length - 8} more` : ''}</p>`; $('dlg2').showModal();
};
$('no2').onclick = () => $('dlg2').close();
$('yes2').onclick = async () => {
  $('dlg2').close(); let done = 0, failed = 0, idx = 0; $('suppress').disabled = true;
  async function worker() { while (idx < toBlock.length) { const i = toBlock[idx++]; try { await api('/api/suppress', { method: 'POST', body: JSON.stringify({ email: i.email_clean }) }); } catch { failed++; }
      done++; $('prog2').style.width = (100 * done) / toBlock.length + '%'; $('applyMsg').textContent = `Blocked ${done} of ${toBlock.length}${failed ? `, ${failed} failed` : ''}`; } }
  await Promise.all(Array.from({ length: 3 }, worker));
  $('applyMsg').textContent = failed ? `Blocked ${toBlock.length - failed}; ${failed} failed. Run it again to retry.` : `Done. ${toBlock.length} addresses blocked in Mailcoach.`; $('suppress').disabled = false;
};

let addJobs = [];
$('addNew').onclick = () => {
  const o = opts(), p = plan(items, o);
  if (p.unchecked.length && !confirm(`${p.unchecked.length} contacts are not checked with Reacher yet. They will NOT be added. Continue?`)) return;
  addJobs = p.batches[0].map((i) => ({ it: i, tags: [...new Set([...tagsFor(i, 'send').add, ...(i.csvTags || [])])] }));
  const extra = new Set(addJobs.flatMap((j) => j.it.csvTags || []));
  if (!addJobs.length) { $('applyMsg').textContent = 'Nothing to add.'; return; }
  $('dlg3Body').innerHTML = `<p>Into the list: <b>${esc(listName)}</b></p><p><b>${addJobs.length}</b> addresses will be added.</p><p class="msg">${extra.size ? `Tags from your columns: ${extra.size} different (${[...extra].slice(0, 5).map(esc).join(', ')}${extra.size > 5 ? ', …' : ''}). ` : ''}Not added: ${p.review.length} to review, ${p.exclude.length} excluded. They are added as Subscribed straight away, and no confirmation email is sent.</p>`;
  $('dlg3').showModal();
};
$('no3').onclick = () => $('dlg3').close();
$('yes3').onclick = async () => {
  $('dlg3').close(); let done = 0, added = 0, skipped = 0, failed = 0, idx = 0; $('addNew').disabled = true; const conf = true;
  async function worker() { while (idx < addJobs.length) { const j = addJobs[idx++];
      try { const r = await api('/api/add', { method: 'POST', body: JSON.stringify({ list: window.__uuid, email: j.it.email_clean, first_name: j.it.first_name, last_name: j.it.last_name, tags: j.tags, skip_confirmation: conf }) }); r.ok ? added++ : skipped++; }
      catch { failed++; }
      done++; $('prog2').style.width = (100 * done) / addJobs.length + '%'; $('applyMsg').textContent = `${done} of ${addJobs.length}: ${added} added, ${skipped} skipped${failed ? `, ${failed} failed` : ''}`; } }
  await Promise.all(Array.from({ length: 3 }, worker));
  $('applyMsg').textContent = `Done. ${added} added to “${listName}”, ${skipped} skipped because they already exist${failed ? `, ${failed} failed (run it again: people already added are skipped)` : ''}.`; $('addNew').disabled = false;
};

const ROLE_LABEL = { email: 'Email', first: 'First name', last: 'Last name', tag: 'Tag', ignore: 'Ignored' };
$('mapOk').onclick = () => {
  const info = inspectCsv(csvRows, $('hasHeader').checked), map = mapCols.map((c) => ({ index: c.index, role: c.role, prefix: c.prefix, name: c.name }));
  const subs = buildSubscribers(info.body, map), shown = info.body.slice(0, 10), hasTags = map.some((m) => m.role === 'tag');
  $('prevInfo').textContent = `${info.body.length} rows in total. Ignored columns are dimmed and are not imported.`;
  $('prevTable').innerHTML = '<thead><tr>' + mapCols.map((c) => `<th class="${c.role === 'ignore' ? 'dim' : ''}">${esc(c.name)}<br><span class="role-badge ${c.role === 'ignore' ? 'dim' : ''}">${ROLE_LABEL[c.role]}</span></th>`).join('') + (hasTags ? '<th>Tags from columns<br><span class="role-badge">result</span></th>' : '') + '</tr></thead><tbody>' +
    shown.map((r, k) => '<tr>' + mapCols.map((c) => `<td class="${c.role === 'ignore' ? 'dim' : ''}">${esc(r[c.index] || '')}</td>`).join('') + (hasTags ? `<td>${subs[k].csvTags.map(esc).join(', ')}</td>` : '') + '</tr>').join('') + '</tbody>';
  show('prev'); show('map', false); $('prev').scrollIntoView({ behavior: 'smooth' });
};
$('prevBack').onclick = () => { show('prev', false); show('map'); $('map').scrollIntoView({ behavior: 'smooth' }); };
$('prevOk').onclick = async () => {
  const sel = $('lists'), uuid = sel.value; listName = sel.selectedOptions[0].dataset.name; $('prevOk').disabled = true; $('loadMsg').className = 'msg';
  try {
    const info = inspectCsv(csvRows, $('hasHeader').checked);
    const subs = buildSubscribers(info.body, mapCols.map((c) => ({ index: c.index, role: c.role, prefix: c.prefix, name: c.name })));
    if (new Set(subs.flatMap((x) => x.csvTags)).size > 50 && !confirm('This creates more than 50 different tags. Continue?')) { $('prevOk').disabled = false; return; }
    picked.clear(); items = analyse(subs); $('loadMsg').textContent = `${subs.length} rows read. Checking “${listName}” for people who are already there…`;
    const existing = new Set((await fetchAll('/api/subscribers', 'subscribers', `/api/subscribers?list=${uuid}&all=1`)).map((x) => String(x.email).trim().toLowerCase()));
    const blocked = new Set(await fetchAll('/api/suppressions', 'emails', '/api/suppressions'));
    for (const m of ($('unsPaste').value.match(/[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']+/g) || [])) blocked.add(m.toLowerCase());
    existingSet = existing; blockedSet = blocked; let inList = 0, supp = 0;
    for (const it of items) { if (it.hard) continue;
      if (existing.has(it.email_clean)) { it.hard = 'already in this list (any status, e.g. unsubscribed)'; inList++; }
      else if (blocked.has(it.email_clean)) { it.hard = 'on Mailcoach suppression list'; supp++; } }
    window.__uuid = uuid;
    $('loadMsg').textContent = `${subs.length} rows read. ${inList} already in “${listName}” and ${supp} on the suppression list will be skipped.`; show('s2'); show('s3'); render(); $('s2').scrollIntoView({ behavior: 'smooth' }); show('prev', false);
  } catch (e) { $('loadMsg').textContent = e.message; $('loadMsg').className = 'msg err'; }
  $('prevOk').disabled = false;
};

// ---- Confirm unconfirmed people (only one at a time; never touches unsubscribed people) ----
let confPeople = [];
async function confLoad() {
  confPeople = []; let cursor = null; const list = $('lists').value;
  do { const r = await api('/api/confirm?' + (cursor ? 'cursor=' + encodeURIComponent(cursor) : 'list=' + list)); confPeople.push(...r.people); cursor = r.next; $('confMsg').textContent = `Counting… ${confPeople.length}`; } while (cursor);
}
async function confRun(people) {
  let ok = 0, skipped = 0, failed = 0, i = 0, lastErr = ''; const skippedList = [];
  const worker = async () => { while (i < people.length && failed < 5) { const p = people[i++];
    try { const r = await api('/api/confirm', { method: 'POST', body: JSON.stringify({ uuid: p.uuid }) }); if (r.ok) ok++; else { skipped++; if (skippedList.length < 10) skippedList.push(p.email); } } catch (e) { failed++; lastErr = e.message; }
    $('confMsg').textContent = `Confirming… ${ok + skipped + failed} of ${people.length}`; } };
  await Promise.all([worker(), worker(), worker()]);
  $('confMsg').textContent = `Done. ${ok} confirmed, ${skipped} skipped (not unconfirmed any more), ${failed} failed${failed ? ' (' + lastErr + ')' : ''}.` + (failed >= 5 ? ' Stopped after 5 errors.' : '') + (skippedList.length ? ` Skipped, for example: ${skippedList.join(', ')}. Press Count unconfirmed again to see who is still waiting.` : '');
}
$('confCount').onclick = async () => {
  $('confMsg').textContent = 'Counting…'; show('confOne', false); show('confAll', false);
  try { await confLoad(); $('confMsg').textContent = confPeople.length ? `${confPeople.length} people are unconfirmed in this list.` : 'Nobody is unconfirmed in this list.';
    if (confPeople.length) { show('confOne'); $('confAll').textContent = `Confirm all ${confPeople.length}…`; show('confAll'); } }
  catch (e) { $('confMsg').textContent = e.message; }
};
$('confOne').onclick = async () => { if (!confPeople.length) return; const p = confPeople.shift(); await confRun([p]); $('confMsg').textContent += ` Test person: ${p.email}. Check them in Mailcoach, then confirm the rest.`; };
$('confAll').onclick = async () => {
  if (!confPeople.length) return;
  if (!confirm(`Confirm ${confPeople.length} people in this list? They will become “Subscribed” and receive your next campaign.`)) return;
  const all = confPeople; confPeople = []; show('confOne', false); show('confAll', false); await confRun(all);
};

// ---- Unsubscribe people who are on the suppression list (never deletes anyone) ----
let unsPeople = [];
$('unsFind').onclick = async () => {
  show('unsGo', false); $('unsMsg').textContent = 'Reading the suppression list…';
  try {
    const blocked = new Set(await fetchAll('/api/suppressions', 'emails', '/api/suppressions'));
    for (const m of ($('unsPaste').value.match(/[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']+/g) || [])) blocked.add(m.toLowerCase());
    $('unsMsg').textContent = `${blocked.size} addresses on the suppression list. Reading the list’s subscribers…`;
    const subs = await fetchAll('/api/subscribers', 'subscribers', `/api/subscribers?list=${$('lists').value}`);
    unsPeople = subs.filter((s) => blocked.has(String(s.email).toLowerCase()));
    const sample = [...blocked].slice(0, 3).map(esc).join(', ');
    const diag = ` [The page has ${blocked.size} suppressed addresses (from Mailcoach’s API and your pasted text)${sample ? ', for example ' + sample : ''}, and ${subs.length} Subscribed people, e.g. ${subs.slice(0, 2).map((p) => esc(p.email)).join(', ')}.]`;
    $('unsMsg').innerHTML = (unsPeople.length ? `${unsPeople.length} people are Subscribed and on the suppression list (out of ${subs.length} Subscribed). For example: ${unsPeople.slice(0, 5).map((p) => esc(p.email)).join(', ')}.` : `Nobody. None of the ${subs.length} Subscribed people is on the suppression list.`) + diag;
    if (unsPeople.length) { $('unsGo').textContent = `Unsubscribe ${unsPeople.length} people…`; show('unsGo'); }
  } catch (e) { $('unsMsg').textContent = e.message; }
};
$('unsGo').onclick = async () => {
  if (!unsPeople.length) return;
  if (!confirm(`Mark ${unsPeople.length} people as “Unsubscribed” in this list? They are on the suppression list, so they would not receive email anyway. Nobody is deleted.`)) return;
  const all = unsPeople; unsPeople = []; show('unsGo', false);
  let ok = 0, skipped = 0, failed = 0, i = 0, lastErr = '';
  const worker = async () => { while (i < all.length && failed < 5) { const p = all[i++];
    for (let t = 0; t < 4; t++) {
      try { const r = await api('/api/unsub', { method: 'POST', body: JSON.stringify({ uuid: p.uuid }) }); r.ok ? ok++ : skipped++; break; }
      catch (e) { if (e.status === 429 && t < 3) { await new Promise((r) => setTimeout(r, 2000 * (t + 1))); continue; } failed++; lastErr = e.message; break; } }
    $('unsMsg').textContent = `Unsubscribing… ${ok + skipped + failed} of ${all.length}`; } };
  await Promise.all([worker(), worker(), worker()]);
  $('unsMsg').textContent = `Done. ${ok} unsubscribed, ${skipped} skipped (not Subscribed any more), ${failed} failed${failed ? ' (' + lastErr + ')' : ''}.` + (failed ? ' Press Find them again to retry the rest.' : '');
};
