import { createServer, type IncomingMessage } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import express from 'express';
import compression from 'compression';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { nanoid } from 'nanoid';
import { Room } from './room.js';
import { clientIp, isDmOnlyMapPath, isScenarioFileName, rateLimit, RateLimiter, securityHeaders, TokenBucket } from './security.js';
import { accessConfigFromEnv, AuthIds, isDmAuth, makeAuthResolver, type TableAuth } from './accessAuth.js';
import { Recordings, type TracksManifest } from './recordings.js';
import * as soundboard from './soundboard.js';
import { botAlarm, type BotStatus } from './botAlarm.js';
import { findDiscordRecording, mixSession, waitForDiscord } from './mix.js';
import { queueTranscribe, transcribeEnabled } from './transcribe.js';
import { writeSessionNames } from './glossary.js';
import {
  PROTOCOL_VERSION,
  type ClientEnvelope,
  type HomebrewEntry,
  type Participant,
  type RoomState,
  type Token,
  formatElapsed,
  rollLogForPlayers,
  sheetsForStream,
  referenceForPlayers,
  type SettingReference,
  patchMessage,
  viewJson,
  withKeys,
  type ViewJson,
  speakerCards,
  sheetsForPlayer,
  statsHiddenFromPlayers,
  tokenForPlayers,
  type ServerEvent,
  type CustomClassDef,
  registerCustomClass,
  registerCustomWeapons,
  type CustomWeaponDef,
  registerMoonRules,
  type MoonRulesFile,
  registerFeatureDefs,
  registerFeatDefs,
  registerSpeciesDefs,
  type SpeciesDef,
  registerInvocationDefs,
  type InvocationDef,
  registerMonsterMechanics,
  type MonsterMechanic,
  type LocalFeatDef,
  type SubclassFeatureDef,
} from '@dnd-table/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Machine-local settings (e.g. RECORDINGS_DIR) in the git-ignored server/.env.
try {
  process.loadEnvFile(join(__dirname, '..', '.env'));
} catch {
  /* no .env */
}
const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';
const DATA_FILE = process.env.ROOM_FILE ?? join(__dirname, '..', 'data', 'room.json');
// Point BESTIARY_FILE at a OneDrive folder to sync your monster library.
const BESTIARY_FILE =
  process.env.BESTIARY_FILE ?? join(__dirname, '..', 'data', 'bestiary.json');
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? join(__dirname, '..', 'data', 'uploads');
// Local, git-ignored book text (scripts/extract-pdf.mjs). Served to the DM only.
const LOREBOOK_FILE =
  process.env.LOREBOOK_FILE ??
  join(__dirname, '..', '..', 'client', 'src', 'data', 'lorebook.local.json');
// Imported map pack (scripts/import-maps.mjs): images + index.json, read-only, never bundled.
const MAPS_DIR = process.env.MAPS_DIR ?? join(__dirname, '..', 'data', 'maps');
/** Soundboard clips the DM uploaded (git-ignored, like uploads/). */
const SOUNDS_DIR = process.env.SOUNDS_DIR ?? join(__dirname, '..', 'data', 'soundboard');
/** The DM's list of proper names for the recordings' speech-to-text (see glossary.ts). Git-ignored. */
const GLOSSARY_FILE = process.env.GLOSSARY_FILE ?? join(__dirname, '..', 'data', 'ten-rieng.txt');
// Local, git-ignored third-party classes (same file the client bundles). The server needs them for
// Hit Dice / level-up / Extra Attack, so register them before the Room starts handling messages.
const CLASSES_FILE =
  process.env.CLASSES_FILE ??
  join(__dirname, '..', '..', 'client', 'src', 'data', 'classes.local.json');
if (existsSync(CLASSES_FILE)) {
  try {
    const file = JSON.parse(readFileSync(CLASSES_FILE, 'utf8')) as { classes?: CustomClassDef[] };
    for (const c of Array.isArray(file.classes) ? file.classes : []) registerCustomClass(c);
  } catch (e) {
    console.warn(`Không đọc được ${CLASSES_FILE}:`, (e as Error).message);
  }
}
// Same for subclass features: their passive mechanics (AC formulas, resistances, damage riders,
// speed) feed the AC / defences / speed the server computes for attacks and movement.
const SUBCLASSES_FILE =
  process.env.SUBCLASSES_FILE ??
  join(__dirname, '..', '..', 'client', 'src', 'data', 'subclasses.local.json');
if (existsSync(SUBCLASSES_FILE)) {
  try {
    const defs = JSON.parse(readFileSync(SUBCLASSES_FILE, 'utf8')) as unknown;
    if (Array.isArray(defs)) registerFeatureDefs(defs as SubclassFeatureDef[]);
  } catch (e) {
    console.warn(`Không đọc được ${SUBCLASSES_FILE}:`, (e as Error).message);
  }
}
// The campaign's own weapons (props + Weapon Mastery), same file the client bundles.
const WEAPONS_FILE = process.env.WEAPONS_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'weapons.local.json');
if (existsSync(WEAPONS_FILE)) {
  try {
    const defs = JSON.parse(readFileSync(WEAPONS_FILE, 'utf8')) as unknown;
    if (Array.isArray(defs)) registerCustomWeapons(defs as CustomWeaponDef[]);
  } catch (e) {
    console.warn(`Không đọc được ${WEAPONS_FILE}:`, (e as Error).message);
  }
}
// What the moon in the sky does (buffs on monsters…), same file the client bundles.
const MOON_RULES_FILE = process.env.MOON_RULES_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'moonRules.local.json');
if (existsSync(MOON_RULES_FILE)) {
  try {
    registerMoonRules(JSON.parse(readFileSync(MOON_RULES_FILE, 'utf8')) as MoonRulesFile);
  } catch (e) {
    console.warn(`Không đọc được ${MOON_RULES_FILE}:`, (e as Error).message);
  }
}
// Local species: traits with mechanics (resistances, riders, HP costs) must agree with the client.
const SPECIES_FILE = process.env.SPECIES_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'species.local.json');
if (existsSync(SPECIES_FILE)) {
  try {
    const defs = JSON.parse(readFileSync(SPECIES_FILE, 'utf8')) as unknown;
    if (Array.isArray(defs)) registerSpeciesDefs(defs as SpeciesDef[]);
  } catch (e) {
    console.warn(`Không đọc được ${SPECIES_FILE}:`, (e as Error).message);
  }
}
// Local feats with mechanics (passives such as AC / resistances must agree with the client).
const FEATS_FILE = process.env.FEATS_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'feats.local.json');
if (existsSync(FEATS_FILE)) {
  try {
    const defs = JSON.parse(readFileSync(FEATS_FILE, 'utf8')) as unknown;
    if (Array.isArray(defs)) registerFeatDefs(defs as LocalFeatDef[]);
  } catch (e) {
    console.warn(`Không đọc được ${FEATS_FILE}:`, (e as Error).message);
  }
}
// Local invocations / pact boons with mechanics (setting content: git-ignored).
const INVOCATIONS_FILE = process.env.INVOCATIONS_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'invocations.local.json');
if (existsSync(INVOCATIONS_FILE)) {
  try {
    const defs = JSON.parse(readFileSync(INVOCATIONS_FILE, 'utf8')) as unknown;
    if (Array.isArray(defs)) registerInvocationDefs(defs as InvocationDef[]);
  } catch (e) {
    console.warn(`Không đọc được ${INVOCATIONS_FILE}:`, (e as Error).message);
  }
}
// Local monster mechanics per stat block name (setting content: git-ignored).
const MECH_FILE = process.env.MONSTER_MECH_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'monsterMechanics.local.json');
if (existsSync(MECH_FILE)) {
  try {
    registerMonsterMechanics(JSON.parse(readFileSync(MECH_FILE, 'utf8')) as Record<string, MonsterMechanic[]>);
  } catch (e) {
    console.warn(`Không đọc được ${MECH_FILE}:`, (e as Error).message);
  }
}
const PARTICIPANT_TTL = 1000 * 60 * 60 * 6; // prune stale participants after 6h

