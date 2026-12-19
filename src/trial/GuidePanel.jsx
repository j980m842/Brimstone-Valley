// The Trial by Fire guide: one instruction at a time, in a speech bubble that
// points at what it's about.
//   anchor : CSS selector (or list) of the thing it's about. The bubble sits
//            beside it with a pointer, and the thing gets a soft gold ring
//            (ring: false to skip the ring). No anchor, or not on screen:
//            the bubble sits at `at` ('top', 'bottom' or 'center').
//   place  : 'auto' (below if it fits, else above), 'above' or 'below'.
//   onNext : given, swipe left anywhere (or tap Next, or press → / Enter) to go
//            on, and the rest of the screen waits. Not given, the bubble just
//            says what to do and the game stays usable underneath.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import TrialScene from './TrialScene.jsx';
import { isPhonePortraitViewport } from '../phoneLayout.js';

const GAP = 12;     // between the thing and the bubble's pointer tip
const MARGIN = 8;   // from the screen edges

function findAnchor(anchor) {
  if (!anchor || typeof document === 'undefined') return null;
  const list = Array.isArray(anchor) ? anchor : [anchor];
  for (const sel of list) {
    const els = document.querySelectorAll(sel);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

// marks: labels drawn on the real board, [{ token: 'p1:4', text, tint }]
//   (token matches a tile's data-board-token or data-guide-slot).
// scene: a little looping battle drawn inside the bubble (TrialScene).
export default function GuidePanel({ title, text, onNext = null, at = 'bottom', progress = null, anchor = null, place = 'auto', ring = true, marks = null, scene = null, onCardFocus = null }) {
  const onNextRef = useRef(onNext);
  onNextRef.current = onNext;
  const swipeable = !!onNext;
  const bubbleRef = useRef(null);
  const [pos, setPos] = useState(null); // { left, top, side, arrowX, ring }
  const [markRects, setMarkRects] = useState([]);
  const marksKey = marks ? JSON.stringify(marks) : '';
  const [vertical, setVertical] = useState(() => isPhonePortraitViewport());

  // Board labels follow their tiles too.
  useLayoutEffect(() => {
    if (!marks || !marks.length) { setMarkRects([]); return undefined; }
    let frame = 0;
    const measure = () => {
      const out = [];
      marks.forEach((m, n) => {
        const el = document.querySelector(`[data-board-token="${m.token}"]`) || document.querySelector(`[data-guide-slot="${m.token}"]`);
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        out.push({ key: `${m.token}-${n}`, left: r.left, top: r.top, width: r.width, height: r.height, text: m.text, tint: m.tint, size: m.size, seq: m.seq, group: m.group });
      });
      setMarkRects(prev => (JSON.stringify(prev) === JSON.stringify(out) ? prev : out));
      setVertical(isPhonePortraitViewport());
    };
    measure();
    const tick = () => { measure(); frame = window.setTimeout(tick, 300); };
    frame = window.setTimeout(tick, 60);
    return () => window.clearTimeout(frame);
  }, [marksKey]);

  // Follow the anchor as the layout moves (cards animating in, resizes, scrolls).
  useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      const bubble = bubbleRef.current;
      const el = findAnchor(anchor);
      if (!bubble || !el) { setPos(prev => (prev === null ? prev : null)); return; }
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth; const vh = window.innerHeight;
      const bw = bubble.offsetWidth; const bh = bubble.offsetHeight;
      const roomBelow = vh - r.bottom - GAP - MARGIN;
      const roomAbove = r.top - GAP - MARGIN;
      let side;
      if (place === 'above') side = roomAbove >= bh || roomAbove >= roomBelow ? 'above' : 'below';
      else if (place === 'below') side = roomBelow >= bh || roomBelow >= roomAbove ? 'below' : 'above';
      else side = roomBelow >= bh ? 'below' : (roomAbove >= bh ? 'above' : (roomBelow >= roomAbove ? 'below' : 'above'));
      let top = side === 'below' ? r.bottom + GAP : r.top - GAP - bh;
      top = Math.max(MARGIN, Math.min(vh - bh - MARGIN, top));
      const cx = r.left + r.width / 2;
      const left = Math.max(MARGIN, Math.min(vw - bw - MARGIN, cx - bw / 2));
      const arrowX = Math.max(18, Math.min(bw - 18, cx - left));
      const next = {
        left: Math.round(left), top: Math.round(top), side, arrowX: Math.round(arrowX),
        ring: { left: r.left - 4, top: r.top - 4, width: r.width + 8, height: r.height + 8 },
      };
      setPos(prev => (prev && prev.left === next.left && prev.top === next.top && prev.side === next.side && prev.arrowX === next.arrowX
        && Math.round(prev.ring.left) === Math.round(next.ring.left) && Math.round(prev.ring.top) === Math.round(next.ring.top)
        && Math.round(prev.ring.width) === Math.round(next.ring.width) && Math.round(prev.ring.height) === Math.round(next.ring.height) ? prev : next));
    };
    measure();
    const tick = () => { measure(); frame = window.setTimeout(tick, 250); };
    frame = window.setTimeout(tick, 60);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [anchor, place, title, text, scene ? JSON.stringify(scene) : '']);

  useEffect(() => {
    if (!swipeable) return undefined;
    let start = null;
    const down = (x, y) => { start = { x, y }; };
    const up = (x, y) => {
      if (!start) return;
      const dx = x - start.x; const dy = y - start.y;
      start = null;
      if (dx < -45 && Math.abs(dx) > Math.abs(dy) * 1.3 && onNextRef.current) onNextRef.current();
    };
    const ts = (e) => { const t = e.changedTouches[0]; down(t.clientX, t.clientY); };
    const te = (e) => { const t = e.changedTouches[0]; up(t.clientX, t.clientY); };
    const md = (e) => down(e.clientX, e.clientY);
    const mu = (e) => up(e.clientX, e.clientY);
    const kd = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (onNextRef.current) onNextRef.current();
      }
    };
    window.addEventListener('touchstart', ts, { passive: true });
    window.addEventListener('touchend', te, { passive: true });
    window.addEventListener('mousedown', md);
    window.addEventListener('mouseup', mu);
    window.addEventListener('keydown', kd);
    return () => {
      window.removeEventListener('touchstart', ts);
      window.removeEventListener('touchend', te);
      window.removeEventListener('mousedown', md);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('keydown', kd);
    };
  }, [swipeable]);

  const anchored = !!pos;
  const style = anchored ? { left: pos.left, top: pos.top } : undefined;
  const cls = anchored ? `tg-panel tg-bubble tg-bubble-${pos.side}` : `tg-panel tg-at-${at}`;

  // Marks with `seq` are a path: an arrow travels through the tiles in that
  // order (one path per `group`, one after another), numbering each tile as
  // it passes, then the whole thing fades away. "Show again" replays it.
  const [snakeRun, setSnakeRun] = useState(0);
  const snakeMarks = markRects.filter(m => m.seq != null);
  const plainMarks = markRects.filter(m => m.seq == null);
  let snake = null;
  if (snakeMarks.length) {
    const STEP = 420; const GAP_MS = 350;
    const groups = [...new Set(snakeMarks.map(m => m.group || 0))];
    let at = 250;
    const paths = []; const nums = [];
    groups.forEach((g) => {
      const list = snakeMarks.filter(m => (m.group || 0) === g).sort((a, b) => a.seq - b.seq);
      const pts = list.map(m => [Math.round(m.left + m.width / 2), Math.round(m.top + m.height / 2)]);
      let len = 0;
      for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ');
      const dur = Math.max(1, list.length - 1) * STEP;
      paths.push({ g, d, len: Math.max(1, Math.round(len)), dur, delay: at });
      list.forEach((m, k) => nums.push({ ...m, delay: at + k * STEP }));
      at += dur + GAP_MS;
    });
    const fadeAt = at + 900;
    snake = (
      <div key={`snake-${snakeRun}`} className="tg-snake" style={{ animationDelay: `${fadeAt}ms` }}>
        {nums.map(m => (
          <div key={m.key} className={`tg-mark tg-snake-num${m.tint ? ` tg-mark-${m.tint}` : ''}`} style={{ left: m.left, top: m.top, width: m.width, height: m.height, animationDelay: `${m.delay}ms` }}>
            {m.text ? <span className="tg-mark-text">{m.text}</span> : null}
          </div>
        ))}
        <svg className="tg-snake-svg" width="100%" height="100%">
          {paths.map(p => (
            <path key={p.g} d={p.d} className="tg-snake-line" style={{ strokeDasharray: p.len, strokeDashoffset: p.len, animationDuration: `${p.dur}ms`, animationDelay: `${p.delay}ms` }} />
          ))}
        </svg>
        {paths.map(p => (
          <span key={`h-${p.g}`} className="tg-snake-head" style={{ offsetPath: `path('${p.d}')`, animationDuration: `${p.dur}ms`, animationDelay: `${p.delay}ms` }} />
        ))}
      </div>
    );
  }

  const panel = (
    <>
      {swipeable ? <div className="tg-blocker" /> : null}
      {anchored && ring ? <div className="tg-ring" style={pos.ring} /> : null}
      {snake}
      {plainMarks.map(m => (
        <div key={m.key} className={`tg-mark${m.tint ? ` tg-mark-${m.tint}` : ''}`} style={{ left: m.left, top: m.top, width: m.width, height: m.height }}>
          {m.text ? <span className={`tg-mark-text${m.size ? ` tg-mark-${m.size}` : ''}`}>{m.text}</span> : null}
        </div>
      ))}
      <div ref={bubbleRef} className={`${cls}${swipeable ? '' : ' tg-waiting'}`} style={style} role="status" aria-live="polite">
        {anchored ? <span className="tg-arrow" style={{ left: pos.arrowX }} /> : null}
        {title ? <div className="tg-title">{title}</div> : null}
        <div className="tg-text">{text}</div>
        {scene ? <TrialScene scene={scene} vertical={vertical} onCardFocus={onCardFocus} /> : null}
        {swipeable ? (
          <div className="tg-foot">
            {progress && progress.total > 1 ? (
              <span className="tg-dots" aria-label={`${progress.index + 1} of ${progress.total}`}>
                {Array.from({ length: progress.total }).map((_, i) => (
                  <span key={i} className={`tg-dot${i === progress.index ? ' tg-dot-on' : ''}`} />
                ))}
              </span>
            ) : <span />}
            {snakeMarks.length ? (
              <button type="button" className="tg-replay" onClick={(e) => { e.stopPropagation(); setSnakeRun(r => r + 1); }}>↻ Show again</button>
            ) : <span className="tg-swipe-hint">swipe left</span>}
            <button type="button" className="tg-next" onClick={(e) => { e.stopPropagation(); if (onNextRef.current) onNextRef.current(); }}>
              Next ›
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
  return typeof document !== 'undefined' ? createPortal(panel, document.body) : panel;
}
