import { describe, expect, it } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { clientIp, isDmOnlyMapPath, isScenarioFileName, RateLimiter, TokenBucket } from './security.js';

const req = (remote: string, headers: Record<string, string> = {}) =>
  ({ socket: { remoteAddress: remote }, headers }) as unknown as IncomingMessage;

describe('clientIp', () => {
  it('trusts forwarding headers only from a local proxy', () => {
    expect(clientIp(req('127.0.0.1', { 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7');
    expect(clientIp(req('::1', { 'x-forwarded-for': '198.51.100.2, 10.0.0.1' }))).toBe('198.51.100.2');
    // a direct client can't pretend to be someone else
    expect(clientIp(req('198.51.100.9', { 'cf-connecting-ip': '1.2.3.4' }))).toBe('198.51.100.9');
    expect(clientIp(req('127.0.0.1'))).toBe('127.0.0.1');
  });
});

describe('RateLimiter', () => {
  it('allows max hits per window, then blocks until the window resets', () => {
    const lim = new RateLimiter(3, 1000);
    expect([lim.hit('a', 0), lim.hit('a', 1), lim.hit('a', 2), lim.hit('a', 3)]).toEqual([true, true, true, false]);
    expect(lim.blocked('a', 500)).toBe(true);
    expect(lim.hit('b', 500)).toBe(true); // per key
    expect(lim.hit('a', 1000)).toBe(true);
    expect(lim.blocked('a', 1001)).toBe(false);
  });
});

describe('TokenBucket', () => {
  it('lets a burst through, drops a flood, refills over time', () => {
    const b = new TokenBucket(3, 1);
    const t0 = Date.now();
    expect([b.take(t0), b.take(t0), b.take(t0), b.take(t0)]).toEqual([true, true, true, false]);
    expect(b.take(t0 + 1000)).toBe(true);
    expect(b.take(t0 + 1000)).toBe(false);
  });
});

describe('isDmOnlyMapPath', () => {
  const have = new Set(['campaign/a.webp', 'campaign/a_gm.webp', 'odd/c_gm.webp']);
  const exists = (rel: string) => have.has(rel);
  it('hides a DM copy that has a players image, and the library index', () => {
    expect(isDmOnlyMapPath('/campaign/a_gm.webp', exists)).toBe(true);
    expect(isDmOnlyMapPath('/campaign/A_GM.webp'.replace('A_GM', 'a_gm'), exists)).toBe(true);
    expect(isDmOnlyMapPath('/campaign/a%5Fgm.webp', exists)).toBe(true); // percent-encoded underscore
    expect(isDmOnlyMapPath('/index.json', exists)).toBe(true);
    expect(isDmOnlyMapPath('/index-20261127-dd.backup.json', exists)).toBe(true);
    // Windows path tricks that still open the DM file
    expect(isDmOnlyMapPath('/campaign/a_gm.webp::$DATA', exists)).toBe(true);
    expect(isDmOnlyMapPath('/campaign/a_gm.webp. ', exists)).toBe(true);
    expect(isDmOnlyMapPath('/campaign/a_gm.webp/', exists)).toBe(true);
  });
  it('leaves players images and lone DM images public', () => {
    expect(isDmOnlyMapPath('/campaign/a.webp', exists)).toBe(false);
    expect(isDmOnlyMapPath('/odd/c_gm.webp', exists)).toBe(false);
    expect(isDmOnlyMapPath('/campaign/roofs/s1.webp', exists)).toBe(false);
  });
});

describe('isScenarioFileName', () => {
  it('takes plain .md names only', () => {
    expect(isScenarioFileName('20-chapter1.md')).toBe(true);
    expect(isScenarioFileName('Chương 2 — quận.MD')).toBe(true);
    expect(isScenarioFileName('notes.txt')).toBe(false);
    expect(isScenarioFileName('../room.md')).toBe(false);
    expect(isScenarioFileName('a/b.md')).toBe(false);
    expect(isScenarioFileName('a\\b.md')).toBe(false);
    expect(isScenarioFileName('x.md::$DATA')).toBe(false);
    expect(isScenarioFileName('.hidden.md')).toBe(false);
  });
});
