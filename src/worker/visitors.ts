import type { Env } from './env';

const DEV_SALT = 'onehandle-dev-salt';
const KEEP_DAYS = 2;

/** UTC calendar day, e.g. 2026-12-01. The count resets at midnight UTC. */
export function dayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * One-way daily fingerprint: HMAC-SHA256 keyed by the secret salt and the day, over IP + User-Agent.
 * The raw IP is never stored, and the day in the key means fingerprints can't be linked across days.
 */
export async function visitorHash(ip: string, ua: string, day: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(`${salt}:${day}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${ip}|${ua}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function recordVisitor(db: D1Database, hash: string, day: string): Promise<void> {
  await db.prepare('INSERT OR IGNORE INTO visitors (day, hash) VALUES (?1, ?2)').bind(day, hash).run();
}

export async function countVisitors(db: D1Database, day: string): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM visitors WHERE day = ?1').bind(day).first<{ n: number }>();
  return row?.n ?? 0;
}

/** Count the person behind a real search. Best-effort: callers run it in waitUntil and ignore failures. */
export async function countSearch(request: Request, env: Env, now: number): Promise<void> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown-ip';
  const ua = request.headers.get('User-Agent') ?? '';
  const day = dayKey(now);
  await recordVisitor(env.DB, await visitorHash(ip, ua, day, env.VISITOR_SALT ?? DEV_SALT), day);
}

/**
 * GET /api/stats -> { day, people }. Cached at the edge for 60 s so page views cost almost no reads.
 * `cache` is injectable for tests (null = no edge cache).
 */
export async function handleStats(
  request: Request,
  env: Env,
  now: number = Date.now(),
  // Workers' caches.default (the DOM lib in this tsconfig doesn't know it).
  cache: Cache | null = typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null,
): Promise<Response> {
  const day = dayKey(now);
  const cacheKey = new Request(new URL(`/api/stats?day=${day}`, request.url).toString());
  const hit = cache ? await cache.match(cacheKey).catch(() => undefined) : undefined;
  if (hit) return hit;

  const oldest = dayKey(now - KEEP_DAYS * 86_400_000);
  await env.DB.prepare('DELETE FROM visitors WHERE day < ?1').bind(oldest).run().catch(() => undefined);
  const people = await countVisitors(env.DB, day).catch(() => 0);

  const res = new Response(JSON.stringify({ day, people }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
  });
  if (cache) await cache.put(cacheKey, res.clone()).catch(() => undefined);
  return res;
}
