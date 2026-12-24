import { guard, json } from './_lib.mjs';
export const config = { path: '/api/config' };

// Tells the page whether a Reacher server has been set up (never reveals its address).
export default async (req) => {
  const denied = guard(req, 'GET'); if (denied) return denied;
  return json({ reacher: Boolean(process.env.REACHER_URL) });
};
