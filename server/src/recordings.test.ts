import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RollLogEntry } from '@dnd-table/shared';
import { Recordings, TRACK_GRACE_MS, type TracksManifest } from './recordings.js';
import { CLEAN_FILTER, ROOM_DUCK, ROOM_FILTER, SFX_FILTER, buildMixArgs, fillAfterDiscord, findDiscordRecording, mixTracks, videoSoundIsDuplicate, tempoFix, type DiscordRecording } from './mix.js';

const dirs = () => {
  const root = mkdtempSync(join(tmpdir(), 'dnd-rec-'));
  return { tmp: join(root, 'tmp'), out: join(root, 'out') };
};
const entry = (id: string, ts: number, label: string): RollLogEntry =>
  ({ id, ts, actorId: 'system', actorName: 'Hệ thống', label, result: { notation: '', terms: [], total: 0 } }) as RollLogEntry;

describe('session recordings', () => {
  it('appends chunks in order, ignores resends, refuses gaps, then moves video + log into a dated folder', () => {
    const d = dirs();
    const r = new Recordings(d.tmp, d.out);
    const rec = r.start('mp4', 1_000_000);
    if (typeof rec === 'string') throw new Error(rec);
    expect(r.start('mp4')).toBe('Đang ghi hình rồi');
    expect(r.append(rec.id, 0, Buffer.from('ab'))).toBeNull();
    expect(r.append(rec.id, 0, Buffer.from('ab'))).toBeNull(); // resend after a lost reply
    expect(r.append(rec.id, 2, Buffer.from('zz'))).toBe('Thiếu đoạn 1');
    expect(r.append(rec.id, 1, Buffer.from('cd'))).toBeNull();
    expect(r.append('nope', 2, Buffer.from('x'))).toBe('Không có bản ghi này');
    r.captureLog([entry('old', 999_000, 'before'), entry('e1', 1_065_000, '🎲 Goblin')]);
    r.captureLog([entry('e1', 1_065_000, '🎲 Goblin'), entry('e2', 1_125_000, 'Next')]);
    const done = r.stop();
    expect(done?.bytes).toBe(4);
    expect(readdirSync(done!.folder).sort()).toEqual(['buoi-choi.mp4', 'nhat-ky.txt']);
    expect(readFileSync(join(done!.folder, 'buoi-choi.mp4'), 'utf8')).toBe('abcd');
    const log = readFileSync(join(done!.folder, 'nhat-ky.txt'), 'utf8');
    expect(log).toContain('    1:05  🎲 Goblin');
    expect(log).toContain('    2:05  Next');
    expect(log).not.toContain('before');
    expect(r.active).toBeNull();
  });

  it('collects per-person tracks after the video stops: waits for open tracks, then writes tracks.json', () => {
    const d = dirs();
    const r = new Recordings(d.tmp, d.out);
    const now = Date.now();
    expect(r.trackStart('p1', 'Mai Aria', 'webm', now)).toBe('DM không còn ghi hình');
    const rec = r.start('mp4', now);
    if (typeof rec === 'string') throw new Error(rec);
    const a = r.trackStart('p1', 'Mai: Aria?', 'webm', now + 120, now + 150);
    const b = r.trackStart('p2', 'Borin', 'webm', now + 999_999, now + 200); // absurd clock → server time
    const empty = r.trackStart('p3', 'Ghost', 'webm', now);
    if (typeof a === 'string' || typeof b === 'string' || typeof empty === 'string') throw new Error('track');
    expect(b.startMs).toBe(now + 200);
    expect(r.trackAppend(a.id, 'p2', 0, Buffer.from('x'), now)).toBe('Không có track này'); // not your track
    expect(r.trackAppend(a.id, 'p1', 0, Buffer.from('aa'), now + 5_000, now + 5_000)).toBeNull();
    expect(r.trackAppend(b.id, 'p2', 0, Buffer.from('bb'), now + 5_000, now + 5_000)).toBeNull();
    r.stop('', now + 6_000);
    // the video has stopped, track a still sends its last chunk, b is still open
    expect(r.trackAppend(a.id, 'p1', 1, Buffer.from('a2'), now + 6_500, now + 6_500)).toBeNull();
    expect(r.trackStop(a.id, 'p1', now + 6_600, now + 6_600)).toBeNull();
    expect(r.takeReady(now + 7_000)).toEqual([]); // b not closed yet, grace period running
    r.trackStop(b.id, 'p2', now + 7_000, now + 7_000);
    r.trackStop(empty.id, 'p3', now + 7_000, now + 7_000);
    const ready = r.takeReady(now + 7_100);
    expect(ready).toHaveLength(1);
    const m = ready[0].manifest;
    expect(m.tracks.map((t) => [t.file, t.startMs - now, t.endMs - now, t.bytes])).toEqual([
      ['01-Mai Aria.webm', 120, 6_600, 4],
      ['02-Borin.webm', 200, 7_000, 2],
    ]);
    const files = readdirSync(join(ready[0].folder, 'tracks')).sort();
    expect(files).toEqual(['01-Mai Aria.webm', '02-Borin.webm', 'tracks.json']);
    expect(readdirSync(d.tmp)).toEqual([]); // the empty track's file is gone too
  });

  it('gives up waiting for a track after the grace period; stalled tracks close', () => {
    const d = dirs();
    const r = new Recordings(d.tmp, d.out);
    const now = Date.now();
    const rec = r.start('webm', now);
    if (typeof rec === 'string') throw new Error(rec);
    const a = r.trackStart('p1', 'A', 'webm', now, now);
    if (typeof a === 'string') throw new Error(a);
    r.trackAppend(a.id, 'p1', 0, Buffer.from('aa'), now + 1000, now + 1000);
    r.stop('', now + 2000);
    expect(r.takeReady(now + 3000)).toEqual([]);
    expect(r.takeReady(now + 2000 + TRACK_GRACE_MS + 1)).toHaveLength(1);
    // stall watchdog
    const rec2 = r.start('webm', now + 100_000);
    if (typeof rec2 === 'string') throw new Error(rec2);
    const b = r.trackStart('p1', 'A', 'webm', now + 100_000, now + 100_000);
    if (typeof b === 'string') throw new Error(b);
    r.closeStalled(now + 100_000 + 91_000);
    expect(r.trackAppend(b.id, 'p1', 0, Buffer.from('x'), now, now + 100_000 + 91_000)).toBe('Không có track này');
  });

  it('rejects unknown formats and finalises a crashed recording (video + tracks) on start-up', () => {
    const d = dirs();
    const r = new Recordings(d.tmp, d.out);
    expect(r.start('avi')).toBe('Định dạng video không hỗ trợ');
    const rec = r.start('webm', 2_000_000);
    if (typeof rec === 'string') throw new Error(rec);
    r.append(rec.id, 0, Buffer.from('data'));
    const t = r.trackStart('p1', 'Mai', 'webm', Date.now());
    if (typeof t === 'string') throw new Error(t);
    writeFileSync(t.part, 'voice');
    // the server dies here; a new process finds the leftovers
    writeFileSync(join(d.tmp, '3000000-empty.webm.part'), '');
    const again = new Recordings(d.tmp, d.out);
    const found = again.recoverLeftovers();
    expect(found).toHaveLength(1);
    expect(readdirSync(found[0].folder).sort()).toEqual(['buoi-choi-dang-do.webm', 'nhat-ky.txt', 'tracks']);
    expect(found[0].manifest.tracks.map((x) => [x.file, x.participantId])).toEqual([['01-Mai.webm', 'p1']]); // name + owner kept by the side file
    expect(existsSync(join(found[0].folder, 'tracks', 'tracks.json'))).toBe(true);
    expect(readdirSync(d.tmp)).toEqual([]);
  });
});

