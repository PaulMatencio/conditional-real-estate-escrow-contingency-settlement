'use client';
import { useRef, useState, type ReactNode } from 'react';

/**
 * Tooltip to the right of its child, for the icon-only rail. Pure CSS positioning from the child's rect (no library);
 * `fixed` so the sidebar's scroll container never clips it. Shows on hover and keyboard focus; `show` is false when the
 * label is already visible (expanded sidebar).
 */
export function Tip({ label, show, children }: { label: string; show: boolean; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const open = () => {
    if (!show) return;
    const r = box.current?.getBoundingClientRect();
    if (r) setPos({ top: r.top + r.height / 2, left: r.right + 8 });
  };
  const close = () => setPos(null);
  return (
    <div ref={box} onMouseEnter={open} onMouseLeave={close} onFocus={open} onBlur={close}>
      {children}
      {show && pos && (
        <span
          role="tooltip"
          style={{ top: pos.top, left: pos.left }}
          className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg border border-midnight-600 bg-midnight-900 px-2 py-1 text-xs text-slate-100 shadow-glow"
        >
          {label}
        </span>
      )}
    </div>
  );
}
