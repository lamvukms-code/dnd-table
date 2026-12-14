import { storedCredentials } from './store.js';
import { measureServerOffset } from './micTrack.js';

/**
 * The table's own sound effects as a track of their own, recorded by the DM's recording window.
 *
 * The window shares itself with its tab audio ("Chia sẻ âm thanh tab"), which carries only what this
 * tab plays — dice, hits, spells, the soundboard, story cues, music — and none of the mic or Discord.
 * Its local playback is suppressed, so the DM doesn't hear every effect twice (the DM's own tab plays
 * them too). When the voices come from the Discord bot (DndTable-recorder), the mix takes the voices
 * from the bot and the effects from this track (see server/src/mix.ts).
 */

const MIMES: { mime: string; ext: string }[] = [
  { mime: 'audio/webm;codecs=opus', ext: 'webm' },
  { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
];

function headers(json = false): Record<string, string> {
  const c = storedCredentials();
  return {
    'content-type': json ? 'application/json' : 'application/octet-stream',
    'x-participant-id': c.participantId ?? '',
    'x-participant-secret': c.secret ?? '',
  };
}

export class SfxTrack {
  private rec: MediaRecorder | null = null;
  private id: string | null = null;
  private offset = 0;
  private seq = 0;
  private lastT = 0;
  private queue: { blob: Blob; t: number }[] = [];
  private pumping = false;

  private serverNow(): number {
    return performance.timeOrigin + performance.now() + this.offset;
  }

  /** Start recording `audio` (the tab's own sound) as the SFX track of the live recording. */
  async start(audio: MediaStreamTrack): Promise<void> {
    const fmt = MIMES.find((m) => MediaRecorder.isTypeSupported(m.mime));
    if (!fmt) throw new Error('Trình duyệt không ghi được tiếng');
    this.offset = await measureServerOffset();
    const rec = new MediaRecorder(new MediaStream([audio]), { mimeType: fmt.mime, audioBitsPerSecond: 128_000 });
    this.rec = rec;
    const started = new Promise<number>((res) => rec.addEventListener('start', () => res(this.serverNow()), { once: true }));
    rec.ondataavailable = (e) => {
      if (!e.data.size || this.rec !== rec) return;
      this.lastT = this.serverNow();
      this.queue.push({ blob: e.data, t: this.lastT });
      void this.pump();
    };
    rec.start(5000);
    const startMs = await started;
    const r = await fetch('/recordings/track/start', { method: 'POST', headers: headers(true), body: JSON.stringify({ ext: fmt.ext, startMs, kind: 'sfx' }) });
    const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!r.ok || !j.id) {
      this.rec = null;
      if (rec.state !== 'inactive') rec.stop();
      throw new Error(j.error ?? `HTTP ${r.status}`);
    }
    this.id = j.id;
    void this.pump();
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

  /** Last chunk, uploads, close the track (before the video is stopped, so it is collected with it). */
  async stop(): Promise<void> {
    const rec = this.rec;
    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((res) => {
        rec.addEventListener('stop', () => res(), { once: true });
        rec.stop();
      });
    }
    for (let i = 0; i < 40 && (this.queue.length || this.pumping); i++) {
      void this.pump();
      await new Promise((res) => setTimeout(res, 250));
    }
    const id = this.id;
    this.id = null;
    this.rec = null;
    if (id) {
      await fetch(`/recordings/track/${id}/stop`, { method: 'POST', headers: headers(true), body: JSON.stringify({ endMs: Math.round(this.lastT) }) }).catch(() => undefined);
    }
  }
}
