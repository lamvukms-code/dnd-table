import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatElapsed } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { micTrack } from '../micTrack.js';
import { voice } from '../voice.js';

/** Open (or bring forward) the DM's recording window. */
export function openStreamWindow(): void {
  // Open by name WITHOUT a URL first: an existing recording window is only brought forward. Opening
  // it with the URL reloaded it, and the recording inside died mid-session (06/12).
  const w = window.open('', 'dnd-table-stream', 'popup,width=1600,height=960');
  if (!w) return;
  let fresh = true;
  try {
    fresh = w.location.href === 'about:blank';
  } catch {
    fresh = false; // another origin's page: leave it alone
  }
  if (fresh) w.location.href = '/?stream=1';
  w.focus();
}

const NOTICE_KEY = 'dnd.recNoticeSeen';

/**
 * "● REC 12:34" for everyone at the table while the DM records (so nobody is recorded unknowingly),
 * and the switch for this tab's own clean mic track (see micTrack.ts): it records while the DM
 * records, unless this person turned "record my mic" off.
 */
export function RecBadge() {
  const rec = useStore((s) => s.room?.recording);
  const isDm = useStore((s) => s.isDm());
  const [now, setNow] = useState(Date.now());
  useSyncExternalStore(micTrack.subscribe, () => `${micTrack.status}|${micTrack.error}|${micTrack.silent}|${micTrack.switchedTo}|${micTrack.noLiveMic}`);
  useSyncExternalStore(voice.subscribe, () => `${voice.settings.recordMic}|${voice.settings.deviceId}`);
  const recordMic = voice.settings.recordMic;
  const [seen, setSeen] = useState(() => {
    try {
      return Number(sessionStorage.getItem(NOTICE_KEY) ?? 0);
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (!rec) return;
    const iv = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [rec]);

  // record my mic exactly while the DM records (and I allow it)
  const since = rec?.since;
  useEffect(() => {
    if (since && recordMic) void micTrack.start(since, voice.settings.deviceId);
    else void micTrack.stop();
  }, [since, recordMic]);

  // a mic problem (blocked / silent) opens the notice again, once per kind of problem
  const [warnSeen, setWarnSeen] = useState('');
  const [botSeen, setBotSeen] = useState('');
  if (!rec) return null;
  const mic = micTrack.status;
  const silent = mic === 'recording' && micTrack.silent;
  const micText = !recordMic
    ? 'mic: không ghi'
    : silent
      ? '🎙 im lặng ⚠'
      : mic === 'recording'
        ? '🎙 đang ghi'
        : mic === 'starting'
          ? '🎙 …'
          : mic === 'error'
            ? '🎙 lỗi'
            : '';
  const switched = recordMic ? micTrack.switchedTo : '';
  const warnKey =
    recordMic && (mic === 'error' || silent || switched) ? `${rec.since}|${mic}|${silent}|${switched}|${micTrack.noLiveMic}` : '';
  const showNotice = !isDm && (seen !== rec.since || (!!warnKey && warnSeen !== warnKey));
  const dismiss = () => {
    setWarnSeen(warnKey);
    setSeen(rec.since);
    try {
      sessionStorage.setItem(NOTICE_KEY, String(rec.since));
    } catch {
      /* storage blocked */
    }
  };
  return (
    <>
      <button
        className="rec-badge"
        title={
          (isDm ? 'Đang ghi hình — bấm để mở khung quay' : 'DM đang ghi hình buổi chơi') +
          (mic === 'error' ? `\nKhông ghi được mic của bạn: ${micTrack.error}` : '') +
          (silent ? '\nMic của bạn không thu được tiếng nào (hỏng, bị Windows chặn hoặc chọn nhầm thiết bị)' : '')
        }
        onClick={isDm ? openStreamWindow : dismiss}
      >
        ● REC {formatElapsed(now - rec.since)}
        {micText && <span className="rec-mic"> · {micText}</span>}
      </button>
      {isDm && rec.botAlarm && botSeen !== rec.botAlarm && (
        <div className="rec-notice hud-pill" role="alert">
          <span className="voice-err">⚠ {rec.botAlarm}</span>
          <span className="rec-notice-btns">
            <button onClick={() => setBotSeen(rec.botAlarm!)}>Đã biết</button>
          </span>
        </div>
      )}
      {showNotice && (
        <div className="rec-notice hud-pill" role="status">
          <b>🔴 DM đang ghi hình buổi chơi.</b>
          {recordMic ? (
            <span>
              Mic của bạn được ghi riêng ngay tại máy này (không qua Discord) để video có tiếng rõ hơn. Chỉ ghi khi DM đang quay. Nên đeo tai nghe.
            </span>
          ) : (
            <span>Mic của bạn không được ghi riêng (chỉ có tiếng qua Discord trên máy DM).</span>
          )}
          {recordMic && mic === 'error' && <span className="voice-err">⚠ {micTrack.error}</span>}
          {switched && !silent && (
            <span className="voice-ok">
              🎙 Mic cũ của bạn không thu được tiếng nên app đã tự chuyển sang: <b>{switched}</b>. Nếu sai mic, chọn lại trong 🎙 cài đặt giọng nói.
            </span>
          )}
          {silent && micTrack.noLiveMic && (
            <span className="voice-err">
              ⚠ Không mic nào trên máy này thu được tiếng. Thường do Windows chặn: Cài đặt → Quyền riêng tư &amp; bảo mật → Micro → bật
              &quot;Truy cập micro&quot; và &quot;Cho phép ứng dụng máy tính truy cập micro&quot;, rồi bấm &quot;🎙 Bật mic&quot;. Giọng bạn vẫn vào video qua
              Discord.
            </span>
          )}
          {silent && !micTrack.noLiveMic && (
            <span className="voice-err">
              ⚠ Mic của bạn đang không thu được chút tiếng nào. Nếu bạn đã nói mà vẫn thấy dòng này: kiểm tra mic có cắm / bị tắt
              không, Windows → Cài đặt → Quyền riêng tư → Micro (cho phép ứng dụng máy tính), hoặc chọn đúng mic trong 🎙 cài đặt
              giọng nói. Giọng bạn vẫn vào video qua Discord.
            </span>
          )}
          <span className="rec-notice-btns">
            {recordMic && (mic === 'error' || micTrack.noLiveMic) && (
              <button className="primary" onClick={() => void micTrack.start(rec.since, voice.settings.deviceId, true)}>
                🎙 Bật mic
              </button>
            )}
            <button onClick={dismiss}>OK</button>
            {recordMic ? (
              <button onClick={() => voice.update({ recordMic: false })}>Không ghi mic của tôi</button>
            ) : (
              <button onClick={() => voice.update({ recordMic: true })}>Ghi mic của tôi</button>
            )}
          </span>
        </div>
      )}
    </>
  );
}
