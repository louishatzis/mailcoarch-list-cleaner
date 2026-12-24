import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/lists' };

export default async (req) => {
  const denied = guard(req, 'GET'); if (denied) return denied;
  try {
    const lists = []; let page = await mailcoach('/email-lists');
    for (let i = 0; i < 10; i++) {
      for (const l of page.data || []) lists.push({ uuid: l.uuid, name: l.name, count: l.active_subscribers_count ?? null });
      const next = page.links && page.links.next; if (!next) break;
      page = await mailcoach('', { url: next });
    }
    return json({ lists });
  } catch (e) { return fail(e); }
};
