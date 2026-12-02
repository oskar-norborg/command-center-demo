// Experimental visuals (2026-11-16): the panels built from components/charts.js. On in the demo build, off on the
// real site until Settings turns them on (`visualsOn`). They only display: every point is a published scan figure
// from data/history.json and data/series.json; a "change since the first close shown" is the one thing worked out
// here, so that the book and a fund can share an axis, and each caption says so. The return and drawdown panels
// (demo v2) draw data/returns.json, worked out at build time, and compute nothing.

import { el, text } from '../dom.js';
import { money, shortDate } from '../data.js';
import { ccy } from '../../lib/base-currency.js';
import { changeFromFirst, levelTrack, lineChart, rangePicker } from '../components/charts.js';

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const signedPct = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
const panel = (title, note) => el('section', { class: 'panel visual-panel' }, [
  el('div', { class: 'panel-head' }, [text('h2', title), note ? text('span', note, { class: 'panel-note' }) : null].filter(Boolean)),
]);

const RANGES = [{ label: '10 closes', count: 10 }, { label: '30', count: 30 }, { label: 'All', count: Infinity }];

/** The fund with the largest value in the newest scan: the book's own yardstick. */
function yardstick(state, scan) {
  const funds = Object.entries(scan?.funds ?? {}).filter(([, f]) => isNum(f.value_nok)).sort((a, b) => b[1].value_nok - a[1].value_nok);
  const id = funds[0]?.[0];
  if (!id) return null;
  return { id, name: (state?.portfolio?.funds ?? []).find((f) => f.id === id)?.name ?? id };
}

/**
 * Command view: the book at each close against its largest fund, as change since the first close shown. Null when
 * there are fewer than two closes.
 */
export function bookChartPanel({ history, series, state, scan }) {
  if (!Array.isArray(history) || history.length < 2) return null;
  const p = panel('Book over time', 'change since the first close shown');
  const bench = yardstick(state, scan);
  const navBySession = new Map((series?.sessions ?? []).map((s, i) => [s, series.navs?.[bench?.id]?.[i] ?? null]));
  const body = el('div', { class: 'visual-body' });
  const draw = (count) => {
    while (body.firstChild) body.removeChild(body.firstChild);
    const rows = Number.isFinite(count) ? history.slice(-count) : history;
    const book = changeFromFirst(rows.map((r) => r.total_nok));
    const lines = [{ name: 'Book', values: book, cls: 'is-a' }];
    const fundRaw = rows.map((r) => navBySession.get(r.session) ?? null);
    if (bench && fundRaw.filter(isNum).length >= 2) lines.push({ name: bench.name, values: changeFromFirst(fundRaw), cls: 'is-b' });
    const first = rows[0];
    const last = rows.at(-1);
    const lastBook = book.at(-1);
    const summary = `Book value from ${shortDate(first.session)} to ${shortDate(last.session)}: ${money(first.total_nok)} to ${money(last.total_nok)} ${ccy()}.`;
    body.appendChild(rangePicker(RANGES.filter((r) => !Number.isFinite(r.count) || r.count < history.length), count, draw));
    body.appendChild(lineChart({ labels: rows.map((r) => shortDate(r.session)), lines, format: signedPct, summary, height: 190 }));
    const fundLast = lines[1]?.values.filter(isNum).at(-1);
    body.appendChild(text('p',
      `Book ${money(first.total_nok)} → ${money(last.total_nok)} ${ccy()} over ${rows.length} closes (${isNum(lastBook) ? signedPct(lastBook) : '—'})`
      + `${isNum(fundLast) ? `; ${bench.name} ${signedPct(fundLast)} over the same closes` : ''}. `
      + 'The book line includes money moved in or out, so it is not a return.', { class: 'muted chart-caption' }));
  };
  draw(history.length > 30 ? 30 : Infinity);
  p.appendChild(body);
  return p;
}

// --- Return and drawdown (demo v2, 2026-12-01) ------------------------------------------------------------------
// Both panels draw data/returns.json, which scripts/build-returns.js works out from the close scans at build time:
// every figure here, including each range's rebased line, is copied from it. Demo builds only (the file exists there
// alone); without it neither panel is drawn.

