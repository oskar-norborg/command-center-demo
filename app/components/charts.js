// Charts (experimental visuals, 2026-11-16): a line chart with a hover readout, and a level track. On by default in
// the demo build and off on the real site until its Settings toggle says otherwise (`visualsOn`).
//
// They only display (SPEC.md §5.1). Every point is a figure a scan published, copied into data/series.json and
// data/history.json by the build; the one thing computed here is a line's change from its first shown point, which
// is how two series with different units share an axis, and the chart says so in its caption.
//
// Layout: the lines are an SVG stretched to the box (`preserveAspectRatio="none"`, strokes kept at their own width),
// and every label is HTML placed by percentage, so text stays the same size on a phone and a desktop and nothing is
// measured. The chart is one focusable image with a text summary; left and right arrow keys move the readout, as a
// pointer does. The sentence under it carries the same facts for anyone who cannot see the picture.

import { el, text } from '../dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STORE_KEY = 'cc-visuals';

/** Are the experimental visuals on? The Settings toggle wins; without one, on in the demo and off elsewhere. */
export function visualsOn(config) {
  try {
    const stored = globalThis.localStorage?.getItem(STORE_KEY);
    if (stored === 'on') return true;
    if (stored === 'off') return false;
  } catch {
    // storage unavailable: fall through to the default
  }
  return config?.demo === true;
}

/** Store the Settings toggle's choice (`true`, `false`, or `null` to go back to the default). */
export function setVisuals(value) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(STORE_KEY);
    else globalThis.localStorage?.setItem(STORE_KEY, value ? 'on' : 'off');
  } catch {
    // storage unavailable: the choice lasts for this page only
  }
}

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const svg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};
const pct = (n) => `${n.toFixed(2)}%`;

/** "Nice" tick values covering [min, max]: about `count` of them, on 1/2/5 steps. */
export function niceTicks(min, max, count = 4) {
  if (!isNum(min) || !isNum(max)) return [];
  if (min === max) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

/** The SVG path of one series over `n` slots: gaps (null) break the line. `yOf` maps a value to 0–100 (top down). */
export function linePath(values, yOf) {
  const n = values.length;
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (!isNum(v)) { pen = false; return; }
    const x = n === 1 ? 50 : (i / (n - 1)) * 100;
    d += `${pen ? 'L' : 'M'}${x.toFixed(2)} ${yOf(v).toFixed(2)} `;
    pen = true;
  });
  return d.trim();
}

/**
 * A line chart.
 * @param {object} args
 * @param {string[]} args.labels   one per slot (a session date, already formatted)
 * @param {{name: string, values: (number|null)[], cls?: string}[]} args.lines   same length as `labels`
 * @param {{value: number, name: string, cls?: string}[]} [args.marks]   horizontal reference lines (levels, GAV)
 * @param {(n: number) => string} args.format   a value as text
 * @param {string} args.summary   what the picture shows, for a screen reader
 * @param {number} [args.height]   px
 * @param {{index: number, value: number, label: string, cls?: string}[]} [args.points]   labelled dots on the chart
 *   (a drawdown's trough), placed at their slot and value; decoration, so the caption must say the same thing
 * @param {number|null} [args.fillTo]   the value the first line's soft fill reaches to; default the bottom of the box
 *   (a drawdown fills up to 0 instead)
 * @param {{index: number, label: string, href: string, cls?: string}[]} [args.events]   markers along the foot of the
 *   plot (demo v3: the model's trades). Each is a link with a label that shows on hover; on a touch screen the first tap
 *   shows the label and a second opens the link. They sit inside the chart's one image, so they are hidden from screen
 *   readers and the keyboard: the caller lists the same links outside the chart (see `eventList`).
 */
