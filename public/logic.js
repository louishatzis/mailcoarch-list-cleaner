// Pure helpers: no network, no DOM. Used by the page and by the tests.
export const TYPOS = {
  'gmial.com':'gmail.com','gmai.com':'gmail.com','gnail.com':'gmail.com','gmail.co':'gmail.com','gmail.con':'gmail.com','gamil.com':'gmail.com','gmaill.com':'gmail.com',
  'hotmial.com':'hotmail.com','hotmal.com':'hotmail.com','hotmail.con':'hotmail.com','hotmail.co':'hotmail.com',
  'yaho.com':'yahoo.com','yahooo.com':'yahoo.com','yahoo.con':'yahoo.com','yhoo.com':'yahoo.com',
  'outlok.com':'outlook.com','outlook.con':'outlook.com','icloud.con':'icloud.com','iclould.com':'icloud.com','gmail.gr':'gmail.com',
};
export const ROLE = /^(info|sales|admin|support|contact|office|hello|marketing|webmaster|noreply|no-reply|postmaster|abuse|billing|team|hr|press|media|help|enquiries|mail|accounts|reception)$/i;
export const DISPOSABLE = new Set(['mailinator.com','guerrillamail.com','10minutemail.com','tempmail.com','temp-mail.org','trashmail.com','yopmail.com','throwawaymail.com','sharklasers.com','getnada.com','dispostable.com','maildrop.cc','fakeinbox.com','mintemail.com','spamgourmet.com']);
const EMAIL_RE = /^[A-Za-z0-9._%+\-']+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}$/;

export const normalizeEmail = (e) => String(e || '').trim().replace(/^<|>$/g, '').replace(/\s+/g, '').toLowerCase();

// subscribers: [{uuid,email,first_name,last_name,tags}] -> items with local findings
export function analyse(subscribers) {
  const seen = new Set();
  return subscribers.map((s) => {
    const email = normalizeEmail(s.email);
    const it = { ...s, email_clean: email, hard: '', suggestion: '', role: false, reach: '', why: '' };
    if (!email || !EMAIL_RE.test(email) || email.includes('..')) it.hard = 'invalid format';
    else if (seen.has(email)) it.hard = 'duplicate';
    else {
      seen.add(email);
      const [user, dom] = email.split('@');
      if (DISPOSABLE.has(dom)) it.hard = 'disposable address';
      if (TYPOS[dom]) it.suggestion = `${user}@${TYPOS[dom]}`;
      if (ROLE.test(user)) it.role = true;
    }
    return it;
  });
}

// Which pile does one item belong to right now?  send | review | exclude | unchecked
const domainOf = (it) => { const e = it.email_clean || it.email || ''; return e.slice(e.lastIndexOf('@') + 1).toLowerCase(); };
export const parseDomains = (text) => new Set(String(text || '').split(/[\s,;]+/).map((d) => d.trim().toLowerCase().replace(/^@/, '').replace(/^www\./, '')).filter(Boolean));
export const isFailed = (why) => why === 'timed out' || why === 'check failed' || String(why || '').startsWith('could not reach Reacher') || String(why || '').startsWith('reacher answered');
export function groupOf(it, opts) {
  if (it.hard) return 'exclude';
  if (it.decision === 'exclude') return 'exclude';
  if (it.decision === 'include' && it.reach !== 'invalid') return 'send';   // the person chose this address by hand
  if (opts.domExclude && opts.domExclude.has(domainOf(it))) return 'exclude';   // the person excluded this whole domain
  if (it.suggestion) return 'review';
  if (it.reach === 'invalid') return 'exclude';
  if (opts.reacher && (!it.reach || it.failed)) return 'unchecked';
  if (opts.domInclude && opts.domInclude.has(domainOf(it))) return 'send';   // the person included this whole domain
  if (it.role && !opts.includeRole) return 'review';
  if (it.reach === 'risky') return opts.includeRisky ? 'send' : 'review';
  if (it.reach === 'unknown') return opts.includeUnknown ? 'send' : 'review';
  return 'send';
}

function shuffle(a, rnd) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

// Splits the "send" pile into N batches (default 2) of near-equal size.
export function plan(items, opts) {
  const groups = { send: [], review: [], exclude: [], unchecked: [] };
  for (const it of items) groups[groupOf(it, opts)].push(it);
  const pool = opts.shuffle ? shuffle(groups.send, opts.rnd || Math.random) : groups.send;
  const n = Math.max(1, opts.batches || 2); const batches = Array.from({ length: n }, () => []);
  pool.forEach((it, i) => batches[Math.floor((i * n) / pool.length)].push(it));
  return { batches, review: groups.review, exclude: groups.exclude, unchecked: groups.unchecked };
}

const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(rows, columns) { return [columns.join(','), ...rows.map((r) => columns.map((c) => q(r[c])).join(','))].join('\n'); }

// ---- repeat runs: remember who was checked, via tags on the contact in Mailcoach
export const HY = { safe: 'hygiene-ok', risky: 'hygiene-risky', unknown: 'hygiene-unknown', invalid: 'hygiene-invalid' };
export const verifiedTag = (d = new Date()) => 'verified-' + d.toISOString().slice(0, 7);
const monthIndex = (y, m) => y * 12 + m;

// Reuses an earlier result when the contact carries a recent verified-YYYY-MM tag plus a hygiene-* tag.
export function applyPrior(items, months, now = new Date()) {
  if (!months) return 0;
  const cutoff = monthIndex(now.getUTCFullYear(), now.getUTCMonth()) - months; let n = 0;
  for (const it of items) {
    if (it.hard || it.reach) continue;
    const tags = it.tags || [];
    const when = tags.map((t) => /^verified-(\d{4})-(\d{2})$/.exec(t)).filter(Boolean).map((m) => monthIndex(+m[1], +m[2] - 1)).sort((a, b) => b - a)[0];
    if (when === undefined || when < cutoff) continue;
    const found = Object.entries(HY).find(([, tag]) => tags.includes(tag));
    if (!found) continue;
    it.reach = found[0]; it.why = 'checked earlier'; it.prior = true; n++;
  }
  return n;
}

// Tags to add and to remove for one contact when results are written back. group: send | review | exclude
export const HY_ALL = [...Object.values(HY), 'hygiene-review', 'hygiene-exclude'];
export function tagsFor(it, group, now = new Date()) {
  const add = []; let outcome = '';
  if (it.hard === 'invalid format' || it.hard === 'disposable address') outcome = HY.invalid;
  else if (it.failed) outcome = '';
  else if (it.skipped) outcome = HY.unknown;                 // you chose not to mailbox-check this domain: not “verified”                          // the check did not get an answer: record nothing
  else if (it.reach) { outcome = HY[it.reach]; if (!it.prior) add.push(verifiedTag(now)); }
  else if (group === 'send') outcome = 'hygiene-ok';          // passed the local checks (no mailbox check was done)
  if (group === 'review') add.push('hygiene-review');
  if (group === 'exclude') add.push('hygiene-exclude');
  if (outcome) add.push(outcome);
  const remove = (it.tags || []).filter((t) => HY_ALL.includes(t) && !add.includes(t));
  return { add, remove };
}

// Only clear-cut cases are offered for suppression: mailbox not found, not a typo candidate.
export const suppressible = (it) => !it.hard && it.reach === 'invalid' && !it.suggestion;

// ---- CSV upload
export function parseCsv(text) {
  text = String(text || '').replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', inq = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inq) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inq = false; } else cell += ch; }
    else if (ch === '"') inq = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((c) => c.trim() !== '')) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// Finds the email, first-name and last-name columns, with or without a header row.
export function csvToSubscribers(text) {
  const rows = parseCsv(text); if (!rows.length) return { subs: [], info: 'The file is empty.' };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  let ec = head.findIndex((h) => /e-?mail/.test(h)), hasHeader = ec >= 0;
  if (!hasHeader) { // no header: use the column that holds the most "@"
    const width = Math.max(...rows.map((r) => r.length)); let best = -1, bestN = 0;
    for (let c = 0; c < width; c++) { const n = rows.filter((r) => String(r[c] || '').includes('@')).length; if (n > bestN) { best = c; bestN = n; } }
    ec = best;
  }
  if (ec < 0) return { subs: [], info: 'Could not find an email column.' };
  let fc = -1, lc = -1, nc = -1;
  if (hasHeader) { fc = head.findIndex((h) => /^(first|given)|first.?name|όνομα/.test(h) && !/last|sur/.test(h)); lc = head.findIndex((h) => /last.?name|surname|family|επώνυμο/.test(h)); nc = head.findIndex((h) => h === 'name' || h === 'full name'); }
  const body = hasHeader ? rows.slice(1) : rows;
  const subs = body.map((r) => ({ uuid: '', email: (r[ec] || '').trim(), first_name: ((fc >= 0 ? r[fc] : nc >= 0 ? r[nc] : '') || '').trim(), last_name: ((lc >= 0 ? r[lc] : '') || '').trim(), tags: [] }));
  return { subs, info: `${subs.length} rows read. Email column: ${hasHeader ? rows[0][ec].trim() : 'column ' + (ec + 1) + ' (no header found)'}.` };
}

// ---- column mapping for CSV upload
export function sanitizeTag(v) {
  return String(v || '').trim().replace(/[^\p{L}\p{N}_ .:-]/gu, '-').replace(/\s+/g, ' ').slice(0, 64).trim();
}
const hasAt = (v) => String(v || '').includes('@');

// Looks at the parsed rows and proposes which column is what.
export function inspectCsv(rows, hasHeaderOverride) {
  if (!rows.length) return null;
  const width = Math.max(...rows.map((r) => r.length));
  const first = rows[0].map((h) => String(h || '').trim());
  const hdrGuess = first.some((h) => /e-?mail/i.test(h)) || (!first.some(hasAt) && rows.slice(1).some((r) => r.some(hasAt)));
  const hasHeader = hasHeaderOverride === undefined ? hdrGuess : hasHeaderOverride;
  const body = hasHeader ? rows.slice(1) : rows;
  const cols = Array.from({ length: width }, (_, c) => {
    const name = hasHeader && first[c] ? first[c] : `Column ${c + 1}`;
    const vals = body.map((r) => String(r[c] || '').trim()).filter(Boolean);
    return { index: c, name, sample: [...new Set(vals)].slice(0, 3), distinct: new Set(vals).size, filled: vals.length, ats: vals.filter(hasAt).length, role: 'ignore', prefix: true };
  });
  const pick = (re, role, avoid) => { const c = cols.find((x) => x.role === 'ignore' && re.test(x.name) && !(avoid && avoid.test(x.name))); if (c) c.role = role; };
  pick(/e-?mail/i, 'email');
  if (!cols.some((c) => c.role === 'email')) { const best = [...cols].sort((a, b) => b.ats - a.ats)[0]; if (best && best.ats > 0) best.role = 'email'; }
  pick(/^(first|given)|first.?name|όνομα/i, 'first', /last|sur/i);
  pick(/last.?name|surname|family|επώνυμο/i, 'last');
  if (!cols.some((c) => c.role === 'first')) pick(/^(full )?name$/i, 'first');
  return { hasHeader, cols, body };
}

// mapping: [{index, role: email|first|last|tag|ignore, prefix, name}] -> subscribers with csvTags
export function buildSubscribers(body, mapping) {
  const by = (role) => mapping.find((m) => m.role === role);
  const em = by('email'), fi = by('first'), la = by('last'), tg = mapping.filter((m) => m.role === 'tag');
  return body.map((r) => {
    const csvTags = [];
    for (const m of tg) for (const part of String(r[m.index] || '').split(/[;|]/)) {
      const v = sanitizeTag(part); if (!v) continue;
      const t = sanitizeTag(m.prefix ? `${m.name}:${v}` : v); if (t && !csvTags.includes(t)) csvTags.push(t);
    }
    return { uuid: '', email: String(r[em.index] || '').trim(), first_name: fi ? String(r[fi.index] || '').trim() : '', last_name: la ? String(r[la.index] || '').trim() : '', tags: [], csvTags: csvTags.slice(0, 12) };
  });
}
