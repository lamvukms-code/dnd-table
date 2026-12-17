import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cardByAlias, cardForLabels, cardMentions, cardNamesRegex, foldName, type CardMention, type NpcCard } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { closeDmCard, closeTopDmCard, jumpToScenario, loadDmCards, moveDmCard, openDmCard, scenarioTexts, setDmFinder, useDmCards, type OpenCard } from '../dmCards.js';
import { MiniMarkdown, type Decorate } from './MiniMarkdown.js';

/** Turns the names of the DM's cards inside running text into buttons that open the card. */
export function useCardDecorate(exceptId?: string): Decorate | undefined {
  const { cards } = useDmCards();
  return useMemo(() => {
    const list = cards.filter((c) => c.id !== exceptId);
    const re = cardNamesRegex(list);
    if (!re) return undefined;
    return (t: string): ReactNode => {
      const parts = t.split(re);
      if (parts.length === 1) return t;
      return parts.map((p, i) => {
        const card = i % 2 ? cardByAlias(list, p) : undefined;
        return card ? (
          <button key={i} className="npc-ref" title={`Thẻ NPC: ${card.name}`} onClick={(e) => openDmCard(card.id, { x: e.clientX, y: e.clientY })}>
            {p}
          </button>
        ) : (
          p
        );
      });
    };
  }, [cards, exceptId]);
}

/** DM only: the floating cards, the finder, and their shortcuts. */
export function DmCardHost() {
  const { cards, open, finder, status } = useDmCards();
  useEffect(() => {
    void loadDmCards();
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDmFinder(!finder);
      } else if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.modal-backdrop, .token-ctx')) {
        if (finder) setDmFinder(false);
        else if (open.length) closeTopDmCard();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [finder, open.length]);

  return createPortal(
    <>
      {open.map((o) => {
        const card = cards.find((c) => c.id === o.id);
        return card ? <CardPopup key={o.id} card={card} at={o} /> : null;
      })}
      {finder && <Finder cards={cards} loading={status === 'loading'} />}
    </>,
    document.body,
  );
}

/** Tokens on the DM's scene, with the card each one stands for (a character sheet's token has none). */
function useCardTokens(cards: NpcCard[]) {
  const tokens = useStore((s) => s.room?.tokens);
  const sheets = useStore((s) => s.room?.sheets);
  return useMemo(() => {
    const own = new Set((sheets ?? []).filter((s) => (s.kind ?? 'pc') === 'pc').map((s) => s.tokenId));
    return (tokens ?? []).flatMap((t) => {
      const card = own.has(t.id) ? undefined : cardForLabels(cards, t.label, t.statblock?.name);
      return card ? [{ token: t, card }] : [];
    });
  }, [tokens, sheets, cards]);
}

