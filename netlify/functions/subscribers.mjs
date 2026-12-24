import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/subscribers' };

const tagName = (t) => (typeof t === 'string' ? t : t && t.name) || '';

export default async (req) => {
  const denied = guard(req, 'GET'); if (denied) return denied;
  try {
    const u = new URL(req.url); const every = u.searchParams.get('all') === '1'; const list = u.searchParams.get('list') || ''; const cursor = u.searchParams.get('cursor');
    if (!cursor && !/^[0-9a-f-]{36}$/i.test(list)) return json({ error: 'Bad list id' }, 400);
    let page = cursor ? await mailcoach('', { url: cursor })
      : await mailcoach(`/email-lists/${list}/subscribers${every ? '' : '?filter[status]=subscribed'}`);
    const subscribers = []; let next = null;
    for (let i = 0; i < 6; i++) {
      for (const s of page.data || []) subscribers.push({ uuid: s.uuid, email: s.email, first_name: s.first_name || '', last_name: s.last_name || '', tags: (s.tags || []).map(tagName).filter(Boolean) });
      next = page.links && page.links.next; if (!next) break;
      if (i < 5) page = await mailcoach('', { url: next });
    }
    return json({ subscribers, next: next || null });
  } catch (e) { return fail(e); }
};
