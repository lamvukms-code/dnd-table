import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import type { TrackInfo, TracksManifest } from './recordings.js';
import { LAG_RATE, lateStretches, splitLate } from './voiceLag.js';

/**
 * Build the "clean" version of a recorded session from its per-person tracks (see recordings.ts):
 *  - each track is put at its place on the video's timeline (start time in server ms),
 *  - stretched by a hair if that browser's audio clock ran fast / slow against the server clock
 *    (sound cards drift tens of ppm: ~1 s over a 4-hour session),
 *  - cleaned (high-pass for rumble, FFT denoiser for fans / hiss, then levelled so quiet and loud
 *    speakers sit together),
 *  - mixed, limited, and muxed with the original video (copied, not re-encoded):
 *    `buoi-choi-ban-dung.mp4` + an audio-only `tieng-sach.m4a` for editing.
 * The raw tracks stay untouched, so the mix can be redone with other settings (`npm run mix`).
 */

export const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

/** Per-track filter chain (exported for tests and for tuning). */
export const CLEAN_FILTER = 'highpass=f=80,afftdn=nr=12:nf=-45:tn=1,dynaudnorm=f=300:g=15:p=0.9:m=8';

/**
 * The video's own sound (DM mic + the computer's sound: Discord, the table's effects) as one more
 * input: it carries the players who have no track of their own (Discord on a phone, no mic in the
 * browser). Cleaned and levelled harder than a track (phone voices come in quiet and narrow), then
 * ducked whenever a tracked voice is talking, because those voices are in it too, a little late
 * (Discord's delay) — mixing both would sound doubled.
 * This works for the browser-mic tracks because they reach the mix BEFORE their copy in the video
 * sound, so the duck is already down. Discord's tracks arrive ~70 ms AFTER it: each word's start
 * leaked through and the DM echoed (heard 14/12/2026). So when the Discord bot (DndTable-recorder) recorded the same session, its per-person tracks are used
 * instead and the video's sound is dropped altogether (see findDiscordRecording).
 */
export const ROOM_FILTER = 'highpass=f=100,afftdn=nr=10:nf=-40:tn=1,dynaudnorm=f=250:g=11:p=0.85:m=12';
/**
 * The SFX track (the recording window's own tab sound: dice, hits, soundboard, music) is mixed as it
 * is — no denoiser or leveller, which would pump silence up between effects — just a little lower.
 * It is used with the Discord bot's voices (the video's sound, which also carries the effects, is
 * dropped then); with the video's sound in the mix it would double the effects, so it is left out.
 */
export const SFX_FILTER = 'volume=0.8';
export const ROOM_DUCK = 'sidechaincompress=threshold=0.015:ratio=12:attack=10:release=450:makeup=1';

const DRIFT_MIN_SEC = 0.5;

/**
 * Decode on the file's own clock: a browser mic that broke off for a moment leaves a hole in the
 * timestamps, and without async the sound after it moves up (6 s in one session, 27/12/2026).
 */
export const ON_CLOCK = 'aresample=48000:async=1:first_pts=0';

/** Tempo factor that maps a track's real length onto the wall-clock time it covered, or null. */
export function tempoFix(fileSec: number, startMs: number, endMs: number): number | null {
  const wall = (endMs - startMs) / 1000;
  if (!(fileSec > 30) || !(wall > 30)) return null; // too short to judge, or unknown end
  const r = fileSec / wall;
  if (r < 0.98 || r > 1.02) return null; // not clock drift: a gap or bad data, leave it alone
  // the noted end is only good to a few tenths of a second (the stop travels over the network): a small
  // mismatch is that, not drift, and "fixing" it pulled a voice 0.3 s off (27/12/2026)
  return Math.abs(fileSec - wall) < DRIFT_MIN_SEC ? null : r;
}

/** A track's file: relative to the session's tracks/ folder, or absolute (Discord bot tracks). */
export const trackPath = (folder: string, file: string) => (isAbsolute(file) ? file : join(folder, 'tracks', file));