export function lineChart({ labels, lines, marks = [], format, summary, height = 200, points = [], fillTo = null, events = [] }) {
  const n = labels.length;
  const all = [...lines.flatMap((l) => l.values), ...marks.map((m) => m.value)].filter(isNum);
  if (n < 2 || all.length === 0) return text('p', 'Not enough closes to draw yet.', { class: 'muted' });
  let min = Math.min(...all);
  let max = Math.max(...all);
  const pad = (max - min || Math.abs(max) || 1) * 0.08;
  min -= pad;
  max += pad;
  const yOf = (v) => 100 - ((v - min) / (max - min)) * 100;
  const xOf = (i) => (i / (n - 1)) * 100;

  const plot = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'chart-svg', 'aria-hidden': 'true' });
  const ticks = niceTicks(min, max, 4);
  for (const t of ticks) plot.appendChild(svg('line', { x1: 0, x2: 100, y1: yOf(t), y2: yOf(t), class: 'chart-grid' }));
  for (const m of marks) plot.appendChild(svg('line', { x1: 0, x2: 100, y1: yOf(m.value), y2: yOf(m.value), class: `chart-mark ${m.cls ?? ''}` }));
  lines.forEach((l, i) => {
    if (i === 0) {
      // A soft fill under the first line only, down to the bottom of the box.
      const d = linePath(l.values, yOf);
      const firstAt = l.values.findIndex(isNum);
      const lastAt = l.values.length - 1 - [...l.values].reverse().findIndex(isNum);
      const base = isNum(fillTo) ? Math.max(0, Math.min(100, yOf(fillTo))).toFixed(2) : '100';
      if (d && !d.slice(1).includes('M')) plot.appendChild(svg('path', { d: `${d} L${xOf(lastAt).toFixed(2)} ${base} L${xOf(firstAt).toFixed(2)} ${base} Z`, class: 'chart-area' }));
    }
    plot.appendChild(svg('path', { d: linePath(l.values, yOf), class: `chart-line ${l.cls ?? ''}`, 'vector-effect': 'non-scaling-stroke' }));
  });

  const box = el('div', { class: 'chart-box', attrs: { style: `height:${height}px;--chart-event-line:${height}px` } }, [plot]);
  for (const t of ticks) box.appendChild(text('span', format(t), { class: 'chart-ytick', attrs: { style: `top:${pct(yOf(t))}` } }));
  for (const m of marks) box.appendChild(text('span', m.name, { class: `chart-marklabel ${m.cls ?? ''}`, attrs: { style: `top:${pct(yOf(m.value))}` } }));
  for (const pt of points) {
    if (!isNum(pt.value) || !(pt.index >= 0 && pt.index < n)) continue;
    const x = xOf(pt.index);
    const y = yOf(pt.value);
    // The label sits beside its dot, on the side with room: left of a dot in the right third, above a dot low in the box.
    const side = `${x > 66 ? 'is-left' : 'is-right'} ${y > 70 ? 'is-above' : 'is-below'}`;
    box.appendChild(el('span', { class: `chart-point ${pt.cls ?? ''}`, attrs: { style: `left:${pct(x)};top:${pct(y)}`, 'aria-hidden': 'true' } }));
    box.appendChild(text('span', pt.label, { class: `chart-pointlabel ${side} ${pt.cls ?? ''}`, attrs: { style: `left:${pct(x)};top:${pct(y)}`, 'aria-hidden': 'true' } }));
  }
  let lastPointer = 'mouse';
  const openOnly = (marker) => {
    for (const m of box.querySelectorAll('.chart-event.is-open')) if (m !== marker) m.classList.remove('is-open');
    if (marker) marker.classList.add('is-open');
  };
  events.forEach((ev, k) => {
    if (!(ev.index >= 0 && ev.index < n)) return;
    const x = xOf(ev.index);
    const marker = el('a', {
      class: `chart-event ${ev.cls ?? ''} ${x > 70 ? 'is-left' : x < 30 ? 'is-right' : ''}`.replace(/\s+/g, ' ').trim(),
      attrs: { href: ev.href, tabindex: '-1', 'aria-hidden': 'true', style: `left:${pct(x)}`, 'data-event': String(k) },
    }, [el('span', { class: 'chart-event-mark' }), text('span', ev.label, { class: 'chart-event-label' })]);
    marker.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType || 'mouse'; e.stopPropagation(); });
    marker.addEventListener('click', (e) => {
      // A touch screen has no hover: the first tap shows what the marker is, a second opens the entry.
      if (lastPointer === 'touch' && !marker.classList.contains('is-open')) { e.preventDefault(); openOnly(marker); }
    });
    box.appendChild(marker);
  });
  const cursor = el('div', { class: 'chart-cursor', attrs: { hidden: '' } });
  box.appendChild(cursor);
  const dots = lines.map((l) => {
    const dot = el('span', { class: `chart-dot ${l.cls ?? ''}`, attrs: { hidden: '' } });
    box.appendChild(dot);
    return dot;
  });

  const readout = el('p', { class: 'chart-readout', attrs: { 'aria-live': 'off' } });
  const describe = (i) => `${labels[i]} · ${lines.map((l) => `${l.name} ${isNum(l.values[i]) ? format(l.values[i]) : '—'}`).join(' · ')}`;
  let at = n - 1;
  const show = (i, withCursor) => {
    at = Math.max(0, Math.min(n - 1, i));
    readout.textContent = describe(at);
    cursor.hidden = !withCursor;
    cursor.style.left = pct(xOf(at));
    lines.forEach((l, k) => {
      const v = l.values[at];
      dots[k].hidden = !withCursor || !isNum(v);
      if (isNum(v)) { dots[k].style.left = pct(xOf(at)); dots[k].style.top = pct(yOf(v)); }
    });
  };
  show(n - 1, false);
  const indexAt = (event) => {
    const r = box.getBoundingClientRect();
    return r.width ? Math.round(((event.clientX - r.left) / r.width) * (n - 1)) : n - 1;
  };
  box.addEventListener('pointermove', (e) => show(indexAt(e), true));
  box.addEventListener('pointerdown', (e) => show(indexAt(e), true));
  box.addEventListener('pointerleave', () => show(n - 1, false));

  const legend = el('div', { class: 'chart-legend' }, lines.map((l) => el('span', { class: 'chart-key' }, [el('i', { class: `chart-swatch ${l.cls ?? ''}` }), text('span', l.name)])));
  const xAxis = el('div', { class: 'chart-xaxis', attrs: { 'aria-hidden': 'true' } }, [text('span', labels[0]), text('span', labels[Math.floor((n - 1) / 2)]), text('span', labels[n - 1])]);
  const figure = el('div', { class: 'chart', attrs: { role: 'img', tabindex: '0', 'aria-label': summary } }, [legend, box, xAxis, readout]);
  figure.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { show(at - 1, true); e.preventDefault(); }
    if (e.key === 'ArrowRight') { show(at + 1, true); e.preventDefault(); }
    if (e.key === 'Escape') show(n - 1, false);
  });
  figure.addEventListener('blur', () => show(n - 1, false));
  return figure;
}

