import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/unsub' };

const UUID = /^[0-9a-f-]{36}$/i;
// Unsubscribes ONE person who is currently subscribed. It never deletes anyone and never subscribes anyone.
export default async (req) => {
  const denied = guard(req, 'POST'); if (denied) return denied;
  try {
    const { uuid } = await req.json();
    if (!UUID.test(uuid || '')) return json({ error: 'Bad subscriber id' }, 400);
    const cur = (await mailcoach(`/subscribers/${uuid}`)) || {}; const s = cur.data || cur;
    if (s.status && s.status !== 'subscribed') return json({ ok: false, skipped: true, why: `status is ${s.status}` });
    if (s.unsubscribed_at) return json({ ok: false, skipped: true, why: 'already unsubscribed' });
    await mailcoach(`/subscribers/${uuid}/unsubscribe`, { method: 'POST' });
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