function CardPopup({ card, at }: { card: NpcCard; at: OpenCard }) {
  const ref = useRef<HTMLDivElement>(null);
  const here = useCardTokens(useDmCards().cards).filter((x) => x.card.id === card.id);
  const decorate = useCardDecorate(card.id);
  const [mentions, setMentions] = useState<{ id: string; title: string; hits: CardMention[] }[] | null>(null);
  const [showMentions, setShowMentions] = useState(false);

  // keep the whole card on screen
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8));
    const y = Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8));
    if (x !== at.x || y !== at.y) moveDmCard(card.id, x, y);
  }, [at.x, at.y, card.id, showMentions, mentions]);

  useEffect(() => {
    if (!showMentions || mentions) return;
    let dead = false;
    scenarioTexts()
      .then((files) => !dead && setMentions(files.map((f) => ({ id: f.id, title: f.title, hits: cardMentions(f.text, card) })).filter((f) => f.hits.length)))
      .catch(() => !dead && setMentions([]));
    return () => {
      dead = true;
    };
  }, [showMentions, mentions, card]);

  const drag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const dx = e.clientX - at.x;
    const dy = e.clientY - at.y;
    const move = (ev: PointerEvent) => moveDmCard(card.id, ev.clientX - dx, ev.clientY - dy);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div ref={ref} className="ra-pop npc-pop" style={{ left: at.x, top: at.y }} role="dialog" aria-label={`Thẻ NPC: ${card.name}`}>
      <div className="ra-head" onPointerDown={drag} title="Kéo để dời">
        {here[0]?.token.imageUrl && <span className="npc-face" style={{ backgroundImage: `url(${here[0].token.imageUrl})` }} />}
        <strong>
          {card.name}
          <small>{card.group}</small>
        </strong>
        <button className="link" onClick={() => closeDmCard(card.id)} title="Đóng (Esc)" aria-label="Đóng">
          ✕
        </button>
      </div>
      <div className="ra-body">
        {here.map(({ token: t }) => (
          <button
            key={t.id}
            className="npc-live"
            title="Tìm trên bản đồ"
            onClick={() => useStore.setState((s) => ({ focusTokenReq: { id: t.id, n: (s.focusTokenReq?.n ?? 0) + 1 } }))}
          >
            <span>📍 {here.length > 1 ? t.label : 'Đang ở cảnh này'}</span>
            {t.maxHp ? (
              <span>
                HP {t.currentHp ?? t.maxHp}/{t.maxHp}
              </span>
            ) : null}
            {t.armorClass ? <span>AC {t.armorClass}</span> : null}
            {t.hidden && <span>đang ẩn</span>}
          </button>
        ))}
        <MiniMarkdown text={card.body} decorate={decorate} />
        <div className="ra-notes">
          <button className="link" aria-expanded={showMentions} onClick={() => setShowMentions((v) => !v)}>
            {showMentions ? '▾' : '▸'} Nhắc tới trong kịch bản
          </button>
          {showMentions && !mentions && <p className="hint">Đang tìm…</p>}
          {showMentions && mentions && !mentions.length && <p className="hint">Không thấy chỗ nào.</p>}
          {showMentions &&
            mentions?.map((f) => (
              <div key={f.id} className="npc-where">
                <b>{f.title}</b>
                {f.hits.map((h) => (
                  <button key={h.headingIndex} title={h.text} onClick={() => jumpToScenario(f.id, h.headingIndex)}>
                    {h.heading || 'Đầu chương'}
                    {h.count > 1 && <small> ×{h.count}</small>}
                  </button>
                ))}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function Finder({ cards, loading }: { cards: NpcCard[]; loading: boolean }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const here = useCardTokens(cards);
  const rows = useMemo(() => {
    const terms = foldName(q).split(/\s+/).filter(Boolean);
    if (terms.length) {
      const score = (c: NpcCard) => {
        const names = foldName(c.aliases.join(' '));
        const all = `${names} ${foldName(c.group)} ${foldName(c.body)}`;
        return terms.every((t) => names.includes(t)) ? 2 : terms.every((t) => all.includes(t)) ? 1 : 0;
      };
      return cards
        .map((card) => ({ card, s: score(card) }))
        .filter((x) => x.s)
        .sort((a, b) => b.s - a.s)
        .map((x) => ({ card: x.card, group: x.s === 2 ? 'Khớp tên' : 'Có nhắc tới' }));
    }
    const first = [...new Set(here.map((x) => x.card))];
    return [...first.map((card) => ({ card, group: 'Đang ở cảnh này' })), ...cards.filter((c) => !first.includes(c)).map((card) => ({ card, group: card.group }))];
  }, [cards, q, here]);
  const at = Math.min(sel, rows.length - 1);
  useEffect(() => {
    listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const pick = (c?: NpcCard) => {
    if (!c) return;
    openDmCard(c.id);
  };

  return (
    <div className="ra-pop npc-pop npc-finder" style={{ left: 'var(--left-panel, 64px)', top: 'calc(var(--hud-top, 70px) + 4px)' }} role="dialog" aria-label="Tìm thẻ NPC">
      <div className="ra-head">
        <input
          autoFocus
          value={q}
          placeholder="Tìm NPC, phe… (gõ không dấu cũng được)"
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setSel(Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))));
            } else if (e.key === 'Enter') pick(rows[at]?.card);
          }}
        />
        <button className="link" onClick={() => void loadDmCards()} title="Tải lại (sau khi sửa file thẻ)" aria-label="Tải lại">
          ⟳
        </button>
        <button className="link" onClick={() => setDmFinder(false)} title="Đóng (Esc)" aria-label="Đóng">
          ✕
        </button>
      </div>
      <div className="ra-body npc-list" ref={listRef}>
        {rows.map(({ card, group }, i) => (
          <div key={card.id}>
            {group !== rows[i - 1]?.group && <h4>{group}</h4>}
            <button className={i === at ? 'on' : ''} onClick={() => pick(card)}>
              {card.name}
            </button>
          </div>
        ))}
        {!rows.length && <p className="hint">{loading ? 'Đang tải…' : cards.length ? 'Không thấy thẻ nào.' : 'Chưa có thẻ. Đặt file npc-the.md vào thư mục kịch bản rồi bấm ⟳.'}</p>}
      </div>
    </div>
  );
}
