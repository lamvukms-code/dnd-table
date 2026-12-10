import { storedCredentials } from './store.js';
import { mediaBlockedReason, voice } from './voice.js';

/**
 * Clean per-person audio: while the DM records, this tab records its own mic (no network in the way,
 * unlike the Discord audio the DM's recorder picks up) and uploads it as this person's track. Every
 * timestamp is in SERVER time — the clock offset is measured first — so the server can line the
 * tracks up with the video and with each other, and correct the sound card's clock drift.
 *
 * Captured lightly processed on purpose (echo cancellation on, so speakers don't bleed back in; noise
 * suppression and auto gain off): the noise is removed afterwards, per track, where it can be tuned.
 */

type Status = 'idle' | 'starting' | 'recording' | 'error';

/** Below this peak (≈ −80 dBFS) for SILENT_SECONDS in a row = no real mic signal (a live mic always hisses). */
const SILENT_PEAK = 1e-4;
const SILENT_SECONDS = 20;

const MIMES: { mime: string; ext: string }[] = [
  { mime: 'audio/webm;codecs=opus', ext: 'webm' },
  { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
  { mime: 'audio/mp4', ext: 'm4a' },
];

function headers(json = false): Record<string, string> {
  const c = storedCredentials();
  return {
    ...(json ? { 'content-type': 'application/json' } : { 'content-type': 'application/octet-stream' }),
    'x-participant-id': c.participantId ?? '',
    'x-participant-secret': c.secret ?? '',
  };
}

/** Offset (ms) to add to this browser's clock to get the server's: best of a few round trips. */
export async function measureServerOffset(samples = 5): Promise<number> {
  let best = { rtt: Infinity, offset: 0 };
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now();
    const r = await fetch('/recordings/time', { cache: 'no-store' });
    const t1 = performance.now();
    const { now } = (await r.json()) as { now: number };
    const rtt = t1 - t0;
    if (rtt < best.rtt) best = { rtt, offset: now - (performance.timeOrigin + (t0 + t1) / 2) };
  }
  return best.offset;
}

