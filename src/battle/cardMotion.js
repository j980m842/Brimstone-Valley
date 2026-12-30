// How a hero's card reacts when something lands on it: a hit shakes it as hard
// as the damage dealt, a boost makes it swell and pop.
export const DEBUFF_SHAKE = 3; // a negative effect shakes like 3 damage
const HARDEST = 12;

const running = new WeakMap(); // card -> { power, until }

export function moveCard(card, { damage = 0, boost = false, speed = 1 }) {
  if (!card || !card.animate || (!boost && !(damage > 0))) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const power = boost ? 0 : Math.min(HARDEST, damage);
  const now = performance.now();
  const last = running.get(card);
  if (last && last.until > now && last.power > power) return; // a harder hit is still shaking it
  const time = (ms) => Math.max(180, ms / Math.max(0.25, speed));
  let frames;
  let duration;
  if (boost) {
    duration = time(480);
    frames = [{ transform: 'scale(1)' }, { transform: 'scale(1.13)', offset: 0.35 }, { transform: 'scale(0.97)', offset: 0.7 }, { transform: 'scale(1)' }];
  } else {
    duration = time(280 + power * 45);
    const reach = card.offsetWidth * 0.015 * power;
    const swings = 5 + Math.round(power * 0.8);
    frames = Array.from({ length: swings + 1 }, (_, i) => {
      if (i === 0 || i === swings) return { transform: 'translate(0, 0) rotate(0deg)' };
      const left = (1 - i / swings) ** 1.2; // dies down
      const side = i % 2 ? 1 : -1;
      return { transform: `translate(${(side * reach * left).toFixed(1)}px, ${((i % 4 < 2 ? 1 : -1) * reach * 0.45 * left).toFixed(1)}px) rotate(${(side * power * 0.75 * left).toFixed(2)}deg)` };
    });
  }
  running.set(card, { power, until: now + duration });
  card.animate(frames, { duration, easing: boost ? 'ease-out' : 'linear' });
}
