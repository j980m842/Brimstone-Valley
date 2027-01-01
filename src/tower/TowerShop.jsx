// The Tower's stronger augments, bought once with gold. From then on they can
// come up in every run. Found by stat, by rarity, or both.
import React, { useEffect, useState } from 'react';
import { RunScreen } from '../components/RunParts.jsx';
import { MyGold, BuyButton } from '../gold/Gold.jsx';
import { ACHIEVEMENTS_EVENT } from '../achievements/achievementsClient.js';
import { augmentsForSale, ownsAugment, SHOP_TIERS } from './augmentShop.js';
import { SHOP_STATS } from './augmentLooks.js';
import { AUGMENT_TIERS } from './augments.js';
import { getAssetPath } from '../utils/assetPath.js';

const Art = ({ name }) => <img className="aug-art" src={getAssetPath(`/images/effects/${name}.webp`)} alt="" draggable={false} />;

function ShopCard({ aug, price, art }) {
  const mine = ownsAugment(aug);
  return (
    <div className={`aug-card run-tier--${aug.tier}${mine ? ' aug-card--mine' : ''}`}>
      <Art name={art} />
      <div className="aug-name">{aug.name}</div>
      <div className="aug-text">{aug.description.replace('{value}', aug.valueRange ? aug.valueRange[0] : '')}</div>
      <div className="aug-foot">
        {mine ? <span className="aug-yours">Yours</span> : <BuyButton what={{ augment: aug.id }} name={aug.name} price={price} priceOnly />}
      </div>
    </div>
  );
}

export default function TowerShop({ onBack }) {
  const [, redraw] = useState(0);
  const [stat, setStat] = useState('health');
  const [tier, setTier] = useState(null);
  useEffect(() => {
    const on = () => redraw((n) => n + 1);
    window.addEventListener(ACHIEVEMENTS_EVENT, on);
    return () => window.removeEventListener(ACHIEVEMENTS_EVENT, on);
  }, []);

  const all = augmentsForSale();
  const shown = all.filter((a) => (!stat || a.stats.includes(stat)) && (!tier || a.aug.tier === tier));

  return (
    <RunScreen mode="tower" title="Augments" lead="Buy it once and it can come up in every run." onExit={onBack} exitLabel="Back to the Tower">
      <MyGold />
      <div className="aug-pick">
        <div className="aug-stats" role="group" aria-label="Stat">
          {[...SHOP_STATS, { id: null, name: 'All', art: 'Field Upgrade' }].map((s) => (
            <button type="button" key={s.name} className={`aug-stat${stat === s.id ? ' aug-stat--on' : ''}`} aria-pressed={stat === s.id} onClick={() => setStat(s.id)}>
              <Art name={s.art} />
              <span>{s.name}</span>
            </button>
          ))}
        </div>
        <div className="aug-tiers" role="group" aria-label="Rarity">
          {[null, ...SHOP_TIERS].map((t) => (
            <button type="button" key={t || 'all'} className={`aug-tier run-tier--${t || 'common'}${tier === t ? ' aug-tier--on' : ''}`} aria-pressed={tier === t} onClick={() => setTier(t)}>{t || 'All'}</button>
          ))}
        </div>
      </div>
      {SHOP_TIERS.map((t) => {
        const list = shown.filter((a) => a.aug.tier === t);
        if (!list.length) return null;
        return (
          <section key={t} className={`aug-shelf run-tier--${t}`}>
            <h2 className="aug-shelf-title">{t}<span>From level {AUGMENT_TIERS[t].offerLevel} · {list.filter((a) => ownsAugment(a.aug)).length} of {list.length} yours</span></h2>
            <div className="aug-grid">{list.map((a) => <ShopCard key={a.aug.id} {...a} />)}</div>
          </section>
        );
      })}
      {shown.length ? null : <div className="run-lead">None of these. Try another stat or rarity.</div>}
    </RunScreen>
  );
}