describe('clean mix', () => {
  it('corrects clock drift only when it looks like drift', () => {
    expect(tempoFix(14_401.44, 0, 14_400_000)).toBeCloseTo(1.0001, 6); // 100 ppm fast over 4 h
    expect(tempoFix(5988.89, 0, 5_989_152)).toBeNull(); // 0.26 s: the noted end is off, the clock is not (27/12/2026)
    expect(tempoFix(3600.0001, 0, 3_600_000)).toBeNull(); // negligible
    expect(tempoFix(3000, 0, 3_600_000)).toBeNull(); // 17 % off: a gap, not drift
    expect(tempoFix(20, 0, 20_000)).toBeNull(); // too short to judge
    expect(tempoFix(100, 5000, 5000)).toBeNull(); // unknown end (recovered track)
  });

  it('places, cleans and mixes the tracks, copying the video', () => {
    const m: TracksManifest = {
      since: 10_000,
      video: 'no-such-video.mp4',
      tracks: [
        { file: '01-a.webm', participantId: 'a', label: 'a', startMs: 10_250, endMs: 10_000 + 3_600_000, bytes: 1 },
        { file: '02-b.webm', participantId: 'b', label: 'b', startMs: 9_900, endMs: 9_900 + 60_000, bytes: 1 },
      ],
    };
    const args = buildMixArgs('/x', m, [3601 - 0.25, 60]);
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain(`[0:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=mono,atempo=`); // no video file → tracks from input 0
    expect(graph).toContain(`${CLEAN_FILTER},adelay=250:all=1[t0]`);
    expect(graph).toContain('atrim=start=0.100,asetpts=PTS-STARTPTS');
    expect(graph).toContain('[t0][t1]amix=inputs=2:normalize=0');
    expect(args.some((a) => a.endsWith('tieng-sach.m4a'))).toBe(true);
    expect(args).not.toContain('-c:v');
  });
});

