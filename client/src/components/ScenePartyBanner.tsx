import { useState } from 'react';
import { useStore } from '../store.js';
import { mapViewCenterCell } from '../mapView.js';

/**
 * DM strip on the map after a scene change: which characters have no token here yet (one click
 * brings the whole party in, around the middle of the view) and which tokens are same-named twins
 * of a character (one click clears them). Hidden once there is nothing to fix, or dismissed for
 * this scene + this set of problems.
 */
export function ScenePartyBanner() {
  const send = useStore((s) => s.send);
  const room = useStore((s) => s.room);
  const [dismissed, setDismissed] = useState('');
  if (!room) return null;
  const tokens = room.tokens;
  const sheets = room.sheets;
  const norm = (s: string) => s.trim().toLowerCase();
  const party = sheets.filter((s) => (s.kind ?? 'pc') === 'pc' && !s.hiddenFromPlayers);
  const missing = party.filter((s) => !tokens.some((t) => t.id === s.tokenId));
  const twins = tokens.filter(
    (t) => !t.statblock && !sheets.some((s) => s.tokenId === t.id) && sheets.some((s) => norm(s.name) === norm(t.label)),
  );
  // a twin that is really a missing character's token gets re-linked by "bring the party in"
  const strayTwins = twins.filter((t) => !missing.some((s) => norm(s.name) === norm(t.label)));
  const key = `${room.activeSceneId}|${missing.map((s) => s.id).join(',')}|${strayTwins.map((t) => t.id).join(',')}`;
  if ((!missing.length && !strayTwins.length) || dismissed === key) return null;

  const bringIn = () => {
    const c = mapViewCenterCell() ?? { x: 0, y: 0 };
    send({ t: 'placeParty', x: c.x, y: c.y });
  };
  const clearTwins = () => {
    if (!window.confirm(`Xóa ${strayTwins.length} token trùng tên nhân vật (không gắn sheet)?\n${strayTwins.map((t) => t.label).join(', ')}`)) return;
    for (const t of strayTwins) send({ t: 'removeToken', id: t.id });
  };

  return (
    <div className="scene-party-banner" role="status">
      {missing.length > 0 && (
        <span>
          Chưa có trên cảnh: <b>{missing.map((s) => s.name).join(', ')}</b>{' '}
          <button className="roll-btn strong" onClick={bringIn} title="Đặt token các nhân vật này quanh giữa khung bản đồ đang xem (dùng lại token cùng tên nếu đã có trên cảnh)">
            🧭 Đưa cả nhóm vào
          </button>
        </span>
      )}
      {strayTwins.length > 0 && (
        <span>
          {strayTwins.length} token trùng tên nhân vật{' '}
          <button className="roll-btn" onClick={clearTwins} title={strayTwins.map((t) => t.label).join(', ')}>
            🧹 Dọn bản đúp
          </button>
        </span>
      )}
      <button className="link" title="Ẩn nhắc nhở này (hiện lại khi có thay đổi)" onClick={() => setDismissed(key)}>
        ✕
      </button>
    </div>
  );
}
