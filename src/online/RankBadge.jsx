import React, { useId } from 'react';

// A player's place on one leaderboard, drawn as a trophy that gets grander
// as the rank gets better:
//   wooden road sign -> ribbon rosette -> bronze, silver, gold medal ->
//   ornate plaque -> the champion's plaque (first place).
// All drawn here in SVG (no image files).

export const RANK_TIERS = [
  { id: 'champion', name: 'Champion', upTo: 1 },
  { id: 'plaque', name: 'Plaque', upTo: 3 },
  { id: 'gold', name: 'Gold Medal', upTo: 10 },
  { id: 'silver', name: 'Silver Medal', upTo: 25 },
  { id: 'bronze', name: 'Bronze Medal', upTo: 50 },
  { id: 'ribbon', name: 'Ribbon', upTo: 100 },
  { id: 'wood', name: 'Signpost', upTo: Infinity },
];

export function tierFor(rank) {
  if (!rank || rank < 1) return 'none';
  return RANK_TIERS.find((t) => rank <= t.upTo).id;
}

const METALS = {
  bronze: { hi: '#f6c08c', mid: '#b8743c', lo: '#5e3415', ink: '#4a2408', strap: ['#7a3b16', '#d08a4a'] },
  silver: { hi: '#ffffff', mid: '#c3cad1', lo: '#5f6870', ink: '#2c3238', strap: ['#1f3f78', '#6f9bd8'] },
  gold: { hi: '#fff6c2', mid: '#e2ad3c', lo: '#7d5210', ink: '#4a2c04', strap: ['#7a1420', '#d04050'] },
};

const numSize = (text) => (text.length <= 2 ? 34 : text.length === 3 ? 27 : 21);

// Leaves along an arc, for laurel wreaths.
function laurel(cx, cy, r, from, to, count, fill, stroke) {
  const leaves = [];
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < count; i++) {
      const a = ((from + (to - from) * (i / (count - 1))) * Math.PI) / 180;
      const x = cx + side * r * Math.sin(a);
      const y = cy + r * Math.cos(a);
      const rot = side * (-(from + (to - from) * (i / (count - 1)))) + (side > 0 ? 125 : 55);
      leaves.push(
        <ellipse key={`${side}-${i}`} cx={x} cy={y} rx="7.5" ry="3.2" transform={`rotate(${rot} ${x} ${y})`} fill={fill} stroke={stroke} strokeWidth="0.8" />,
      );
    }
  }
  return leaves;
}

function RankNumber({ text, fill, x = 60, y = 60, emboss = 'rgba(255,255,255,0.35)', shadow = 'rgba(0,0,0,0.45)', size }) {
  const fs = size || numSize(text);
  const common = { x, y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: fs, fontWeight: 700, fontFamily: "'Cinzel', 'Palatino Linotype', Georgia, serif" };
  return (
    <g>
      <text {...common} y={y + 1.4} fill={shadow}>{text}</text>
      <text {...common} y={y - 0.8} fill={emboss}>{text}</text>
      <text {...common} fill={fill}>{text}</text>
    </g>
  );
}

