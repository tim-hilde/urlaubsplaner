import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const GAP = 6;
const MARGIN = 8;

interface Tip {
  text: string;
  rect: DOMRect;
}

export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const onOver = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      const el = (e.target as Element).closest<HTMLElement>('[data-tip]');
      if (!el || e.pointerType !== 'mouse' || e.buttons !== 0) {
        setTip(null);
        return;
      }
      setTip({ text: el.dataset.tip ?? '', rect: el.getBoundingClientRect() });
    };
    // The click handler re-renders the text after pointerup, so read it one frame later.
    const onUp = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => onOver(e));
    };
    const hide = () => setTip(null);
    const root = document.documentElement;
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerup', onUp);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    root.addEventListener('pointerleave', hide);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
      root.removeEventListener('pointerleave', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !tip) return;
    const { width, height } = el.getBoundingClientRect();
    const { rect } = tip;
    const maxLeft = document.documentElement.clientWidth - width - MARGIN;
    const left = Math.max(MARGIN, Math.min(rect.left + rect.width / 2 - width / 2, maxLeft));
    const above = rect.top - GAP - height;
    const top = above >= MARGIN ? above : rect.bottom + GAP;
    el.style.transform = `translate(${left}px, ${top}px)`;
    el.style.visibility = 'visible';
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div ref={ref} className="tip" aria-hidden="true" style={{ visibility: 'hidden' }}>
      {tip.text}
    </div>,
    document.body,
  );
}