export function buildMixArgs(folder: string, m: TracksManifest, durations: number[], videoSec = 0, videoAudio = false): string[] {
  const args = ['-y', '-hide_banner', '-nostats'];
  const hasVideo = !!m.video && existsSync(join(folder, m.video));
  if (hasVideo) args.push('-i', join(folder, m.video!));
  const first = hasVideo ? 1 : 0;
  m.tracks.forEach((t) => args.push('-i', trackPath(folder, t.file)));
  const chains = m.tracks.map((t, i) => {
    const f: string[] = [ON_CLOCK, 'aformat=channel_layouts=mono'];
    const tempo = tempoFix(durations[i] ?? 0, t.startMs, t.endMs);
    if (tempo) f.push(`atempo=${tempo.toFixed(6)}`);
    let offset = t.startMs - m.since;
    if (t.toMs) f.push(`atrim=end=${((t.toMs - t.startMs) / 1000).toFixed(3)}`);
    if (t.fromMs && t.fromMs > t.startMs) {
      f.push(`atrim=start=${((t.fromMs - t.startMs) / 1000).toFixed(3)}`, 'asetpts=PTS-STARTPTS', 'afade=t=in:d=0.2');
      offset = t.fromMs - m.since;
    }
    if (offset < 0) f.push(`atrim=start=${(-offset / 1000).toFixed(3)}`, 'asetpts=PTS-STARTPTS');
    f.push(t.kind === 'sfx' ? SFX_FILTER : CLEAN_FILTER);
    if (offset > 0) f.push(`adelay=${Math.round(offset)}:all=1`);
    return `[${first + i}:a]${f.join(',')}[t${i}]`;
  });
  const inputs = m.tracks.map((_, i) => `[t${i}]`).join('');
  const tail = 'alimiter=limit=0.9,pan=stereo|c0=c0|c1=c0,asplit=2[mv][ma]';
  const parts = [...chains];
  if (hasVideo && videoAudio) {
    // tracks summed → [voices] for the mix + [sc] as the key that ducks the room sound
    parts.push(`${inputs}amix=inputs=${m.tracks.length}:normalize=0:dropout_transition=0,asplit=2[voices][sc]`);
    parts.push(`[0:a]${ON_CLOCK},aformat=channel_layouts=mono,${ROOM_FILTER}[room0]`);
    parts.push(`[room0][sc]${ROOM_DUCK}[room]`);
    parts.push(`[voices][room]amix=inputs=2:normalize=0:dropout_transition=0,${tail}`);
  } else {
    parts.push(`${inputs}amix=inputs=${m.tracks.length}:normalize=0:dropout_transition=0,${tail}`);
  }
  const graph = parts.join(';');
  args.push('-filter_complex', graph);
  if (hasVideo) {
    args.push('-map', '0:v', '-map', '[mv]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart');
    // keep the video's own length (a track that ran on after the video stopped is cut there)
    if (videoSec > 0) args.push('-t', videoSec.toFixed(3));
    args.push(join(folder, 'buoi-choi-ban-dung.mp4'));
  } else {
    args.push('-map', '[mv]', '-f', 'null', '-');
  }
  args.push('-map', '[ma]', '-c:a', 'aac', '-b:a', '192k', join(folder, 'tieng-sach.m4a'));
  return args;
}

function run(cmd: string, args: string[]): Promise<{ code: number; err: string }> {
  return new Promise((res) => {
    let err = '';
    let p;
    try {
      p = spawn(cmd, args, { windowsHide: true });
    } catch (e) {
      res({ code: -1, err: String(e) });
      return;
    }
    p.stderr.on('data', (d: Buffer) => {
      err += d.toString();
      if (err.length > 200_000) err = err.slice(-100_000);
    });
    p.on('error', (e) => res({ code: -1, err: String(e) }));
    p.on('close', (code) => res({ code: code ?? -1, err }));
  });
}

/** Does the file have a sound stream? */
export async function hasAudioStream(file: string): Promise<boolean> {
  const { err } = await run(FFMPEG, ['-hide_banner', '-i', file]);
  return /Stream #\d+:\d+.*: Audio:/.test(err);
}

