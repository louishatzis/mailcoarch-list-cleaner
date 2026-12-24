import { guard, json } from './_lib.mjs';
export const config = { path: '/api/verify' };

// Checks ONE address with your Reacher server (REACHER_URL). Nothing about the address is logged or stored.
export default async (req) => {
  const denied = guard(req, 'POST'); if (denied) return denied;
  const url = process.env.REACHER_URL;
  if (!url) return json({ configured: false });
  let email, timeout; try { ({ email, timeout } = await req.json()); } catch { return json({ error: 'Bad body' }, 400); }
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return json({ error: 'Bad email' }, 400);
  let headers = { 'Content-Type': 'application/json' };
  try { if (process.env.REACHER_HEADERS_JSON) headers = { ...headers, ...JSON.parse(process.env.REACHER_HEADERS_JSON) }; } catch { /* ignore */ }
  const secs = Math.min(50, Math.max(5, Number(timeout) || 24));
  const extra = { check_gravatar: false };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), secs * 1000);
  try {
    const ask = (body) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal });
    let res = await ask({ to_email: email, ...extra });
    if (res.status === 400 || res.status === 422) res = await ask({ to_email: email });
    if (!res.ok) return json({ configured: true, reach: 'unknown', failed: true, why: `reacher answered ${res.status}` });
    const j = await res.json(); const smtp = j.smtp || {}, misc = j.misc || {}, why = [];
    if (misc.is_disposable) why.push('disposable');
    if (misc.is_role_account) why.push('role account');
    if (smtp.is_catch_all) why.push('catch-all domain');
    if (smtp.has_full_inbox) why.push('full inbox');
    if (smtp.is_disabled) why.push('mailbox disabled');
    if (j.mx && j.mx.accepts_mail === false) why.push('domain cannot receive mail');
    let reach = ['safe', 'risky', 'invalid', 'unknown'].includes(j.is_reachable) ? j.is_reachable : 'unknown';
    if (reach === 'risky' && smtp.is_catch_all && !smtp.has_full_inbox) reach = 'unknown';   // a catch-all server cannot confirm a mailbox, the same as Gmail or Yahoo
    return json({ configured: true, reach, why: why.join(', '), catchAll: Boolean(smtp.is_catch_all), deadDomain: reach === 'invalid' && Boolean(j.mx) && j.mx.accepts_mail === false });
  } catch (e) {
    return json({ configured: true, reach: 'unknown', failed: true, why: e.name === 'AbortError' ? 'timed out' : `could not reach Reacher (${(e.cause && e.cause.code) || e.name})` });
  } finally { clearTimeout(t); }
};