function Wood({ id, text, faded }) {
  return (
    <g opacity={faded ? 0.55 : 1}>
      <defs>
        <linearGradient id={`${id}w1`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7a4a26" /><stop offset="0.5" stopColor="#9a643a" /><stop offset="1" stopColor="#6e4120" />
        </linearGradient>
        <linearGradient id={`${id}w2`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6b3f1f" /><stop offset="0.45" stopColor="#8c5a32" /><stop offset="1" stopColor="#64391b" />
        </linearGradient>
        <clipPath id={`${id}wc`}><circle cx="60" cy="62" r="47" /></clipPath>
      </defs>
      {/* the post behind */}
      <rect x="54" y="100" width="12" height="38" rx="2" fill="#4f2f17" stroke="#2c180a" strokeWidth="1.5" />
      <circle cx="60" cy="62" r="50" fill="#2e1a0b" />
      <g clipPath={`url(#${id}wc)`}>
        <rect x="8" y="12" width="104" height="33" fill={`url(#${id}w1)`} />
        <rect x="8" y="46" width="104" height="32" fill={`url(#${id}w2)`} />
        <rect x="8" y="79" width="104" height="34" fill={`url(#${id}w1)`} />
        <rect x="8" y="44.5" width="104" height="2" fill="#2e1a0b" />
        <rect x="8" y="77.5" width="104" height="2" fill="#2e1a0b" />
        <g fill="none" stroke="#3e230f" strokeWidth="0.9" opacity="0.55">
          <path d="M10 22 C 35 18, 55 27, 112 21" /><path d="M10 33 C 40 30, 70 37, 112 31" />
          <path d="M10 56 C 30 52, 70 61, 112 55" /><path d="M10 68 C 45 65, 75 72, 112 66" />
          <path d="M10 89 C 35 86, 65 94, 112 88" /><path d="M10 101 C 40 98, 80 104, 112 99" />
          <ellipse cx="34" cy="95" rx="5" ry="2.5" />
        </g>
      </g>
      <circle cx="60" cy="62" r="47" fill="none" stroke="#3b2210" strokeWidth="3" />
      <circle cx="60" cy="62" r="50" fill="none" stroke="#1c0f05" strokeWidth="1.5" />
      {[[60, 19], [60, 105], [19, 62], [101, 62]].map(([x, y]) => (
        <g key={`${x}${y}`}><circle cx={x} cy={y} r="2.6" fill="#8d8a84" stroke="#3a3530" strokeWidth="0.8" /><circle cx={x - 0.7} cy={y - 0.7} r="0.9" fill="#d8d4cc" /></g>
      ))}
      <RankNumber text={text} y={62} fill="#2a1406" emboss="rgba(255,214,160,0.28)" shadow="rgba(0,0,0,0)" />
    </g>
  );
}

function Ribbon({ id, text }) {
  const pts = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const r = i % 2 ? 44 : 51;
    pts.push(`${(60 + r * Math.sin(a)).toFixed(1)},${(56 - r * Math.cos(a)).toFixed(1)}`);
  }
  return (
    <g>
      <defs>
        <radialGradient id={`${id}r1`} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#e2463a" /><stop offset="0.7" stopColor="#a4211a" /><stop offset="1" stopColor="#6a120d" />
        </radialGradient>
        <radialGradient id={`${id}r2`} cx="0.4" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#fffaf0" /><stop offset="1" stopColor="#e6d3ad" />
        </radialGradient>
      </defs>
      <path d="M44 84 L30 136 L40 128 L48 138 L58 90 Z" fill="#a4211a" stroke="#5a0f0a" strokeWidth="1.2" />
      <path d="M76 84 L90 136 L80 128 L72 138 L62 90 Z" fill="#8c1b15" stroke="#5a0f0a" strokeWidth="1.2" />
      <polygon points={pts.join(' ')} fill={`url(#${id}r1)`} stroke="#4f0c08" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="60" cy="56" r="40" fill="none" stroke="rgba(255,200,180,0.35)" strokeWidth="1" strokeDasharray="2 3" />
      <circle cx="60" cy="56" r="31" fill={`url(#${id}r2)`} stroke="#7a1a12" strokeWidth="2" />
      <circle cx="60" cy="56" r="27" fill="none" stroke="#c9a46a" strokeWidth="0.8" />
      <RankNumber text={text} y={56} fill="#7a1410" emboss="rgba(255,255,255,0.6)" shadow="rgba(90,20,10,0.25)" />
    </g>
  );
}

function Medal({ id, text, metal }) {
  const m = METALS[metal];
  const isGold = metal === 'gold';
  return (
    <g>
      <defs>
        <radialGradient id={`${id}m1`} cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stopColor={m.hi} /><stop offset="0.45" stopColor={m.mid} /><stop offset="1" stopColor={m.lo} />
        </radialGradient>
        <linearGradient id={`${id}m2`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m.lo} /><stop offset="0.5" stopColor={m.hi} /><stop offset="1" stopColor={m.lo} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={m.strap[0]} /><stop offset="0.33" stopColor={m.strap[0]} />
          <stop offset="0.33" stopColor={m.strap[1]} /><stop offset="0.66" stopColor={m.strap[1]} />
          <stop offset="0.66" stopColor={m.strap[0]} /><stop offset="1" stopColor={m.strap[0]} />
        </linearGradient>
      </defs>
      {/* neck ribbon */}
      <path d="M30 2 L50 2 L68 46 L52 50 Z" fill={`url(#${id}s)`} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
      <path d="M90 2 L70 2 L52 46 L68 50 Z" fill={`url(#${id}s)`} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
      <rect x="51" y="40" width="18" height="10" rx="2" fill={`url(#${id}m2)`} stroke={m.lo} strokeWidth="1" />
      {isGold ? laurel(60, 88, 47, 18, 150, 8, '#6f8f2a', '#2e4210') : null}
      <circle cx="60" cy="88" r="40" fill={`url(#${id}m2)`} stroke={m.lo} strokeWidth="1.5" />
      <circle cx="60" cy="88" r="38.5" fill="none" stroke={m.lo} strokeWidth="2.5" strokeDasharray="1.2 2.2" opacity="0.7" />
      <circle cx="60" cy="88" r="33" fill={`url(#${id}m1)`} stroke={m.lo} strokeWidth="1.2" />
      <circle cx="60" cy="88" r="29" fill="none" stroke={m.hi} strokeWidth="0.8" opacity="0.7" />
      {isGold ? <path d="M38 70 A 30 30 0 0 1 72 60" fill="none" stroke="#fffbe0" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" /> : null}
      <RankNumber text={text} y={88} fill={m.ink} emboss="rgba(255,255,255,0.55)" shadow="rgba(0,0,0,0.3)" />
    </g>
  );
}

// A plaque with notched corners: dark walnut inside a gold frame.
const PLAQUE = 'M24 14 H96 A10 10 0 0 0 106 24 V112 A10 10 0 0 0 96 122 H24 A10 10 0 0 0 14 112 V24 A10 10 0 0 0 24 14 Z';
const PLAQUE_IN = 'M28 22 H92 A6 6 0 0 0 98 28 V108 A6 6 0 0 0 92 114 H28 A6 6 0 0 0 22 108 V28 A6 6 0 0 0 28 22 Z';

function Plaque({ id, text, champion }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}p1`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1b8" /><stop offset="0.3" stopColor="#d9a13a" /><stop offset="0.55" stopColor="#fbe39a" />
          <stop offset="0.8" stopColor="#a8701c" /><stop offset="1" stopColor="#f2cf6e" />
        </linearGradient>
        <radialGradient id={`${id}p2`} cx="0.5" cy="0.4" r="0.75">
          {champion
            ? [<stop key="a" offset="0" stopColor="#a3122a" />, <stop key="b" offset="1" stopColor="#3d0410" />]
            : [<stop key="a" offset="0" stopColor="#5a3820" />, <stop key="b" offset="1" stopColor="#24140a" />]}
        </radialGradient>
        <linearGradient id={`${id}sh`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.55" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}pc`}><path d={PLAQUE} /></clipPath>
      </defs>
      {champion ? laurel(60, 70, 58, 35, 150, 9, '#e0b44a', '#6b4508') : null}
      <path d={PLAQUE} fill={`url(#${id}p1)`} stroke="#5c3a08" strokeWidth="1.5" />
      <path d={PLAQUE_IN} fill={`url(#${id}p2)`} stroke="#7a5212" strokeWidth="1.2" />
      <path d={PLAQUE_IN} fill="none" stroke="#f3d27a" strokeWidth="0.8" transform="translate(60 68) scale(0.9) translate(-60 -68)" opacity="0.8" />
      {/* filigree scrolls top and bottom */}
      <g fill="none" stroke="#f6d77e" strokeWidth="1.4" strokeLinecap="round">
        <path d="M40 30 C 46 24, 54 34, 60 28 C 66 34, 74 24, 80 30" />
        <path d="M40 106 C 46 112, 54 102, 60 108 C 66 102, 74 112, 80 106" />
        <circle cx="60" cy="28" r="1.8" fill="#f6d77e" /><circle cx="60" cy="108" r="1.8" fill="#f6d77e" />
      </g>
      {[[24, 24], [96, 24], [24, 112], [96, 112]].map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={champion ? 5 : 3.6} fill={champion ? (i % 2 ? '#2f6fd8' : '#d8203c') : `url(#${id}p1)`} stroke="#5c3a08" strokeWidth="1" />
          <circle cx={x - 1.2} cy={y - 1.2} r="1.2" fill="#fff" opacity="0.8" />
        </g>
      ))}
      <RankNumber text={text} y={70} fill="#ffe28a" emboss="rgba(255,250,220,0.5)" shadow="rgba(0,0,0,0.7)" size={text.length <= 1 ? 44 : undefined} />
      {champion ? (
        <>
          {/* crown on top */}
          <g transform="translate(0 -2)">
            <path d="M38 14 L42 -6 L51 6 L60 -12 L69 6 L78 -6 L82 14 Z" fill={`url(#${id}p1)`} stroke="#5c3a08" strokeWidth="1.3" strokeLinejoin="round" />
            <rect x="37" y="10" width="46" height="6" rx="2" fill={`url(#${id}p1)`} stroke="#5c3a08" strokeWidth="1.1" />
            <circle cx="60" cy="-10" r="3" fill="#d8203c" stroke="#5c0010" strokeWidth="0.8" />
            <circle cx="42" cy="-5" r="2.2" fill="#2f6fd8" /><circle cx="78" cy="-5" r="2.2" fill="#2f6fd8" />
            <circle cx="60" cy="13" r="2" fill="#2fbf6a" />
          </g>
          {/* a shine passes over it */}
          <g clipPath={`url(#${id}pc)`}>
            <rect className="rank-badge-shine" x="-40" y="0" width="34" height="140" fill={`url(#${id}sh)`} transform="skewX(-18)" />
          </g>
        </>
      ) : null}
    </g>
  );
}

export default function RankBadge({ rank, title, value, onClick }) {
  const raw = useId();
  const id = `rb${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
  const tier = tierFor(rank);
  const text = rank ? String(rank) : '—';
  let art;
  if (tier === 'none') art = <Wood id={id} text={text} faded />;
  else if (tier === 'wood') art = <Wood id={id} text={text} />;
  else if (tier === 'ribbon') art = <Ribbon id={id} text={text} />;
  else if (tier === 'bronze' || tier === 'silver' || tier === 'gold') art = <Medal id={id} text={text} metal={tier} />;
  else art = <Plaque id={id} text={text} champion={tier === 'champion'} />;
  const tierName = tier === 'none' ? 'Not ranked' : RANK_TIERS.find((t) => t.id === tier).name;
  return (
    <button type="button" className={`rank-badge rank-badge--${tier}`} onClick={onClick} aria-label={`${title}: ${rank ? `rank ${rank}` : 'not ranked'}${value ? `, ${value}` : ''}`}>
      <svg className="rank-badge-art" viewBox="0 -16 120 156" aria-hidden="true">{art}</svg>
      <span className="rank-badge-title">{title}</span>
      <span className="rank-badge-value">{value || tierName}</span>
    </button>
  );
}
