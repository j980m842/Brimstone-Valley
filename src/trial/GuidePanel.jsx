// The Trial by Fire guide: one instruction at a time on a panel. With onNext,
// swipe left anywhere (or tap Next, or press → / Enter) to go on, and the rest
// of the screen waits; without it, the panel just shows what to do and the
// game stays usable underneath.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function GuidePanel({ title, text, onNext = null, at = 'bottom', progress = null }) {
  const onNextRef = useRef(onNext);
  onNextRef.current = onNext;
  const swipeable = !!onNext;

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

  const panel = (
    <>
      {swipeable ? <div className="tg-blocker" /> : null}
      <div className={`tg-panel tg-at-${at}${swipeable ? '' : ' tg-waiting'}`} role="status" aria-live="polite">
        {title ? <div className="tg-title">{title}</div> : null}
        <div className="tg-text">{text}</div>
        {swipeable ? (
          <div className="tg-foot">
            {progress && progress.total > 1 ? (
              <span className="tg-dots" aria-label={`${progress.index + 1} of ${progress.total}`}>
                {Array.from({ length: progress.total }).map((_, i) => (
                  <span key={i} className={`tg-dot${i === progress.index ? ' tg-dot-on' : ''}`} />
                ))}
              </span>
            ) : <span />}
            <span className="tg-swipe-hint">swipe left</span>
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
