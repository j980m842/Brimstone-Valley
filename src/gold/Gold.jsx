// The player's gold, and the button that spends it (shared/gold.js).
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { myProgress, buyForGold, ACHIEVEMENTS_EVENT } from '../achievements/achievementsClient.js';
import { goldOf } from '../../shared/gold.js';
import { getIdentity } from '../online/asyncApi.js';

const fmt = (n) => Number(n || 0).toLocaleString();

export const Coin = () => (
  <svg className="gold-coin" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="7" fill="#8a5a12" />
    <circle cx="8" cy="7.6" r="6.2" fill="#f2b93b" />
    <circle cx="8" cy="7.6" r="4.3" fill="#ffd977" />
    <path d="M8 4.8 9 7l2.2.6L9 8.3 8 10.5 7 8.3l-2.2-.7L7 7Z" fill="#a86d14" />
  </svg>
);

export const Gold = ({ amount, className = '' }) => <span className={`gold ${className}`}><Coin />{fmt(amount)}</span>;

export function useGold() {
  const [gold, setGold] = useState(() => goldOf(myProgress()));
  useEffect(() => {
    const on = () => setGold(goldOf(myProgress()));
    on();
    window.addEventListener(ACHIEVEMENTS_EVENT, on);
    return () => window.removeEventListener(ACHIEVEMENTS_EVENT, on);
  }, []);
  return gold;
}

export const MyGold = () => <div className="gold-mine" aria-label="Your gold"><Gold amount={useGold()} /></div>;

// The player's name and their gold together, as on the account button.
export function AccountGold({ guest = 'Guest' }) {
  const gold = useGold();
  const who = getIdentity();
  return <><span className="acct-name">{who && who.username ? `👤 ${who.username}` : guest}</span><Gold amount={gold} /></>;
}
export const AccountBadge = () => <div className="acct-pill acct-pill--page" aria-label="Your account"><AccountGold /></div>;

// Buys `what` ({ hero } or { augment }), asking first. Out of reach, it shows
// how far the player's gold goes (`priceOnly`: just the price, dimmed).
export function BuyButton({ what, name, price, onBought = null, className = '', priceOnly = false }) {
  const gold = useGold();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      await buyForGold(what);
      setAsking(false);
      if (onBought) onBought();
    } catch (e) { setError((e && e.message) || 'Something went wrong. Try again.'); }
    setBusy(false);
  };
  // Clicks stay here: the card behind closes on a tap.
  const stop = (e) => e.stopPropagation();
  if (gold < price) {
    return <div className={`gold-short ${className}`} aria-label={`Costs ${fmt(price)} gold. You have ${fmt(gold)}.`}><Coin />{priceOnly ? null : `${fmt(gold)} / `}{fmt(price)}</div>;
  }
  return (
    <span className="gold-buy-wrap" onPointerDown={stop} onClick={stop}>
      <button type="button" className={`bv-menu-btn gold-buy ${className}`} onClick={() => setAsking(true)}>Buy <Gold amount={price} /></button>
      {asking ? createPortal(
        <div className="ach-overlay gold-confirm" role="dialog" aria-label={`Buy ${name}?`} onPointerDown={stop} onClick={(e) => { stop(e); if (!busy) setAsking(false); }}>
          <div className="ach-card" onClick={stop}>
            <h2 className="run-panel-title">Buy {name}?</h2>
            <p className="run-text"><Gold amount={price} /> of your <Gold amount={gold} /></p>
            {error ? <p className="run-text gold-error">{error}</p> : null}
            <div className="ach-card-actions">
              <button type="button" className="bv-menu-btn bv-menu-btn--iron ach-card-btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
              <button type="button" className="bv-menu-btn ach-card-btn" disabled={busy} onClick={pay}>{busy ? 'Buying…' : 'Buy'}</button>
            </div>
          </div>
        </div>,
        document.body
      ) : null}
    </span>
  );
}