describe('clean mix with the Discord sound', () => {
  it('adds the video sound, cleaned and ducked under the tracked voices', () => {
    const root = mkdtempSync(join(tmpdir(), 'dnd-mix-'));
    writeFileSync(join(root, 'v.mp4'), 'x');
    const m: TracksManifest = {
      since: 0,
      video: 'v.mp4',
      tracks: [{ file: '01-a.webm', participantId: 'a', label: 'a', startMs: 0, endMs: 60_000, bytes: 1 }],
    };
    const graph = (va: boolean) => {
      const args = buildMixArgs(root, m, [60], 60, va);
      return args[args.indexOf('-filter_complex') + 1];
    };
    const g = graph(true);
    expect(g).toContain('[t0]amix=inputs=1:normalize=0:dropout_transition=0,asplit=2[voices][sc]');
    expect(g).toContain(`[0:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=mono,${ROOM_FILTER}[room0]`);
    expect(g).toContain(`[room0][sc]${ROOM_DUCK}[room]`);
    expect(g).toContain('[voices][room]amix=inputs=2');
    expect(graph(false)).not.toContain('[0:a]');
  });
});

describe('clean mix from the Discord bot (no echo, 14/12/2026)', () => {
  const app: TracksManifest = {
    since: 1_000_000,
    video: 'v.webm',
    tracks: [
      { file: '01-DM.webm', participantId: 'dm', label: 'DM', startMs: 1_000_500, endMs: 4_600_000, bytes: 9 },
      { file: '02-Ana.webm', participantId: 'p1', label: 'Ana Ivan', startMs: 1_002_000, endMs: 4_600_000, bytes: 9 },
    ],
  };

  it('keeps the browser-mic tracks as they are when there is no Discord recording', () => {
    expect(mixTracks(app, null).tracks.map((t) => t.label)).toEqual(['DM', 'Ana Ivan']);
  });

  it('finds the Discord bot recording of the same session, renames its people, and uses it instead', () => {
    const base = mkdtempSync(join(tmpdir(), 'dnd-rec-'));
    const session = join(base, '2026-12-13 20h52');
    mkdirSync(join(session, 'tracks'), { recursive: true });
    const bot = (name: string, since: number, users: [string, string][], ageMs: number) => {
      const d = join(base, name, 'tracks');
      mkdirSync(d, { recursive: true });
      const tracks = users.map(([id, label], i) => {
        writeFileSync(join(d, `0${i + 1}-${label}.ogg`), 'x');
        return { file: `0${i + 1}-${label}.ogg`, participantId: `discord:${id}`, label, startMs: since + 500, endMs: since + 3_500_000, bytes: 9 };
      });
      writeFileSync(join(d, 'tracks.json'), JSON.stringify({ since, source: 'discord', tracks }));
      const t = (Date.now() - ageMs) / 1000;
      utimesSync(join(d, 'tracks.json'), t, t);
    };
    bot('2026-12-13 20h53 discord', 1_050_000, [['11', 'kms'], ['22', 'Wolf']], 10 * 60_000);
    bot('2026-12-13 19h51 discord', 1_000_000, [], 10 * 60_000); // empty: a /ghi with nobody talking
    bot('2026-12-12 20h00 discord', -90_000_000, [['33', 'old']], 10 * 60_000); // control: other day, no overlap
    bot('2026-12-13 20h52 notes', 1_000_000, [['44', 'x']], 10 * 60_000); // control: not a bot folder
    writeFileSync(join(base, 'ten-discord.json'), JSON.stringify({ 'discord:11': 'DM', Wolf: 'Phil' }));

    const d = findDiscordRecording(session, app, 4_600_000)!;
    expect(d.folder).toBe(join(base, '2026-12-13 20h53 discord'));
    expect(d.active).toBe(false);
    expect(d.tracks.map((t) => t.label)).toEqual(['DM', 'Phil']);
    expect(d.tracks[0].file).toBe(join(base, '2026-12-13 20h53 discord', 'tracks', '01-kms.ogg'));
    const m = mixTracks(app, d);
    expect(m.tracks).toHaveLength(2);
    expect(m.since).toBe(app.since); // placed on the session video's clock
    const args = buildMixArgs(session, m, [3499.5, 3499.5], 0, false);
    expect(args).toContain(d.tracks[1].file); // absolute path used as is
    expect(args[args.indexOf('-filter_complex') + 1]).not.toContain('[room');

    bot('2026-12-13 20h53 discord', 1_050_000, [['11', 'kms'], ['22', 'Wolf']], 5_000); // still recording
    const live = findDiscordRecording(session, app, 4_600_000)!;
    expect(live.active).toBe(true);
    expect(mixTracks(app, live).tracks.map((t) => t.label)).toEqual(['DM', 'Ana Ivan']); // not used while it records: the session's own tracks
  });

  it("adds the recording window's SFX track to the bot's voices, unprocessed; leaves it out next to the video's sound", () => {
    const sfx = { file: '03-SFX ban choi.webm', participantId: 'dm', label: 'SFX ban choi', startMs: 1_000_200, endMs: 4_600_000, bytes: 9, kind: 'sfx' as const };
    const withSfx: TracksManifest = { ...app, tracks: [...app.tracks, sfx] };
    const bot: DiscordRecording = {
      folder: 'C:/rec/bot',
      active: false,
      tracks: [{ file: 'C:/rec/bot/tracks/01-kms.ogg', participantId: 'discord:11', label: 'DM', startMs: 1_000_500, endMs: 4_600_000, bytes: 9 }],
    };
    const m = mixTracks(withSfx, bot);
    expect(m.tracks.map((t) => t.label)).toEqual(['DM', 'SFX ban choi']); // bot voice + SFX, no browser mic
    const g = (() => {
      const a = buildMixArgs('C:/rec/s', m, [3599, 3599], 0, false);
      return a[a.indexOf('-filter_complex') + 1];
    })();
    expect(g).toContain("[0:a]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=mono"); // no video file here: inputs from 0
    const chains = g.split(';');
    expect(chains[0]).toContain(CLEAN_FILTER); // the voice is cleaned
    expect(chains[1]).toContain(SFX_FILTER);
    expect(chains[1]).not.toContain('afftdn'); // control: the SFX is not denoised / levelled
    expect(mixTracks(withSfx, null, true).tracks.map((t) => t.label)).toEqual(['DM', 'Ana Ivan']); // the video's sound has the effects
    expect(mixTracks(withSfx, null, false).tracks.map((t) => t.label)).toEqual(['DM', 'Ana Ivan', 'SFX ban choi']);
  });
});

