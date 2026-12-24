import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/confirm' };

const UUID = /^[0-9a-f-]{36}$/i;
// GET  ?list=<uuid>[&cursor=...]  -> people whose status is "unconfirmed" (read only)
// POST {uuid}                     -> confirms ONE subscriber, only if Mailcoach says they are unconfirmed.
// It never touches unsubscribed people and never unsubscribes or deletes anyone.
export default async (req) => {
  if (req.method === 'GET') {
    const denied = guard(req, 'GET'); if (denied) return denied;
    try {
      const u = new URL(req.url); const list = u.searchParams.get('list') || ''; const cursor = u.searchParams.get('cursor');
      if (!cursor && !UUID.test(list)) return json({ error: 'Bad list id' }, 400);
      let page = cursor ? await mailcoach('', { url: cursor }) : await mailcoach(`/email-lists/${list}/subscribers?filter[status]=unconfirmed`);
      const people = []; let next = null;
      for (let i = 0; i < 6; i++) {
        for (const s of page.data || []) people.push({ uuid: s.uuid, email: s.email });
        next = page.links && page.links.next; if (!next) break;
        if (i < 5) page = await mailcoach('', { url: next });
      }
      return json({ people, next: next || null });
    } catch (e) { return fail(e); }
  }
  const denied = guard(req, 'POST'); if (denied) return denied;
  try {
    const { uuid } = await req.json();
    if (!UUID.test(uuid || '')) return json({ error: 'Bad subscriber id' }, 400);
    const cur = (await mailcoach(`/subscribers/${uuid}`)) || {}; const s = cur.data || cur;
    if (s.status && s.status !== 'unconfirmed') return json({ ok: false, skipped: true, why: `status is ${s.status}` });
    if (s.unsubscribed_at) return json({ ok: false, skipped: true, why: 'unsubscribed' });
    try { await mailcoach(`/subscribers/${uuid}/confirm`, { method: 'POST' }); }
    catch (e) { if (e.status === 422) return json({ ok: false, skipped: true, why: 'Mailcoach refused (422), probably already confirmed' }); throw e; }
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
