import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { traceStrengths } from './roundTraces.js';

// Early moves are dim, late ones bright. The colour itself dims (rather than
// only fading), so lines stay crisp where they cross.
const DIM = { enemy: [122, 34, 28], ally: [24, 104, 58] };
const BRIGHT = { enemy: [255, 62, 44], ally: [66, 255, 134] };
const color = (kind, k) => `rgb(${DIM[kind].map((v, i) => Math.round(v + (BRIGHT[kind][i] - v) * k)).join(' ')})`;
const EDGE = 'rgba(12, 6, 4, 0.72)';

// Drawn around 0,0, about 2 wide.
const Skull = ({ x, y, size }) => (
  <g className="rt-skull" transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M 0 -1 C 0.62 -1 0.95 -0.58 0.95 -0.08 C 0.95 0.25 0.8 0.45 0.55 0.55 L 0.55 0.95 L -0.55 0.95 L -0.55 0.55 C -0.8 0.45 -0.95 0.25 -0.95 -0.08 C -0.95 -0.58 -0.62 -1 0 -1 Z" fill="#f4ead6" stroke="#160c08" strokeWidth="0.22" strokeLinejoin="round" />
    <path d="M -0.42 -0.28 a 0.24 0.26 0 1 0 0.01 0 Z M 0.42 -0.28 a 0.24 0.26 0 1 0 0.01 0 Z M 0 0.2 L 0.13 0.46 L -0.13 0.46 Z" fill="#160c08" />
    <path d="M -0.2 0.68 V 0.95 M 0.2 0.68 V 0.95" stroke="#160c08" strokeWidth="0.12" />
  </g>
);

const tileBox = (token, origin) => {
  const el = document.querySelector(`[data-board-token="${token}"]`);
  if (!el) return null;
  // The card itself may be shaking; the spot it sits in is still.
  const r = (el.closest('.bp-tile-row') || el).getBoundingClientRect();
  return r.width ? { x: r.left + r.width / 2 - origin.left, y: r.top + r.height / 2 - origin.top, w: r.width } : null;
};

// The icon of an effect a spell placed, while it is still on the hero.
const effectBox = (id, origin) => {
  const el = document.querySelector(`[data-fx="${id}"]`);
  const r = el && el.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2 - origin.left, y: r.top + r.height / 2 - origin.top, w: r.width, icon: true } : null;
};

// Where a line stops: just inside a hero's tile, or at the border of an effect.
const stopAt = (b, from, inside) => {
  const dx = from.x - b.x, dy = from.y - b.y;
  const l = Math.hypot(dx, dy) || 1;
  const d = b.icon ? (b.w * 0.55) / Math.max(Math.abs(dx / l), Math.abs(dy / l)) : inside;
  return { x: b.x + (dx / l) * d, y: b.y + (dy / l) * d };
};

// A gentle curve, so there-and-back lines, and repeats of the same path, sit
// side by side. It starts and stops inside the two tiles.
function shape(a, b, repeat, ring = 0.25) {
  const w = b.icon ? a.w : Math.min(a.w, b.w);
  if (a === b || (a.x === b.x && a.y === b.y)) {
    const r = w * ring;
    return { d: `M ${a.x} ${a.y - r} a ${r} ${r} 0 1 1 -0.01 0`, w };
  }
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const bend = Math.min(w * 0.3, len * 0.09) + w * 0.13 * (repeat % 4);
  const cx = (a.x + b.x) / 2 + (dy / len) * bend * 2;
  const cy = (a.y + b.y) / 2 - (dx / len) * bend * 2;
  const toward = (p, d) => { const l = Math.hypot(cx - p.x, cy - p.y) || 1; return { x: p.x + ((cx - p.x) / l) * d, y: p.y + ((cy - p.y) / l) * d }; };
  const s = toward(a, w * 0.16), e = stopAt(b, { x: cx, y: cy }, w * 0.24);
  const ang = (Math.atan2(e.y - cy, e.x - cx) * 180) / Math.PI;
  return { d: `M ${s.x} ${s.y} Q ${cx} ${cy} ${e.x} ${e.y}`, head: { x: e.x, y: e.y, ang, icon: b.icon }, w };
}

