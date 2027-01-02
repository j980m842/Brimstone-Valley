import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { traceStrengths, iconSpots, showsIcon } from './roundTraces.js';

// Early moves are dim, late ones bright. The colour itself dims (rather than
// only fading), so lines stay crisp where they cross.
const DIM = { enemy: [122, 34, 28], ally: [24, 104, 58] };
const BRIGHT = { enemy: [255, 62, 44], ally: [66, 255, 134] };
const color = (kind, k) => `rgb(${DIM[kind].map((v, i) => Math.round(v + (BRIGHT[kind][i] - v) * k)).join(' ')})`;
const EDGE = 'rgba(12, 6, 4, 0.72)';

// Drawn around 0,0, about 2 wide.
const ICON_RED = 'rgb(255 62 44)'; // every icon, early or late, so a glance counts them
const Skull = ({ x, y, size }) => (
  <g className="rt-skull" transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M 0 -1 C 0.62 -1 0.95 -0.58 0.95 -0.08 C 0.95 0.25 0.8 0.45 0.55 0.55 L 0.55 0.95 L -0.55 0.95 L -0.55 0.55 C -0.8 0.45 -0.95 0.25 -0.95 -0.08 C -0.95 -0.58 -0.62 -1 0 -1 Z" fill={ICON_RED} stroke="#160c08" strokeWidth="0.22" strokeLinejoin="round" />
    <path d="M -0.42 -0.28 a 0.24 0.26 0 1 0 0.01 0 Z M 0.42 -0.28 a 0.24 0.26 0 1 0 0.01 0 Z M 0 0.2 L 0.13 0.46 L -0.13 0.46 Z" fill="#160c08" />
    <path d="M -0.2 0.68 V 0.95 M 0.2 0.68 V 0.95" stroke="#160c08" strokeWidth="0.12" />
  </g>
);

// What hit each hero: an arrow for a projectile, a lance for a whole column, a
// scythe for a whole row, an explosion for the whole board or a splash, a
// dagger for a hero picked out. Drawn around 0,0, about 2 across: [path, line width or 0].
const OUTLINE = 'rgb(12 6 4)';
const SHAPES = {
  arrow: [
    ['M -0.8 0 L 0.6 0', 0.22],
    ['M 1.15 0 L 0.3 -0.52 L 0.5 0 L 0.3 0.52 Z', 0],
    ['M -0.3 0 L -0.6 -0.46 L -1.15 -0.46 L -0.85 0 L -1.15 0.46 L -0.6 0.46 Z', 0],
  ],
  lance: [
    ['M -0.45 -0.24 L 1.3 0 L -0.45 0.24 Z', 0],
    ['M -0.2 0 L -0.65 -0.5 L -0.5 0 L -0.65 0.5 Z', 0],
    ['M -1.25 0 L -0.5 0', 0.22],
  ],
  scythe: [
    ['M -0.75 1.1 L 0.5 -0.95', 0.2],
    ['M 0.28 -1.1 C -0.45 -1.15 -1.15 -0.6 -1.1 0.3 C -0.85 -0.25 -0.35 -0.55 0.3 -0.58 Z', 0],
    ['M -0.3 0.02 L 0.1 0.24', 0.2],
  ],
  dagger: [
    ['M -0.4 -0.24 L 0.7 -0.2 L 1.3 0 L 0.7 0.2 L -0.4 0.24 Z', 0],
    ['M -0.5 -0.48 L -0.5 0.48', 0.2],
    ['M -1.1 0 L -0.6 0', 0.24],
  ],
  blast: [
    ['M 1.23 0.25 L 0.48 0.32 L 0.52 0.79 L 0.11 0.57 L -0.25 1.23 L -0.32 0.48 L -0.79 0.52 L -0.57 0.11 L -1.23 -0.25 L -0.48 -0.32 L -0.52 -0.79 L -0.11 -0.57 L 0.25 -1.23 L 0.32 -0.48 L 0.79 -0.52 L 0.57 -0.11 Z', 0],
  ],
};
// The lance tilts off its line; the scythe and dagger always sit the same way.
const turnOf = (mark, ang) => ({ scythe: 0, blast: 0, dagger: 135, lance: ang + 30 }[mark] ?? ang);
const Mark = ({ mark, x, y, ang, size }) => (
  <g className="rt-head" strokeLinecap="round" strokeLinejoin="round" transform={`translate(${x} ${y}) rotate(${turnOf(mark, ang)}) scale(${size})`}>
    {[OUTLINE, ICON_RED].map((c, pass) => SHAPES[mark].map(([d, line], n) => (line
      ? <path key={`${pass}${n}`} d={d} fill="none" stroke={c} strokeWidth={line + (pass ? 0 : 0.36)} />
      : <path key={`${pass}${n}`} d={d} fill={c} stroke={c} strokeWidth={pass ? 0.04 : 0.4} />)))}
  </g>
);

