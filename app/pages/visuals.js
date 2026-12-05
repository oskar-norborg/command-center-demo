// Experimental visuals (2026-11-16): the panels built from components/charts.js. On in the demo build, off on the
// real site until Settings turns them on (`visualsOn`). They only display: every point is a published scan figure
// from data/history.json and data/series.json; a "change since the first close shown" is the one thing worked out
// here, so that the book and a fund can share an axis, and each caption says so. The return and drawdown panels
// (demo v2) draw data/returns.json, worked out at build time, and compute nothing.

import { el, text } from '../dom.js';
import { dateLabeller, money, priceFigure, shortDate } from '../data.js';
import { ccy } from '../../lib/base-currency.js';
import { changeFromFirst, eventList, hbarList, levelTrack, lineChart, rangePicker } from '../components/charts.js';
import { MOVE_STEPS, treemap } from '../components/treemap.js';
import { COMPARE_MAX, compareCaption, compareEligibility, compareLine } from '../lib/compare.js';

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const signedPct = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
const panel = (title, note) => el('section', { class: 'panel visual-panel' }, [
  el('div', { class: 'panel-head' }, [text('h2', title), note ? text('span', note, { class: 'panel-note' }) : null].filter(Boolean)),
]);

const RANGES = [{ label: '10 closes', count: 10 }, { label: '30', count: 30 }, { label: 'All', count: Infinity }];

// --- Compare (SPEC.md §5.14, 2026-12-04) -------------------------------------------------------------------------
// A row of chips under the main chart's range picker, one per held stock (funds are not positions and have none). Up to
// two picked stocks each add a dashed line: the stock's price change from the first close in the range with a price
// (lib/compare.js), lined up by session date, with gaps where series.json has no price. The picks live as long as the
// panel (they survive a range change) and are not stored.

/**
 * @param {object} state   state.json
 * @param {object} series  series.json
 * @returns {{render: (sessions: string[], redraw: (focus?: string) => void) => {node: HTMLElement|null, lines: object[], captions: HTMLElement[], summary: string}}}
 */
export function compareControls(state, series) {
  const tickers = Object.keys(state?.positions ?? {}).sort((a, b) => a.localeCompare(b, 'en'));
  let picks = [];
  return {
    render(sessions, redraw) {
      if (!tickers.length) return { node: null, lines: [], captions: [], summary: '' };
      const elig = Object.fromEntries(tickers.map((t) => [t, compareEligibility(sessions, series, t)]));
      // A pick with fewer than two prices in the new range is dropped; the others stay.
      picks = picks.filter((t) => elig[t]?.ok);
      const node = el('div', { class: 'chart-compare', attrs: { role: 'group', 'aria-label': `Compare a held stock's price (up to ${COMPARE_MAX})` } }, [
        text('span', `Compare a stock's price · up to ${COMPARE_MAX}`, { class: 'chart-compare-h', attrs: { 'aria-hidden': 'true' } }),
      ]);
      for (const t of tickers) {
        const at = picks.indexOf(t);
        const on = at >= 0;
        const full = !on && picks.length >= COMPARE_MAX;
        const b = text('button', t, { class: `chart-chip${on ? ` is-on ${at === 0 ? 'is-c' : 'is-d'}` : ''}`, attrs: { type: 'button', 'aria-pressed': String(on), 'data-ticker': t } });
        if (!elig[t].ok) { b.disabled = true; b.title = elig[t].reason; }
        else if (full) { b.disabled = true; b.title = `${COMPARE_MAX} stocks already compared: take one off first`; }
        b.addEventListener('click', () => {
          picks = on ? picks.filter((x) => x !== t) : [...picks, t].slice(0, COMPARE_MAX);
          redraw(t);
        });
        node.appendChild(b);
      }
      const lines = [];
      const words = [];
      picks.forEach((t, i) => {
        const line = compareLine(sessions, series, t);
        lines.push({ name: `${t} price`, values: line.values, cls: i === 0 ? 'is-c' : 'is-d' });
        const last = line.values.filter(isNum).at(-1);
        const gaps = line.values.length - line.count;
        words.push(`${t} price ${isNum(last) ? signedPct(last) : '—'} from its first close in the range${gaps ? `, ${gaps} close${gaps === 1 ? '' : 's'} with no price left as a gap` : ''}`);
      });
      const captions = picks.map((t) => text('p', compareCaption(t), { class: 'muted chart-caption chart-compare-note' }));
      return { node, lines, captions, summary: words.length ? ` Compared, dashed: ${words.join('; ')}; price change only, no dividends.` : '' };
    },
  };
}

