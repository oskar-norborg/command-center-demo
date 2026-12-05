// Allocation treemap (demo v3, 2026-12-01): holdings as tiles sized by their share of the book, coloured by the day's
// move on a diverging scale, cash as its own hatched tile. Hand-written SVG, no library.
//
// It only displays (SPEC.md §5.1): every share and move is the build's (scripts/build-returns.js `allocationOf`). What
// is worked out here is geometry: where each tile goes. The layout is drawn at the panel's own width in pixels (read
// when it is attached, and again if it resizes), so text keeps its size on a phone instead of shrinking with a scaled
// picture. A tile too small for its label shows none; tapping, hovering or focusing any tile writes its figures in the
// line under the map, and each tile carries the same words for a screen reader.

import { el, text } from '../dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const signed = (n, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}%`;
const svg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

/**
 * Squarified treemap layout (Bruls, Huizing and van Wijk): tiles in the order given (largest first works best), each
 * with an area in proportion to its value, inside `rect`, rows chosen to keep tiles close to square. Pure.
 * @template T
 * @param {(T & {value: number})[]} items
 * @param {{x: number, y: number, w: number, h: number}} rect
 * @returns {(T & {value: number, x: number, y: number, w: number, h: number})[]}
 */
export function squarify(items, rect) {
  const positive = items.filter((i) => isNum(i.value) && i.value > 0);
  const total = positive.reduce((s, i) => s + i.value, 0);
  if (!(total > 0) || !(rect.w > 0) || !(rect.h > 0)) return [];
  const scale = (rect.w * rect.h) / total;
  const nodes = positive.map((i) => ({ item: i, area: i.value * scale }));
  const out = [];
  let r = { ...rect };
  let row = [];
  const worst = (cells, side) => {
    const s = cells.reduce((a, c) => a + c.area, 0);
    const max = Math.max(...cells.map((c) => c.area));
    const min = Math.min(...cells.map((c) => c.area));
    return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
  };
  const place = (cells) => {
    const s = cells.reduce((a, c) => a + c.area, 0);
    if (r.w >= r.h) {
      const cw = s / r.h;
      let y = r.y;
      for (const c of cells) { const h = c.area / cw; out.push({ ...c.item, x: r.x, y, w: cw, h }); y += h; }
      r = { x: r.x + cw, y: r.y, w: r.w - cw, h: r.h };
    } else {
      const rh = s / r.w;
      let x = r.x;
      for (const c of cells) { const w = c.area / rh; out.push({ ...c.item, x, y: r.y, w, h: rh }); x += w; }
      r = { x: r.x, y: r.y + rh, w: r.w, h: r.h - rh };
    }
  };
  let i = 0;
  while (i < nodes.length) {
    const side = Math.min(r.w, r.h);
    if (row.length === 0 || worst([...row, nodes[i]], side) <= worst(row, side)) { row.push(nodes[i]); i += 1; }
    else { place(row); row = []; }
  }
  if (row.length) place(row);
  return out;
}

/**
 * The colour step of a day's move: `up1`–`up3` and `down1`–`down3` at 0.5%, 1.5% and 3%, `flat` within ±0.5%, `none`
 * without a figure. The steps' fills are in hud.css (`.tm-tile.up2` …), mixed from --green and --red into --bg.
 */
export function moveStep(pct) {
  if (!isNum(pct)) return 'none';
  const a = Math.abs(pct);
  if (a < 0.5) return 'flat';
  const n = a < 1.5 ? 1 : a < 3 ? 2 : 3;
  return `${pct > 0 ? 'up' : 'down'}${n}`;
}

/** The legend's steps, in order from the deepest fall to the biggest rise. */
export const MOVE_STEPS = Object.freeze([
  ['down3', '−3%'], ['down2', ''], ['down1', ''], ['flat', '0'], ['up1', ''], ['up2', ''], ['up3', '+3%'],
]);

/** Width in px of `text` in the site's monospace face (0.6em a character, plus any letter-spacing). */
export const monoWidth = (text, px, spacing = 0) => String(text).length * px * (0.6 + spacing);

/**
 * The label lines a tile of `w`×`h` px has room for, so no text runs past its edge: the name (14px), then the share and
 * the move on one line (12px), or on two when one is too wide, or the share alone, or nothing more. A tile too small
 * for its name gets no label at all. 8px of padding each side.
 * @returns {{name: boolean, lines: string[]}}
 */
export function labelLines(t, w, h) {
  const fits = (s, px, sp = 0) => monoWidth(s, px, sp) + 16 <= w;
  if (h < 26 || !fits(t.label, 14, 0.04)) return { name: false, lines: [] };
  const share = `${t.weight_pct.toFixed(1)}%`;
  const move = t.kind !== 'cash' && isNum(t.day_pct) ? signed(t.day_pct) : null;
  const both = move ? `${share} · ${move}` : share;
  if (h >= 46 && fits(both, 12)) return { name: true, lines: [both] };
  if (move && h >= 62 && fits(share, 12) && fits(move, 12)) return { name: true, lines: [share, move] };
  if (h >= 46 && fits(share, 12)) return { name: true, lines: [share] };
  return { name: true, lines: [] };
}