const room = new Room(DATA_FILE, BESTIARY_FILE);
const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);
// every IP: a generous ceiling (a page load pulls ~40 files, maps and portraits more)
app.use(rateLimit(1500, 60_000));
// gzip/deflate for JS/CSS/JSON (images are already compressed and skipped by the default filter).
app.use(compression());
app.use(express.json({ limit: '12mb' }));

mkdirSync(UPLOADS_DIR, { recursive: true });
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '1y',
    immutable: true,
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  }),
);

const IMG_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

if (existsSync(MAPS_DIR)) {
  // the DM's labelled maps (and the index listing them) stay off players' screens
  app.use('/maps', (req, res, next) => {
    if (!isDmOnlyMapPath(req.path, (rel) => existsSync(join(MAPS_DIR, rel)))) return next();
    resolveAuth(req)
      .then((auth) => (isDmAuth(auth, accessCfg) ? next() : res.status(404).end()))
      .catch(() => res.status(404).end());
  });
  app.use(
    '/maps',
    express.static(MAPS_DIR, {
      maxAge: '7d',
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    }),
  );
}

/** Player/DM image upload (token portraits, map backgrounds). Kept on the server. Only for people at the table. */
app.post('/upload', rateLimit(40, 10 * 60_000, 'Tải ảnh quá nhiều, đợi vài phút'), (req, res) => {
  if (!participantFromRequest(req)) return res.status(403).json({ error: 'Vào bàn trước rồi mới tải ảnh lên được' });
  const dataUrl = (req.body as { dataUrl?: string })?.dataUrl;
  const m = /^data:([\w/+.-]+);base64,(.+)$/s.exec(dataUrl ?? '');
  if (!m) return res.status(400).json({ error: 'Expected { dataUrl: "data:<mime>;base64,…" }' });
  const ext = IMG_EXT[m[1].toLowerCase()];
  if (!ext) return res.status(415).json({ error: 'Chỉ nhận PNG / JPEG / WebP / GIF' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) return res.status(413).json({ error: 'Ảnh quá lớn (tối đa 6MB)' });
  const name = `${nanoid(12)}.${ext}`;
  try {
    writeFileSync(join(UPLOADS_DIR, name), buf);
  } catch (err) {
    console.error('upload write failed:', err);
    return res.status(500).json({ error: 'Không lưu được ảnh' });
  }
  res.json({ url: `/uploads/${name}` });
});

// --- Soundboard (see soundboard.ts): the DM uploads clips; playing them goes over the socket ---
mkdirSync(SOUNDS_DIR, { recursive: true });
app.use(
  '/soundboard-files',
  express.static(SOUNDS_DIR, {
    maxAge: '1y',
    immutable: true,
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  }),
);

function soundsDirBytes(): number {
  let total = 0;
  for (const f of readdirSync(SOUNDS_DIR)) {
    try {
      total += statSync(join(SOUNDS_DIR, f)).size;
    } catch {
      /* gone meanwhile */
    }
  }
  return total;
}

/** DM: upload one clip (raw bytes; ?name=<file name>&type=<mime>). It joins the board for everyone. */
app.post(
  '/soundboard/upload',
  rateLimit(120, 10 * 60_000, 'Tải âm thanh quá nhiều, đợi vài phút'),
  express.raw({ type: 'application/octet-stream', limit: soundboard.MAX_BYTES }),
  (req, res) => {
    if (!dmFromRequest(req)) return res.status(403).json({ error: 'Chỉ DM tải được âm thanh lên soundboard' });
    const fileName = String(req.query.name ?? '').slice(0, 200);
    const ext = soundboard.audioExt(String(req.query.type ?? ''), fileName);
    if (!ext) return res.status(415).json({ error: 'Chỉ nhận file âm thanh: MP3, OGG, WAV, M4A, AAC, FLAC, WebM' });
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'File trống' });
    if (!soundboard.looksLikeAudio(buf, ext)) return res.status(415).json({ error: 'File này không giống file âm thanh' });
    if (soundboard.soundboardOf(room.state).sounds.length >= soundboard.MAX_SOUNDS) {
      return res.status(409).json({ error: `Soundboard đã đủ ${soundboard.MAX_SOUNDS} âm thanh, xóa bớt rồi thêm` });
    }
    if (soundsDirBytes() + buf.length > soundboard.MAX_TOTAL_BYTES) return res.status(507).json({ error: 'Hết chỗ chứa âm thanh (3GB), xóa bớt rồi thêm' });
    const file = `${nanoid(12)}.${ext}`;
    try {
      writeFileSync(join(SOUNDS_DIR, file), buf);
    } catch (err) {
      console.error('soundboard write failed:', err);
      return res.status(500).json({ error: 'Không lưu được file' });
    }
    const sound = { id: nanoid(8), name: soundboard.nameFromFile(fileName), url: `/soundboard-files/${file}` };
    soundboard.addSound(room.state, sound);
    room.state.rev++;
    broadcastState();
    scheduleSave();
    res.json({ id: sound.id });
  },
);