// A spell that hits several heroes is one move, so it is one path that splits
// near the end, with a mark on every hero it hit.
function branches(a, targets) {
  const w = a.w;
  const mid = { x: targets.reduce((n, t) => n + t.x, 0) / targets.length, y: targets.reduce((n, t) => n + t.y, 0) / targets.length };
  const dx = mid.x - a.x, dy = mid.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const along = len < w * 0.4 ? 0 : Math.min(0.85, Math.max(0.3, (len - w * 1.1) / len));
  const hub = { x: a.x + dx * along, y: a.y + dy * along };
  const start = along ? { x: a.x + (dx / len) * w * 0.16, y: a.y + (dy / len) * w * 0.16 } : null;
  return {
    trunk: start ? `M ${start.x} ${start.y} L ${hub.x} ${hub.y}` : null,
    ends: targets.map((t) => {
      // Leave the fork heading the way the spell was going, then turn to the hero.
      const reach = Math.hypot(t.x - hub.x, t.y - hub.y) || 1;
      const c = along ? { x: hub.x + (dx / len) * reach * 0.45, y: hub.y + (dy / len) * reach * 0.45 } : hub;
      const e = stopAt(t, c, w * 0.24);
      return { d: `M ${hub.x} ${hub.y} Q ${c.x} ${c.y} ${e.x} ${e.y}`, head: { x: e.x, y: e.y, ang: (Math.atan2(e.y - c.y, e.x - c.x) * 180) / Math.PI, icon: t.icon } };
    }),
  };
}

