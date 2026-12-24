import { guard, json, mailcoach, fail } from './_lib.mjs';
export const config = { path: '/api/suppressions' };

// Returns the addresses on Mailcoach's suppression list (read only).
export default async (req) => {
  const denied = guard(req, 'GET'); if (denied) return denied;
  try {
    const cursor = new URL(req.url).searchParams.get('cursor');
    let page = cursor ? await mailcoach('', { url: cursor }) : await mailcoach('/suppressions');
    const emails = []; let next = null;
    for (let i = 0; i < 6; i++) {
      for (const s of page.data || []) if (s.email) emails.push(String(s.email).trim().toLowerCase());
      next = page.links && page.links.next; if (!next) break;
      if (i < 5) page = await mailcoach('', { url: next });
    }
    return json({ emails, next: next || null });
  } catch (e) { return fail(e); }
};