/** A tile's words: its name, share, value (`amount`, else `value`) and move, for the readout and a screen reader. */
export function tileWords(t, { currency = '' } = {}) {
  const share = `${t.weight_pct.toFixed(1)}% of the book`;
  const money = t.amount ?? t.value;
  const value = isNum(money) ? `${Math.round(money).toLocaleString('en-US')}${currency ? ` ${currency}` : ''}` : null;
  if (t.kind === 'cash') return [t.label, share, value].filter(Boolean).join(' · ');
  const move = isNum(t.day_pct) ? `${signed(t.day_pct, 2)} on the day` : 'no move for the day';
  return [t.label, share, value, move].filter(Boolean).join(' · ');
}

/** The height of the map for a width: taller than wide on a phone, a wide band on a desktop. */
export const mapHeight = (width) => Math.round(width < 600 ? Math.max(300, width * 1.1) : Math.max(300, Math.min(440, width * 0.46)));

/**
 * The treemap: an element with the map and the readout line under it. It draws itself at `fallbackWidth` at once
 * (so it works with no layout engine), then at its real width once attached, and again on resize.
 * @param {{tiles: {key: string, label: string, kind: 'position'|'fund'|'cash', value: number, weight_pct: number,
 *   day_pct: number|null}[], currency?: string, summary: string, fallbackWidth?: number}} args
 */
export function treemap({ tiles, currency = '', summary, fallbackWidth = 340, hrefFor = null }) {
  const holder = el('div', { class: 'tm-map' });
  const readout = text('p', 'Tap, hover or focus a tile for its figures.', { class: 'tm-readout', attrs: { 'aria-live': 'polite' } });
  let selected = null;
  let pinned = false;
  let drawnWidth = 0;
  // Selecting a tile only shows its figures (a tap on a phone must not navigate); a stock's readout adds a link to its
  // dossier (SPEC.md §5.14), which `hrefFor` gives, or null for a fund or cash.
  const say = (t) => {
    readout.textContent = tileWords(t, { currency });
    const href = typeof hrefFor === 'function' ? hrefFor(t) : null;
    if (href) readout.appendChild(el('a', { class: 'tm-open', attrs: { href }, text: `Open ${t.label} →` }));
  };

  const draw = (width) => {
    width = Math.max(240, Math.round(width));
    if (width === drawnWidth) return;
    drawnWidth = width;
    const height = mapHeight(width);
    while (holder.firstChild) holder.removeChild(holder.firstChild);
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'tm-svg', role: 'group', 'aria-label': summary });
    const defs = svg('defs');
    const hatch = svg('pattern', { id: 'tm-hatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    hatch.appendChild(svg('rect', { width: 8, height: 8, class: 'tm-hatch-bg' }));
    hatch.appendChild(svg('line', { x1: 0, y1: 0, x2: 0, y2: 8, class: 'tm-hatch-line' }));
    defs.appendChild(hatch);
    root.appendChild(defs);
    // Sized by share; the money figure rides along as `amount` for the words.
    const placed = squarify(tiles.map((t) => ({ ...t, amount: t.value, value: t.weight_pct })), { x: 0, y: 0, w: width, h: height });
    for (const t of placed) {
      const label = labelLines(t, t.w - 2, t.h - 2);
      const words = tileWords(t, { currency });
      const g = svg('g', { class: `tm-tile ${t.kind === 'cash' ? 'is-cash' : moveStep(t.day_pct)}${selected === t.key ? ' is-on' : ''}`, tabindex: '0', role: 'img', 'aria-label': words, 'data-key': t.key });
      g.appendChild(svg('rect', { x: (t.x + 1).toFixed(2), y: (t.y + 1).toFixed(2), width: Math.max(0, t.w - 2).toFixed(2), height: Math.max(0, t.h - 2).toFixed(2), rx: 2, ...(t.kind === 'cash' ? { fill: 'url(#tm-hatch)' } : {}) }));
      if (label.name) {
        const name = svg('text', { x: (t.x + 8).toFixed(2), y: (t.y + 20).toFixed(2), class: 'tm-name', 'aria-hidden': 'true' });
        name.textContent = t.label;
        g.appendChild(name);
      }
      label.lines.forEach((line, k) => {
        const sub = svg('text', { x: (t.x + 8).toFixed(2), y: (t.y + 38 + k * 16).toFixed(2), class: 'tm-sub', 'aria-hidden': 'true' });
        sub.textContent = line;
        g.appendChild(sub);
      });
      const pick = () => {
        selected = t.key;
        for (const other of root.querySelectorAll('.tm-tile.is-on')) other.classList.remove('is-on');
        g.classList.add('is-on');
        say(t);
      };
      // A click or tap pins the selection, so a mouse can travel to the readout's link across other tiles; hover
      // selects again once the pointer leaves the map (2026-12-04).
      g.addEventListener('click', () => { pinned = true; pick(); });
      g.addEventListener('focus', pick);
      g.addEventListener('mouseenter', () => { if (!pinned) pick(); });
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { pick(); e.preventDefault(); } });
      root.appendChild(g);
    }
    holder.appendChild(root);
  };

  draw(fallbackWidth);
  // Leaving the map keeps the selection (no tile is entered on the way out) and lets hover select again next time.
  holder.addEventListener('mouseleave', () => { pinned = false; });
  const wrap = el('div', { class: 'tm' }, [holder, readout]);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w > 0) draw(w);
    });
    ro.observe(holder);
  }
  return wrap;
}
