import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clockText } from '../../shared/challenge.js';
import { loadClock, saveClock } from './challengeClock.js';

// Flames behind the clock. `heat` (0 to 1, a ref) sets how many there are, how
// tall they rise and how bright they burn.
const FIRE_W = 116;
const FIRE_H = 112;
function Fire({ heatRef }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return undefined;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = FIRE_W * dpr;
    canvas.height = FIRE_H * dpr;
    ctx.scale(dpr, dpr);
    let flames = [];
    let raf = 0;
    let last = performance.now();
    let owed = 0;
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const heat = heatRef.current;
      owed += dt * (heat <= 0.02 ? 0 : 10 + heat * 150);
      while (owed >= 1) {
        owed -= 1;
        const spread = 24 + heat * 22;
        const life = 0.4 + Math.random() * (0.3 + heat * 0.45);
        flames.push({
          x: FIRE_W / 2 + (Math.random() + Math.random() - 1) * spread,
          y: FIRE_H - 14 - Math.random() * 8,
          r: 5 + heat * 8 + Math.random() * 4,
          up: 26 + heat * 85 + Math.random() * 25,
          sway: Math.random() * 6.3,
          age: 0,
          life,
        });
      }
      ctx.clearRect(0, 0, FIRE_W, FIRE_H);
      ctx.globalCompositeOperation = 'lighter';
      flames = flames.filter((f) => (f.age += dt) < f.life);
      for (const f of flames) {
        const t = f.age / f.life;
        f.y -= f.up * dt;
        const x = f.x + Math.sin(f.sway + f.age * 9) * 3 * t;
        const r = Math.max(0.5, f.r * (1 - t * 0.75));
        const a = (1 - t) * (0.4 + heat * 0.3);
        const g = ctx.createRadialGradient(x, f.y, 0, x, f.y, r);
        const green = Math.round(190 - 150 * t);
        g.addColorStop(0, `rgba(255, ${green}, ${Math.round(70 * (1 - t))}, ${a})`);
        g.addColorStop(1, 'rgba(190, 25, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, f.y, r, 0, 6.3);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [heatRef]);
  return <canvas ref={ref} className="ct-fire" style={{ width: FIRE_W, height: FIRE_H }} aria-hidden="true" />;
}

function TimesUp({ rivalName, onBurn, onNormal }) {
  return createPortal(
    <div className="forfeit-backdrop">
      <div className="forfeit-box ct-box" role="alertdialog" aria-modal="true" aria-labelledby="ct-title">
        <div id="ct-title" className="forfeit-title">Time’s up</div>
        <button type="button" className="bv-menu-btn bv-menu-btn--ember ct-choice" onClick={onBurn}>
          <span className="bv-menu-btn-stack">
            <span>Receive a burn and continue Challenge</span>
            <span className="bv-menu-btn-note">One of your heroes loses 1 Health every round</span>
          </span>
        </button>
        <button type="button" className="bv-menu-btn bv-menu-btn--iron ct-choice" onClick={onNormal}>
          <span className="bv-menu-btn-stack">
            <span>Change to normal duel</span>
            <span className="bv-menu-btn-note">No timer, but winning won’t conquer {rivalName}</span>
          </span>
        </button>
      </div>
    </div>,
    document.body,
  );
}

// The clock itself, catching fire as the time runs down.
export function ClockFace({ left, total, note = null }) {
  const heatRef = useRef(0);
  const used = 1 - left / total;
  const heat = Math.pow(Math.max(0, (used - 0.1) / 0.9), 1.15); // catches once a tenth of the time is gone
  heatRef.current = heat;
  const last10 = left <= Math.min(10000, total * 0.4);
  return (
    <div className={`ct-clock${last10 ? ' ct-clock--last' : ''}`} style={{ '--heat': heat.toFixed(3) }} role="timer" aria-label={`${clockText(left / 1000)} left`}>
      <Fire heatRef={heatRef} />
      <span className="ct-num">{clockText(left / 1000)}</span>
      {note ? <span className="ct-note">{note}</span> : null}
    </div>
  );
}

// The countdown for one turn. `turn` names the pick, ban or move being made: a
// new one starts again from the full time. It runs while the game is on
// screen, menus and hero cards included, and waits while the page is hidden.
export default function ChallengeTimer({ gameId, turn, seconds, rivalName, onBurn, onNormal, onTimeUp = null }) {
  const total = seconds * 1000;
  const start = () => { const kept = loadClock(gameId, turn); return kept == null ? total : Math.min(total, kept); };
  const [left, setLeft] = useState(start);
  const onTimeUpRef = useRef(onTimeUp);
  onTimeUpRef.current = onTimeUp;

  useEffect(() => {
    let now = start();
    let last = Date.now();
    let savedSecond = null;
    let done = false;
    let timer = null;
    const show = () => {
      setLeft(now);
      const second = Math.ceil(now / 1000);
      if (second !== savedSecond) { savedSecond = second; saveClock(gameId, turn, now); }
      if (now <= 0 && !done) {
        done = true;
        clearInterval(timer);
        if (onTimeUpRef.current) onTimeUpRef.current();
      }
    };
    const tick = () => {
      const t = Date.now();
      if (!document.hidden) now = Math.max(0, now - Math.max(0, t - last));
      last = t;
      show();
    };
    // Settle the time up to the moment the page is hidden or shown.
    const onVisibility = () => {
      const t = Date.now();
      if (document.hidden) now = Math.max(0, now - Math.max(0, t - last));
      last = t;
      if (!done) show();
    };
    timer = setInterval(tick, 200);
    show();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      saveClock(gameId, turn, now);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, turn, total]);

  return (
    <>
      <ClockFace left={left} total={total} />
      {left <= 0 ? <TimesUp rivalName={rivalName} onBurn={onBurn} onNormal={onNormal} /> : null}
    </>
  );
}
