/** What the Discord recorder bot last wrote in its status file (DndTable-recorder/status.json). */
export interface BotStatus {
  state: 'recording' | 'lost' | 'stopped';
  /** Why it stopped by itself; absent when someone typed /dung. */
  reason?: string;
  /** Rewritten every 5 s while the bot runs. */
  lastAlive: number;
  lostAt?: number;
}

/** No heartbeat for this long = the bot is not running. */
export const BOT_STALE_MS = 20_000;

const hm = (ts: number) => new Date(ts).toLocaleTimeString('vi-VN', { hour12: false, hour: '2-digit', minute: '2-digit' });

/**
 * While the DM records: a warning when the bot that was recording the voices no longer is (crashed, cut
 * off, thrown out). Nothing when it never ran during this recording, or was stopped with /dung.
 */
export function botAlarm(st: BotStatus | null, recordingSince: number | undefined, now: number): string | undefined {
  if (!st || recordingSince == null || !(st.lastAlive >= recordingSince)) return undefined;
  if (st.state === 'stopped') return st.reason ? `Bot ghi âm Discord đã dừng lúc ${hm(st.lastAlive)} (${st.reason}). Gõ /ghi trong Discord để ghi tiếp.` : undefined;
  if (now - st.lastAlive > BOT_STALE_MS) return `Bot ghi âm Discord bị tắt lúc ${hm(st.lastAlive)}, đang KHÔNG ghi tiếng. Bot sẽ tự mở lại; nếu quá 2 phút vẫn thấy dòng này thì gõ /ghi.`;
  if (st.state === 'lost') return `Bot ghi âm Discord mất kết nối lúc ${hm(st.lostAt ?? st.lastAlive)}, đang KHÔNG ghi tiếng. Bot đang tự nối lại.`;
  return undefined;
}