/** After a redraw from a chip, focus goes back to that chip (the body was rebuilt). */
const refocus = (body, ticker) => {
  if (!ticker) return;
  const chip = [...body.querySelectorAll('.chart-chip')].find((b) => b.dataset.ticker === ticker);
  if (chip && !chip.disabled) chip.focus();
};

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
  const compare = compareControls(state, series);
  let shown = history.length > 30 ? 30 : Infinity;
  const draw = (count, focusTicker = null) => {
    shown = count;
    while (body.firstChild) body.removeChild(body.firstChild);
    const rows = Number.isFinite(count) ? history.slice(-count) : history;
    const book = changeFromFirst(rows.map((r) => r.total_nok));
    const lines = [{ name: 'Book', values: book, cls: 'is-a' }];
    const fundRaw = rows.map((r) => navBySession.get(r.session) ?? null);
    if (bench && fundRaw.filter(isNum).length >= 2) lines.push({ name: bench.name, values: changeFromFirst(fundRaw), cls: 'is-b' });
    const fundLast = lines[1]?.values.filter(isNum).at(-1);
    const cmp = compare.render(rows.map((r) => r.session), (t) => draw(shown, t));
    const first = rows[0];
    const last = rows.at(-1);
    const lastBook = book.at(-1);
    const summary = `Book value from ${shortDate(first.session)} to ${shortDate(last.session)}: ${money(first.total_nok)} to ${money(last.total_nok)} ${ccy()}.${cmp.summary}`;
    body.appendChild(rangePicker(RANGES.filter((r) => !Number.isFinite(r.count) || r.count < history.length), count, (c) => draw(c)));
    if (cmp.node) body.appendChild(cmp.node);
    body.appendChild(lineChart({ labels: rows.map((r) => shortDate(r.session)), lines: [...lines, ...cmp.lines], format: signedPct, summary, height: 190 }));
    body.appendChild(text('p',
      `Book ${money(first.total_nok)} → ${money(last.total_nok)} ${ccy()} over ${rows.length} closes (${isNum(lastBook) ? signedPct(lastBook) : '—'})`
      + `${isNum(fundLast) ? `; ${bench.name} ${signedPct(fundLast)} over the same closes` : ''}. `
      + 'The book line includes money moved in or out, so it is not a return.', { class: 'muted chart-caption' }));
    for (const c of cmp.captions) body.appendChild(c);
    refocus(body, focusTicker);
  };
  draw(shown);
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
export function returnChartPanel({ returns, state, series }) {
  if (!usableReturns(returns)) return null;
  const bench = returns.benchmark.short;
  const total = returns.total_return === true;
  const p = panel(`Return vs ${bench}`, total ? 'total return, time-weighted' : 'time-weighted');
  p.classList.add('perf-panel');
  const body = el('div', { class: 'visual-body' });
  const compare = compareControls(state, series);
  let shownId = 'all';
  const draw = (id, focusTicker = null) => {
    shownId = id;
    while (body.firstChild) body.removeChild(body.firstChild);
    const range = returns.ranges.find((r) => r.id === id) ?? returns.ranges.at(-1);
    const sessions = returns.sessions.slice(range.start);
    const from = sessions[0];
    const to = sessions.at(-1);
    const cmp = compare.render(sessions, (t) => draw(shownId, t));
    body.appendChild(rangePicker(returns.ranges.map((r) => ({ label: r.label, count: r.id })), range.id, (r) => draw(r)));
    if (cmp.node) body.appendChild(cmp.node);
    body.appendChild(el('div', { class: 'perf-stats' }, [
      stat('Book', signedPct2(range.book_pct), signCls(range.book_pct)),
      stat(bench, signedPct2(range.bench_pct), signCls(range.bench_pct)),
      stat(`vs ${bench}`, isNum(range.excess_pp) ? `${range.excess_pp > 0 ? '+' : range.excess_pp < 0 ? '−' : ''}${Math.abs(range.excess_pp).toFixed(1)} pp` : '—', signCls(range.excess_pp)),
    ]));
    const summary = `${total ? 'Total return, time-weighted, with dividends reinvested,' : 'Time-weighted return'} from ${dayYear(from)} to ${dayYear(to)}: book ${signedPct2(range.book_pct)}, ${bench} ${signedPct2(range.bench_pct)}.`;
    // The model's trades in this range, as markers on the chart and as links under it (demo v3).
    const words = { buy: 'Bought', add: 'Added to', trim: 'Trimmed', sell: 'Sold' };
    const trades = (returns.trades ?? []).filter((t) => words[t.action] && returns.sessions.indexOf(t.session) >= range.start);
    const day = dateLabeller(from, to);   // the year too, when the range crosses one
    const events = trades.map((t) => ({
      index: returns.sessions.indexOf(t.session) - range.start,
      label: `${words[t.action]} ${t.ticker} · ${day(t.session)}`,
      href: `#/journal/${encodeURIComponent(t.id)}`,
      cls: t.action === 'trim' || t.action === 'sell' ? 'is-sell' : 'is-buy',
    }));
    const chart = lineChart({
      labels: sessions.map(day),
      lines: [{ name: 'Book', values: range.book, cls: 'is-a' }, { name: bench, values: range.bench, cls: 'is-b' }, ...cmp.lines],
      format: signedPct, summary: `${summary}${trades.length ? ` ${trades.length} trade${trades.length === 1 ? '' : 's'} marked, listed under the chart.` : ''}${cmp.summary}`, height: 210, events,
    });
    body.appendChild(chart);
    const list = eventList(chart, events, 'Trades in this range');
    if (list) body.appendChild(list);
    const opening = range.start === 0 ? `Since the book opened on ${dayYear(from)}` : `From the ${dayYear(from)} close to the ${dayYear(to)} close`;
    const approx = (returns.approximate_sessions ?? []).filter((d) => d >= from).length;
    body.appendChild(text('p', `${opening}: the book ${signedPct2(range.book_pct)}, ${bench} ${signedPct2(range.bench_pct)}, ${ppWords(range.excess_pp, bench)}. `
      + `${returns.basis ?? ''}${approx ? ` ${approx} close${approx === 1 ? '' : 's'} had a holding with no price and count${approx === 1 ? 's' : ''} it flat (≈).` : ''}`, { class: 'muted chart-caption' }));
    for (const c of cmp.captions) body.appendChild(c);
    refocus(body, focusTicker);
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
  const day = dateLabeller(returns.sessions[0], returns.sessions.at(-1));   // the year too, when the sessions cross one
  body.appendChild(el('div', { class: 'perf-stats' }, [
    stat('Deepest', deep ? signedPct2(deep.pct) : '0.0%', deep ? 'is-down' : ''),
    stat('On', deep ? shortDate(deep.session) : '—'),   // the tile is too narrow for a year at 360px; the chart label and caption carry it
    stat('Now', signedPct2(dd.current_pct), signCls(dd.current_pct)),
  ]));
  const at = deep ? returns.sessions.indexOf(deep.session) : -1;
  const points = at >= 0 ? [{ index: at, value: deep.pct, label: `${signedPct(deep.pct)} · ${day(deep.session)}`, cls: 'is-trough' }] : [];
  const lines = [{ name: 'Book', values: dd.book, cls: 'is-a' }];
  if (Array.isArray(dd.bench) && dd.bench.length === dd.book.length) lines.push({ name: bench, values: dd.bench, cls: 'is-b' });
  const summary = deep
    ? `Drawdown since ${dayYear(returns.inception)}: deepest ${signedPct(deep.pct)} on ${dayYear(deep.session)}, from the ${dayYear(deep.peak_session)} peak; now ${signedPct2(dd.current_pct)}.`
    : `Drawdown since ${dayYear(returns.inception)}: the book has not closed below a previous peak.`;
  body.appendChild(lineChart({ labels: returns.sessions.map(day), lines, format: signedPct, summary, height: 170, points, fillTo: 0 }));
  const recovered = deep?.recovered_session ? `back at that peak on ${dayYear(deep.recovered_session)}` : 'not back at that peak yet';
  const bd = dd.bench_deepest;
  body.appendChild(text('p', deep
    ? `The book's deepest fall from a peak since it opened: ${signedPct(deep.pct)}, from the ${dayYear(deep.peak_session)} close to the ${dayYear(deep.session)} close; ${recovered}.`
      + `${bd ? ` ${bench}'s deepest: ${signedPct(bd.pct)} (${bd.peak_session.slice(0, 4) === bd.session.slice(0, 4) ? shortDate(bd.peak_session) : dayYear(bd.peak_session)} to ${dayYear(bd.session)}).` : ''} Measured on the time-weighted ${returns.total_return ? 'total-return ' : ''}line, so money moved in or out is not a fall${returns.total_return ? ' and a dividend going ex is not one either' : ''}.`
    : `The book has not closed below a previous peak since it opened on ${dayYear(returns.inception)}.`, { class: 'muted chart-caption' }));
  p.appendChild(body);
  return p;
}

/** `+1.23 pp`, the way the attribution bars read. */
const signedPp = (n) => (isNum(n) ? `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)} pp` : '—');

/**
 * Command view (demo v3): each holding's points of the book's return over the chosen range, largest first, with a line
 * that confirms they add up to the book's return. Every figure is the build's (scripts/build-returns.js
 * `contributions`). Null without them.
 */
export function attributionPanel({ returns }) {
  if (!usableReturns(returns) || !returns.ranges.some((r) => Array.isArray(r.contributions) && r.contributions.length)) return null;
  const p = panel('Return by holding', 'points of the book\'s return');
  p.classList.add('perf-panel', 'attribution-panel');
  const body = el('div', { class: 'visual-body' });
  const draw = (id) => {
    while (body.firstChild) body.removeChild(body.firstChild);
    const range = returns.ranges.find((r) => r.id === id) ?? returns.ranges.at(-1);
    const from = returns.sessions[range.start];
    const to = returns.sessions.at(-1);
    body.appendChild(rangePicker(returns.ranges.map((r) => ({ label: r.label, count: r.id })), range.id, draw));
    const rows = (range.contributions ?? []).map((c) => ({ label: c.label, value: c.pp, text: signedPp(c.pp) }));
    body.appendChild(hbarList(rows, { diverging: true, label: `Contribution to the book's return by holding, ${dayYear(from)} to ${dayYear(to)}` }));
    const sum = range.contrib_sum_pp;
    const gap = isNum(sum) && isNum(range.book_pct) ? Math.round(Math.abs(sum - range.book_pct) * 100) / 100 : null;
    body.appendChild(text('p', `The bars add up to ${signedPp(sum)}; the book returned ${isNum(range.book_pct) ? `${range.book_pct > 0 ? '+' : range.book_pct < 0 ? '−' : ''}${Math.abs(range.book_pct).toFixed(2)}%` : '—'} over the range`
      + `${gap ? ` (the ${gap.toFixed(2)} gap is rounding)` : ''}.`, { class: 'attribution-check' }));
    body.appendChild(text('p', `${range.start === 0 ? `Since the book opened on ${dayYear(from)}` : `From the ${dayYear(from)} close to the ${dayYear(to)} close`}. `
      + 'Each day, a holding\'s gain (dividends included) as a share of the whole book at the close before, compounded with the book\'s own growth, so the bars add up to its return. A holding counts only while held; cash earns nothing.', { class: 'muted chart-caption' }));
  };
  draw('all');
  p.appendChild(body);
  return p;
}

/**
 * Command view (demo v3): four risk figures for the book and the benchmark side by side, over a range of at least
 * 60 closes, each with a line saying how it is worked out. Every figure is the build's (scripts/build-returns.js
 * `riskStats`). Null without them.
 */
export function riskPanel({ returns }) {
  if (!usableReturns(returns) || !Array.isArray(returns.risk) || !returns.risk.length) return null;
  const bench = returns.benchmark.short;
  const p = panel('Risk', `book and ${bench}`);
  p.classList.add('perf-panel', 'risk-panel');
  const body = el('div', { class: 'visual-body' });
  const pct = (n) => (isNum(n) ? `${n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%` : '—');
  const num = (n) => (isNum(n) ? `${n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}` : '—');
  const draw = (id) => {
    while (body.firstChild) body.removeChild(body.firstChild);
    const r = returns.risk.find((x) => x.id === id) ?? returns.risk.at(-1);
    const from = returns.sessions[r.start];
    const to = returns.sessions.at(-1);
    body.appendChild(rangePicker(returns.risk.map((x) => ({ label: x.label, count: x.id })), r.id, draw));
    const rate = returns.risk_free && isNum(r.rf_pct)
      ? `The T-bill (${returns.risk_free.symbol}) averaged ${r.rf_pct.toFixed(1)}% a year over the range.`
      : 'Not shown: the T-bill rate was not fetched for this build.';
    const tiles = [
      ['Volatility', 'volatility', pct, 'How far daily returns swing: their standard deviation × √252, for a year.'],
      ['Sharpe ratio', 'sharpe', num, `Return above the T-bill for each unit of volatility: average daily excess × 252 ÷ (its standard deviation × √252). ${rate}`],
      [`Beta vs ${bench}`, 'beta', num, `How much the book moves with ${bench}: covariance of daily returns ÷ ${bench}'s variance. 1 moves in step; ${bench} is 1 by definition.`],
      ['Max drawdown', 'max_drawdown', pct, 'The deepest fall below a running peak within the range, close to close.'],
    ];
    body.appendChild(el('div', { class: 'risk-tiles' }, tiles.map(([title, key, fmt, how]) => el('div', { class: 'risk-tile' }, [
      text('h3', title, { class: 'risk-title' }),
      el('dl', { class: 'risk-pair' }, [
        text('dt', 'Book'), text('dd', fmt(r.book?.[key]), { class: 'risk-book' }),
        text('dt', bench), text('dd', fmt(r.bench?.[key]), { class: 'risk-bench' }),
      ]),
      text('p', how, { class: 'risk-how' }),
    ]))));
    const short = returns.ranges.filter((x) => !returns.risk.some((y) => y.id === x.id)).map((x) => x.label);
    body.appendChild(text('p', `From ${r.days} daily total returns, the ${dayYear(from)} close to the ${dayYear(to)} close.`
      + `${short.length ? ` ${listOf(short)} ${short.length === 1 ? 'is' : 'are'} too short for these figures (fewer than 60 closes).` : ''} Past figures from a model book; they predict nothing.`, { class: 'muted chart-caption' }));
  };
  draw('all');
  p.appendChild(body);
  return p;
}

const listOf = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/**
 * Command view (demo v3): the book at its newest close as a treemap, each holding sized by its share and coloured by
 * its move on the day, cash its own tile. Every figure is the build's (scripts/build-returns.js `allocationOf`). Null
 * without it.
 */
export function allocationPanel({ returns, state }) {
  const a = returns?.allocation;
  if (!a || !Array.isArray(a.items) || !a.items.length) return null;
  const cur = ccy();
  const p = panel('Allocation', `${shortDate(a.session)} close`);
  p.classList.add('allocation-panel');
  const tiles = [...a.items, ...(isNum(a.cash_pct) && a.cash_pct > 0 ? [{ key: 'cash', label: 'Cash', kind: 'cash', value: a.cash_value, weight_pct: a.cash_pct, day_pct: null }] : [])];
  const up = a.items.filter((t) => isNum(t.day_pct) && t.day_pct >= 0.5).length;
  const down = a.items.filter((t) => isNum(t.day_pct) && t.day_pct <= -0.5).length;
  const summary = `The book at the ${dayYear(a.session)} close as tiles sized by share: ${a.items.slice(0, 3).map((t) => `${t.label} ${t.weight_pct.toFixed(1)}%`).join(', ')}, and ${a.items.length - 3} more; cash ${a.cash_pct.toFixed(1)}%. ${up} up and ${down} down by half a percent or more on the day.`;
  const body = el('div', { class: 'visual-body' });
  // A selected stock's readout links to its dossier (SPEC.md §5.14); a fund or cash has no page and gets none.
  const hrefFor = (t) => (t.kind === 'position' && state?.positions?.[t.key] ? `#/p/${encodeURIComponent(t.key)}` : null);
  body.appendChild(treemap({ tiles, currency: cur, summary, hrefFor }));
  body.appendChild(el('div', { class: 'tm-legend', attrs: { 'aria-hidden': 'true' } }, [
    text('span', 'Day', { class: 'tm-legend-h' }),
    ...MOVE_STEPS.map(([step, label]) => el('span', { class: 'tm-key' }, [el('i', { class: `tm-swatch ${step}` }), label ? text('span', label) : null].filter(Boolean))),
    el('span', { class: 'tm-key' }, [el('i', { class: 'tm-swatch is-cash' }), text('span', 'cash')]),
  ]));
  body.appendChild(text('p', `Each tile is a holding's share of the book at the ${dayYear(a.session)} close; its colour is the price move on the day, green up and red down, darker past 0.5%, 1.5% and 3% (a fund against its previous close). `
    + `Cash, ${a.cash_pct.toFixed(1)}%, is the hatched tile. A tile too small for a label still answers a tap or focus.`, { class: 'muted chart-caption' }));
  p.appendChild(body);
  return p;
}

/**
 * Command view (demo v3): the dividends the model book earned over the 12 months to the newest close, by holding,
 * largest first. Every figure is the build's (scripts/build-returns.js `buildIncome`): the units the book held at the
 * close before each ex-date times the real dividend per share. Null without income data.
 */
export function dividendIncomePanel({ returns }) {
  const inc = returns?.income;
  if (!inc || !Array.isArray(inc.by_holding) || !isNum(inc.total)) return null;
  const cur = ccy();
  const wholeMoney = (n) => Math.round(n).toLocaleString('en-US');
  const payments = inc.by_holding.reduce((sum, h) => sum + (h.payments?.length ?? 0), 0);
  const window = inc.since_inception ? `since the book opened on ${dayYear(inc.from)}` : `in the 12 months to ${dayYear(inc.to)}`;
  const p = panel('Dividend income', inc.since_inception ? 'since the book opened' : 'trailing 12 months');
  p.classList.add('perf-panel', 'income-panel');
  const body = el('div', { class: 'visual-body' });
  body.appendChild(el('div', { class: 'perf-stats is-two' }, [
    stat('Earned', `${wholeMoney(inc.total)} ${cur}`),
    stat('Of the book', isNum(inc.yield_pct) ? `${inc.yield_pct.toFixed(1)}%` : '—'),
  ]));
  if (inc.by_holding.length) {
    body.appendChild(hbarList(inc.by_holding.map((h) => ({
      label: h.label,
      value: h.amount,
      text: `${wholeMoney(h.amount)} ${cur}`,
      note: `${h.payments.length} payment${h.payments.length === 1 ? '' : 's'} · last ${h.payments.at(-1).per_share} ${cur} a share`,
    })), { label: `Dividend income by holding, ${window}` }));
  } else {
    body.appendChild(text('p', `No holding went ex-dividend ${window}.`, { class: 'muted' }));
  }
  const none = Array.isArray(inc.none) && inc.none.length ? ` Paid nothing: ${inc.none.join(', ')}.` : '';
  const share = isNum(inc.yield_pct) ? `, ${inc.yield_pct.toFixed(1)}% of the book's value at the ${shortDate(inc.to)} close` : '';
  body.appendChild(text('p', `${wholeMoney(inc.total)} ${cur} in dividends ${window}${share}, from ${payments} payment${payments === 1 ? '' : 's'}. `
    + `Each payment is the model's units at the close before the ex-date times the real dividend per share; before tax.${none}`, { class: 'muted chart-caption' }));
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
    const side = (l, pctAway, word) => (l ? `${pctAway.toFixed(1)}% ${word} ${SHORT[l.type] ?? l.type} ${priceFigure(l.price)}` : null);
    const words = [r.reached ? `at or past target ${priceFigure(r.reached.price)}` : null, side(r.below, r.belowPct, 'above'), side(r.above, r.abovePct, 'below')].filter(Boolean).join(' · ');
    const track = levelTrack({ price: r.price, below: r.below ? { price: r.below.price, name: r.below.id, type: r.below.type } : null, above: r.above ? { price: r.above.price, name: r.above.id, type: r.above.type } : null, gav: r.pos.gav });
    list.appendChild(el('li', { class: `ltrack-row${r.nearest <= 3 ? ' is-near' : ''}` }, [
      el('a', { class: 'ltrack-name', attrs: { href: `#/p/${encodeURIComponent(r.ticker)}` } }, [text('span', r.ticker)]),
      el('div', { class: 'ltrack-cell' }, [
        el('div', { class: 'ltrack-scale', attrs: { 'aria-hidden': 'true' } }, [text('span', r.below ? String(priceFigure(r.below.price)) : ''), text('span', String(priceFigure(r.price)), { class: 'ltrack-now' }), text('span', r.above ? String(priceFigure(r.above.price)) : '')]),
        track,
        text('p', `${priceFigure(r.price)} ${r.pos.currency} · ${words}`, { class: 'ltrack-words' }),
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
    const day = dateLabeller(sessions[0], sessions.at(-1));   // the demo adds the year to a range that crosses one
    const lo = Math.min(...shown);
    const hi = Math.max(...shown);
    // A level far outside the drawn prices would flatten the line, so only levels within reach of the range are drawn.
    const reach = (hi - lo || hi) * 1.6;
    const near = (v) => v >= lo - reach && v <= hi + reach;
    const marks = (levels ?? []).filter((l) => l.status === 'active' && isNum(l.price) && near(l.price)).map((l) => ({ value: l.price, name: `${SHORT[l.type] ?? l.type} ${priceFigure(l.price)}`, cls: LEVEL_CLS[l.type] ?? '' }));
    if (isNum(gav) && near(gav)) marks.push({ value: gav, name: `cost ${priceFigure(gav)}`, cls: 'is-gav' });
    const gaps = values.length - shown.length;
    body.appendChild(rangePicker(RANGES.filter((r) => !Number.isFinite(r.count) || r.count < all.length), count, draw));
    body.appendChild(lineChart({
      labels: sessions.map(day), lines: [{ name: ticker, values, cls: 'is-a' }], marks, format: (n) => String(priceFigure(Number(n.toFixed(2)))),
      summary: `${ticker} closes from ${day(sessions[0])} to ${day(sessions.at(-1))}: low ${priceFigure(lo)}, high ${priceFigure(hi)} ${currency}.`, height: 210,
    }));
    body.appendChild(text('p', `${shown.length} closes from ${day(sessions[0])} to ${day(sessions.at(-1))}: low ${priceFigure(lo)}, high ${priceFigure(hi)} ${currency}`
      + `${gaps ? `; ${gaps} with no confirmed price, left as a gap` : ''}.`, { class: 'muted chart-caption' }));
  };
  draw(all.length > 30 ? 30 : Infinity);
  p.appendChild(body);
  return p;
}