// --- Session recording (the DM's recording window uploads its video here; see recordings.ts) ---
const RECORDINGS_DIR = process.env.RECORDINGS_DIR ?? join(__dirname, '..', 'data', 'recordings');
const recordings = new Recordings(process.env.RECORDINGS_TMP ?? join(__dirname, '..', 'data', 'recordings-tmp'), RECORDINGS_DIR);

/** The request comes from a DM holding that DM's secret (participant ids are public, secrets aren't). */
function dmFromRequest(req: express.Request): Participant | undefined {
  const who = getParticipant(req.header('x-participant-id') ?? '');
  const secret = req.header('x-participant-secret');
  return who && who.role === 'dm' && who.secret && secret === who.secret ? who : undefined;
}

// The Discord recorder bot (separate program) writes a heartbeat; tell the DM when it drops out mid-recording.
const BOT_STATUS_FILE = process.env.BOT_STATUS_FILE ?? join(homedir(), 'DndTable-recorder', 'status.json');
setInterval(() => {
  const rec = room.state.recording;
  if (!rec) return;
  let st: BotStatus | null = null;
  try {
    st = JSON.parse(readFileSync(BOT_STATUS_FILE, 'utf8')) as BotStatus;
  } catch {
    /* no bot on this machine */
  }
  const alarm = botAlarm(st, rec.since, Date.now());
  if (alarm === rec.botAlarm) return;
  if (alarm) console.warn(`recorder bot: ${alarm}`);
  room.state.recording = { since: rec.since, ...(alarm ? { botAlarm: alarm } : {}) };
  room.state.rev++;
  broadcastState();
}, 5000).unref();

function setRecordingState(since: number | null): void {
  room.state.recording = since == null ? null : { since };
  room.state.rev++;
  broadcastState();
  scheduleSave();
}

function stopRecording(reason: string): { folder: string } | null {
  const done = recordings.stop();
  if (!done) return null;
  room.announce(`⏹ Đã dừng ghi hình (${formatElapsed(done.ms)})${reason}`);
  setRecordingState(null);
  console.log(`recording saved: ${done.folder} (${(done.bytes / 1e6).toFixed(1)} MB)`);
  try {
    writeSessionNames(done.folder, GLOSSARY_FILE, room.state);
  } catch (e) {
    console.error('ten-rieng.json not written:', e);
  }
  return done;
}

app.post('/recordings/start', (req, res) => {
  const dm = dmFromRequest(req);
  if (!dm) return res.status(403).json({ error: 'Chỉ DM được ghi hình' });
  const body = (req.body ?? {}) as { ext?: string; soloMic?: boolean };
  const rec = recordings.start(String(body.ext ?? ''), Date.now(), body.soloMic === true ? dm.id : undefined);
  if (typeof rec === 'string') return res.status(409).json({ error: rec });
  room.announce('🔴 DM bắt đầu ghi hình buổi chơi');
  setRecordingState(rec.since);
  res.json({ id: rec.id, since: rec.since, dir: RECORDINGS_DIR });
});

app.post('/recordings/:id/chunk', express.raw({ type: 'application/octet-stream', limit: '64mb' }), (req, res) => {
  if (!dmFromRequest(req)) return res.status(403).json({ error: 'Chỉ DM được ghi hình' });
  const seq = Number(req.query.seq);
  if (!Number.isInteger(seq) || seq < 0 || !Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Đoạn video không hợp lệ' });
  try {
    const err = recordings.append(req.params.id, seq, req.body);
    if (err) return res.status(409).json({ error: err });
  } catch (err) {
    console.error('recording write failed:', err);
    return res.status(500).json({ error: 'Không ghi được file (ổ đầy?)' });
  }
  res.json({ ok: true });
});

// (Registered before '/recordings/:id/stop', which would take "active" for an id.)
// The window holding the recording was reloaded or closed (its recorder is gone): a new recording
// window lets the DM close the server's side at once instead of waiting for the 90 s timeout.
app.post('/recordings/active/stop', (req, res) => {
  if (!dmFromRequest(req)) return res.status(403).json({ error: 'Chỉ DM được ghi hình' });
  if (!recordings.active) return res.json({ folder: undefined });
  const done = stopRecording(' — DM dừng từ khung quay mới');
  res.json({ folder: done?.folder });
});

app.post('/recordings/:id/stop', (req, res) => {
  if (!dmFromRequest(req)) return res.status(403).json({ error: 'Chỉ DM được ghi hình' });
  if (recordings.active?.id !== req.params.id) return res.status(404).json({ error: 'Không có bản ghi này' });
  const done = stopRecording('');
  res.json({ folder: done?.folder });
});

// A recording window that died (closed, crashed, lost the network) stops sending chunks: close it off.
setInterval(() => {
  const rec = recordings.active;
  if (rec && Date.now() - rec.lastChunk > 90_000) stopRecording(' — khung quay mất kết nối');
  recordings.closeStalled();
  for (const r of recordings.takeReady()) void buildCleanMix(r.folder, r.manifest);
}, 5_000).unref();

// --- Per-person mic tracks (each tab records its own mic while the DM records; see recordings.ts) ---

/** Any participant proving their identity with their secret (the stream window has no track). */
function participantFromRequest(req: express.Request): Participant | undefined {
  const who = getParticipant(req.header('x-participant-id') ?? '');
  const secret = req.header('x-participant-secret');
  return who && who.secret && secret === who.secret ? who : undefined;
}

/** Clock sync: clients measure their offset to the server clock with a few of these. */
app.get('/recordings/time', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ now: Date.now() });
});

app.post('/recordings/track/start', (req, res) => {
  const who = participantFromRequest(req);
  if (!who) return res.status(403).json({ error: 'Không xác định được người chơi' });
  const body = (req.body ?? {}) as { ext?: string; startMs?: number; kind?: string };
  // the DM's recording window records the table's own sound effects as a track of their own
  const sfx = body.kind === 'sfx';
  if (sfx && who.role !== 'dm') return res.status(403).json({ error: 'Chỉ khung quay của DM ghi track SFX' });
  const card = speakerCards(room.state).find((c) => c.participantId === who.id);
  const label = sfx
    ? 'SFX ban choi'
    : who.role === 'dm'
      ? `DM ${who.anon ? '' : who.name}`
      : who.anon
        ? (card?.title ?? 'Nguoi choi')
        : `${who.name} ${card?.title && card.title !== who.name ? card.title : ''}`;
  const t = recordings.trackStart(who.id, label, String(body.ext ?? ''), Number(body.startMs), Date.now(), sfx ? 'sfx' : undefined);
  if (typeof t === 'string') return res.status(409).json({ error: t });
  res.json({ id: t.id });
});

