import { guard, json } from './_lib.mjs';
export const config = { path: '/api/verify' };

// Checks ONE address with your Reacher server (REACHER_URL). Nothing about the address is logged or stored.
export default async (req) => {
  const denied = guard(req, 'POST'); if (denied) return denied;
  const url = process.env.REACHER_URL;
  if (!url) return json({ configured: false });
  let email; try { ({ email } = await req.json()); } catch { return json({ error: 'Bad body' }, 400); }
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return json({ error: 'Bad email' }, 400);
  let headers = { 'Content-Type': 'application/json' };
  try { if (process.env.REACHER_HEADERS_JSON) headers = { ...headers, ...JSON.parse(process.env.REACHER_HEADERS_JSON) }; } catch { /* ignore */ }
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 24000);
  try {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ to_email: email }), signal: ctl.signal });
    if (!res.ok) return json({ configured: true, reach: 'unknown', why: `reacher answered ${res.status}` });
    const j = await res.json(); const smtp = j.smtp || {}, misc = j.misc || {}, why = [];
    if (misc.is_disposable) why.push('disposable');
    if (misc.is_role_account) why.push('role account');
    if (smtp.is_catch_all) why.push('catch-all domain');
    if (smtp.has_full_inbox) why.push('full inbox');
    if (smtp.is_disabled) why.push('mailbox disabled');
    if (j.mx && j.mx.accepts_mail === false) why.push('domain cannot receive mail');
    return json({ configured: true, reach: ['safe', 'risky', 'invalid', 'unknown'].includes(j.is_reachable) ? j.is_reachable : 'unknown', why: why.join(', ') });
  } catch (e) {
    return json({ configured: true, reach: 'unknown', why: e.name === 'AbortError' ? 'timed out' : 'could not reach Reacher' });
  } finally { clearTimeout(t); }
};
