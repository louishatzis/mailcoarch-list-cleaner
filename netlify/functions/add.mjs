import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/add' };

const TAG = /^[\p{L}\p{N}_ .:-]{1,64}$/u;
// Adds ONE new subscriber to a list. "strict" makes Mailcoach refuse anyone who already exists, so nobody who unsubscribed can be re-subscribed.
export default async (req) => {
  const denied = guard(req, 'POST'); if (denied) return denied;
  try {
    const { list, email, first_name, last_name, tags, skip_confirmation } = await req.json();
    if (!/^[0-9a-f-]{36}$/i.test(list || '')) return json({ error: 'Bad list id' }, 400);
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return json({ error: 'Bad email' }, 400);
    if (!Array.isArray(tags) || tags.length > 20 || !tags.every((t) => typeof t === 'string' && TAG.test(t))) return json({ error: 'Bad tags' }, 400);
    const body = { email, tags, strict: true, skip_confirmation: skip_confirmation !== false };
    if (first_name) body.first_name = String(first_name).slice(0, 120);
    if (last_name) body.last_name = String(last_name).slice(0, 120);
    try { await mailcoach(`/email-lists/${list}/subscribers`, { method: 'POST', body }); }
    catch (e) { if ([400, 409, 422].includes(e.status)) return json({ ok: false, skipped: true }); throw e; }
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