describe('the bot stopped before the session did (27/12/2026)', () => {
  const app: TracksManifest = {
    since: 0,
    video: 'v.webm',
    tracks: [
      { file: '01-Ana.webm', participantId: 'p1', label: 'Ana Ivan', startMs: 0, endMs: 30_000, bytes: 9 }, // an early reconnect
      { file: '02-Ana.webm', participantId: 'p1', label: 'Ana Ivan', startMs: 32_000, endMs: 600_000, bytes: 9 },
      { file: '03-Bo.webm', participantId: 'p2', label: 'Bo', startMs: 550_000, endMs: 600_000, bytes: 9 },
      { file: '04-SFX.webm', participantId: 'dm', label: 'SFX', startMs: 0, endMs: 600_000, bytes: 9, kind: 'sfx' as const },
    ],
  };
  const bot = [{ file: 'C:/b/01.ogg', participantId: 'discord:1', label: 'Ana', startMs: 1_000, endMs: 500_000, bytes: 9 }];

  it("fills the rest from the browser mics, under the bot's names, starting at its last sound", () => {
    const fill = fillAfterDiscord(app, bot, 500_000);
    expect(fill.map((t) => [t.file, t.label, t.fromMs])).toEqual([['02-Ana.webm', 'Ana', 500_000], ['03-Bo.webm', 'Bo', undefined]]);
    const a = buildMixArgs('C:/rec/s', { since: 0, tracks: [...bot, ...fill] }, [499, 568, 50], 0, false);
    const chains = a[a.indexOf('-filter_complex') + 1].split(';');
    expect(chains[0]).not.toContain('atrim'); // control: the bot's own track is whole
    expect(chains[1]).toContain('atrim=start=468.000'); // 500 s on the video = 468 s into this file
    expect(chains[1]).toContain('adelay=500000:all=1');
    expect(chains[2]).toContain('adelay=550000:all=1');
  });

  it('adds nothing when the bot recorded to the end', () => {
    expect(fillAfterDiscord(app, bot, 595_000)).toEqual([]);
  });
});

