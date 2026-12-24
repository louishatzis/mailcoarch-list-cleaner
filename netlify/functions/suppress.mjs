import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/suppress' };

// Adds ONE address to Mailcoach's suppression list (blocks it in every campaign). Reversible from Mailcoach, except spam-complaint ones.
export default async (req) => {
  const denied = guard(req, 'POST'); if (denied) return denied;
  try {
    const { email } = await req.json();
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) return json({ error: 'Bad email' }, 400);
    try { await mailcoach('/suppressions', { method: 'POST', body: { email } }); }
    catch (e) { if (e.status === 422) return json({ ok: true, already: true }); throw e; }
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
