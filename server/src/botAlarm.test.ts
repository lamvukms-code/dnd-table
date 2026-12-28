import { describe, expect, it } from 'vitest';
import { botAlarm } from './botAlarm.js';

describe('botAlarm', () => {
  const since = 1_000_000;
  const now = since + 600_000;
  it('warns when the bot died, lost the connection, or stopped by itself', () => {
    expect(botAlarm({ state: 'recording', lastAlive: now - 60_000 }, since, now)).toMatch(/bị tắt/);
    expect(botAlarm({ state: 'lost', lastAlive: now - 1000, lostAt: now - 9000 }, since, now)).toMatch(/mất kết nối/);
    expect(botAlarm({ state: 'stopped', reason: 'x', lastAlive: now - 60_000 }, since, now)).toMatch(/đã dừng/);
  });
  it('is quiet when all is well, after /dung, with no recording, and for an old session', () => {
    expect(botAlarm({ state: 'recording', lastAlive: now - 6000 }, since, now)).toBeUndefined();
    expect(botAlarm({ state: 'stopped', lastAlive: now - 60_000 }, since, now)).toBeUndefined();
    expect(botAlarm({ state: 'recording', lastAlive: now - 60_000 }, undefined, now)).toBeUndefined();
    expect(botAlarm({ state: 'recording', lastAlive: since - 1 }, since, now)).toBeUndefined();
    expect(botAlarm(null, since, now)).toBeUndefined();
  });
});
