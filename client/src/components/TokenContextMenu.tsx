import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cardForLabels, type Token } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { openDmCard, useDmCards } from '../dmCards.js';
import { openTokenArt } from './TokenArtPicker.js';

export interface TokenMenuState {
  tokenId: string;
  /** Where it opens (viewport pixels): the pointer, or the double-tap. */
  x: number;
  y: number;
}

/**
 * The token's right-click menu (hold or double-tap on a touch screen): the things done to a token
 * rather than read off it — rename it, change its art, link it to a character, copy, hide, delete. The inspector (left click) keeps
 * the numbers. Linking a character that already has a token on this scene swaps it over: the
 * server retires the old one, so the map never keeps a same-named twin.
 */
export function TokenContextMenu({
  menu,
  onClose,
  onInspect,
}: {
  menu: TokenMenuState;
  onClose: () => void;
  onInspect: (id: string) => void;
}) {
  const send = useStore((s) => s.send);
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId);
  const tokens = useStore((s) => s.room?.tokens ?? []);
  const sheets = useStore((s) => s.room?.sheets ?? []);
  const token = tokens.find((t) => t.id === menu.tokenId);
  const { cards } = useDmCards();
  const [linkOpen, setLinkOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });

  // close on a click elsewhere, Escape, or the map scrolling away under it
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    window.addEventListener('wheel', onClose, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('wheel', onClose);
    };
  }, [onClose]);
  // keep it on screen (opened near the right / bottom edge it flips back)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4));
    const top = Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4));
    if (left !== pos.left || top !== pos.top) setPos({ left, top });
  }, [menu.x, menu.y, linkOpen, pos.left, pos.top]);

  if (!token) return null;
  const canControl = isDm || token.controllerId === meId;
  const linked = sheets.find((s) => s.tokenId === token.id) ?? null;
  // the DM's cheat-sheet card for this NPC (never a player character)
  const npcCard = isDm && (linked?.kind ?? (linked ? 'pc' : 'npc')) !== 'pc' ? cardForLabels(cards, token.label, token.statblock?.name) : undefined;
  const mySheets = sheets.filter((s) => isDm || s.ownerId === meId);
  const canLink = !token.statblock && mySheets.length > 0 && (!linked || mySheets.some((s) => s.id === linked.id));
  const onScene = (id?: string) => !!id && tokens.some((t) => t.id === id);

  const linkTo = (sheetId: string) => {
    const sheet = sheets.find((s) => s.id === sheetId);
    if (!sheet || sheet.id === linked?.id) return onClose();
    const old = onScene(sheet.tokenId) ? tokens.find((t) => t.id === sheet.tokenId) : undefined;
    if (old && !window.confirm(`${sheet.name} đã có token trên cảnh này ("${old.label}"). Đổi sang token này và bỏ token cũ?`)) return;
    // the token can back one sheet: free it from the one it backs now
    if (linked) send({ t: 'upsertSheet', sheet: { ...linked, tokenId: undefined }, base: linked });
    send({ t: 'upsertSheet', sheet: { ...sheet, tokenId: token.id }, base: sheet });
    onClose();
  };
  const unlink = () => {
    if (linked) send({ t: 'upsertSheet', sheet: { ...linked, tokenId: undefined }, base: linked });
    onClose();
  };
  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };

  // a character's token is renamed through its sheet (the token follows); any other token by itself
  const canRename = canControl && !token.godsBaneBlade && (!linked || mySheets.some((s) => s.id === linked.id));
  const rename = () => {
    onClose();
    const name = window.prompt(linked ? 'Tên nhân vật:' : 'Tên token:', linked ? linked.name : token.label)?.trim();
    if (!name) return;
    if (linked && name !== linked.name) send({ t: 'upsertSheet', sheet: { ...linked, name }, base: linked });
    if (name !== token.label) send({ t: 'updateToken', id: token.id, patch: { label: name } });
  };

  return (
    <div
      ref={ref}
      className="top-menu-list token-ctx"
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="top-menu-header">
        <TokenDot token={token} /> <b>{token.label}</b>
        {linked && linked.name.trim() !== token.label.trim() && <small className="hint"> · {linked.name}</small>}
      </div>
      <button className="tm-item" role="menuitem" onClick={act(() => onInspect(token.id))}>
        <span className="tm-ico">ℹ</span>
        <span className="tm-label">Xem thông tin</span>
      </button>
      {npcCard && (
        <button className="tm-item" role="menuitem" onClick={act(() => openDmCard(npcCard.id, { x: menu.x, y: menu.y }))}>
          <span className="tm-ico">🎭</span>
          <span className="tm-label">Thẻ NPC</span>
        </button>
      )}
      {canRename && (
        <button className="tm-item" role="menuitem" onClick={rename}>
          <span className="tm-ico">✏</span>
          <span className="tm-label">{linked ? 'Đổi tên nhân vật' : 'Đổi tên'}</span>
        </button>
      )}
      {canRename && (
        <button className="tm-item" role="menuitem" onClick={act(() => openTokenArt(linked ? { sheetId: linked.id } : { tokenId: token.id }))}>
          <span className="tm-ico">🖼</span>
          <span className="tm-label">Đổi ảnh (kho token / ảnh mới)</span>
        </button>
      )}
      {canLink && (
        <button className={`tm-item ${linkOpen ? 'on' : ''}`} role="menuitem" aria-expanded={linkOpen} onClick={() => setLinkOpen((v) => !v)}>
          <span className="tm-ico">🔗</span>
          <span className="tm-label">{linked ? 'Đổi nhân vật gán' : 'Gán cho nhân vật'}</span>
          <span className="tm-caret">{linkOpen ? '▴' : '▸'}</span>
        </button>
      )}
      {canLink && linkOpen && (
        <div className="token-ctx-sub" role="group">
          {mySheets.map((s) => (
            <button
              key={s.id}
              className={`tm-item ${s.id === linked?.id ? 'on' : ''}`}
              role="menuitemradio"
              aria-checked={s.id === linked?.id}
              title={onScene(s.tokenId) && s.id !== linked?.id ? 'Nhân vật này đã có token trên cảnh — gán sang đây thì token cũ bị bỏ' : undefined}
              onClick={() => linkTo(s.id)}
            >
              <span className="tm-label">
                {s.id === linked?.id ? '✓ ' : ''}
                {s.name}
                {onScene(s.tokenId) && s.id !== linked?.id ? ' ⇄' : ''}
              </span>
            </button>
          ))}
          {linked && (
            <button className="tm-item" role="menuitem" onClick={unlink}>
              <span className="tm-label">✕ Bỏ gán</span>
            </button>
          )}
        </div>
      )}
      {canControl && !linked && (
        <button className="tm-item" role="menuitem" onClick={act(() => send({ t: 'copyToken', id: token.id, x: token.x + 1, y: token.y }))}>
          <span className="tm-ico">⧉</span>
          <span className="tm-label">Nhân bản</span>
        </button>
      )}
      {isDm && !linked && !token.controllerId && !token.godsBaneBlade && (
        <button
          className="tm-item"
          role="menuitemcheckbox"
          aria-checked={token.side === 'party'}
          title="Đồng minh: không được hỏi đòn cơ hội khi người chơi đi ngang, không tính là địch. Nhớ luôn cho lần thả sau."
          onClick={act(() => send({ t: 'updateToken', id: token.id, patch: { side: token.side === 'party' ? null : 'party' } }))}
        >
          <span className="tm-ico">{token.side === 'party' ? '⚔' : '🤝'}</span>
          <span className="tm-label">{token.side === 'party' ? 'Bỏ đồng minh (thành địch)' : 'Đánh dấu đồng minh'}</span>
        </button>
      )}
      {isDm && (
        <button className="tm-item" role="menuitem" onClick={act(() => send({ t: 'updateToken', id: token.id, patch: { hidden: !token.hidden } }))}>
          <span className="tm-ico">{token.hidden ? '👁' : '🙈'}</span>
          <span className="tm-label">{token.hidden ? 'Hiện cho người chơi' : 'Ẩn khỏi người chơi'}</span>
        </button>
      )}
      {canControl && (
        <button
          className="tm-item danger"
          role="menuitem"
          onClick={act(() => {
            if (window.confirm(`Xóa token "${token.label}"?`)) send({ t: 'removeToken', id: token.id });
          })}
        >
          <span className="tm-ico">🗑</span>
          <span className="tm-label">Xóa token</span>
        </button>
      )}
    </div>
  );
}

function TokenDot({ token }: { token: Token }) {
  return <span className="tm-dot" style={{ background: token.imageUrl ? `center/cover url(${token.imageUrl})` : token.color }} />;
}