class MicTrack {
  status: Status = 'idle';
  error = '';
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private offset = 0;
  private id: string | null = null;
  private since = 0;
  private seq = 0;
  private queue: { blob: Blob; t: number }[] = [];
  private pumping = false;
  private lastT = 0;
  private listeners = new Set<() => void>();
  /** start/stop run one at a time: a second start while the first still waits for the mic used to
   *  leave both MediaRecorders running into the same track (three copies of the audio, 06/12). */
  private chain: Promise<void> = Promise.resolve();
  /** The recording the latest call asked for (null = stopped): a start that lost the race gives up. */
  private want: number | null = null;
  /** The mic gives digital silence (broken / blocked by the OS / wrong device), not just a quiet room. */
  silent = false;
  private meterCtx: AudioContext | null = null;
  private meterTimer = 0;
  /** After the mic went silent: the other mic this tab switched to by itself (its label). */
  switchedTo = '';
  /** After the mic went silent: no mic on this machine gives any signal (the OS blocks them all). */
  noLiveMic = false;
  /** The recording already tried the other mics (once per recording: no switching loop). */
  private rescuedFor = 0;

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };
  private notify() {
    this.listeners.forEach((f) => f());
  }
  private serverNow(): number {
    return performance.timeOrigin + performance.now() + this.offset;
  }

  private run(f: () => Promise<void>): Promise<void> {
    const p = this.chain.then(f, f);
    this.chain = p.catch(() => undefined);
    return p;
  }

  /** Start recording for the DM's recording that began at `since` (server ms). */
  start(since: number, deviceId?: string, force = false): Promise<void> {
    this.want = since;
    return this.run(() => this.doStart(since, deviceId, force));
  }

  /** Stop: last chunk, uploads, close the track. */
  stop(): Promise<void> {
    this.want = null;
    return this.run(() => this.doStop());
  }

  private async doStart(since: number, deviceId?: string, force = false): Promise<void> {
    if (this.want !== since) return; // superseded while waiting in line
    if (this.status === 'recording' && this.since === since && !force) return;
    await this.doStop();
    if (this.since !== since) {
      this.switchedTo = '';
      this.noLiveMic = false;
    }
    this.since = since;
    this.status = 'starting';
    this.error = '';
    this.notify();
    try {
      const fmt = MIMES.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m.mime));
      if (!fmt) throw new Error('Trình duyệt không ghi được tiếng');
      const blocked = mediaBlockedReason();
      if (blocked) throw new Error(blocked);
      this.offset = await measureServerOffset();
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { ideal: deviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      if (this.want !== since) throw new Error('superseded');
      this.watchLevel(this.stream);
      const rec = new MediaRecorder(this.stream, { mimeType: fmt.mime, audioBitsPerSecond: 96_000 });
      this.rec = rec;
      this.seq = 0;
      this.queue = [];
      const started = new Promise<number>((res) => rec.addEventListener('start', () => res(this.serverNow()), { once: true }));
      rec.ondataavailable = (e) => {
        if (!e.data.size || this.rec !== rec) return; // a recorder that is no longer this track's
        this.lastT = this.serverNow();
        this.queue.push({ blob: e.data, t: this.lastT });
        void this.pump();
      };
      rec.start(5000);
      const startMs = await started;
      const r = await fetch('/recordings/track/start', { method: 'POST', headers: headers(true), body: JSON.stringify({ ext: fmt.ext, startMs }) });
      const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!r.ok || !j.id) throw new Error(j.error ?? `HTTP ${r.status}`);
      this.id = j.id;
      this.status = 'recording';
      void this.pump();
    } catch (err) {
      const e = err as Error;
      const rec = this.rec;
      this.rec = null;
      if (rec && rec.state !== 'inactive') rec.stop();
      this.release();
      if (e.message === 'superseded') this.status = 'idle';
      else {
        this.error =
          e.name === 'NotAllowedError'
            ? 'Trình duyệt chưa cho dùng mic (bấm 🔒 cạnh địa chỉ trang → Micro → Cho phép, rồi bấm "Bật mic")'
            : e.name === 'NotFoundError'
              ? 'Không thấy mic nào trên máy này'
              : e.name === 'NotReadableError'
                ? 'Mic đang bị chương trình khác giữ hoặc Windows chặn'
                : e.message;
        this.status = 'error';
      }
    }
    this.notify();
  }

  /** Watch the mic level: a long run of digital silence means the mic isn't really there. */
  private watchLevel(stream: MediaStream): void {
    try {
      const ctx = new AudioContext();
      void ctx.resume().catch(() => undefined);
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      let quiet = 0;
      this.meterCtx = ctx;
      this.meterTimer = window.setInterval(() => {
        if (ctx.state !== 'running') return void ctx.resume().catch(() => undefined); // can't judge yet
        an.getFloatTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
        quiet = peak < SILENT_PEAK ? quiet + 1 : 0;
        const silent = quiet >= SILENT_SECONDS * 4;
        if (silent !== this.silent) {
          this.silent = silent;
          this.notify();
          if (silent) void this.rescue();
        }
      }, 250);
    } catch {
      /* no Web Audio: no warning */
    }
  }

  /**
   * The mic gives digital silence (06/12: a whole session of -91 dB from one player — the default
   * input was a dead / virtual device, or the OS blocked it): try the other mics on this machine, and
   * if one has signal, carry on recording from it (a new segment of this person's track) and remember
   * it. Once per recording.
   */
  private async rescue(): Promise<void> {
    const since = this.since;
    if (this.rescuedFor === since || this.status !== 'recording') return;
    this.rescuedFor = since;
    const current = this.stream?.getAudioTracks()[0]?.getSettings().deviceId;
    let devices: MediaDeviceInfo[] = [];
    try {
      devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== current);
    } catch {
      return;
    }
    for (const d of devices) {
      if (this.want !== since || !this.silent) return; // stopped, or the mic came back by itself
      const peak = await probePeak(d.deviceId);
      if (peak >= SILENT_PEAK) {
        this.switchedTo = d.label || 'mic khác';
        voice.update({ deviceId: d.deviceId });
        this.notify();
        await this.start(since, d.deviceId, true);
        return;
      }
    }
    if (this.want === since && this.silent) {
      this.noLiveMic = true;
      this.notify();
    }
  }

  private async pump(): Promise<void> {
    if (this.pumping || !this.id) return;
    this.pumping = true;
    while (this.queue.length && this.id) {
      const { blob, t } = this.queue[0];
      let ok = false;
      for (let attempt = 0; attempt < 6 && !ok; attempt++) {
        try {
          const r = await fetch(`/recordings/track/${this.id}/chunk?seq=${this.seq}&t=${Math.round(t)}`, { method: 'POST', headers: headers(), body: blob });
          if (r.status === 409) {
            // the recording is over on the server: nothing more to send
            this.queue = [];
            break;
          }
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          ok = true;
        } catch {
          await new Promise((res) => setTimeout(res, Math.min(8000, 500 * 2 ** attempt)));
        }
      }
      if (!ok) break;
      this.queue.shift();
      this.seq++;
    }
    this.pumping = false;
  }

  private async doStop(): Promise<void> {
    const rec = this.rec;
    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((res) => {
        rec.addEventListener('stop', () => res(), { once: true });
        rec.stop();
      });
    }
    // let the queue drain (bounded: a dead server must not hold the tab)
    for (let i = 0; i < 40 && (this.queue.length || this.pumping); i++) {
      void this.pump();
      await new Promise((res) => setTimeout(res, 250));
    }
    const id = this.id;
    this.id = null;
    this.release();
    if (id) {
      await fetch(`/recordings/track/${id}/stop`, { method: 'POST', headers: headers(true), body: JSON.stringify({ endMs: Math.round(this.lastT) }) }).catch(
        () => undefined,
      );
    }
    if (this.status !== 'error') this.status = 'idle';
    this.notify();
  }

  private release() {
    window.clearInterval(this.meterTimer);
    void this.meterCtx?.close().catch(() => undefined);
    this.meterCtx = null;
    this.silent = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.rec = null;
  }
}

/** Loudest sample a mic gives over `ms` (0 when it can't be opened or Web Audio can't run). */
async function probePeak(deviceId: string, ms = 1500): Promise<number> {
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    ctx = new AudioContext();
    await ctx.resume().catch(() => undefined);
    if (ctx.state !== 'running') return 0;
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    let peak = 0;
    const end = performance.now() + ms;
    while (performance.now() < end) {
      await new Promise((r) => setTimeout(r, 100));
      an.getFloatTimeDomainData(buf);
      for (const v of buf) peak = Math.max(peak, Math.abs(v));
    }
    return peak;
  } catch {
    return 0;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close().catch(() => undefined);
  }
}

export const micTrack = new MicTrack();