/** `6 Oct 2026`. */
const dayYear = (iso) => (iso ? `${shortDate(iso)} ${iso.slice(0, 4)}` : '—');
const signedPct2 = (n) => (isNum(n) ? signedPct(n) : '—');
const ppWords = (pp, bench) => {
  if (!isNum(pp)) return '';
  if (Math.abs(pp) < 0.05) return `level with ${bench}`;
  return `${Math.abs(pp).toFixed(1)} percentage points ${pp > 0 ? 'ahead of' : 'behind'} ${bench}`;
};
const stat = (label, value, cls = '') => el('div', { class: `perf-stat ${cls}` }, [text('span', label, { class: 'perf-stat-label' }), text('span', value, { class: 'perf-stat-value' })]);
const signCls = (n) => (!isNum(n) || Math.abs(n) < 0.005 ? '' : n > 0 ? 'is-up' : 'is-down');

/** Usable returns.json: the session list and both lines the same length, and at least one range. */
function usableReturns(r) {
  return Boolean(r && Array.isArray(r.sessions) && r.sessions.length >= 2 && Array.isArray(r.book) && r.book.length === r.sessions.length
    && Array.isArray(r.bench) && r.bench.length === r.sessions.length && Array.isArray(r.ranges) && r.ranges.length > 0 && r.benchmark?.short);
}

/**
 * Command view: the book's time-weighted return against the benchmark (VOO in the demo), from inception, with a range
 * picker. Each range's lines and end figures are the build's own. Null without returns.json.
 */
export function returnChartPanel({ returns }) {
  if (!usableReturns(returns)) return null;
  const bench = returns.benchmark.short;
  const p = panel(`Return vs ${bench}`, 'time-weighted');
  p.classList.add('perf-panel');
  const body = el('div', { class: 'visual-body' });
  const draw = (id) => {
    while (body.firstChild) body.removeChild(body.firstChild);
    const range = returns.ranges.find((r) => r.id === id) ?? returns.ranges.at(-1);
    const sessions = returns.sessions.slice(range.start);
    const from = sessions[0];
    const to = sessions.at(-1);
    body.appendChild(rangePicker(returns.ranges.map((r) => ({ label: r.label, count: r.id })), range.id, draw));
    body.appendChild(el('div', { class: 'perf-stats' }, [
      stat('Book', signedPct2(range.book_pct), signCls(range.book_pct)),
      stat(bench, signedPct2(range.bench_pct), signCls(range.bench_pct)),
      stat(`vs ${bench}`, isNum(range.excess_pp) ? `${range.excess_pp > 0 ? '+' : range.excess_pp < 0 ? '−' : ''}${Math.abs(range.excess_pp).toFixed(1)} pp` : '—', signCls(range.excess_pp)),
    ]));
    const summary = `Time-weighted return from ${dayYear(from)} to ${dayYear(to)}: book ${signedPct2(range.book_pct)}, ${bench} ${signedPct2(range.bench_pct)}.`;
    body.appendChild(lineChart({
      labels: sessions.map(shortDate),
      lines: [{ name: 'Book', values: range.book, cls: 'is-a' }, { name: bench, values: range.bench, cls: 'is-b' }],
      format: signedPct, summary, height: 210,
    }));
    const opening = range.start === 0 ? `Since the book opened on ${dayYear(from)}` : `From the ${dayYear(from)} close to the ${dayYear(to)} close`;
    const approx = (returns.approximate_sessions ?? []).filter((d) => d >= from).length;
    body.appendChild(text('p', `${opening}: the book ${signedPct2(range.book_pct)}, ${bench} ${signedPct2(range.bench_pct)}, ${ppWords(range.excess_pp, bench)}. `
      + `${returns.basis ?? ''}${approx ? ` ${approx} close${approx === 1 ? '' : 's'} had a holding with no price and count${approx === 1 ? 's' : ''} it flat (≈).` : ''}`, { class: 'muted chart-caption' }));
  };
  draw('all');
  p.appendChild(body);
  return p;
}

/**
 * Command view: how far the book (and the benchmark) stood below its running peak at each close since inception, the
 * deepest fall labelled with its date. Measured on the time-weighted line, so money moved in or out never shows as a
 * fall. Null without returns.json.
 */
