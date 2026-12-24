import { analyse, plan, groupOf, toCsv, applyPrior, tagsFor, suppressible, parseCsv, inspectCsv, buildSubscribers } from './logic.js';
const $ = (id) => document.getElementById(id);
let pw = sessionStorage.getItem('pw') || '', items = [], listName = '', reacherOn = true, reacherServer = true, stopFlag = false;

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'x-app-password': pw, 'content-type': 'application/json' } });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}
const show = (id, on = true) => $(id).classList.toggle('hide', !on);
const opts = () => ({ reacher: reacherOn, includeUnknown: $('oUnknown').checked, includeRisky: $('oRisky').checked, includeRole: $('oRole').checked, shuffle: $('oShuffle').checked, batches: +$('nb').value || 2 });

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
    applyReacher(); show('login', false); show('s1'); }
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
  show('csvBox', csv); show('addNew', csv); show('confRow', csv); show('apply', !csv); show('suppress', !csv);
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
    items = analyse(all); const cached = JSON.parse(sessionStorage.getItem('cache:' + uuid) || '{}');
    for (const it of items) if (cached[it.email_clean]) Object.assign(it, cached[it.email_clean]);
    const reused = applyPrior(items, +$('fresh').value);
    window.__uuid = uuid; $('prefix').value = 'clean-' + new Date().toISOString().slice(0, 7);
    $('loadMsg').textContent = `${all.length} subscribed contacts loaded from “${listName}”.` + (reused ? ` ${reused} were checked recently and will be skipped.` : ''); show('s2'); show('s3'); render(); }
  } catch (e) { $('loadMsg').textContent = e.message; $('loadMsg').className = 'msg err'; }
  $('load').disabled = false;
};

function stat(n, label, cls = '') { return `<div class="stat ${cls}"><b>${n}</b><span>${label}</span></div>`; }
function render() {
  const o = opts(), c = (f) => items.filter(f).length; const checked = c((i) => i.reach);
  $('stats').innerHTML = stat(items.length, 'contacts') + stat(c((i) => i.hard === 'invalid format'), 'invalid format', 'bad') + stat(c((i) => i.hard === 'duplicate'), 'duplicates', 'bad') +
    stat(c((i) => i.suggestion), 'possible typos', 'warn') + stat(c((i) => i.role), 'role addresses', 'warn') + stat(checked, 'checked with Reacher', 'ok') +
    stat(c((i) => i.reach === 'invalid'), 'mailbox not found', 'bad');
  const p = plan(items, { ...o, shuffle: false });
  $('planStats').innerHTML = p.batches.map((b, k) => stat(b.length, `batch ${k + 1}`, 'ok')).join('') + stat(p.review.length, 'to review', 'warn') + stat(p.exclude.length, 'excluded', 'bad') + (p.unchecked.length ? stat(p.unchecked.length, 'not checked yet', 'warn') : '');
  const revAll = [...p.review, ...p.exclude.filter((i) => i.hard !== 'duplicate')], rev = revAll.slice(0, 200);
  $('rev').innerHTML = rev.map((i) => `<tr><td>${esc(i.email_clean || i.email)}</td><td>${esc(i.hard || reason(i))}</td><td>${esc(i.suggestion)}</td></tr>`).join('');
  $('revMore').textContent = revAll.length > rev.length ? 'Showing the first 200. Download the CSV for the rest.' : ''; show('s4', rev.length > 0);
}
const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const reason = (i) => (i.reach === 'invalid' ? 'mailbox not found' : [i.role ? 'role address' : '', i.suggestion ? 'possible typo' : '', i.why].filter(Boolean).join(', ') || i.reach);
['oUnknown', 'oRisky', 'oRole', 'nb'].forEach((id) => ($(id).onchange = render));

$('stop').onclick = () => { stopFlag = true; };
$('run').onclick = async () => {
  const todo = items.filter((i) => !i.hard && !i.reach); if (!todo.length) { $('runMsg').textContent = 'Everything is already checked.'; return; }
  stopFlag = false; $('run').disabled = true; $('stop').disabled = false; let done = 0, idx = 0; const total = todo.length; const cacheKey = 'cache:' + window.__uuid;
  const cache = JSON.parse(sessionStorage.getItem(cacheKey) || '{}'); let firstErr = '';
  async function worker() { while (!stopFlag && idx < todo.length) { const it = todo[idx++];
      try { const r = await api('/api/verify', { method: 'POST', body: JSON.stringify({ email: it.email_clean }) });
        if (r.configured === false) { reacherOn = false; stopFlag = true; reacherServer = false; applyReacher(); firstErr = 'Reacher is not set up on the server (REACHER_URL). Local checks only.'; break; }
        it.reach = r.reach; it.why = r.why || ''; cache[it.email_clean] = { reach: it.reach, why: it.why }; }
      catch (e) { if (e.status === 401) { stopFlag = true; firstErr = 'Signed out. Reload and sign in again.'; break; } it.reach = 'unknown'; it.why = 'check failed'; }
      done++; $('prog').style.width = (100 * done) / total + '%'; $('runMsg').textContent = `${done} of ${total} checked`;
      if (done % 10 === 0) { sessionStorage.setItem(cacheKey, JSON.stringify(cache)); render(); } } }
  await Promise.all(Array.from({ length: +$('conc').value }, worker));
  sessionStorage.setItem(cacheKey, JSON.stringify(cache)); render();
  $('runMsg').textContent = firstErr || (stopFlag ? `Paused at ${done} of ${total}. Press check again to continue.` : `Done. ${done} checked.`);
  $('run').disabled = false; $('stop').disabled = true;
};