app.post('/recordings/track/:id/chunk', express.raw({ type: 'application/octet-stream', limit: '16mb' }), (req, res) => {
  const who = participantFromRequest(req);
  if (!who) return res.status(403).json({ error: 'Không xác định được người chơi' });
  const seq = Number(req.query.seq);
  if (!Number.isInteger(seq) || seq < 0 || !Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Đoạn tiếng không hợp lệ' });
  try {
    const err = recordings.trackAppend(req.params.id, who.id, seq, req.body, Number(req.query.t));
    if (err) return res.status(409).json({ error: err });
  } catch (err) {
    console.error('track write failed:', err);
    return res.status(500).json({ error: 'Không ghi được file' });
  }
  res.json({ ok: true });
});

app.post('/recordings/track/:id/stop', (req, res) => {
  const who = participantFromRequest(req);
  if (!who) return res.status(403).json({ error: 'Không xác định được người chơi' });
  const err = recordings.trackStop(req.params.id, who.id, Number((req.body as { endMs?: number })?.endMs));
  if (err) return res.status(409).json({ error: err });
  res.json({ ok: true });
});

/** After a recording's tracks are in: build the denoised mix in the background (ffmpeg). */
async function buildCleanMix(folder: string, manifest: TracksManifest): Promise<void> {
  // The Discord bot (separate /ghi … /dung) usually stops after the video: wait for its tracks.
  let discord = process.env.MIX_DISCORD === 'off' ? null : findDiscordRecording(folder, manifest, Date.now());
  if (discord?.active) {
    room.announce('🎚 Chờ bot Discord dừng ghi (/dung) để dựng bản tiếng sạch từ track Discord');
    broadcastState();
    discord = await waitForDiscord(folder, manifest, Date.now());
  }
  if (manifest.tracks.length || discord) {
    console.log(`mixing ${discord && !discord.active ? `${discord.tracks.length} Discord` : manifest.tracks.length} track(s): ${folder}`);
    const r = await mixSession(folder, discord, manifest).catch((e: unknown) => ({ ok: false, note: String(e) }));
    if (r) {
      console.log(r.ok ? `clean mix ready: ${'out' in r ? r.out : folder}` : `clean mix failed: ${r.note}`);
      room.announce(r.ok ? `🎚 Đã dựng xong bản tiếng sạch (${r.note})` : `🎚 Chưa dựng được bản tiếng sạch: ${r.note}`);
      broadcastState();
      scheduleSave();
    }
  }
  if (transcribeEnabled()) void transcribeRecording(folder);
}

/** Speech-to-text of the session (local Whisper) → loi-thoai.md / .srt / .json in its folder. */
async function transcribeRecording(folder: string): Promise<void> {
  console.log(`transcribing: ${folder}`);
  const r = await queueTranscribe(folder);
  console.log(r.ok ? `transcript ready (${r.note}): ${folder}` : `transcript failed: ${r.note}`);
  room.announce(r.ok ? `📝 Đã chép xong lời thoại buổi quay (${r.note})` : `📝 Chưa chép được lời thoại: ${r.note}`);
  broadcastState();
  scheduleSave();
}

/** DM-only lore book (spoiler guard, not security — the app has no auth). */
app.get('/lorebook', (req, res) => {
  const pid = req.header('x-participant-id');
  const who = pid ? getParticipant(pid) : undefined;
  if (!who || who.role !== 'dm') return res.status(403).json({ error: 'Chỉ DM xem được Lore Book' });
  if (!existsSync(LOREBOOK_FILE)) {
    return res.status(404).json({ error: 'Chưa có lorebook.local.json (chạy scripts/extract-pdf.mjs)' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.type('json').sendFile(LOREBOOK_FILE);
});

// Setting reference for the "Tra cứu" panel (scripts/build-reference.mjs → a git-ignored file).
// Everyone may read it; 🔒 lines go only to a DM proving it with their secret. Re-read when the
// file changes, so rebuilding the notes needs no restart.
const REFERENCE_FILE =
  process.env.REFERENCE_FILE ?? join(__dirname, '..', '..', 'client', 'src', 'data', 'reference.local.json');
let referenceCache: { mtime: number; full: string; players: string } | null = null;
app.get('/reference', (req, res) => {
  if (!existsSync(REFERENCE_FILE)) return res.status(404).json({ error: 'Chưa có dữ liệu tra cứu' });
  try {
    const mtime = statSync(REFERENCE_FILE).mtimeMs;
    if (referenceCache?.mtime !== mtime) {
      const full = readFileSync(REFERENCE_FILE, 'utf8');
      referenceCache = { mtime, full, players: JSON.stringify(referenceForPlayers(JSON.parse(full) as SettingReference)) };
    }
  } catch (err) {
    console.error('reference read failed:', err);
    return res.status(500).json({ error: 'File tra cứu bị lỗi' });
  }
  const who = getParticipant(req.header('x-participant-id') ?? '');
  const isDm = !!who && who.role === 'dm' && !!who.secret && req.header('x-participant-secret') === who.secret;
  res.setHeader('Cache-Control', 'no-store');
  res.type('json').send(isDm ? referenceCache.full : referenceCache.players);
});

// The campaign's scenario (Markdown chapters the DM writes, kept outside the repo): DM-only, for the
// "📜 Kịch bản" panel. SCENARIO_DIR (server/.env) names the folder; every *.md directly in it is a
// chapter, titled by its first "# " heading. Re-read on each request, so edits show up at once.
const SCENARIO_DIR = process.env.SCENARIO_DIR ?? join(__dirname, '..', 'data', 'scenario');
function scenarioFiles(): string[] {
  if (!existsSync(SCENARIO_DIR)) return [];
  return readdirSync(SCENARIO_DIR)
    .filter((f) => isScenarioFileName(f) && statSync(join(SCENARIO_DIR, f)).isFile())
    .sort((a, b) => a.localeCompare(b));
}
async function scenarioDm(req: express.Request): Promise<boolean> {
  const who = getParticipant(req.header('x-participant-id') ?? '');
  if (who && who.role === 'dm' && !!who.secret && req.header('x-participant-secret') === who.secret) return true;
  return isDmAuth(await resolveAuth(req).catch(() => ({ local: false }) as TableAuth), accessCfg);
}
app.get('/scenario', (req, res) => {
  void scenarioDm(req).then((dm) => {
    if (!dm) return res.status(403).json({ error: 'Chỉ DM xem được kịch bản' });
    res.setHeader('Cache-Control', 'no-store');
    const files = scenarioFiles().map((id) => {
      const head = /^#\s+(.+)$/m.exec(readFileSync(join(SCENARIO_DIR, id), 'utf8').slice(0, 4000));
      return { id, title: head ? head[1].trim() : id.replace(/\.md$/i, '') };
    });
    res.json({ files });
  });
});
app.get('/scenario/:id', (req, res) => {
  void scenarioDm(req).then((dm) => {
    if (!dm) return res.status(403).json({ error: 'Chỉ DM xem được kịch bản' });
    const id = req.params.id;
    if (!scenarioFiles().includes(id)) return res.status(404).json({ error: 'Không có chương này' });
    res.setHeader('Cache-Control', 'no-store');
    res.type('text/markdown; charset=utf-8').send(readFileSync(join(SCENARIO_DIR, id), 'utf8'));
  });
});

app.get('/health', (_req, res) => res.json({ ok: true, rev: room.state.rev }));
// Already seated via a login (Cloudflare Access email / the server machine)? Then no name prompt.
app.get('/api/whoami', (req, res) => {
  knownSeat(req)
    .then((seat) => res.json(seat ? { known: true, ...seat } : { known: false }))
    .catch(() => res.json({ known: false }));
});

const clientDist = process.env.CLIENT_DIST ?? join(__dirname, '..', '..', 'client', 'dist');
if (existsSync(clientDist)) {
  // Vite emits content-hashed files under /assets — safe to cache forever; index.html must always revalidate.
  app.use(
    express.static(clientDist, {
      setHeaders: (res, filePath) => {
        if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(clientDist, 'index.html'));
  });
}

const httpServer = createServer(app);
const wss = new WebSocketServer({
  server: httpServer,
  path: '/ws',
  maxPayload: 2 * 1024 * 1024,
  // State pushes are repetitive JSON (tokens, sheets, log) — deflate shrinks them ~6-10x, which matters
  // most over a WAN/Tailscale link. Small frames skip it; no context takeover keeps per-socket memory flat.
  perMessageDeflate: {
    threshold: 1024,
    zlibDeflateOptions: { level: 3 },
    serverNoContextTakeover: true,
    clientNoContextTakeover: true,
    concurrencyLimit: 4,
  },
});

const sockets = new Map<WebSocket, string>(); // socket -> participantId
/** The DM's recording / stream windows: player view, read-only, not a "connection" of the DM. */
const streamSockets = new Set<WebSocket>();
/** Who is talking (voice activity from each person's own mic). Ephemeral: never saved. */
const speaking = new Set<string>();
function broadcastSpeaking(): void {
  const msg = JSON.stringify({ t: 'speaking', ids: [...speaking] } satisfies ServerEvent);
  for (const ws of sockets.keys()) if (ws.readyState === WebSocket.OPEN) ws.send(msg);
}

function send(ws: WebSocket, event: ServerEvent): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event));
}

/**
 * What a client gets in each `state` push. The bestiary and map zones are DM-only — players never
 * get them (zones often hold spoilers: traps, secrets, DCs). The two big, slow-changing collections
 * (bestiary, homebrew) are left EMPTY here and shipped separately by `staticEventFor` — only when
 * they change — so a token drag no longer drags ~1MB of monster library across the wire 20x/second.
 */
function stateFor(isDm: boolean, participantId?: string): RoomState {
  if (isDm) return { ...room.state, bestiary: [], homebrew: [], participants: publicParticipants() };
  return playerStateFor(participantId ?? '', playerView());
}

/** The shared player view plus the one thing that differs per player: sheets. A player gets their
 *  own character sheet(s) in full and only blank stubs for everyone else's. */
/** Participants as clients see them — everything except the server-only `secret`. */
function publicParticipants(): Participant[] {
  return room.state.participants.map(({ secret: _secret, ...p }) => (void _secret, p));
}

function playerStateFor(participantId: string, base: RoomState): RoomState {
  return { ...base, sheets: sheetsForPlayer(room.state.sheets, participantId) };
}

/**
 * Everything a PLAYER may see. Beyond the DM-only collections it also hides what would otherwise
 * spoil the game: DM-hidden tokens are removed, NPC/monster tokens lose AC / HP / defenses / statblock
 * (they get a coarse `healthTier` instead — see `tokenForPlayers`), attack log entries against such
 * targets lose `targetAc`, and the per-scene copies of tokens and map zones (`scenes[]` also carries
 * every scene's tokens and the DM's room notes) get the same treatment — redacting only the top-level
 * `tokens` / `zones` would leave all of it readable in the network traffic.
 */
function playerView(): RoomState {
  const st = room.state;
  const cache = new Map<Token, Token | null>();
  const conv = (t: Token): Token | null => {
    if (!cache.has(t)) cache.set(t, tokenForPlayers(t));
    return cache.get(t) ?? null;
  };
  const redact = (ts: Token[]): Token[] => ts.map(conv).filter((t): t is Token => t !== null);
  const visibleIds = new Set<string>();
  for (const sc of st.scenes ?? []) {
    for (const t of sc.tokens) if (!statsHiddenFromPlayers(t)) visibleIds.add(t.id);
  }
  return {
    ...st,
    bestiary: [],
    zones: [],
    homebrew: [],
    horde: undefined, // the DM's horde tracker — never sent to players
    worldInfluence: undefined, // the DM's world politics — never sent to players
    travel: undefined, // the DM's places and encounter tables
    // players see the party stopped on the road, not what stopped it
    cinematic: st.cinematic?.kind === 'travel' && st.cinematic.encounter ? { ...st.cinematic, encounter: { ...st.cinematic.encounter, detail: undefined } } : st.cinematic,
    participants: publicParticipants(),
    dmPrompt: null,
    map: { ...st.map, dmBackgroundUrl: undefined },
    tokens: redact(st.tokens),
    scenes: (st.scenes ?? []).map((sc) => ({ ...sc, map: { ...sc.map, dmBackgroundUrl: undefined }, zones: [], tokens: redact(sc.tokens) })),
    rollLog: rollLogForPlayers(st.rollLog, visibleIds),
    shops: (st.shops ?? []).filter((sh) => sh.open).map((sh) => ({ ...sh, dmNote: undefined })),
    tokenLibrary: (st.tokenLibrary ?? []).filter((e) => !e.dm),
  };
}

// Homebrew as a player may see it (no `secret` entries, no DM `notes`), rebuilt only when the
// source array is replaced (homebrewUpsert/Remove always assign a new array — see room.ts).
let playerHomebrewSrc: HomebrewEntry[] | undefined;
let playerHomebrewCache: HomebrewEntry[] = [];
function playerHomebrew(): HomebrewEntry[] {
  if (room.state.homebrew !== playerHomebrewSrc) {
    playerHomebrewSrc = room.state.homebrew;
    playerHomebrewCache = room.state.homebrew.filter((h) => !h.secret).map((h) => ({ ...h, notes: undefined }));
  }
  return playerHomebrewCache;
}

// Per-socket record of which bestiary/homebrew arrays (by identity) that client already holds.
interface StaticSent {
  bestiary: unknown;
  homebrew: unknown;
  dm: boolean;
}
const staticSent = new WeakMap<WebSocket, StaticSent>();
const EMPTY_BESTIARY: unknown[] = [];

/** The `static` event this socket still needs (or null if it is up to date). Role changes count:
 *  a promoted player needs the bestiary + unfiltered homebrew, a demoted DM must drop them. */
function staticEventFor(ws: WebSocket, isDm: boolean): string | null {
  const sent = staticSent.get(ws);
  const wantBestiary: unknown = isDm ? room.state.bestiary : EMPTY_BESTIARY;
  const wantHomebrew: unknown = isDm ? room.state.homebrew : playerHomebrew();
  const needBestiary = !sent || sent.bestiary !== wantBestiary;
  const needHomebrew = !sent || sent.homebrew !== wantHomebrew || sent.dm !== isDm;
  if (!needBestiary && !needHomebrew) return null;
  staticSent.set(ws, { bestiary: wantBestiary, homebrew: wantHomebrew, dm: isDm });
  // Skip the (large) bestiary entirely for players who never had one.
  const bestiaryField = needBestiary && (isDm || sent) ? `"bestiary":${isDm ? bestiaryJson() : '[]'}` : '';
  const homebrewField = needHomebrew ? `"homebrew":${JSON.stringify(wantHomebrew)}` : '';
  return `{"t":"static"${bestiaryField ? ',' + bestiaryField : ''}${homebrewField ? ',' + homebrewField : ''}}`;
}

// JSON of the bestiary, rebuilt only when the array is replaced (bestiaryUpsert/Remove/ReplaceAll).
let bestiaryJsonCache = '';
let bestiaryRefCache: unknown = undefined;
function bestiaryJson(): string {
  if (room.state.bestiary !== bestiaryRefCache) {
    bestiaryRefCache = room.state.bestiary;
    bestiaryJsonCache = JSON.stringify(room.state.bestiary);
  }
  return bestiaryJsonCache;
}

/** What the stream window shows: the player view, with just enough of each sheet for the speaker cards. */
function streamState(base: RoomState = playerView()): RoomState {
  return { ...base, sheets: sheetsForStream(room.state.sheets) };
}

// Delta sync (see statePatch.ts): clients that asked for patches get only what changed since the
// last push we sent THEM; older clients still get the full state.
const patchClients = new WeakSet<WebSocket>();
const lastSent = new WeakMap<WebSocket, ViewJson>();

/** After a full state went out on `ws` (welcome / fallback): remember it as the patch baseline. */
function rememberFull(ws: WebSocket, state: RoomState): void {
  if (patchClients.has(ws)) lastSent.set(ws, viewJson(state));
}

function sendStateNow(): void {
  recordings.captureLog(room.state.rollLog);
  // Each view is built and serialised once per broadcast, however many sockets share it; only
  // `sheets` differs per player. Full JSON (old clients) and per-key JSON (patch clients) are lazy.
  let dmState: RoomState | null = null;
  let dmView: ViewJson | null = null;
  let dmFull: string | null = null;
  let playerBase: RoomState | null = null;
  let playerBaseView: ViewJson | null = null;
  let streamSt: RoomState | null = null;
  let streamView: ViewJson | null = null;
  let streamFull: string | null = null;
  const playerFull = new Map<string, string>();
  const playerViews = new Map<string, ViewJson>();

  const deliver = (ws: WebSocket, view: () => ViewJson, full: () => string) => {
    if (!patchClients.has(ws)) {
      ws.send(full());
      return;
    }
    const v = view();
    const prev = lastSent.get(ws);
    const msg = prev ? patchMessage(prev, v) : full();
    lastSent.set(ws, v);
    if (msg) ws.send(msg);
  };
  const stateMsg = (state: RoomState) => JSON.stringify({ t: 'state', state } satisfies ServerEvent);

  for (const [ws, pid] of sockets) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (streamSockets.has(ws)) {
      const extra = staticEventFor(ws, false);
      if (extra) ws.send(extra);
      playerBase ??= playerView();
      const st = (streamSt ??= streamState(playerBase));
      deliver(
        ws,
        () => (streamView ??= viewJson(st)),
        () => (streamFull ??= stateMsg(st)),
      );
      continue;
    }
    const isDm = getParticipant(pid)?.role === 'dm';
    const extra = staticEventFor(ws, isDm);
    if (extra) ws.send(extra);
    if (isDm) {
      const st = (dmState ??= stateFor(true));
      deliver(
        ws,
        () => (dmView ??= viewJson(st)),
        () => (dmFull ??= stateMsg(st)),
      );
      continue;
    }
    playerBase ??= playerView();
    const base = playerBase;
    deliver(
      ws,
      () => {
        let v = playerViews.get(pid);
        if (!v) {
          // the shared part once (with no sheets), then this player's own sheet list on top
          playerBaseView ??= viewJson({ ...base, sheets: [] });
          v = withKeys(playerBaseView, { sheets: JSON.stringify(sheetsForPlayer(room.state.sheets, pid)) });
          playerViews.set(pid, v);
        }
        return v;
      },
      () => {
        let f = playerFull.get(pid);
        if (!f) playerFull.set(pid, (f = stateMsg(playerStateFor(pid, base))));
        return f;
      },
    );
  }
}

let broadcastTimer: NodeJS.Timeout | null = null;
let broadcastQueued = false;
// Matches the client's own ~20/s drag-send throttle (see BattleMap.tsx `lastDragSendRef`).
const BROADCAST_THROTTLE_MS = 50;

/**
 * Coalesces rapid-fire state pushes (a throttled token drag, or several players/rolls landing
 * in the same tick) into at most one broadcast per BROADCAST_THROTTLE_MS. Without this, every
 * single action re-serialized and resent the FULL room state — including the DM's whole
 * bestiary (megabyte-scale once the library grows) — so a drag alone could re-stringify+resend
 * that payload ~20x/second, blocking Node's single event loop and making both dragging and dice
 * rolling feel laggy for everyone connected, not just whoever triggered the action.
 */
function broadcastState(): void {
  if (broadcastTimer) {
    broadcastQueued = true;
    return;
  }
  sendStateNow();
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    if (broadcastQueued) {
      broadcastQueued = false;
      broadcastState();
    }
  }, BROADCAST_THROTTLE_MS);
}

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    room.save();
  }, 1000);
}

