import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/tag' };

const OK = /^[\p{L}\p{N}_ .:-]{1,64}$/u;
// Adds tags to one subscriber, and may remove old "hygiene-*" tags. It never unsubscribes or deletes anyone.
export default async (req) => {
  const denied = guard(req, 'POST'); if (denied) return denied;
  try {
    const { uuid, tags, remove } = await req.json();
    if (!/^[0-9a-f-]{36}$/i.test(uuid || '')) return json({ error: 'Bad subscriber id' }, 400);
    if (!Array.isArray(tags) || !tags.length || tags.length > 20 || !tags.every((t) => typeof t === 'string' && OK.test(t))) return json({ error: 'Bad tags' }, 400);
    const rm = remove === undefined ? [] : remove;
    if (!Array.isArray(rm) || rm.length > 6 || !rm.every((t) => typeof t === 'string' && /^hygiene-[a-z]+$/.test(t))) return json({ error: 'Bad remove list' }, 400);
    await mailcoach(`/subscribers/${uuid}/tags`, { method: 'POST', body: { tags } });
    if (rm.length) await mailcoach(`/subscribers/${uuid}/tags`, { method: 'DELETE', body: { tags: rm } });
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