function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = name; a.click(); }
const cols = ['email', 'email_clean', 'first_name', 'last_name', 'group', 'reason', 'suggestion'];
const row = (i, g) => ({ ...i, group: g, reason: i.hard || reason(i) });
$('csvAll').onclick = () => { const o = opts(); download('list-report.csv', toCsv(items.map((i) => row(i, groupOf(i, o))), cols)); };
$('csvReview').onclick = () => { const o = opts(); download('list-review.csv', toCsv(items.filter((i) => ['review', 'exclude'].includes(groupOf(i, o))).map((i) => row(i, groupOf(i, o))), cols)); };

let pending = null;
$('apply').onclick = () => {
  const o = opts(), p = plan(items, o), pre = ($('prefix').value || 'clean').trim().replace(/[^\w .:-]/g, '-');
  const reused = items.filter((i) => (i.tags || []).some((t) => t.startsWith(pre + '-batch-'))).length;
  if (reused && !confirm(`${reused} contacts already carry a “${pre}-batch-…” tag. Using the same name again can put someone in two batches. Pick a new tag name, or press OK to continue anyway.`)) return;
  if (p.unchecked.length && !confirm(`${p.unchecked.length} contacts are not checked with Reacher yet. They will be left untagged. Continue?`)) return;
  pending = [...p.batches.map((b, k) => ({ tag: `${pre}-batch-${k + 1}`, list: b })), { tag: `${pre}-review`, list: p.review }, { tag: `${pre}-exclude`, list: p.exclude }].filter((g) => g.list.length);
  $('dlgBody').innerHTML = `<p>List: <b>${esc(listName)}</b></p><ul>${pending.map((g) => `<li><b>${esc(g.tag)}</b>: ${g.list.length} contacts</li>`).join('')}</ul>`; $('dlg').showModal();
};
$('no').onclick = () => $('dlg').close();
$('yes').onclick = async () => {
  $('dlg').close(); const jobs = pending.flatMap((g) => g.list.map((i) => ({ uuid: i.uuid, ...tagsFor(i, g.tag) }))); let done = 0, failed = 0, idx = 0;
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
  const o = opts(), p = plan(items, o), pre = ($('prefix').value || 'clean').trim().replace(/[^\w .:-]/g, '-');
  if (p.unchecked.length && !confirm(`${p.unchecked.length} contacts are not checked with Reacher yet. They will NOT be added. Continue?`)) return;
  addJobs = p.batches.flatMap((b, k) => b.map((i) => ({ it: i, tags: [...new Set([...tagsFor(i, `${pre}-batch-${k + 1}`).add, ...(i.csvTags || [])])] })));
  const extra = new Set(addJobs.flatMap((j) => j.it.csvTags || []));
  if (!addJobs.length) { $('applyMsg').textContent = 'Nothing to add.'; return; }
  const counts = p.batches.map((b, k) => `<li><b>${esc(pre)}-batch-${k + 1}</b>: ${b.length} addresses</li>`).join('');
  $('dlg3Body').innerHTML = `<p>Into the list: <b>${esc(listName)}</b></p><ul>${counts}</ul><p class="msg">${extra.size ? `Tags from your columns: ${extra.size} different (${[...extra].slice(0, 5).map(esc).join(', ')}${extra.size > 5 ? ', …' : ''}). ` : ''}Not added: ${p.review.length} to review, ${p.exclude.length} excluded.${$('skipConf').checked ? '' : ' If this list uses double opt-in, each person receives a confirmation email.'}</p>`;
  $('dlg3').showModal();
};
$('no3').onclick = () => $('dlg3').close();
$('yes3').onclick = async () => {
  $('dlg3').close(); let done = 0, added = 0, skipped = 0, failed = 0, idx = 0; $('addNew').disabled = true; const conf = $('skipConf').checked;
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
    items = analyse(subs); $('loadMsg').textContent = `${subs.length} rows read. Checking “${listName}” for people who are already there…`;
    const existing = new Set((await fetchAll('/api/subscribers', 'subscribers', `/api/subscribers?list=${uuid}&all=1`)).map((x) => String(x.email).trim().toLowerCase()));
    const blocked = new Set(await fetchAll('/api/suppressions', 'emails', '/api/suppressions'));
    let inList = 0, supp = 0;
    for (const it of items) { if (it.hard) continue;
      if (existing.has(it.email_clean)) { it.hard = 'already in this list (any status, e.g. unsubscribed)'; inList++; }
      else if (blocked.has(it.email_clean)) { it.hard = 'on Mailcoach suppression list'; supp++; } }
    window.__uuid = uuid; $('prefix').value = 'clean-' + new Date().toISOString().slice(0, 7);
    $('loadMsg').textContent = `${subs.length} rows read. ${inList} already in “${listName}” and ${supp} on the suppression list will be skipped.`; show('s2'); show('s3'); render(); $('s2').scrollIntoView({ behavior: 'smooth' }); show('prev', false);
  } catch (e) { $('loadMsg').textContent = e.message; $('loadMsg').className = 'msg err'; }
  $('prevOk').disabled = false;
};
