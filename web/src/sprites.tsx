// Vita's own illustrations: small health-themed characters that decorate open space.
import type { CSSProperties, ReactNode } from "react";

const Face = ({ x = 20, y = 20, rest = false, ink = "#1d2b2a" }: { x?: number; y?: number; rest?: boolean; ink?: string }) => (
  <g stroke={ink} strokeWidth="2.4" strokeLinecap="round" fill="none">
    {rest ? (
      <path d={`M${x - 8} ${y - 3}q3 3 6 0M${x + 2} ${y - 3}q3 3 6 0`} />
    ) : (
      <path d={`M${x - 5} ${y - 4}v2M${x + 5} ${y - 4}v2`} strokeWidth="3.2" />
    )}
    <path d={`M${x - 4} ${y + 3}q4 4 8 0`} />
  </g>
);

const ART = {
  pill: (
    <g transform="rotate(-35 20 20)">
      <rect x="3" y="11" width="34" height="18" rx="9" fill="#fff" />
      <path d="M20 11h8a9 9 0 0 1 0 18h-8z" fill="#ff8a70" />
      <rect x="3" y="11" width="34" height="18" rx="9" fill="none" stroke="#e8765c" strokeWidth="1.2" />
    </g>
  ),
  heart: <><path d="M20 36C9 28 3 21.500 3 14.500 3 9 7 5 12 5c3.500 0 6.500 2 8 5 1.500-3 4.500-5 8-5 5 0 9 4 9 9.500C37 21.500 31 28 20 36Z" fill="#ff6b6b" /><Face y={18} ink="#4a1216" /></>,
  drop: <><path d="M20 3c7 9 13 15.500 13 22a13 13 0 0 1-26 0C7 18.500 13 12 20 3Z" fill="#5ab8f5" /><Face y={25} ink="#0b2c44" /></>,
  moon: <><path d="M25 4a17 17 0 1 0 11 28A15 15 0 0 1 25 4Z" fill="#a99bfa" /><Face x={17} y={23} rest ink="#241c54" /></>,
  sun: <><path d="M20 3c4 0 5 5 7 6.500s8 .500 9 4.500-4 6-4 9 4 7 1.500 10-7.500 0-10 1.500S22 40 18.500 38.500s-3-6-6-7.500-8.500 0-9.500-4 4-6 4-9-3-7 0-9.500 7 0 9.500-1.500S16 3 20 3Z" fill="#ffc53d" /><Face y={21} ink="#4a3200" /></>,
  bandage: (
    <g transform="rotate(30 20 20)">
      <rect x="2" y="13" width="36" height="14" rx="7" fill="#f0b98d" />
      <rect x="13" y="13" width="14" height="14" fill="#e0a074" />
      <path d="M17 18h.01M23 18h.01M17 22h.01M23 22h.01" stroke="#8a5a36" strokeWidth="2.200" strokeLinecap="round" />
    </g>
  ),
  check: <><circle cx="20" cy="20" r="16" fill="#22c58b" /><path d="m12 20.500 5.500 5.500L29 15" stroke="#fff" strokeWidth="3.600" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>,
  plus: <path d="M15 4h10v11h11v10H25v11H15V25H4V15h11z" fill="#14b8a6" strokeLinejoin="round" stroke="#14b8a6" strokeWidth="3" />,
  spark: <path d="M20 3c2 11 6 15 17 17-11 2-15 6-17 17-2-11-6-15-17-17 11-2 15-6 17-17Z" fill="#ffb020" />,
  pulse: <path d="M3 22h8l4-11 7 20 5-13 2 4h8" fill="none" stroke="#0f9d8f" strokeWidth="3.600" strokeLinecap="round" strokeLinejoin="round" />,
  dot: <circle cx="20" cy="20" r="9" fill="#8b7cf6" />,
} satisfies Record<string, ReactNode>;

export type SpriteName = keyof typeof ART;

/** [art, left %, top %, size px, tilt deg, position on phones]. Without a phone position the art is hidden there. */
export type Placement = [SpriteName, number, number, number, number, [number, number]?];

export function Sprites({ items }: { items: Placement[] }) {
  return (
    <div className="sprites" aria-hidden="true">
      {items.map(([name, left, top, size, tilt, phone], i) => (
        <svg
          key={i}
          className={phone ? "sprite" : "sprite wide"}
          viewBox="0 0 40 40"
          width={size}
          height={size}
          style={{ "--x": `${left}%`, "--y": `${top}%`, "--px": `${phone?.[0]}%`, "--py": `${phone?.[1]}%`, "--tilt": `${tilt}deg`, animationDelay: `${i * 45}ms` } as CSSProperties}
        >
          {ART[name]}
        </svg>
      ))}
    </div>
  );
}
