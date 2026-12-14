import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// A match row you can swipe left to show a Forfeit button. Tapping Forfeit
// always asks first, in our own popup (a browser confirm box can offer to stop
// asking, and this check must never be skipped).

const ACTION_W = 104;
const DRAG_START = 8;

export function SwipeRow({ children, onForfeit, label = 'Forfeit' }) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);
  const dragEndedAt = useRef(0);
  const open = offset <= -ACTION_W / 2;

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, base: offset, active: false, id: e.pointerId };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(dy) > DRAG_START && Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; }
      if (Math.abs(dx) < DRAG_START) return;
      d.active = true;
      setDragging(true);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
    }
    setOffset(Math.max(-ACTION_W - 24, Math.min(0, d.base + dx)));
  };
  const onPointerEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.active) return;
    dragEndedAt.current = Date.now();
    setDragging(false);
    setOffset((x) => (x <= -ACTION_W / 2 ? -ACTION_W : 0));
  };
  // A swipe isn't a tap; a tap on an open row just closes it.
  const onClickCapture = (e) => {
    // (A touch swipe may send no click at all, so only one right after counts.)
    if (Date.now() - dragEndedAt.current < 400) {
      dragEndedAt.current = 0;
      e.preventDefault();
      e.stopPropagation();
    } else if (open) {
      e.preventDefault();
      e.stopPropagation();
      setOffset(0);
    }
  };

  return (
    <div className={`swipe-row${open ? ' swipe-row--open' : ''}`}>
      <button
        type="button"
        className="swipe-row-action"
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        onClick={() => { setOffset(0); onForfeit(); }}
      >
        {label}
      </button>
      <div
        className={`swipe-row-front${dragging ? ' swipe-row-front--drag' : ''}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
    </div>
  );
}

export function ForfeitConfirm({ title = 'Forfeit this match?', text, confirmLabel = 'Forfeit', onConfirm, onCancel }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const confirm = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="forfeit-backdrop" onClick={onCancel}>
      <div className="forfeit-box" role="alertdialog" aria-modal="true" aria-labelledby="forfeit-title" onClick={(e) => e.stopPropagation()}>
        <div id="forfeit-title" className="forfeit-title">{title}</div>
        {text ? <div className="forfeit-text">{text}</div> : null}
        <div className="forfeit-buttons">
          <button type="button" className="bv-menu-btn bv-menu-btn-small" onClick={onCancel} disabled={busy}>Keep playing</button>
          <button type="button" className="bv-menu-btn bv-menu-btn-small bv-menu-btn--crimson" onClick={confirm} disabled={busy}>
            {busy ? 'Forfeiting…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
