import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store.js';
import { TokenMaker } from './TokenMaker.js';

/**
 * Pick the picture of a character (its token now, and every token it is placed with later) or of one
 * loose token: from the room's token library, or a new picture. Opened from the sheet's avatar and the
 * token's right-click menu with `openTokenArt`; <TokenArtHost/> draws it.
 */
type Target = { sheetId: string } | { tokenId: string };

let target: Target | null = null;
const subs = new Set<() => void>();
function set(t: Target | null) {
  target = t;
  subs.forEach((f) => f());
}
export const openTokenArt = (t: Target) => set(t);
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function TokenArtHost() {
  const t = useSyncExternalStore(subscribe, () => target);
  return t ? createPortal(<Picker key={JSON.stringify(t)} target={t} />, document.body) : null;
}

const NO_LIB: never[] = [];

function Picker({ target }: { target: Target }) {
  const send = useStore((s) => s.send);
  const isDm = useStore((s) => s.isDm());
  const lib = useStore((s) => s.room?.tokenLibrary) ?? NO_LIB;
  const sheet = useStore((s) => ('sheetId' in target ? s.room?.sheets.find((x) => x.id === target.sheetId) : undefined));
  const tokenId = 'tokenId' in target ? target.tokenId : sheet?.tokenId;
  const token = useStore((s) => s.room?.tokens.find((x) => x.id === tokenId));
  const [q, setQ] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = () => set(null);

  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const gone = 'sheetId' in target ? !sheet : !token;
  useEffect(() => {
    if (gone) close();
  }, [gone]);
  if (gone) return null;

  const name = sheet?.name ?? token?.label ?? '';
  const current = token ? token.imageUrl : sheet?.tokenLook?.imageUrl;
  const apply = (pick: { libId?: string; imageUrl?: string }) => {
    if (sheet) send({ t: 'setSheetLook', sheetId: sheet.id, ...pick });
    else if (token) send({ t: 'updateToken', id: token.id, patch: { imageUrl: pick.libId ? lib.find((e) => e.id === pick.libId)?.imageUrl : (pick.imageUrl ?? '') } }); // '' = none: undefined doesn't survive JSON
    close();
  };
  const term = q.trim().toLowerCase();
  const list = lib.filter((e) => !term || e.label.toLowerCase().includes(term));

  if (file)
    return <TokenMaker file={file} defaultFrame={isDm && token?.statblock ? 'crimson' : 'gold'} onClose={() => setFile(null)} onSave={(url) => apply({ imageUrl: url })} />;

  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal art-picker" role="dialog" aria-label={`Ảnh token của ${name}`} tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Ảnh token: {name}</h2>
          <button className="link" aria-label="Đóng" onClick={close}>
            ✕
          </button>
        </div>
        <div className="art-tools">
          <label className="art-upload">
            🖼 Ảnh mới từ máy
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) setFile(f);
              }}
            />
          </label>
          {current && <button onClick={() => apply({})}>Bỏ ảnh</button>}
          {lib.length > 8 && <input placeholder="Tìm trong kho…" value={q} onChange={(e) => setQ(e.target.value)} />}
        </div>
        <div className="art-grid">
          {list.map((e) => (
            <button key={e.id} className={`art-cell ${e.imageUrl === current ? 'on' : ''}`} title={e.label} onClick={() => apply({ libId: e.id })}>
              <span className="art-face" style={{ backgroundImage: `url(${e.imageUrl})` }} />
              <span className="art-name">{e.label}</span>
            </button>
          ))}
          {!list.length && <p className="hint">{lib.length ? 'Không thấy token nào khớp.' : 'Kho chưa có token nào. Bấm "Ảnh mới từ máy" để thêm.'}</p>}
        </div>
        {sheet && !token && <p className="hint">Nhân vật chưa có token trên cảnh này. Chọn ảnh xong, bấm 📍 Đặt lên bản đồ trên sheet là token ra đúng ảnh.</p>}
      </div>
    </div>
  );
}
