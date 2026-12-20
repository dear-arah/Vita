// Shared icons and controls.
import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";

const PATHS = {
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  stop: <rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" />,
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  sound: <><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
  muted: <><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: <><path d="M12 4 2.8 19.5h18.4L12 4Z" /><path d="M12 10v4M12 17h.01" /></>,
  chevron: <path d="m9 5 7 7-7 7" />,
  back: <path d="m15 5-7 7 7 7" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  print: <><path d="M7 8V4h10v4M7 17H4v-7h16v7h-3" /><path d="M7 14h10v6H7z" /></>,
  list: <path d="M9 7h11M9 12h11M9 17h11M4 7h.01M4 12h.01M4 17h.01" />,
  pulse: <path d="M3 13h4l2.5-7 5 13 2.5-6h4" />,
  person: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  inbox: <><path d="M4 13 6.500 5h11L20 13v6H4v-6Z" /><path d="M4 13h5a3 3 0 0 0 6 0h5" /></>,
  sliders: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.500" /><circle cx="8" cy="17" r="2.500" /></>,
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />,
  phone: <path d="M6 4h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 6a2 2 0 0 1 2-2Z" />,
};

export const Icon = ({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {PATHS[name]}
  </svg>
);

export const Logo = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="var(--fill)" />
    <path d="M6 17h4.5l3-7 5 13 3-6H26" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** The sliding highlight behind a row of choices is placed with these two numbers. */
export const thumb = (count: number, index: number) => ({ "--n": count, "--i": Math.max(0, index) }) as CSSProperties;

export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label} style={thumb(options.length, options.findIndex((o) => o.value === value))}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Resistance past an edge: the further the drag, the less the sheet follows. */
const rubberband = (over: number, size: number) => (over * size * 0.55) / (size + 0.55 * over);

/**
 * A bottom sheet that follows the finger. It can be caught mid-flight, and a
 * flick carries its speed into the spring that opens or closes it.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const motion = useRef({ y: 0, velocity: 0, frame: 0 });
  const drag = useRef<{ offset: number; samples: { at: number; y: number }[] } | null>(null);

  const place = (y: number) => {
    const dialog = ref.current;
    if (!dialog) return;
    motion.current.y = y;
    dialog.style.transform = `translateY(${y}px)`;
    dialog.style.setProperty("--dim", String(Math.max(0, 1 - Math.max(0, y) / (dialog.offsetHeight || 1))));
  };

  const spring = (target: number, damping = 1, done?: () => void) => {
    cancelAnimationFrame(motion.current.frame);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      place(target);
      done?.();
      return;
    }
    const omega = (2 * Math.PI) / 0.35;
    let last = performance.now();
    const step = (now: number) => {
      // Follow real time even when frames are late, in small steps so the maths stays stable.
      let left = Math.min(0.25, Math.max(0, now - last) / 1000);
      last = now;
      const m = motion.current;
      let next = m.y;
      for (; left > 0; left -= 0.008) {
        const dt = Math.min(left, 0.008);
        m.velocity += (-omega * omega * (next - target) - 2 * damping * omega * m.velocity) * dt;
        next += m.velocity * dt;
      }
      if (Math.abs(next - target) < 0.5 && Math.abs(m.velocity) < 20) {
        m.velocity = 0;
        place(target);
        done?.();
        return;
      }
      place(next);
      m.frame = requestAnimationFrame(step);
    };
    motion.current.frame = requestAnimationFrame(step);
  };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        place(dialog.offsetHeight);
      }
      spring(0);
    } else if (dialog.open) spring(dialog.offsetHeight, 1, () => dialog.close());
  }, [open]);

  useEffect(() => () => cancelAnimationFrame(motion.current.frame), []);

  const down = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    cancelAnimationFrame(motion.current.frame);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { offset: e.clientY - motion.current.y, samples: [{ at: e.timeStamp, y: motion.current.y }] };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    const raw = e.clientY - drag.current.offset;
    const y = raw < 0 ? -rubberband(-raw, ref.current!.offsetHeight) : raw;
    drag.current.samples = [...drag.current.samples.slice(-4), { at: e.timeStamp, y }];
    place(y);
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    const first = drag.current.samples.find((s) => e.timeStamp - s.at < 100);
    const elapsed = first ? (e.timeStamp - first.at) / 1000 : 0;
    const velocity = first && elapsed > 0 ? (motion.current.y - first.y) / elapsed : 0;
    drag.current = null;
    motion.current.velocity = velocity;
    // Aim for where the flick would coast to, not where the finger lifted.
    if (motion.current.y + velocity * 0.5 > ref.current!.offsetHeight / 2) onClose();
    else spring(0, 0.85);
  };

  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-inner">
        <div className="sheet-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <i />
          <h2>{title}</h2>
          <button type="button" className="button small" onClick={onClose}>Done</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
  );
}