/**
 * The links behind a chart's event markers, as a list outside the chart (which is one image to a screen reader).
 * Hovering or focusing a link shows its marker's label on the chart, so a keyboard user sees which marker it is.
 * @param {HTMLElement} chart   what lineChart returned
 * @param {{label: string, href: string, cls?: string}[]} events   the same list, in the same order
 * @param {string} heading
 */
export function eventList(chart, events, heading) {
  if (!events.length) return null;
  const marker = (k) => chart.querySelector(`.chart-event[data-event="${k}"]`);
  const show = (k, on) => {
    for (const m of chart.querySelectorAll('.chart-event.is-open')) m.classList.remove('is-open');
    if (on) marker(k)?.classList.add('is-open');
  };
  const list = el('ul', { class: 'chart-events', attrs: { 'aria-label': heading } });
  events.forEach((ev, k) => {
    const link = el('a', { class: `chart-events-link ${ev.cls ?? ''}`.trim(), attrs: { href: ev.href } }, [el('span', { class: 'chart-events-mark', attrs: { 'aria-hidden': 'true' } }), text('span', ev.label)]);
    for (const [type, on] of [['mouseenter', true], ['focus', true], ['mouseleave', false], ['blur', false]]) link.addEventListener(type, () => show(k, on));
    list.appendChild(el('li', {}, [link]));
  });
  return el('div', { class: 'chart-events-wrap' }, [text('span', heading, { class: 'chart-events-h' }), list]);
}

/**
 * A row of buttons that choose how many of the newest closes a chart shows. `onPick(count)` redraws.
 * @param {{label: string, count: number}[]} ranges
 */
export function rangePicker(ranges, picked, onPick) {
  const group = el('div', { class: 'chart-ranges', attrs: { role: 'group', 'aria-label': 'Range' } });
  for (const r of ranges) {
    const b = text('button', r.label, { class: `chart-range${r.count === picked ? ' is-on' : ''}`, attrs: { type: 'button', 'aria-pressed': String(r.count === picked) } });
    b.addEventListener('click', () => onPick(r.count));
    group.appendChild(b);
  }
  return group;
}