describe("video sound that is only the DM's mic", () => {
  const sfx = { file: '03-SFX.webm', participantId: 'dm', label: 'SFX', startMs: 0, endMs: 100_000, bytes: 9, kind: 'sfx' as const };
  const dm = { file: '01-DM.webm', participantId: 'dm', label: 'DM', startMs: 1_000, endMs: 100_000, bytes: 9 };
  const m: TracksManifest = { since: 0, video: 'v.webm', soloMic: 'dm', tracks: [dm, sfx] };

  it("is left out when the DM's own track covers the video", () => {
    expect(videoSoundIsDuplicate(m, 100)).toBe(true);
    expect(videoSoundIsDuplicate({ ...m, soloMic: undefined }, 100)).toBe(false); // the computer's sound is in it
    expect(videoSoundIsDuplicate({ ...m, tracks: [sfx] }, 100)).toBe(false); // no mic track: the video's is the only copy
    expect(videoSoundIsDuplicate({ ...m, tracks: [{ ...dm, endMs: 40_000 }, sfx] }, 100)).toBe(false); // the track broke off
  });

  it('keeps the SFX track (the effects are not in the video)', () => {
    expect(mixTracks(m, null, true).tracks.map((t) => t.label)).toEqual(['DM', 'SFX']);
  });

  it('is remembered in the manifest', () => {
    const d = dirs();
    const r = new Recordings(d.tmp, d.out);
    r.start('webm', 1_000, 'dm');
    r.stop('', 2_000);
    expect(r.takeReady(2_000 + TRACK_GRACE_MS + 1)[0].manifest.soloMic).toBe('dm');
  });
});

describe('recording without picture', () => {
  it('drops an empty video but keeps the tracks', () => {
    const d = dirs();
    const r = new Recordings(d.tmp, d.out);
    const now = Date.now();
    const rec = r.start('mp4', now);
    if (typeof rec === 'string') throw new Error(rec);
    const t = r.trackStart('p1', 'Mai', 'webm', now, now);
    if (typeof t === 'string') throw new Error(t);
    r.trackAppend(t.id, 'p1', 0, Buffer.from('voice'), now + 1000, now + 1000);
    const done = r.stop('', now + 2000);
    r.trackStop(t.id, 'p1', now + 2000, now + 2000);
    const [ready] = r.takeReady(now + 2100);
    expect(ready.manifest.video).toBeUndefined();
    expect(readdirSync(done!.folder).sort()).toEqual(['nhat-ky.txt', 'tracks']);
    expect(readdirSync(d.tmp)).toEqual([]);
  });
});