export function drawdownPanel({ returns }) {
  if (!usableReturns(returns) || !Array.isArray(returns.drawdown?.book) || returns.drawdown.book.length !== returns.sessions.length) return null;
  const bench = returns.benchmark.short;
  const dd = returns.drawdown;
  const deep = dd.deepest;
  const p = panel('Drawdown', 'below the running peak');
  p.classList.add('perf-panel');
  const body = el('div', { class: 'visual-body' });
  body.appendChild(el('div', { class: 'perf-stats' }, [
    stat('Deepest', deep ? signedPct2(deep.pct) : '0.0%', deep ? 'is-down' : ''),
    stat('On', deep ? shortDate(deep.session) : '—'),
    stat('Now', signedPct2(dd.current_pct), signCls(dd.current_pct)),
  ]));
  const at = deep ? returns.sessions.indexOf(deep.session) : -1;
  const points = at >= 0 ? [{ index: at, value: deep.pct, label: `${signedPct(deep.pct)} · ${shortDate(deep.session)}`, cls: 'is-trough' }] : [];
  const lines = [{ name: 'Book', values: dd.book, cls: 'is-a' }];
  if (Array.isArray(dd.bench) && dd.bench.length === dd.book.length) lines.push({ name: bench, values: dd.bench, cls: 'is-b' });
  const summary = deep
    ? `Drawdown since ${dayYear(returns.inception)}: deepest ${signedPct(deep.pct)} on ${dayYear(deep.session)}, from the ${dayYear(deep.peak_session)} peak; now ${signedPct2(dd.current_pct)}.`
    : `Drawdown since ${dayYear(returns.inception)}: the book has not closed below a previous peak.`;
  body.appendChild(lineChart({ labels: returns.sessions.map(shortDate), lines, format: signedPct, summary, height: 170, points, fillTo: 0 }));
  const recovered = deep?.recovered_session ? `back at that peak on ${dayYear(deep.recovered_session)}` : 'not back at that peak yet';
  const bd = dd.bench_deepest;
  body.appendChild(text('p', deep
    ? `The book's deepest fall from a peak since it opened: ${signedPct(deep.pct)}, from the ${dayYear(deep.peak_session)} close to the ${dayYear(deep.session)} close; ${recovered}.`
      + `${bd ? ` ${bench}'s deepest: ${signedPct(bd.pct)} (${shortDate(bd.peak_session)} to ${dayYear(bd.session)}).` : ''} Measured on the time-weighted line, so money moved in or out is not a fall.`
    : `The book has not closed below a previous peak since it opened on ${dayYear(returns.inception)}.`, { class: 'muted chart-caption' }));
  p.appendChild(body);
  return p;
}

const BELOW = new Set(['exit', 'invalidation', 'buy', 'add']);
const ABOVE = new Set(['trim']);
const SHORT = { exit: 'stop', invalidation: 'invalidation', trim: 'target', buy: 'buy', add: 'add' };

/** The nearest active level under the price and the nearest over it, with their distance in percent of the price. */
export function bracket(levels, price) {
  const active = (levels ?? []).filter((l) => l.status === 'active' && isNum(l.price));
  const under = active.filter((l) => l.price <= price && BELOW.has(l.type)).sort((a, b) => b.price - a.price)[0] ?? null;
  const over = active.filter((l) => l.price > price && ABOVE.has(l.type)).sort((a, b) => a.price - b.price)[0] ?? null;
  const dist = (l) => (l ? Math.abs(price / l.price - 1) * 100 : null);
  // A target the price has already reached: named in the row's words, since the track runs on to the next one.
  const reached = active.filter((l) => l.price <= price && ABOVE.has(l.type)).sort((a, b) => b.price - a.price)[0] ?? null;
  return { below: under, above: over, belowPct: dist(under), abovePct: dist(over), reached };
}

/**
 * Command view: one row per holding with a price and at least one level around it, nearest to a level first. The
 * price is the one the scan valued the holding at.
 */