/**
 * A list of horizontal bars, one row per item, in the order given (demo v3: dividend income, return attribution).
 * Each row is plain text a screen reader reads in full (name, figure, note); the bar itself is decoration.
 * @param {{label: string, value: number, text: string, note?: string|Node[], href?: string}[]} rows
 * @param {{diverging?: boolean, label?: string}} [opts]   `diverging`: bars grow left (red) or right (green) from a
 *   centre line, scaled to the largest size either way; otherwise they grow from the left edge, scaled to the largest
 */
export function hbarList(rows, { diverging = false, label = '', wide = false, max: scaleMax = null } = {}) {
  // `wide` (2026-12-03): a label column for names longer than a ticker (a fund, a sector). `max`: the value a full bar
  // stands for, so two lists can share one scale (a share of the book against 100%); by default the largest row.
  const max = isNum(scaleMax) && scaleMax > 0 ? scaleMax : Math.max(0, ...rows.map((r) => (isNum(r.value) ? Math.abs(r.value) : 0))) || 1;
  const list = el('ul', { class: `hbar-list${diverging ? ' is-diverging' : ''}${wide ? ' is-wide' : ''}`, attrs: label ? { 'aria-label': label } : {} });
  for (const r of rows) {
    const size = isNum(r.value) ? Math.min(1, Math.abs(r.value) / max) * (diverging ? 50 : 100) : 0;
    const dir = !isNum(r.value) || r.value === 0 ? '' : r.value > 0 ? 'up' : 'down';
    const style = diverging
      ? (r.value >= 0 ? `left:50%;width:${size.toFixed(2)}%` : `left:${(50 - size).toFixed(2)}%;width:${size.toFixed(2)}%`)
      : `left:0;width:${size.toFixed(2)}%`;
    list.appendChild(el('li', { class: 'hbar-row' }, [
      // `href` (2026-12-04): a stock's label links to its dossier; a fund or cash label stays text.
      r.href ? el('span', { class: 'hbar-label' }, [el('a', { attrs: { href: r.href }, text: r.label })]) : text('span', r.label, { class: 'hbar-label' }),
      el('span', { class: 'hbar-track', attrs: { 'aria-hidden': 'true' } }, [el('span', { class: `hbar-bar ${dir}`, attrs: { style } })]),
      text('span', r.text, { class: `hbar-value ${diverging ? dir : ''}`.trim() }),
      // A note is text, or nodes (a list of tickers as links).
      r.note ? (typeof r.note === 'string' ? text('span', r.note, { class: 'hbar-note' }) : el('span', { class: 'hbar-note' }, [r.note].flat())) : null,
    ].filter(Boolean)));
  }
  return list;
}

/** Change of each value from the first number in `values`, in percent; null where either is missing. */
export function changeFromFirst(values) {
  const first = values.find(isNum);
  return values.map((v) => (isNum(v) && isNum(first) && first !== 0 ? (v / first - 1) * 100 : null));
}

/**
 * A level track: where the price sits between the level below it and the level above it.
 * @param {object} args
 * @param {number} args.price
 * @param {{price: number, name: string, type: string}|null} args.below   the nearest active level under the price
 * @param {{price: number, name: string, type: string}|null} args.above   the nearest active level over it
 * @param {number|null} [args.gav]
 */
export function levelTrack({ price, below, above, gav = null }) {
  const lo = below?.price ?? price * 0.9;
  const hi = above?.price ?? price * 1.1;
  if (!isNum(price) || !(hi > lo)) return null;
  const span = (hi - lo) || 1;
  const at = (v) => Math.max(0, Math.min(100, ((v - lo) / span) * 100));
  const track = el('div', { class: 'ltrack', attrs: { 'aria-hidden': 'true' } }, [
    el('span', { class: `ltrack-end ltrack-lo ${below ? `is-${below.type}` : 'is-open'}` }),
    el('span', { class: `ltrack-end ltrack-hi ${above ? `is-${above.type}` : 'is-open'}` }),
    isNum(gav) && gav > lo && gav < hi ? el('span', { class: 'ltrack-gav', attrs: { style: `left:${pct(at(gav))}`, title: `GAV ${gav}` } }) : null,
    el('span', { class: 'ltrack-price', attrs: { style: `left:${pct(at(price))}` } }),
  ].filter(Boolean));
  return track;
}
