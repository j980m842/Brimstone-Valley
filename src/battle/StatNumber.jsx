import React, { createContext, useContext, useRef } from 'react';

// `scene` changes when a replay starts or ends: the boards jump then, which
// isn't a stat changing. `speed` is how fast the battle is playing.
export const StatScene = createContext({ scene: 'live', speed: 1 });

const signed = (f) => (f.minus || f.amount < 0 ? `-${Math.abs(f.amount)}` : `+${f.amount}`);

// A stat on a hero's tile. When it changes, the number swells and the change
// floats up from it: `floats` lists hits as they happen; `showChange` works
// the change out from the number itself (Armor and Speed, which send none).
export default function StatNumber({ value, who, floats = [], showChange = false }) {
  const { scene, speed } = useContext(StatScene);
  const newest = floats.length ? floats[floats.length - 1].id : null;
  const seen = useRef({ value, who, scene, newest, n: 0, change: 0 });
  const s = seen.current;
  if (s.who !== who || s.scene !== scene) {
    seen.current = { value, who, scene, newest, n: 0, change: 0 };
  } else if (s.value !== value || (newest && newest !== s.newest)) {
    seen.current = { ...s, value, newest: newest || s.newest, n: s.n + 1, change: Number(value) - Number(s.value) || 0 };
  }
  const { n, change } = seen.current;
  const list = showChange && change ? [{ id: `c${n}`, amount: change }] : floats;
  return (
    <span className="bp-stat" style={{ '--stat-speed': speed }}>
      <span key={n} className={`bp-stat-value${n ? ' bp-stat-pop' : ''}`}>{value}</span>
      {list.map((f, i) => <span key={f.id} className="bp-stat-float" style={{ '--n': i }}>{signed(f)}</span>)}
    </span>
  );
}