function getParticipant(id: string): Participant | undefined {
  return room.state.participants.find((p) => p.id === id);
}

/** The DM seat a DM login should land in: a DM not tied to some other email login. */
function existingDmSeat(): Participant | undefined {
  const dms = room.state.participants.filter((p) => p.role === 'dm');
  return dms.find((p) => !authIds.bound(p.id)) ?? dms[0];
}

/** Who this request already is at the table (so a logged-in player skips the name prompt). */
async function knownSeat(req: IncomingMessage): Promise<{ name: string; dm: boolean } | null> {
  const me = await resolveAuth(req).catch(() => ({ local: false }) as TableAuth);
  const dm = isDmAuth(me, accessCfg);
  if (me.email) {
    const id = authIds.get(me.email);
    if (id) {
      const p = getParticipant(id);
      const name = p?.name ?? authIds.nameOf(id);
      if (name) return { name, dm: dm || p?.role === 'dm' };
    }
  }
  if (dm) {
    const seat = existingDmSeat();
    if (seat) return { name: seat.name, dm: true };
  }
  return null;
}

// Abuse limits for the socket: connections per IP, new identities per IP, and a message budget per connection.
const wsConnections = new Map<string, number>();
const newIdentities = new RateLimiter(12, 10 * 60_000);
const MAX_WS_PER_IP = 30;