export function levelTracksPanel({ state, scan }) {
  const rows = [];
  for (const [ticker, pos] of Object.entries(state?.positions ?? {})) {
    const price = scan?.positions?.[ticker]?.priced?.price;
    if (!isNum(price)) continue;
    const b = bracket(pos.levels, price);
    if (!b.below && !b.above) continue;
    rows.push({ ticker, pos, price, ...b, nearest: b.reached ? 0 : Math.min(b.belowPct ?? Infinity, b.abovePct ?? Infinity) });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => a.nearest - b.nearest);
  const p = panel('Distance to levels', 'nearest first');
  const list = el('ul', { class: 'ltrack-list' });
  for (const r of rows) {
    const side = (l, pctAway, word) => (l ? `${pctAway.toFixed(1)}% ${word} ${SHORT[l.type] ?? l.type} ${l.price}` : null);
    const words = [r.reached ? `at or past target ${r.reached.price}` : null, side(r.below, r.belowPct, 'above'), side(r.above, r.abovePct, 'below')].filter(Boolean).join(' · ');
    const track = levelTrack({ price: r.price, below: r.below ? { price: r.below.price, name: r.below.id, type: r.below.type } : null, above: r.above ? { price: r.above.price, name: r.above.id, type: r.above.type } : null, gav: r.pos.gav });
    list.appendChild(el('li', { class: `ltrack-row${r.nearest <= 3 ? ' is-near' : ''}` }, [
      el('a', { class: 'ltrack-name', attrs: { href: `#/p/${encodeURIComponent(r.ticker)}` } }, [text('span', r.ticker)]),
      el('div', { class: 'ltrack-cell' }, [
        el('div', { class: 'ltrack-scale', attrs: { 'aria-hidden': 'true' } }, [text('span', r.below ? String(r.below.price) : ''), text('span', String(r.price), { class: 'ltrack-now' }), text('span', r.above ? String(r.above.price) : '')]),
        track,
        text('p', `${r.price} ${r.pos.currency} · ${words}`, { class: 'ltrack-words' }),
      ].filter(Boolean)),
    ]));
  }
  p.appendChild(list);
  p.appendChild(text('p', 'Left end: the nearest stop, invalidation or add level under the price. Right end: the nearest target over it. The small tick is the average cost.', { class: 'muted chart-caption' }));
  return p;
}

const LEVEL_CLS = { exit: 'is-exit', invalidation: 'is-exit', trim: 'is-trim', buy: 'is-buy', add: 'is-buy', watchpoint: 'is-watch' };

/** A dossier's price at each close, with its active levels and average cost drawn across. Null without a series. */
export function priceChartPanel({ ticker, levels, gav = null, currency, series }) {
  const all = series?.prices?.[ticker];
  if (!Array.isArray(all) || all.filter(isNum).length < 2) return null;
  const p = panel('Price and levels', 'each close');
  const body = el('div', { class: 'visual-body' });
  const draw = (count) => {
    while (body.firstChild) body.removeChild(body.firstChild);
    const from = Number.isFinite(count) ? Math.max(0, all.length - count) : 0;
    const values = all.slice(from);
    const sessions = series.sessions.slice(from);
    const shown = values.filter(isNum);
    const lo = Math.min(...shown);
    const hi = Math.max(...shown);
    // A level far outside the drawn prices would flatten the line, so only levels within reach of the range are drawn.
    const reach = (hi - lo || hi) * 1.6;
    const near = (v) => v >= lo - reach && v <= hi + reach;
    const marks = (levels ?? []).filter((l) => l.status === 'active' && isNum(l.price) && near(l.price)).map((l) => ({ value: l.price, name: `${SHORT[l.type] ?? l.type} ${l.price}`, cls: LEVEL_CLS[l.type] ?? '' }));
    if (isNum(gav) && near(gav)) marks.push({ value: gav, name: `cost ${gav}`, cls: 'is-gav' });
    const gaps = values.length - shown.length;
    body.appendChild(rangePicker(RANGES.filter((r) => !Number.isFinite(r.count) || r.count < all.length), count, draw));
    body.appendChild(lineChart({
      labels: sessions.map(shortDate), lines: [{ name: ticker, values, cls: 'is-a' }], marks, format: (n) => String(Number(n.toFixed(2))),
      summary: `${ticker} closes from ${shortDate(sessions[0])} to ${shortDate(sessions.at(-1))}: low ${lo}, high ${hi} ${currency}.`, height: 210,
    }));
    body.appendChild(text('p', `${shown.length} closes from ${shortDate(sessions[0])} to ${shortDate(sessions.at(-1))}: low ${lo}, high ${hi} ${currency}`
      + `${gaps ? `; ${gaps} with no confirmed price, left as a gap` : ''}.`, { class: 'muted chart-caption' }));
  };
  draw(all.length > 30 ? 30 : Infinity);
  p.appendChild(body);
  return p;
}
