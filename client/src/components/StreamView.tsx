import { useEffect, useRef, useState } from 'react';
import { formatElapsed } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { cameraFollow } from '../cameraSync.js';
import { LOOPBACK_RE, SessionRecorder, captureSystemAudioFromScreen, pickMime, stopOrphanRecording, type SystemAudio } from '../recorder.js';
import { mediaBlockedReason } from '../voice.js';
import { BattleMap } from './BattleMap.js';
import { InitiativeBar } from './InitiativeBar.js';
import { SpeakerStrip } from './SpeakerStrip.js';
import { StreamRolls } from './StreamRolls.js';
import { syncLoops } from '../soundboard.js';

const PREFS = 'dnd.recorderPrefs';
/** Bumped when the default sound source changed, so an old saved choice doesn't bring the forced share back. */
const PREFS_V = 2;
interface Prefs {
  mic: boolean;
  micDeviceId?: string;
  /** device id, 'screen' or 'none'; unset = 'none' (the Discord bot records the voices) */
  system?: string;
  v?: number;
}
function loadPrefs(): Prefs {
  try {
    const p: Prefs = { mic: true, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') };
    return p.v === PREFS_V ? p : { ...p, system: undefined, v: PREFS_V };
  } catch {
    return { mic: true };
  }
}

/**
 * The DM's recording window (`?stream=1`): the map as PLAYERS see it (no hidden tokens, no DM
 * notes), framed like the DM screen, with the speaker cards along the bottom. The thin bar on top
 * holds the recording controls and is left out of the video.
 */
export function StreamView() {
  const room = useStore((s) => !!s.room);
  // the server still records but this window has no recorder (it was reloaded / reopened)
  const serverRec = useStore((s) => s.room?.recording?.since);
  const error = useStore((s) => s.error);
  const status = useStore((s) => s.status);
  const stageRef = useRef<HTMLDivElement>(null);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((old) => {
      const next = { ...old, ...p };
      try {
        localStorage.setItem(PREFS, JSON.stringify(next));
      } catch {
        /* storage blocked */
      }
      return next;
    });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [follow, setFollow] = useState(cameraFollow.on);
  const [screenAudio, setScreenAudio] = useState<MediaStream | null>(null);
  const [busy, setBusy] = useState(false);
  const [recState, setRecState] = useState<{ since: number } | null>(null);
  const [upload, setUpload] = useState<{ uploadedMb: number; pending: number; error?: string }>({ uploadedMb: 0, pending: 0 });
  const [msg, setMsg] = useState<string>('');
  const [levels, setLevels] = useState({ mic: -100, system: -100 });
  /** The table's own sound is being recorded as the SFX track (null = not recording / unknown). */
  const [sfx, setSfx] = useState<{ on: boolean; error?: string } | null>(null);
  const board = useStore((s) => s.room?.soundboard);
  const [now, setNow] = useState(Date.now());
  const recRef = useRef<SessionRecorder | null>(null);
  const levelRef = useRef({ mic: -100, system: -100 });

  useEffect(() => {
    document.title = '🎬 Khung quay — bàn D&D';
    // ask for the mic once so the device names show up in the pickers
    const blocked = mediaBlockedReason();
    if (blocked) {
      setMsg(`⚠ ${blocked}`);
      return;
    }
    void navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => s.getTracks().forEach((t) => t.stop()))
      .catch(() => undefined)
      .finally(() => void navigator.mediaDevices.enumerateDevices().then((d) => setDevices(d.filter((x) => x.kind === 'audioinput'))));
  }, []);

  useEffect(() => {
    const iv = window.setInterval(() => {
      setNow(Date.now());
      setLevels({ ...levelRef.current });
    }, 250);
    return () => window.clearInterval(iv);
  }, []);

  // looping music / ambience: this window plays it only into its recorded (muted) tab sound
  useEffect(() => syncLoops(sfx?.on ? board : undefined), [sfx?.on, board]);

  useEffect(() => {
    if (!recState) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recState]);

  const loopback = devices.find((d) => LOOPBACK_RE.test(d.label));
  // Off unless chosen: the computer's sound carries every Discord voice a second time, a little late,
  // which made the voices echo. The Discord bot's per-person tracks are the good copy.
  const systemChoice = prefs.system ?? 'none';
  const system: SystemAudio =
    systemChoice === 'none' ? { kind: 'none' } : systemChoice === 'screen' ? { kind: 'screen' } : { kind: 'device', deviceId: systemChoice };
  const needScreenStep = system.kind === 'screen' && !screenAudio?.active;

  async function grabScreenAudio(): Promise<MediaStream | null> {
    setMsg('');
    try {
      const s = await captureSystemAudioFromScreen();
      s.getAudioTracks()[0]?.addEventListener('ended', () => setScreenAudio(null));
      setScreenAudio(s);
      return s;
    } catch (err) {
      setMsg(`⚠ ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * One button: when the computer's sound comes from a screen share and there is none yet, ask for it
   * first, then go straight on to the tab share. The browser may want a fresh click for the second
   * picker (its "user gesture" ran out while the first one was open): then the button says so.
   */
  async function start() {
    if (!stageRef.current) return;
    setBusy(true);
    setMsg('');
    let sys = screenAudio?.active ? screenAudio : null;
    if (system.kind === 'screen' && !sys) {
      sys = await grabScreenAudio();
      if (!sys) {
        // never a dead end: go on without the computer's sound (a fresh click, for the tab picker)
        setPrefs({ system: 'none' });
        setMsg('Không lấy được tiếng máy, đã chuyển sang "Không thu tiếng máy". Bấm ⏺ Bắt đầu quay lần nữa để quay luôn.');
        setBusy(false);
        return;
      }
    }
    const rec = new SessionRecorder({
      onLevel: (src, db) => (levelRef.current[src] = db),
      onStatus: setUpload,
      onEnded: () => void stop(),
      onSfx: (on, error) => setSfx({ on, error }),
    });
    try {
      await rec.start(stageRef.current, { mic: prefs.mic, micDeviceId: prefs.micDeviceId, system }, sys ?? undefined);
      recRef.current = rec;
      setRecState({ since: rec.since });
      setUpload({ uploadedMb: 0, pending: 0 });
    } catch (err) {
      const e = err as Error;
      const needClick = e.name === 'InvalidStateError' || /gesture|activation/i.test(e.message);
      setMsg(
        needClick
          ? '✔ Đã có tiếng máy — bấm ⏺ Bắt đầu quay thêm một lần để chọn tab này'
          : `⚠ ${e.name === 'NotAllowedError' ? 'Chưa cho phép chia sẻ tab / mic' : e.message}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    setBusy(true);
    setMsg('Đang lưu phần cuối…');
    try {
      const folder = await rec.stop();
      setMsg(folder ? `✔ Đã lưu vào: ${folder}` : '✔ Đã dừng');
    } catch (err) {
      setMsg(`⚠ ${(err as Error).message}`);
    } finally {
      setRecState(null);
      setSfx(null);
      setBusy(false);
      screenAudio?.getTracks().forEach((t) => t.stop());
      setScreenAudio(null);
      levelRef.current = { mic: -100, system: -100 };
    }
  }

  const meter = (db: number) => (
    <span className="rec-meter">
      <span style={{ width: `${Math.max(0, Math.min(100, ((db + 70) / 60) * 100))}%` }} />
    </span>
  );
  const fmt = pickMime();
  const note = upload.error || msg || (status !== 'open' ? 'Đang nối lại…' : error || '');

  return (
    <div className="stream-root">
      <div className="stream-bar">
        {!recState && serverRec ? (
          <>
            <span className="rec-live">● REC {formatElapsed(now - serverRec)}</span>
            <span className="rec-msg">Khung quay đang giữ bản ghi này đã bị tải lại hoặc đóng: video chỉ lưu tới lúc đó.</span>
            <button
              className="rec-stop"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                stopOrphanRecording()
                  .then((folder) => setMsg(folder ? `✔ Đã lưu vào: ${folder}` : '✔ Đã dừng'))
                  .catch((e: Error) => setMsg(`⚠ ${e.message}`))
                  .finally(() => setBusy(false));
              }}
            >
              ⏹ Dừng bản ghi đang chạy
            </button>
          </>
        ) : recState ? (
          <>
            <span className="rec-live">● REC {formatElapsed(now - recState.since)}</span>
            <span className="rec-dim">
              {upload.uploadedMb.toFixed(0)} MB đã lưu{upload.pending > 1 ? ` · chờ tải ${upload.pending}` : ''}
            </span>
            {prefs.mic && <span title="Mic của DM">🎙{meter(levels.mic)}</span>}
            {system.kind !== 'none' && <span title="Tiếng máy tính (Discord)">🔊{meter(levels.system)}</span>}
            {sfx && (
              <span
                className={sfx.on ? 'rec-ok' : 'rec-dim'}
                title={
                  sfx.on
                    ? 'Âm thanh của bàn (xúc xắc, đòn, soundboard, nhạc) đang được ghi thành track SFX riêng'
                    : `Không ghi được track SFX${sfx.error ? `: ${sfx.error}` : ' (lúc chọn tab chưa tick "Chia sẻ âm thanh tab")'}`
                }
              >
                {sfx.on ? '✔ SFX' : '✘ SFX'}
              </span>
            )}
            <button className="rec-stop" disabled={busy} onClick={() => void stop()}>
              ⏹ Dừng quay
            </button>
          </>
        ) : (
          <>
            <label title="Mic của DM (tiếng của DM không có trong tiếng Discord trên máy này)">
              <input type="checkbox" checked={prefs.mic} onChange={(e) => setPrefs({ mic: e.target.checked })} /> 🎙
              <select value={prefs.micDeviceId ?? ''} disabled={!prefs.mic} onChange={(e) => setPrefs({ micDeviceId: e.target.value || undefined })}>
                <option value="">Mic mặc định</option>
                {devices
                  .filter((d) => !LOOPBACK_RE.test(d.label))
                  .map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || 'Mic'}
                    </option>
                  ))}
              </select>
            </label>
            <label title="Để “Không thu tiếng máy” khi bot Discord ghi giọng (/ghi). Thu thêm tiếng máy thì giọng trong video gốc bị lặp, dễ vọng.">
              🔊
              <select value={systemChoice} onChange={(e) => setPrefs({ system: e.target.value })}>
                {devices
                  .filter((d) => LOOPBACK_RE.test(d.label))
                  .map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                <option value="none">Không thu tiếng máy (dùng bot Discord)</option>
                <option value="screen">Chia sẻ âm thanh màn hình</option>
              </select>
            </label>
            {system.kind === 'screen' && screenAudio?.active && <span className="rec-ok">✔ Đã có tiếng máy</span>}
            <button
              className="rec-start"
              disabled={busy || !room || !fmt}
              onClick={() => void start()}
              title={
                needScreenStep
                  ? 'Hộp chọn 1: "Toàn bộ màn hình" + tick "Chia sẻ âm thanh hệ thống" (lấy tiếng Discord). Hộp chọn 2: bấm Chia sẻ tab này.'
                  : 'Bấm Chia sẻ tab này trong hộp chọn của trình duyệt (để tick "Chia sẻ âm thanh tab": âm thanh của bàn thành track SFX riêng)'
              }
            >
              ⏺ Bắt đầu quay
            </button>
          </>
        )}
        <label title="Khung quay đi theo góc nhìn bản đồ trên màn hình DM">
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => {
              cameraFollow.on = e.target.checked;
              setFollow(e.target.checked);
            }}
          />{' '}
          Bám camera DM
        </label>
        {note && <span className="rec-msg">{note}</span>}
        {!recState && !serverRec && system.kind === 'none' && <span className="rec-dim">Nhớ gõ /ghi trong Discord để bot ghi giọng người chơi</span>}
        {!recState && system.kind === 'screen' && !loopback && (
          <span className="rec-dim" title="Windows: Cài đặt → Âm thanh → Thiết bị ghi → bật Stereo Mix; hoặc cài VB-Cable">
            Mẹo: bật “Stereo Mix” trong Windows để chỉ cần bấm một nút
          </span>
        )}
      </div>
      <div className="stream-stage" ref={stageRef}>
        {room ? (
          <>
            <BattleMap />
            <div className="stream-top">
              <InitiativeBar />
            </div>
            <StreamRolls />
            <SpeakerStrip variant="stream" />
          </>
        ) : (
          <div className="stream-wait">{error ?? 'Đang kết nối bàn chơi…'}</div>
        )}
      </div>
    </div>
  );
}