// Who may sit in the DM seat: a Cloudflare Access login with one of DM_EMAILS, or someone at the server itself.
const accessCfg = accessConfigFromEnv();
const resolveAuth = makeAuthResolver(accessCfg);
const authIds = new AuthIds(process.env.AUTH_IDS_FILE ?? join(dirname(DATA_FILE), 'auth-ids.json'));
if (accessCfg.teamDomain && accessCfg.aud) console.log(`Cloudflare Access login: on (${accessCfg.dmEmails.length} DM email)`);
else console.log('Cloudflare Access login: off (DM = whoever opens http://localhost on this machine)');

wss.on('connection', (ws, req) => {
  const ip = clientIp(req);
  const open = (wsConnections.get(ip) ?? 0) + 1;
  if (open > MAX_WS_PER_IP) {
    ws.close(1008, 'Quá nhiều kết nối');
    return;
  }
  wsConnections.set(ip, open);
  ws.on('close', () => {
    const n = (wsConnections.get(ip) ?? 1) - 1;
    if (n <= 0) wsConnections.delete(ip);
    else wsConnections.set(ip, n);
  });
  // The login behind this connection is checked once (async); messages wait for it.
  let auth: TableAuth | undefined;
  const early: RawData[] = [];
  resolveAuth(req)
    .catch(() => ({ local: false }) as TableAuth)
    .then((a) => {
      auth = a;
      for (const m of early.splice(0)) handle(m);
    });
  // bursts are fine (a dragged token streams ~20 previews/s), a flood is dropped
  const budget = new TokenBucket(300, 60);
  let warned = false;
  ws.on('message', (raw) => {
    if (!auth) {
      if (early.length < 20) early.push(raw);
      return;
    }
    handle(raw);
  });
  const handle = (raw: RawData) => {
    const me = auth!;
    if (!budget.take()) {
      if (!warned) {
        warned = true;
        console.warn(`ws flood from ${ip}: dropping messages`);
        send(ws, { t: 'error', message: 'Gửi quá nhanh, một số thao tác bị bỏ qua' });
      }
      return;
    }
    let envelope: ClientEnvelope;
    try {
      envelope = JSON.parse(raw.toString());
    } catch {
      send(ws, { t: 'error', message: 'Bad JSON' });
      return;
    }
    const action = envelope.action;
    // a well-formed JSON message without an action must not take the whole server down
    if (!action || typeof action.t !== 'string') {
      send(ws, { t: 'error', message: 'Bad message' });
      return;
    }

    if (action.t === 'join' && action.stream) {
      // The DM's recording window: same identity (proved by the secret), player view, no actions.
      const dm = action.participantId ? getParticipant(action.participantId) : undefined;
      if (!dm || dm.role !== 'dm' || !dm.secret || dm.secret !== action.secret) {
        send(ws, { t: 'error', message: 'Khung quay chỉ mở được từ máy DM' });
        return;
      }
      sockets.set(ws, dm.id);
      streamSockets.add(ws);
      staticSent.delete(ws);
      const joinStatic = staticEventFor(ws, false);
      if (joinStatic) ws.send(joinStatic);
      if (action.patch) patchClients.add(ws);
      const st = streamState();
      send(ws, { t: 'welcome', participantId: dm.id, protocol: PROTOCOL_VERSION, state: st });
      rememberFull(ws, st);
      send(ws, { t: 'speaking', ids: [...speaking] });
      return;
    }

    if (action.t === 'join') {
      const claimedId = action.participantId;
      if (typeof action.name === 'string') action.name = action.name.slice(0, 40);
      const dmSeat = isDmAuth(me, accessCfg);
      // the browser's own identity, if it proves it with the secret
      let claimed = claimedId ? getParticipant(claimedId) : undefined;
      if (claimed?.secret && claimed.secret !== action.secret) claimed = undefined;
      let participant: Participant | undefined;
      let reuseId: string | undefined;
      if (me.email) {
        // A Cloudflare-verified login: that email is the identity, on any device.
        const mapped = authIds.get(me.email);
        if (mapped) {
          participant = getParticipant(mapped);
          reuseId = mapped; // pruned meanwhile: come back under the same id (keeps its sheets)
        } else if (claimed && !authIds.bound(claimed.id)) {
          participant = claimed; // first login with this email: keep the identity this browser already had
        }
      } else {
        participant = claimed;
      }
      // The DM on a new device / browser: take the existing DM seat instead of adding another DM.
      if (!participant && !reuseId && dmSeat) participant = existingDmSeat();
      if (!participant && !newIdentities.hit(ip)) {
        send(ws, { t: 'error', message: 'Quá nhiều lượt vào bàn mới từ một địa chỉ, thử lại sau ít phút' });
        return;
      }
      if (!participant) {
        // The server decides the role (the client's hint is ignored, so nobody can self-promote): the
        // DM seat is for DM_EMAILS logins and the server machine; everyone else joins as a player.
        participant = {
          // Re-use the id the browser already had (e.g. after the participant list was pruned or the
          // server restarted) so it keeps owning its character sheets; only a free, well-formed id.
          id:
            reuseId ??
            (claimedId && /^[\w-]{6,32}$/.test(claimedId) && !getParticipant(claimedId) && !(me.email && authIds.bound(claimedId)) ? claimedId : nanoid(10)),
          secret: nanoid(16),
          name: action.name || 'Người chơi',
          role: dmSeat ? 'dm' : 'player',
          color: pickColor(room.state.participants.length),
          connected: true,
          lastSeen: Date.now(),
        };
        room.state.participants.push(participant);
      } else {
        // Reconnect: keep the role the server previously assigned.
        participant.name = action.name || participant.name;
        participant.connected = true;
        participant.lastSeen = Date.now();
        participant.secret ??= nanoid(16);
      }
      if (me.email) authIds.set(me.email, participant.id, participant.name);
      if (dmSeat && participant.role !== 'dm') {
        participant.role = 'dm';
        console.log(`DM seat: ${participant.name} (${me.local ? 'on the server machine' : 'DM email login'})`);
      }
      room.state.rev++;
      sockets.set(ws, participant.id);
      staticSent.delete(ws); // a (re)join always starts from "client holds nothing"
      const joinStatic = staticEventFor(ws, participant.role === 'dm');
      if (joinStatic) ws.send(joinStatic);
      if (action.patch) patchClients.add(ws);
      else patchClients.delete(ws);
      const welcomeState = stateFor(participant.role === 'dm', participant.id);
      send(ws, {
        t: 'welcome',
        participantId: participant.id,
        secret: participant.secret,
        protocol: PROTOCOL_VERSION,
        state: welcomeState,
      });
      rememberFull(ws, welcomeState);
      broadcastState();
      scheduleSave();
      send(ws, { t: 'speaking', ids: [...speaking] });
      return;
    }

    if (streamSockets.has(ws)) {
      send(ws, { t: 'error', message: 'Khung quay chỉ để xem' });
      return;
    }
    const participantId = sockets.get(ws);
    const actor = participantId ? getParticipant(participantId) : undefined;
    if (!actor) {
      send(ws, { t: 'error', message: 'Chưa join phòng' });
      return;
    }
    actor.lastSeen = Date.now();

    if (action.t === 'setName') {
      const name = String(action.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!name) {
        send(ws, { t: 'error', message: 'Tên hiển thị không được để trống' });
        return;
      }
      actor.name = name;
      room.state.rev++;
      broadcastState();
      scheduleSave();
      return;
    }

    if (action.t === 'speaking') {
      const was = speaking.has(actor.id);
      if (!!action.on === was) return;
      if (action.on) speaking.add(actor.id);
      else speaking.delete(actor.id);
      broadcastSpeaking();
      return;
    }

    if (action.t === 'setAnon') {
      actor.anon = action.anon ? true : undefined;
      room.state.rev++;
      broadcastState();
      scheduleSave();
      return;
    }

    // Drag preview: relayed as a few bytes to everyone else, no state change, no full broadcast.
    if (action.t === 'dragPreview') {
      const p = room.previewMove(actor, action.id, action.x, action.y);
      if (!p) return;
      const msg = JSON.stringify({ t: 'dragPreview', id: p.token.id, x: p.x, y: p.y } satisfies ServerEvent);
      for (const [other, pid] of sockets) {
        if (other === ws || other.readyState !== WebSocket.OPEN) continue;
        if (p.token.hidden && (streamSockets.has(other) || getParticipant(pid)?.role !== 'dm')) continue;
        // a far-away / slow socket still flushing earlier data skips this frame instead of queueing it
        if (other.bufferedAmount > 64 * 1024) continue;
        other.send(msg);
      }
      return;
    }

    if (soundboard.isSoundboardAction(action)) {
      const r = soundboard.applySoundboard(room.state, actor, action);
      if (r.error) return send(ws, { t: 'error', message: r.error });
      if (r.removedUrl?.startsWith('/soundboard-files/')) {
        try {
          unlinkSync(join(SOUNDS_DIR, r.removedUrl.slice('/soundboard-files/'.length).replace(/[\\/]/g, '')));
        } catch {
          /* already gone */
        }
      }
      const ev: ServerEvent | null = r.play
        ? { t: 'sfx', id: r.play.id, by: actor.id }
        : r.story
          ? { t: 'storyFx', cue: r.story }
          : r.stopAll
            ? { t: 'sfxStop' }
            : null;
      if (ev) {
        const msg = JSON.stringify(ev);
        for (const other of sockets.keys()) if (other.readyState === WebSocket.OPEN) other.send(msg);
      }
      if (r.changed) {
        room.state.rev++;
        broadcastState();
        scheduleSave();
      }
      return;
    }

    const err = room.apply(actor, action);
    if (err) {
      send(ws, { t: 'error', message: err });
      return;
    }
    broadcastState();
    scheduleSave();
  };

  ws.on('close', () => {
    const id = sockets.get(ws);
    sockets.delete(ws);
    if (streamSockets.delete(ws)) return; // the DM's own connection is unaffected
    if (id && speaking.delete(id)) broadcastSpeaking();
    if (id) {
      const p = getParticipant(id);
      if (p) {
        p.connected = false;
        p.lastSeen = Date.now();
        room.state.rev++;
        broadcastState();
        scheduleSave();
      }
    }
  });
});

