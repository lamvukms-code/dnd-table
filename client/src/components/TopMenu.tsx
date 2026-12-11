import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface TopMenuChip {
  label: ReactNode;
  title?: string;
  onClick: () => void;
}

export interface TopMenuItem {
  label: ReactNode;
  title?: string;
  on?: boolean;
  /** Line icon drawn in the menu's icon column. */
  icon?: ReactNode;
  /** Section caption: a new caption is drawn wherever it changes from the item before. */
  group?: string;
  /** A row of small buttons after the label (e.g. "pass 10 min / 1 h / 1 day"); the row itself is not clickable. */
  chips?: TopMenuChip[];
  onClick?: () => void;
}

/** HUD drop-down: click to open (works on touch — no hover), closes on pick, outside tap, Esc. */
export function TopMenu({
  label,
  items,
  title,
  header,
  caret = true,
}: {
  label: ReactNode;
  items: TopMenuItem[];
  title?: string;
  /** Non-clickable lines shown above the items (e.g. room name + who you are). */
  header?: ReactNode;
  caret?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!items.length) return null;
  const pick = (fn?: () => void) => {
    setOpen(false);
    fn?.();
  };
  return (
    <div className="top-menu" ref={ref}>
      <button className={open ? 'on' : ''} title={title} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {label}
        {caret && <span className="tm-caret"> ▾</span>}
      </button>
      {open && (
        <div className="top-menu-list" role="menu">
          {header && <div className="top-menu-header">{header}</div>}
          {items.map((it, i) => {
            const caption = it.group && it.group !== items[i - 1]?.group ? <div className="tm-group" key={`g${i}`}>{it.group}</div> : null;
            const icon = it.icon ? <span className="tm-ico">{it.icon}</span> : null;
            if (it.chips) {
              return [
                caption,
                <div key={i} className="tm-row" role="group" title={it.title}>
                  {icon}
                  <span className="tm-label">{it.label}</span>
                  <span className="tm-chips">
                    {it.chips.map((c, j) => (
                      <button key={j} role="menuitem" className="tm-chip" title={c.title} onClick={() => pick(c.onClick)}>
                        {c.label}
                      </button>
                    ))}
                  </span>
                </div>,
              ];
            }
            return [
              caption,
              <button key={i} role="menuitem" className={`tm-item ${it.on ? 'on' : ''}`} title={it.title} onClick={() => pick(it.onClick)}>
                {icon}
                <span className="tm-label">{it.label}</span>
              </button>,
            ];
          })}
        </div>
      )}
    </div>
  );
}
