import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from 'react';
import { flushSync } from 'react-dom';
import type { RollMode } from './components/SheetDock.js';

/**
 * One right-click menu for the whole app (sheet rows, inventory, feature cards, initiative chips):
 * call `openContextMenu(e, items)` from an onContextMenu handler; <ContextMenuHost/> draws it.
 * An item with `items` opens its sub-list in place. On touch screens press-and-hold opens it
 * (installLongPress).
 */
export interface MenuItem {
  label: string;
  icon?: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  /** Sub-list, opened in place. */
  items?: MenuItem[];
  on?: boolean;
}
interface MenuState {
  x: number;
  y: number;
  title?: string;
  items: (MenuItem | '-')[];
  n: number;
}

let state: MenuState | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function openContextMenu(e: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation?: () => void }, items: (MenuItem | '-')[], title?: string) {
  e.preventDefault();
  e.stopPropagation?.();
  if (!items.some((i) => i !== '-')) return;
  state = { x: e.clientX, y: e.clientY, items, title, n: (state?.n ?? 0) + 1 };
  emit();
}
export function closeContextMenu() {
  if (!state) return;
  state = null;
  emit();
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

const HOLD_MS = 500;
const HOLD_SLOP = 10;
/**
 * Press and hold = right-click on a touch screen. Android sends `contextmenu` for it by itself; iPad /
 * iPhone never do, so a still finger held for half a second sends one here. The tap that ends the hold
 * must not also press what is under the finger (it would roll the die whose menu just opened).
 */
function installLongPress(): () => void {
  let timer = 0;
  let press: { id: number; x: number; y: number; target: Element } | null = null;
  let firedAt = -Infinity;
  let swallow = false;
  const cancel = () => {
    window.clearTimeout(timer);
    press = null;
  };
  const down = (e: PointerEvent) => {
    cancel();
    swallow = false;
    if (e.pointerType !== 'touch' || !e.isPrimary || !(e.target instanceof Element)) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return; // the system's text menu
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target };
    timer = window.setTimeout(() => {
      const p = press;
      press = null;
      if (!p?.target.isConnected) return;
      const handled = !p.target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 2 }));
      if (!handled) return;
      firedAt = performance.now();
      swallow = true;
    }, HOLD_MS);
  };
  const move = (e: PointerEvent) => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > HOLD_SLOP) cancel();
  };
  const up = () => {
    cancel();
    if (swallow) window.setTimeout(() => (swallow = false), 400);
  };
  const native = (e: Event) => {
    if (!e.isTrusted) return;
    cancel();
    if (performance.now() - firedAt < 1000) {
      // the browser's own long-press event, after ours
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  const click = (e: Event) => {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', cancel, true);
  window.addEventListener('contextmenu', native, true);
  window.addEventListener('click', click, true);
  return () => {
    cancel();
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', cancel, true);
    window.removeEventListener('contextmenu', native, true);
    window.removeEventListener('click', click, true);
  };
}

export function ContextMenuHost() {
  useEffect(installLongPress, []);
  const menu = useSyncExternalStore(subscribe, () => state);
  if (!menu) return null;
  return <Menu key={menu.n} menu={menu} />;
}

function Menu({ menu }: { menu: MenuState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });
  const [openSub, setOpenSub] = useState<number | null>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeContextMenu();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && closeContextMenu();
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    window.addEventListener('resize', closeContextMenu);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', closeContextMenu);
    };
  }, []);
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4));
    const top = Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4));
    if (left !== pos.left || top !== pos.top) setPos({ left, top });
  }, [menu.x, menu.y, openSub, pos.left, pos.top]);

  const pick = (it: MenuItem) => {
    if (it.disabled) return;
    closeContextMenu();
    it.onClick?.();
  };
  return (
    <div ref={ref} className="top-menu-list token-ctx" role="menu" style={{ left: pos.left, top: pos.top }} onContextMenu={(e) => e.preventDefault()}>
      {menu.title && (
        <div className="top-menu-header">
          <b>{menu.title}</b>
        </div>
      )}
      {menu.items.map((it, i) =>
        it === '-' ? (
          <div key={i} className="ctx-sep" role="separator" />
        ) : (
          <div key={i} className="ctx-item">
            <button
              className={`tm-item ${it.danger ? 'danger' : ''} ${it.on || openSub === i ? 'on' : ''}`}
              role="menuitem"
              disabled={it.disabled}
              title={it.title}
              aria-expanded={it.items ? openSub === i : undefined}
              onClick={() => (it.items ? setOpenSub((v) => (v === i ? null : i)) : pick(it))}
            >
              {it.icon !== undefined && <span className="tm-ico">{it.icon}</span>}
              <span className="tm-label">{it.label}</span>
              {it.items && <span className="tm-caret">{openSub === i ? '▴' : '▸'}</span>}
            </button>
            {it.items && openSub === i && (
              <div className="token-ctx-sub" role="group">
                {it.items.map((s, j) => (
                  <button key={j} className={`tm-item ${s.on ? 'on' : ''}`} role="menuitem" disabled={s.disabled} title={s.title} onClick={() => pick(s)}>
                    <span className="tm-label">{s.label}</span>
                  </button>
                ))}
                {!it.items.length && <span className="hint ctx-empty">— không có —</span>}
              </div>
            )}
          </div>
        ),
      )}
    </div>
  );
}

/**
 * Right-click on any d20 button (marked `data-d20`) inside a sheet: roll it once with advantage /
 * disadvantage / straight, whatever the sheet's "Kiểu tung d20" toggle says, then put the toggle back.
 * The button is clicked for real, so every rule its handler applies (conditions, moon, effects) still runs.
 */
export function d20MenuHandler(mode: RollMode, setMode: (m: RollMode) => void) {
  return (e: ReactMouseEvent) => {
    const btn = (e.target as Element).closest('[data-d20]') as HTMLButtonElement | null;
    if (!btn || btn.disabled) return;
    const fire = (m: RollMode) => {
      flushSync(() => setMode(m));
      try {
        btn.click();
      } finally {
        setMode(mode);
      }
    };
    openContextMenu(
      e,
      [
        { icon: '▲', label: 'Tung lợi thế', onClick: () => fire('advantage') },
        { icon: '▼', label: 'Tung bất lợi', onClick: () => fire('disadvantage') },
        { icon: '•', label: 'Tung thường', onClick: () => fire('normal') },
      ],
      btn.dataset.d20 || btn.innerText.trim().slice(0, 40),
    );
  };
}