// Periodic prune of long-gone participants.
setInterval(() => {
  const now = Date.now();
  const before = room.state.participants.length;
  room.state.participants = room.state.participants.filter(
    (p) => p.connected || now - p.lastSeen < PARTICIPANT_TTL,
  );
  if (room.state.participants.length !== before) {
    room.state.rev++;
    broadcastState();
    scheduleSave();
  }
}, 1000 * 60 * 10).unref();

function pickColor(i: number): string {
  const palette = [
    '#e74c3c', '#3498db', '#2ecc71', '#9b59b6', '#f39c12',
    '#1abc9c', '#e67e22', '#34495e', '#fd79a8', '#00b894',
  ];
  return palette[i % palette.length];
}

// A recording cut off by a crash / restart: finalise the leftover file, clear the REC badge.
for (const r of recordings.recoverLeftovers()) {
  console.log(`recovered unfinished recording: ${r.folder}`);
  void buildCleanMix(r.folder, r.manifest);
}
if (room.state.recording) room.state.recording = null;

httpServer.listen(PORT, HOST, () => {
  console.log(`dnd-table server on http://${HOST}:${PORT}  (ws: /ws)`);
  console.log(`room file: ${DATA_FILE}`);
  console.log(`bestiary file: ${BESTIARY_FILE} (${room.state.bestiary.length} statblocks)`);
  console.log(`recordings dir: ${RECORDINGS_DIR}`);
});

process.on('SIGINT', () => {
  room.save();
  process.exit(0);
});
