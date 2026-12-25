import { useEffect, useState } from 'react';

// Phone portrait layout helpers.
//
// The game was designed as two players facing each other across a table.
// On desktop that table is laid out left/right (P1 on the left facing right,
// P2 on the right facing left). A phone held upright shows the same table
// rotated 90 degrees: the local player's board sits at the bottom facing up,
// the opponent's board at the top facing down.

const PHONE_MAX_WIDTH = 820;

export function isPhonePortraitViewport() {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w <= PHONE_MAX_WIDTH && h > w;
}

// UI scale that fits two 3x3 boards plus a reserve column on screen.
export function computePhoneUiScale(width, height) {
  const byWidth = (width - 16) / 520;
  const byHeight = (height - 240) / 800; // leaves room for 4+ log lines
  return Math.max(0.45, Math.min(1, byWidth, byHeight));
}

// A phone held sideways: wide, but too short for the laptop sizes.
export function isPhoneLandscapeViewport() {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight && window.innerHeight <= 500;
}

// A phone either way up: heroes are moved by tapping, not dragging.
export const isPhoneViewport = () => isPhonePortraitViewport() || isPhoneLandscapeViewport();

// UI scale that fits the battle's row (eight tiles and the sign across, three
// tiles high) with its instruction line below.
export function computeLandscapeUiScale(width, height) {
  const byWidth = (width - 150) / 1080;
  const byHeight = (height - 150) / 400;
  return Math.max(0.45, Math.min(1, byWidth, byHeight));
}

export const usePhonePortrait = () => useViewportCheck(isPhonePortraitViewport);

function useViewportCheck(check) {
  const [is, setIs] = useState(check);
  useEffect(() => {
    const update = () => setIs(check());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [check]);
  return is;
}

// Call once near the top of the app. While the viewport is a phone, marks
// <html> with `phone-portrait` or `phone-landscape` and sizes the UI to fit the
// screen; the player's own UI scale setting applies again otherwise.
export function usePhoneLayoutRoot() {
  const isPhone = usePhonePortrait();
  const isSideways = useViewportCheck(isPhoneLandscapeViewport);
  useEffect(() => {
    const html = document.documentElement;
    const clear = () => {
      html.classList.remove('phone-portrait', 'phone-landscape');
      html.style.removeProperty('--ui-scale');
      html.style.removeProperty('--tile-size');
    };
    if (!isPhone && !isSideways) {
      clear();
      return undefined;
    }
    const apply = () => {
      const scale = (isPhone ? computePhoneUiScale : computeLandscapeUiScale)(window.innerWidth, window.innerHeight);
      html.style.setProperty('--ui-scale', scale.toFixed(3));
      html.style.setProperty('--tile-size', 'calc(120px * var(--ui-scale))');
    };
    html.classList.add(isPhone ? 'phone-portrait' : 'phone-landscape');
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      clear();
    };
  }, [isPhone, isSideways]);
  return isPhone;
}

// Display order of a board's 9 tile indices for a 3x3 CSS grid in portrait.
// Board indices are row-major in the landscape layout, where P1's front row
// is its right column (2,5,8) and P2's front row is its left column (0,3,6).
// Rotating the whole table counter-clockwise puts P1 at the bottom with its
// front row on top, P2 at the top with its front row at the bottom, and keeps
// each lane lined up with the opposing lane. `flipped` rotates the other way,
// for when the local player is P2 and should be at the bottom.
export function portraitTileOrder(flipped = false) {
  const order = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      order.push(flipped ? (2 - col) * 3 + row : col * 3 + (2 - row));
    }
  }
  return order;
}
