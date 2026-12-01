import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { countVisitors, dayKey, handleStats, recordVisitor, visitorHash } from '../../src/worker/visitors';
import { handleCheck } from '../../src/worker/api';
import type { Env } from '../../src/worker/env';

const mkEnv = (extra: Partial<Env> = {}): Env => ({ DB: env.DB, VISITOR_SALT: 'test-salt', ...extra }) as Env;
const ctx = () => {
  const ps: Promise<unknown>[] = [];
  return { c: { waitUntil: (p: Promise<unknown>) => void ps.push(p), passThroughOnException() {} } as unknown as ExecutionContext, ps };
};
// Each test uses its own day so the shared D1 state doesn't leak between tests.
let n = 0;
const freshDay = () => Date.UTC(2020, 0, 1 + ++n, 12);

describe('visitor fingerprint', () => {
  it('is stable for the same ip, ua and day, and differs by day', async () => {
    const a = await visitorHash('1.2.3.4', 'ua', '2026-12-01', 's');
    expect(a).toBe(await visitorHash('1.2.3.4', 'ua', '2026-12-01', 's'));
    expect(a).not.toBe(await visitorHash('1.2.3.4', 'ua', '2026-12-02', 's'));
    expect(a).not.toBe(await visitorHash('1.2.3.5', 'ua', '2026-12-01', 's'));
  });

  it('never contains the raw ip', async () => {
    const h = await visitorHash('203.0.113.9', 'Mozilla', '2026-12-01', 's');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain('203');
  });

  it('dayKey is the UTC date', () => {
    expect(dayKey(Date.UTC(2026, 11, 1, 23, 59))).toBe('2026-12-01');
    expect(dayKey(Date.UTC(2026, 11, 2, 0, 0))).toBe('2026-12-02');
  });
});

describe('counting', () => {
  it('counts the same visitor once per day and different visitors separately', async () => {
    const now = freshDay();
    const day = dayKey(now);
    await recordVisitor(env.DB, await visitorHash('1.1.1.1', 'ua', day, 's'), day);
    await recordVisitor(env.DB, await visitorHash('1.1.1.1', 'ua', day, 's'), day);
    await recordVisitor(env.DB, await visitorHash('2.2.2.2', 'ua', day, 's'), day);
    expect(await countVisitors(env.DB, day)).toBe(2);
  });

  it('a real search records the visitor; a suggestion call does not', async () => {
    const now = freshDay();
    const f = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    const search = async (qs: string, ip: string) => {
      const { c, ps } = ctx();
      const res = await handleCheck(new Request(`https://e.test/api/check?${qs}`, { headers: { 'CF-Connecting-IP': ip } }), mkEnv(), c, f, now);
      await res.text();
      await Promise.all(ps);
    };
    await search('name=alpha&platforms=github', '9.9.9.1');
    await search('name=alphadev&platforms=github&suggestion=1', '9.9.9.2');
    expect(await countVisitors(env.DB, dayKey(now))).toBe(1);
  });
});

describe('/api/stats', () => {
  it('returns today and the number of people', async () => {
    const now = freshDay();
    const day = dayKey(now);
    for (const ip of ['a', 'b', 'c']) await recordVisitor(env.DB, await visitorHash(ip, 'ua', day, 's'), day);
    const res = await handleStats(new Request('https://e.test/api/stats'), mkEnv(), now, null);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=60');
    expect(await res.json()).toEqual({ day, people: 3 });
  });

  it('deletes visitor rows older than two days', async () => {
    const now = freshDay();
    const old = dayKey(now - 3 * 86_400_000);
    await recordVisitor(env.DB, 'oldhash', old);
    await handleStats(new Request('https://e.test/api/stats'), mkEnv(), now, null);
    expect(await countVisitors(env.DB, old)).toBe(0);
  });
});
