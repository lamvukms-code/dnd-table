import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Show `content` in a floating card while the pointer is over (or keyboard focus is in) the
 * wrapped element. The card lives in <body> with fixed position, so a scrolling / clipped panel
 * (the sheet dock) never cuts it off; it sits below the element, or above when there's no room.
 */
export function HoverPop({ content, children }: { content: ReactNode; children: ReactNode }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const open = (el: Element) => setAnchor(el.getBoundingClientRect());
  const close = () => {
    setAnchor(null);
    setPos(null);
  };
  useLayoutEffect(() => {
    if (!anchor || !card.current) return;
    const w = card.current.offsetWidth;
    const h = card.current.offsetHeight;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - w - 8));
    const below = anchor.bottom + 6;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, anchor.top - h - 6) : below;
    setPos({ left, top });
  }, [anchor]);
  if (!content) return <>{children}</>;
  return (
    <span
      className="hover-pop-anchor"
      onMouseEnter={(e) => open(e.currentTarget)}
      onMouseLeave={close}
      onFocus={(e) => open(e.currentTarget)}
      onBlur={close}
    >
      {children}
      {anchor &&
        createPortal(
          <div
            ref={card}
            className="hover-pop"
            role="tooltip"
            style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0, visibility: 'hidden' }}
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  );
}