export default function RoundTraces({ traces, layoutKey, moved, leaving }) {
  const [, redraw] = useState(0);
  const again = useCallback(() => redraw((n) => n + 1), []);
  // Tiles are measured from the page, so draw again once they have settled.
  useLayoutEffect(() => { again(); }, [traces, layoutKey, again]);
  useEffect(() => {
    if (!traces.length) return undefined;
    window.addEventListener('resize', again);
    window.addEventListener('scroll', again, true);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(again) : null;
    const root = document.querySelector('.battle-phase');
    const tile = document.querySelector('[data-board-token="p1:4"]');
    if (ro) [root, tile].forEach((el) => el && ro.observe(el));
    return () => {
      window.removeEventListener('resize', again);
      window.removeEventListener('scroll', again, true);
      if (ro) ro.disconnect();
    };
  }, [traces.length > 0, layoutKey, again]);

  if (!traces.length) return null;
  // Drawn in the same layer as the boards, over the art but under the numbers.
  const host = document.querySelector('.app-content') || document.body;
  const origin = host === document.body ? { left: -window.scrollX, top: -window.scrollY } : host.getBoundingClientRect();
  const boxes = {};
  const box = (t) => (t in boxes ? boxes[t] : (boxes[t] = tileBox((moved && moved[t]) || t, origin)));
  // The effects each line placed that are still on the board, and the spot the
  // line goes to: the first of them, or the hero.
  const icons = {};
  const iconsOf = (l) => (l.killed ? [] : (l.fx || []).map((f) => {
    if (!(f.id in icons)) icons[f.id] = effectBox(f.id, origin);
    return icons[f.id] && { ...icons[f.id], bad: f.bad };
  }).filter(Boolean));
  const endOf = (l) => iconsOf(l)[0] || box(l.to);
  const used = {};
  const strengths = traceStrengths(traces);
  return createPortal(
    <svg className={`round-traces${leaving ? ' round-traces--leaving' : ''}`} aria-hidden="true">
      {traces.map((move, i) => {
        const k = strengths[i];
        const thin = move.mini ? 0.45 : 1; // effects going off: a smaller version
        return (
          <g key={move.id} className="rt-move" style={{ opacity: 0.55 + 0.45 * k }}>
            {['enemy', 'ally'].map((kind) => {
              const lines = move.lines.filter((l) => l.kind === kind);
              const a = lines.length ? box(lines[0].from) : null;
              if (!a) return null;
              const sw = a.w * (0.03 + 0.025 * k) * thin;
              const away = lines.filter((l) => l.to !== l.from && box(l.to));
              const paths = [], heads = [], skulls = [];
              const borders = lines.flatMap(iconsOf);
              // Something it did to itself: a line to the effect it placed (none
              // once that is gone), or a ring.
              const self = lines.find((l) => l.to === l.from);
              if (self) {
                const [icon] = iconsOf(self);
                if (!icon && (move.mini || !self.fx)) paths.push(shape(a, a, 0, move.mini ? 0.13 : 0.25).d);
                else if (icon && !move.mini) paths.push(shape(a, icon, 0).d);
                if (self.killed) skulls.push(a); // it cost the caster its own life
              }
              const firstAway = paths.length;
              if (away.length > 1) {
                const { trunk, ends } = branches(a, away.map(endOf));
                if (trunk) paths.push(trunk);
                ends.forEach((e) => { paths.push(e.d); heads.push(e.head); });
                away.forEach((l, n) => { if (l.killed) skulls.push(ends[n].head); });
              } else if (away.length) {
                const path = `${away[0].from}>${away[0].to}`;
                const { d, head } = shape(a, endOf(away[0]), used[path] || 0);
                used[path] = (used[path] || 0) + 1;
                paths.push(d);
                heads.push(head);
                if (away[0].killed) skulls.push(head);
              }
              const c = color(kind, k);
              const tips = heads.filter((h) => !h.icon); // a border needs no arrowhead
              // A dot where a green path leaves the caster; red ones have none.
              const firstPoint = away.length && kind === 'ally' ? paths[firstAway].split(' ').slice(1, 3) : null;
              const arrow = 'M -1 -0.75 L 0.35 0 L -1 0.75 Z';
              const at = (h) => `translate(${h.x} ${h.y}) rotate(${h.ang}) scale(${sw * (move.mini ? 3 : 2.4)})`;
              return (
                <g key={kind} fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {k > 0.6 ? paths.map((d, n) => <path key={`g${n}`} className="rt-line" d={d} pathLength="1" stroke={c} strokeWidth={sw * 4} strokeOpacity={(k - 0.6) * 0.75} />) : null}
                  {paths.map((d, n) => <path key={`e${n}`} className="rt-line" d={d} pathLength="1" stroke={EDGE} strokeWidth={sw * 1.9} />)}
                  {tips.map((h, n) => <path key={`he${n}`} className="rt-head" d={arrow} fill={EDGE} stroke={EDGE} strokeWidth="0.45" transform={at(h)} />)}
                  {paths.map((d, n) => <path key={n} className="rt-line" d={d} pathLength="1" stroke={c} strokeWidth={sw} />)}
                  {tips.map((h, n) => <path key={`h${n}`} className="rt-head" d={arrow} fill={c} transform={at(h)} />)}
                  {borders.map((b, n) => {
                    const r = { x: b.x - b.w * 0.55, y: b.y - b.w * 0.55, width: b.w * 1.1, height: b.w * 1.1, rx: b.w * 0.2 };
                    const bw = Math.max(1.5, b.w * (0.1 + 0.04 * k));
                    return (
                      <g key={`b${n}`} className="rt-head">
                        <rect {...r} stroke={EDGE} strokeWidth={bw * 1.7} />
                        <rect {...r} stroke={color(b.bad ? 'enemy' : 'ally', 1)} strokeWidth={bw} />
                      </g>
                    );
                  })}
                  {firstPoint ? <circle cx={firstPoint[0]} cy={firstPoint[1]} r={sw * 1.5} fill={c} stroke={EDGE} strokeWidth={sw * 0.5} /> : null}
                  {skulls.map((h, n) => <Skull key={`k${n}`} x={h.x} y={h.y} size={a.w * 0.13} />)}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>,
    host,
  );
}
