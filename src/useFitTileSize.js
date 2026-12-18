import { useLayoutEffect } from 'react';

// Wide layouts (draft and battle on laptops/tablets): the boards are sized
// in --tile-size, which only steps down at fixed screen widths, so on many
// screens the row ran off the side. This shrinks --tile-size on `rootRef`
// just enough for the children of `rowRef` to fit across, never below
// `min` px, and puts it back when there is room again. `watch`: fit again
// when this changes (e.g. the width of something sized from the boards).
export function useFitTileSize(rootRef, rowRef, { enabled = true, min = 56, watch = null } = {}) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return undefined;

    const naturalTile = () => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:var(--tile-size,120px);height:0';
      root.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    };
    const measure = () => {
      const row = rowRef.current;
      if (!row || !row.children.length) return null;
      const kids = Array.from(row.children).filter((k) => k.offsetParent !== null || k.getClientRects().length);
      if (!kids.length) return null;
      let left = Infinity;
      let right = -Infinity;
      for (const k of kids) {
        const r = k.getBoundingClientRect();
        if (r.width === 0) continue;
        left = Math.min(left, r.left);
        right = Math.max(right, r.right);
      }
      const cs = getComputedStyle(row);
      const avail = row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return { need: right - left, avail };
    };

    const fit = () => {
      root.style.removeProperty('--tile-size');
      let tile = naturalTile();
      let m = measure();
      if (!m || !tile) return;
      for (let i = 0; i < 6 && m.need > m.avail + 0.5 && tile > min; i++) {
        tile = Math.max(min, Math.floor(tile * (m.avail / m.need)) - (i > 2 ? 1 : 0));
        root.style.setProperty('--tile-size', `${tile}px`);
        m = measure();
      }
    };

    fit();
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    };
    window.addEventListener('resize', onResize);
    // Fonts and images can change widths after the first layout.
    const late = setTimeout(fit, 400);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
      clearTimeout(late);
      root.style.removeProperty('--tile-size');
    };
  }, [rootRef, rowRef, enabled, min, watch]);
}