/** Real length of a media file in seconds (MediaRecorder files carry no duration header: remux to null). */
export async function mediaSeconds(file: string): Promise<number> {
  const { err } = await run(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-c', 'copy', '-f', 'null', '-']);
  const times = [...err.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const last = times[times.length - 1];
  if (last) return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
  return d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
}

/** A Discord bot recording (`<RECORDINGS_DIR>/<date time> discord[ (n)]/tracks/tracks.json`). */
export interface DiscordRecording {
  folder: string;
  /** Tracks with absolute file paths, labels renamed by ten-discord.json. */
  tracks: TrackInfo[];
  /** The bot is still recording: it rewrites tracks.json every 30 s until /dung. */
  active: boolean;
}

/** Discord name → table name, `<RECORDINGS_DIR>/ten-discord.json`: { "discord:<user id>" | "<Discord name>": "name" }. */
export function discordNames(base: string): Record<string, string> {
  try {
    return JSON.parse(readFileSync(join(base, 'ten-discord.json'), 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

const ACTIVE_MS = 75_000;

/**
 * The Discord bot recording that overlaps a session the most (≥ 1 minute), from the folders next to
 * it. `endMs`: when the session's video stopped (defaults to its last track's end).
 */
export function findDiscordRecording(folder: string, m: TracksManifest, endMs?: number, now = Date.now()): DiscordRecording | null {
  const base = dirname(folder);
  const end = endMs ?? Math.max(m.since, ...m.tracks.map((t) => t.endMs));
  const names = discordNames(base);
  let best: { rec: DiscordRecording; overlap: number } | null = null;
  let dirs: string[] = [];
  try {
    dirs = readdirSync(base).filter((d) => / discord( \(\d+\))?$/.test(d));
  } catch {
    return null;
  }
  for (const d of dirs) {
    const mf = join(base, d, 'tracks', 'tracks.json');
    let dm: TracksManifest & { source?: string };
    try {
      dm = JSON.parse(readFileSync(mf, 'utf8')) as TracksManifest & { source?: string };
    } catch {
      continue;
    }
    const tracks = (dm.tracks ?? []).filter((t) => t.bytes > 0 && existsSync(join(base, d, 'tracks', t.file)));
    if (dm.source !== 'discord' || !tracks.length) continue;
    const dStart = Math.min(...tracks.map((t) => t.startMs));
    const dEnd = Math.max(...tracks.map((t) => t.endMs));
    const overlap = Math.min(end, dEnd) - Math.max(m.since, dStart);
    if (overlap < 60_000 || (best && overlap <= best.overlap)) continue;
    const active = now - statSync(mf).mtimeMs < ACTIVE_MS;
    best = {
      overlap,
      rec: {
        folder: join(base, d),
        active,
        tracks: tracks.map((t) => ({ ...t, file: join(base, d, 'tracks', t.file), label: names[t.participantId] ?? names[t.label] ?? t.label })),
      },
    };
  }
  return best?.rec ?? null;
}

/** Wait (polling) while the overlapping Discord recording is still going; gives up after maxMs. */
export async function waitForDiscord(folder: string, m: TracksManifest, endMs: number, maxMs = 30 * 60_000, pollMs = 20_000): Promise<DiscordRecording | null> {
  const t0 = Date.now();
  let d = findDiscordRecording(folder, m, endMs);
  while (d?.active && Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, pollMs));
    d = findDiscordRecording(folder, m, endMs);
  }
  return d;
}

/**
 * The video's sound is only the DM's mic and the DM's own track covers the video: mixing both plays
 * the DM twice, ~100 ms apart (heard as an echo, 27/12/2026).
 */
export function videoSoundIsDuplicate(app: TracksManifest, videoSec: number): boolean {
  if (!app.soloMic) return false;
  const ms = app.tracks.filter((t) => t.participantId === app.soloMic && t.kind !== 'sfx').reduce((n, t) => n + (t.endMs - t.startMs), 0);
  return ms >= videoSec * 1000 * 0.9;
}

/** Seconds into the file of the last sound louder than `db` (0 when there is none). */
export async function lastSoundSeconds(file: string, fileSec: number, db = -50): Promise<number> {
  const { err } = await run(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=n=${db}dB:d=0.5`, '-f', 'null', '-']);
  // [silence_start …, silence_end …]: a last silence that runs to the end of the file started after the last sound
  const marks = [...err.matchAll(/silence_(start|end): (-?[\d.]+)/g)].map((x) => ({ kind: x[1], at: Number(x[2]) }));
  const last = marks[marks.length - 1];
  if (!last) return fileSec;
  if (last.kind === 'start') return Math.max(0, last.at);
  const start = marks[marks.length - 2]?.at ?? 0;
  return fileSec - last.at < 0.2 ? Math.max(0, start) : fileSec;
}

/** A file as mono samples at LAG_RATE, on its own clock. */
function samples(file: string): Promise<Float32Array> {
  return new Promise((res) => {
    const parts: Buffer[] = [];
    const p = spawn(FFMPEG, ['-v', 'error', '-i', file, '-map', '0:a:0', '-af', `aresample=${LAG_RATE}:async=1:first_pts=0`, '-ac', '1', '-f', 'f32le', '-'], { windowsHide: true });
    p.stdout.on('data', (d: Buffer) => parts.push(d));
    p.stderr.resume();
    p.on('error', () => res(new Float32Array(0)));
    p.on('close', () => {
      const b = Buffer.concat(parts);
      res(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))));
    });
  });
}

/** Move the late stretches of the bot's tracks back, for everyone who also has a browser mic to compare with. */
async function fixLateVoices(folder: string, app: TracksManifest, tracks: TrackInfo[], log: string[]): Promise<TrackInfo[]> {
  const out: TrackInfo[] = [];
  for (const t of tracks) {
    const own = app.tracks.filter((a) => a.kind !== 'sfx' && a.label.includes(t.label)).sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs))[0];
    if (!own) {
      out.push(t);
      continue;
    }
    const late = lateStretches(await samples(t.file), (t.startMs - app.since) / 1000, await samples(trackPath(folder, own.file)), (own.startMs - app.since) / 1000);
    for (const s of late) log.push(`${t.label}: ${s.from.toFixed(1)}–${s.to < Infinity ? s.to.toFixed(1) : 'hết'} giây trễ thêm ${s.shift.toFixed(2)} giây → kéo về`);
    out.push(...splitLate(t, app.since, late));
  }
  return out;
}

const FILL_MIN_MS = 10_000;

/**
 * The bot stopped before the session did (crash, network lost, 27/12/2026): from its last sound on, the
 * session's own browser mics carry the voices. Named like the bot's track of the same person when the names match.
 */
export function fillAfterDiscord(app: TracksManifest, discord: TrackInfo[], lastSoundMs: number): TrackInfo[] {
  return app.tracks
    .filter((t) => t.kind !== 'sfx' && t.endMs - lastSoundMs > FILL_MIN_MS)
    .map((t) => ({ ...t, label: discord.find((d) => t.label.includes(d.label))?.label ?? t.label, ...(t.startMs < lastSoundMs ? { fromMs: lastSoundMs } : {}) }));
}

/** Which tracks go into the mix: a finished Discord recording's (everyone, no video sound), else the session's own. */
export function mixTracks(app: TracksManifest, discord: DiscordRecording | null | undefined, videoAudio = false): TracksManifest {
  // voices from the bot, the table's effects from the recording window's SFX track
  if (discord && !discord.active) return { since: app.since, video: app.video, tracks: [...discord.tracks, ...app.tracks.filter((t) => t.kind === 'sfx')] };
  // the video's own sound already carries the effects (unless it is only the DM's mic)
  return videoAudio && !app.soloMic ? { ...app, tracks: app.tracks.filter((t) => t.kind !== 'sfx') } : app;
}

/**
 * Mix a session folder's tracks; writes `tracks/mix.log`. Null when there is nothing to mix.
 * With a finished Discord bot recording of the same time, its tracks are mixed instead (no video
 * sound) and listed in `tracks/discord.json` for the transcript.
 */
export async function mixSession(folder: string, discord?: DiscordRecording | null, manifest?: TracksManifest): Promise<{ ok: boolean; out?: string; note: string } | null> {
  const mf = join(folder, 'tracks', 'tracks.json');
  // the server passes the manifest (a session with no browser mic has no tracks.json but may have Discord tracks)
  if (!manifest && !existsSync(mf)) return null;
  const app = manifest ?? (JSON.parse(readFileSync(mf, 'utf8')) as TracksManifest);
  mkdirSync(join(folder, 'tracks'), { recursive: true });
  const videoSec = app.video && existsSync(join(folder, app.video)) ? await mediaSeconds(join(folder, app.video)) : 0;
  if (discord === undefined && process.env.MIX_DISCORD !== 'off') discord = findDiscordRecording(folder, app, videoSec > 0 ? app.since + videoSec * 1000 : undefined);
  const useDiscord = !!discord && !discord.active;
  if (!useDiscord && !app.tracks.length) return null;
  const videoAudio = !useDiscord && videoSec > 0 && process.env.MIX_ROOM_AUDIO !== 'off' && !videoSoundIsDuplicate(app, videoSec) && (await hasAudioStream(join(folder, app.video!)));
  let fill: TrackInfo[] = [];
  const lateLog: string[] = [];
  if (useDiscord) {
    // the bot pads its files by the clock, so their length is right; the end it noted may not be (a
    // crash leaves the last save's time, and tempoFix would stretch the voices to it: 15 s off, 27/12/2026)
    const sec = await Promise.all(discord!.tracks.map((t) => mediaSeconds(t.file)));
    const tracks = discord!.tracks.map((t, i) => (sec[i] > 0 ? { ...t, endMs: t.startMs + Math.round(sec[i] * 1000) } : t));
    const last = await Promise.all(tracks.map(async (t, i) => t.startMs + (await lastSoundSeconds(t.file, sec[i])) * 1000));
    fill = fillAfterDiscord(app, tracks, Math.round(Math.max(...last)));
    discord = { ...discord!, tracks: [...(await fixLateVoices(folder, app, tracks, lateLog)), ...fill] };
  }
  const m = mixTracks(app, discord, videoAudio);
  if (!m.tracks.length) return null;
  const sfxCount = m.tracks.filter((t) => t.kind === 'sfx').length;
  const sfxNote = sfxCount ? ` + ${sfxCount} track SFX của khung quay` : '';
  if (useDiscord) writeFileSync(join(folder, 'tracks', 'discord.json'), JSON.stringify({ ...m, source: 'discord', from: discord!.folder }, null, 1));
  const durations = await Promise.all(m.tracks.map((t) => mediaSeconds(trackPath(folder, t.file))));
  const args = buildMixArgs(folder, m, durations, videoSec, videoAudio);
  const t0 = Date.now();
  const { code, err } = await run(FFMPEG, args);
  const lines = [
    `Dựng tiếng sạch — ${new Date().toISOString()}`,
    useDiscord
      ? `Nguồn: ${new Set(discord!.tracks.map((t) => t.participantId)).size - new Set(fill.map((t) => t.participantId)).size} track bot Discord (${discord!.folder})${fill.length ? ` + ${fill.length} mic trình duyệt ghép bù từ giây ${((Math.max(...fill.map((t) => t.fromMs ?? 0)) - app.since) / 1000).toFixed(0)} (bot dừng sớm)` : ''}${sfxNote}, bỏ tiếng gốc của video`
      : `Nguồn: ${m.tracks.length - sfxCount} track trong app${sfxNote}${videoAudio ? ' + tiếng gốc của video (nén khi có người nói)' : ''}${discord?.active ? ' — bot Discord vẫn đang ghi, chưa dùng được' : ''}`,
    ...(lateLog.length ? [`Chỉnh giọng trễ: ${lateLog.join('; ')}`] : []),
    `ffmpeg ${args.map((a) => (/\s|;|\|/.test(a) ? `"${a}"` : a)).join(' ')}`,
    `Độ dài track (giây): ${m.tracks.map((t, i) => `${t.file}=${durations[i].toFixed(1)}`).join(', ')}`,
    `Kết quả: ${code === 0 ? 'OK' : `lỗi (mã ${code})`} sau ${((Date.now() - t0) / 1000).toFixed(0)} giây`,
    '',
    err.slice(-6000),
  ];
  writeFileSync(join(folder, 'tracks', 'mix.log'), lines.join('\n'));
  if (code !== 0) {
    const missing = code === -1 && /ENOENT/.test(err);
    return { ok: false, note: missing ? 'Không tìm thấy ffmpeg (cài ffmpeg hoặc đặt FFMPEG_PATH)' : 'ffmpeg báo lỗi, xem tracks/mix.log' };
  }
  const out = m.video ? join(folder, 'buoi-choi-ban-dung.mp4') : join(folder, 'tieng-sach.m4a');
  return { ok: true, out, note: useDiscord ? `${new Set(discord!.tracks.map((t) => t.participantId)).size - new Set(fill.map((t) => t.participantId)).size} track Discord${fill.length ? ` + ${fill.length} mic trình duyệt ghép bù` : ''}${sfxCount ? ' + SFX' : ''}` : `${m.tracks.length - sfxCount} track${sfxCount ? ' + SFX' : ''}${videoAudio ? ' + tiếng Discord' : ''}` };
}
