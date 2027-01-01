// The Tower's stronger augments, bought once with gold. From then on they can
// come up in every run.
import React, { useEffect, useState } from 'react';
import { RunScreen, RunPanel } from '../components/RunParts.jsx';
import { Gold, MyGold, BuyButton } from '../gold/Gold.jsx';
import { ACHIEVEMENTS_EVENT } from '../achievements/achievementsClient.js';
import { augmentsForSale, ownsAugment } from './augmentShop.js';
import { AUGMENT_TIERS } from './augments.js';

export default function TowerShop({ onBack }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const on = () => redraw((n) => n + 1);
    window.addEventListener(ACHIEVEMENTS_EVENT, on);
    return () => window.removeEventListener(ACHIEVEMENTS_EVENT, on);
  }, []);
  return (
    <RunScreen mode="tower" title="Augments" lead="Buy an augment once and it can come up in every run." onExit={onBack} exitLabel="Back to the Tower">
      <MyGold />
      {augmentsForSale().map(({ tier, price, list }) => (
        <RunPanel key={tier} className="run-panel--wide" title={<>{tier} <Gold amount={price} /></>}>
          <div className="run-note">From level {AUGMENT_TIERS[tier].offerLevel} · {list.filter(ownsAugment).length} of {list.length} yours</div>
          <div className="gold-shelf">
            {list.map((a) => {
              const mine = ownsAugment(a);
              return (
                <div key={a.id} className={`run-aug gold-item run-tier--${tier}${mine ? ' gold-item--mine' : ''}`}>
                  <span><b>{a.name}</b> {a.description.replace('{value}', a.valueRange ? a.valueRange[0] : '')}</span>
                  {mine ? <span className="gold-yours">Yours</span> : <BuyButton what={{ augment: a.id }} name={a.name} price={price} />}
                </div>
              );
            })}
          </div>
        </RunPanel>
      ))}
    </RunScreen>
  );
}
