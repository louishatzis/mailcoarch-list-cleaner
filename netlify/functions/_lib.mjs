import { timingSafeEqual } from 'node:crypto';

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function authorized(req) {
  const want = process.env.APP_PASSWORD || '';
  if (!want) return false;
  const a = Buffer.from(req.headers.get('x-app-password') || '');
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function guard(req, method) {
  if (req.method !== method) return json({ error: 'Method not allowed' }, 405);
  if (!process.env.APP_PASSWORD) return json({ error: 'APP_PASSWORD is not set on the server' }, 500);
  if (!authorized(req)) return json({ error: 'Wrong password' }, 401);
  return null;
}

const base = () => (process.env.MAILCOACH_API_URL || '').replace(/\/+$/, '');

// Calls Mailcoach. `url` (a "next page" link) must stay on the same host as MAILCOACH_API_URL.
export async function mailcoach(path, { method = 'GET', body, url } = {}) {
  const b = base();
  if (!b || !process.env.MAILCOACH_TOKEN) throw Object.assign(new Error('MAILCOACH_API_URL / MAILCOACH_TOKEN not set'), { status: 500 });
  const target = url || b + path;
  if (new URL(target).origin !== new URL(b).origin) throw Object.assign(new Error('Refusing to call another host'), { status: 400 });
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(target, {
      method,
      headers: { Authorization: `Bearer ${process.env.MAILCOACH_TOKEN}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429 && attempt < 2) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || 2, 8);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (!res.ok) throw Object.assign(new Error(`Mailcoach answered ${res.status}`), { status: res.status === 401 || res.status === 403 ? 502 : res.status });
    if (res.status === 204) return null;
    const text = await res.text();
    if (!text.trim()) return null;
    try { return JSON.parse(text); } catch { return null; }
  }
}

export const fail = (e) => json({ error: e.message || 'Server error' }, e.status && e.status >= 400 && e.status < 600 ? e.status : 500);