// A hero's nine spots, left to right and top to bottom, clear of its numbers,
// its effects and its name. The tenth goes on top of the first.
const spotIn = (b, n) => {
  return { x: b.x + b.w * ((n % 3) * 0.2 - 0.225), y: b.y + b.w * ((Math.floor(n / 3) % 3) * 0.22 - 0.18), w: b.w, spot: true };
};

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

// The number on a hero that a spell raised.
const statBox = (token, stat, origin) => {
  const el = document.querySelector(`[data-board-token="${token}"] [data-stat="${stat}"]`);
  const r = el && el.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2 - origin.left, y: r.top + r.height / 2 - origin.top, w: Math.max(r.width, r.height), icon: true } : null;
};

// A line leaves its hero near the edge of the card, clear of the icons on it.
const LEAVE = 0.4;

// Where a line stops: just inside a hero's tile, or at the border of an effect.
const stopAt = (b, from, inside) => {
  const dx = from.x - b.x, dy = from.y - b.y;
  const l = Math.hypot(dx, dy) || 1;
  const d = b.icon ? (b.w * 0.55) / Math.max(Math.abs(dx / l), Math.abs(dy / l)) : b.spot ? b.w * 0.09 : inside;
  return { x: b.x + (dx / l) * d, y: b.y + (dy / l) * d };
};

// A gentle curve, so there-and-back lines, and repeats of the same path, sit
// side by side. It starts and stops inside the two tiles.
function shape(a, b, repeat) {
  const w = b.icon ? a.w : Math.min(a.w, b.w);
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const bend = Math.min(w * 0.3, len * 0.09) + w * 0.13 * (repeat % 4);
  const cx = (a.x + b.x) / 2 + (dy / len) * bend * 2;
  const cy = (a.y + b.y) / 2 - (dx / len) * bend * 2;
  const toward = (p, d) => { const l = Math.hypot(cx - p.x, cy - p.y) || 1; return { x: p.x + ((cx - p.x) / l) * d, y: p.y + ((cy - p.y) / l) * d }; };
  const s = toward(a, len < a.w * 0.6 ? w * 0.16 : a.w * LEAVE), e = stopAt(b, { x: cx, y: cy }, w * 0.24);
  const ang = (Math.atan2(e.y - cy, e.x - cx) * 180) / Math.PI;
  return { d: `M ${s.x} ${s.y} Q ${cx} ${cy} ${e.x} ${e.y}`, head: { x: e.x, y: e.y, ang, icon: b.icon }, w };
}

// How far `p` is from the line through `a` heading (ux, uy): along it, and to its side.
const along = (a, p, ux, uy) => (p.x - a.x) * ux + (p.y - a.y) * uy;
const aside = (a, p, ux, uy) => (p.y - a.y) * ux - (p.x - a.x) * uy;

// A projectile or a column attack: dead straight, from the caster's side of the
// board to `end` (an icon's spot), so it leaves the caster a little off-centre.
// `tile`: the hero or tile it was sent at, which sets its heading.
function straight(a, tile, end, short) {
  const len = Math.hypot(tile.x - a.x, tile.y - a.y) || 1;
  const ux = (tile.x - a.x) / len, uy = (tile.y - a.y) / len;
  const off = aside(a, end, ux, uy), go = along(a, end, ux, uy);
  const at = (l) => ({ x: a.x + ux * l - uy * off, y: a.y + uy * l + ux * off });
  const s = at(a.w * LEAVE), e = at(go - short);
  return { d: `M ${s.x} ${s.y} L ${e.x} ${e.y}`, head: { ...at(go), ang: (Math.atan2(uy, ux) * 180) / Math.PI } };
}

// A row attack: one line to the near end of the row, then straight across it to
// `end`. `row`: the row's three tiles. A caster standing in the row starts from
// its end.
const nearFirst = (a, row) => (Math.hypot(row[2].x - a.x, row[2].y - a.y) < Math.hypot(row[0].x - a.x, row[0].y - a.y) - 1 ? [...row].reverse() : row);
function sweep(a, tiles, end, short) {
  const len = Math.hypot(tiles[2].x - tiles[0].x, tiles[2].y - tiles[0].y) || 1;
  const ux = (tiles[2].x - tiles[0].x) / len, uy = (tiles[2].y - tiles[0].y) / len;
  const w = a.w, off = aside(tiles[0], end, ux, uy);
  const at = (l) => ({ x: tiles[0].x + ux * l - uy * off, y: tiles[0].y + uy * l + ux * off });
  const go = along(tiles[0], end, ux, uy);
  const start = at(-w * 0.38), e = at(Math.max(go - short, -w * 0.3));
  const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
  const inRow = tiles.some((t) => Math.hypot(t.x - a.x, t.y - a.y) < w * 0.3);
  let d = `M ${start.x} ${start.y}`;
  if (!inRow) {
    const l = Math.hypot(start.x - a.x, start.y - a.y) || 1;
    const vx = (start.x - a.x) / l, vy = (start.y - a.y) / l, turn = w * 0.08; // a tight, rounded corner
    d = `M ${a.x + vx * w * LEAVE} ${a.y + vy * w * LEAVE} L ${start.x - vx * turn} ${start.y - vy * turn} Q ${start.x} ${start.y} ${start.x + ux * turn} ${start.y + uy * turn}`;
  }
  return { d: `${d} L ${e.x} ${e.y}`, head: { ...e, ang } };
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
  const out = Math.min(w * LEAVE, len * along * 0.6);
  const start = along ? { x: a.x + (dx / len) * out, y: a.y + (dy / len) * out } : null;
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
  const raised = {};
  const statsOf = (l) => (l.killed ? [] : (l.stats || []).map((s) => {
    const at = (moved && moved[l.to]) || l.to, key = `${at} ${s}`;
    if (!(key in raised)) raised[key] = statBox(at, s, origin);
    return raised[key];
  }).filter(Boolean));
  const spots = iconSpots(traces);
  const inGrid = (move, l, what) => {
    const n = (spots[`${move.id} ${l.to}`] || {})[what], b = n != null && box(l.to);
    return b ? spotIn(b, n) : null;
  };
  const tops = []; // what each move did, over every line
  const endOf = (move, l) => inGrid(move, l, 'icon') || iconsOf(l)[0] || statsOf(l)[0] || box(l.to);
  const spot = (l) => (l.miss ? tileBox(l.to, origin) : box(l.to));
  const used = {};
  const strengths = traceStrengths(traces);
  return createPortal(
    <svg className={`round-traces${leaving ? ' round-traces--leaving' : ''}`} aria-hidden="true">
      {traces.map((move, i) => {
        const k = strengths[i];
        const thin = move.mini ? 0.45 : 1; // effects going off: a smaller version
        return (
          <g key={move.id}>
            {['enemy', 'ally'].map((kind) => {
              const lines = move.lines.filter((l) => l.kind === kind);
              const a = lines.length ? box(lines[0].from) : null;
              if (!a) return null;
              const sw = a.w * (0.03 + 0.025 * k) * thin;
              const all = lines.filter((l) => l.to !== l.from && spot(l));
              const isStraight = (l) => (l.mark === 'arrow' || l.mark === 'lance') && !l.forced;
              const isRow = (l) => l.mark === 'scythe' && !l.forced && !!l.at;
              const away = all.filter((l) => !isStraight(l) && !isRow(l));
              const paths = [], heads = [], marks = [];
              const foe = kind === 'enemy'; // allies get the borders instead
              const borders = lines.flatMap((l) => [...iconsOf(l), ...statsOf(l)]);
              const again = (path) => { used[path] = (used[path] || 0) + 1; return used[path] - 1; };
              // Lines headed the same way with no icon to end at run side by side.
              const beside = (b, n, sideways) => ({ x: b.x + (sideways ? 0 : a.w * (0.05 + 0.13 * (n % 3))), y: b.y + (sideways ? a.w * (0.05 + 0.13 * (n % 3)) : 0) });
              const size = a.w * 0.092;
              const turn = {}; // which way each icon's line was going
              // A projectile each; a column's heroes share one line, to the last.
              const shots = all.filter(isStraight);
              const dist = (l) => Math.hypot(spot(l).x - a.x, spot(l).y - a.y);
              const column = shots.filter((l) => l.mark === 'lance').sort((p, q) => dist(p) - dist(q));
              [...shots.filter((l) => l.mark === 'arrow').map((l) => [l]), ...(column.length ? [column] : [])].forEach((group) => {
                const far = group[group.length - 1], tile = spot(far);
                const sideways = Math.abs(tile.x - a.x) > Math.abs(tile.y - a.y);
                let end = inGrid(move, far, 'icon');
                if (!end) {
                  end = beside(tile, again(`${far.from}|${far.to}`), sideways);
                  if (far.miss) { // on to the far edge
                    const go = tile.w * 0.38;
                    if (sideways) end.x += Math.sign(tile.x - a.x) * go; else end.y += Math.sign(tile.y - a.y) * go;
                  }
                }
                const { d, head } = straight(a, tile, end, far.mark === 'arrow' ? size * 0.9 : 0);
                paths.push(d);
                if (far.miss && foe) marks.push({ ...head, mark: far.mark });
                else if (!foe && ![...iconsOf(far), ...statsOf(far)].length) heads.push(head);
                group.forEach((l) => { turn[l.to] = head.ang; });
              });
              // A line across each row it swept, to the last hero hit.
              const rows = {};
              lines.filter(isRow).forEach((l) => { // the caster too, if its own row was swept
                const [board, n] = l.at.split(':');
                (rows[`${board}:${n % 3}`] = rows[`${board}:${n % 3}`] || []).push({ l, n: Math.floor(n / 3) });
              });
              Object.entries(rows).forEach(([key, hits]) => {
                const [board, depth] = key.split(':');
                const row = [0, 3, 6].map((n) => tileBox(`${board}:${n + Number(depth)}`, origin));
                if (row.some((b) => !b)) return;
                const tiles = nearFirst(a, row);
                const hit = hits.filter((h) => !h.l.dodged);
                const last = (hit.length ? hit : hits).reduce((p, q) => (tiles.indexOf(row[q.n]) > tiles.indexOf(row[p.n]) ? q : p));
                const tile = row[last.n], at = inGrid(move, last.l, 'icon');
                // Its icon may have gone with a hero knocked out of the row.
                const end = at && Math.hypot(at.x - tile.x, at.y - tile.y) < tile.w * 0.5 ? at
                  : beside(tile, again(`${lines[0].from}=${key}`), Math.abs(tiles[2].x - tiles[0].x) > Math.abs(tiles[2].y - tiles[0].y));
                const { d, head } = sweep(a, tiles, end, 0);
                paths.push(d);
                if (!(foe && hit.length)) heads.push(head);
              });
              // Something it did to itself: a line to the effect it placed. What
              // it raised only gets its border.
              const self = lines.find((l) => l.to === l.from);
              if (self) {
                const [icon] = iconsOf(self);
                if (icon && !move.mini) paths.push(shape(a, icon, 0).d);
              }
              const firstAway = paths.length;
              const ends = away.map((l) => endOf(move, l));
              if (away.length > 1) {
                const { trunk, ends: tipsOf } = branches(a, ends);
                if (trunk) paths.push(trunk);
                tipsOf.forEach((e, n) => { paths.push(e.d); if (!ends[n].spot) heads.push(e.head); turn[away[n].to] = e.head.ang; });
              } else if (away.length) {
                const { d, head } = shape(a, ends[0], again(`${away[0].from}>${away[0].to}`));
                paths.push(d);
                if (!ends[0].spot) heads.push(head);
                turn[away[0].to] = head.ang;
              }
              const skulls = [];
              lines.forEach((l) => {
                const at = showsIcon(move, l) && inGrid(move, l, 'icon');
                if (at) marks.push({ x: at.x, y: at.y, ang: turn[l.to] || 0, mark: l.mark });
                const fell = l.killed && inGrid(move, l, 'skull');
                if (fell) skulls.push(fell);
              });
              const c = color(kind, k);
              // A border needs no arrowhead.
              const tips = heads.filter((h) => !h.icon);
              // A dot where a green path leaves the caster; red ones have none.
              const firstPoint = away.length && kind === 'ally' ? paths[firstAway].split(' ').slice(1, 3) : null;
              const arrow = 'M -1 -0.75 L 0.35 0 L -1 0.75 Z';
              const at = (h) => `translate(${h.x} ${h.y}) rotate(${h.ang}) scale(${sw * (move.mini ? 3 : 2.4)})`;
              tops.push((
                  <g key={`${move.id}${kind}`} className="rt-move" fill="none">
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
                  {marks.map((m, n) => <Mark key={`m${n}`} {...m} size={size} />)}
                  {skulls.map((h, n) => <Skull key={`k${n}`} x={h.x} y={h.y} size={a.w * 0.088} />)}
                  </g>
              ));
              return (
                <g key={kind} fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <g className="rt-move" style={{ opacity: 0.55 + 0.45 * k }}>
                  {k > 0.6 ? paths.map((d, n) => <path key={`g${n}`} className="rt-line" d={d} pathLength="1" stroke={c} strokeWidth={sw * 4} strokeOpacity={(k - 0.6) * 0.75} />) : null}
                  {paths.map((d, n) => <path key={`e${n}`} className="rt-line" d={d} pathLength="1" stroke={EDGE} strokeWidth={sw * 1.9} />)}
                  {tips.map((h, n) => <path key={`he${n}`} className="rt-head" d={arrow} fill={EDGE} stroke={EDGE} strokeWidth="0.45" transform={at(h)} />)}
                  {paths.map((d, n) => <path key={n} className="rt-line" d={d} pathLength="1" stroke={c} strokeWidth={sw} />)}
                  {tips.map((h, n) => <path key={`h${n}`} className="rt-head" d={arrow} fill={c} transform={at(h)} />)}
                  {firstPoint ? <circle cx={firstPoint[0]} cy={firstPoint[1]} r={sw * 1.5} fill={c} stroke={EDGE} strokeWidth={sw * 0.5} /> : null}
                  </g>
                </g>
              );
            })}
          </g>
        );
      })}
      {tops}
    </svg>,
    host,
  );
}
