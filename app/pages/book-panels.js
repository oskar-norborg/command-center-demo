// Book panels for both builds (overnight 2026-12-03): figures about the book as a whole that the real site and the
// demo both show, on the command view, whatever the visuals switch says (they are facts in text; the bars beside them
// are decoration and aria-hidden). Each panel takes the scan as the command view reads it (live, `withLiveState`)
// and the state, works its figures out with a pure function under site/app/lib/, and says how each one is worked out.
// Nothing is fetched or written, and no wording says to trade (SPEC.md Appendix B). Every stock ticker shown is a link to
// its dossier (SPEC.md §5.14, components/ticker-link.js); a fund's name stays text, since a fund has no page.

import { el, text } from '../dom.js';
import { hasScan, money, priceFigure, shortDate } from '../data.js';
import { acct as acctName, ccy } from '../../lib/base-currency.js';
import { hbarList } from '../components/charts.js';
import { bookBasisText } from '../../lib/values.js';
import { riskToStop } from '../lib/stop-risk.js';
import { exposure, fundShort } from '../lib/exposure.js';
import { drift } from '../lib/drift.js';
import { taxView } from '../lib/tax.js';
import { richText, tickerCommaList, tickerHref, tickerLink, tickerList } from '../components/ticker-link.js';

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const whole = (n) => money(Math.round(n));
const pct2 = (n) => (isNum(n) ? `${n.toFixed(2)}%` : '—');

function panel(title, note, cls) {
  return el('section', { class: `panel book-panel ${cls}` }, [
    el('div', { class: 'panel-head' }, [text('h2', title), note ? text('span', note, { class: 'panel-note' }) : null].filter(Boolean)),
  ]);
}

const stat = (label, value) => el('div', { class: 'perf-stat' }, [
  typeof label === 'string' ? text('span', label, { class: 'perf-stat-label' }) : richText('span', label, { class: 'perf-stat-label' }),
  text('span', value, { class: 'perf-stat-value' }),
]);

/** `the 1 Dec close`, or the dates when the prices come from more than one session. */
function closesWords(rows) {
  const dates = [...new Set(rows.map((r) => r.priceDate).filter(Boolean))].sort();
  if (!dates.length) return 'the scan\'s prices';
  return dates.length === 1 ? `the ${shortDate(dates[0])} close` : `closes from ${shortDate(dates[0])} to ${shortDate(dates.at(-1))}`;
}

// --- Risk to stop ----------------------------------------------------------------------------------------------------

/** `past stop: 5.6% below 288` (or `past stop: at 288`): a name whose price is at or under its stop level (the owner 2026-12-03). */
export function pastStopText(t) {
  return t.belowPct > 0 ? `past stop: ${t.belowPct.toFixed(1)}% below ${priceFigure(t.level.price)}` : `past stop: at ${priceFigure(t.level.price)}`;
}

/** The line beside the total: `2 names past stop, not counted`. */
export const pastStopCount = (n) => `${n} ${n === 1 ? 'name' : 'names'} past stop, not counted`;

/**
 * Command view: for each held stock with a stop level (its highest active exit or invalidation level), the loss in the
 * base currency if the price fell to that level, as a share of the book, and the total. Names with no stop level are
 * listed as "no exit level set". Null with no positions; a quiet line with no scan.
 */
export function stopRiskPanel({ state, scan }) {
  const positions = state?.positions ?? {};
  if (!Object.keys(positions).length) return null;
  const cur = ccy();
  const p = panel('Risk to stop', 'loss to each stop level', 'stop-risk-panel');
  if (!hasScan(scan) || !scan.book) {
    p.appendChild(text('p', 'no scan yet — risk to stop needs the scan\'s prices.', { class: 'muted' }));
    return p;
  }
  const r = riskToStop({ positions, valued: scan.positions, book: scan.book });
  const a = r.approximate ? '≈ ' : '';
  const pa = r.pctApproximate ? '≈ ' : '';
  p.appendChild(el('div', { class: 'perf-stats is-two' }, [
    stat('At risk', `${a}${whole(r.total)} ${cur}`),
    stat('Of the book', `${pa}${pct2(r.totalPct)}`),
  ]));
  if (r.through.length) p.appendChild(text('p', pastStopCount(r.through.length), { class: 'amber stop-past-count' }));
  if (r.rows.length) {
    p.appendChild(hbarList(r.rows.map((row) => ({
      label: row.ticker,
      href: tickerHref(row.ticker, state),
      value: row.amount,
      text: `${row.approximate ? '≈ ' : ''}${whole(row.amount)} ${cur}`,
      note: `${pa}${pct2(row.pct)} of book · ${row.approximate ? '≈ ' : ''}${priceFigure(row.price)} → ${row.level.type} ${priceFigure(row.level.price)} (${Math.abs(row.distancePct).toFixed(1)}% lower)`,
    })), { label: `Loss in ${cur} if each stop level is reached` }));
  }
  const lines = [];
  for (const t of r.through) {
    lines.push(richText('p', [tickerLink(t.ticker, state), `: ${pastStopText(t)} (price ${t.approximate ? '≈ ' : ''}${priceFigure(t.price)}) — condition to check on its dossier; not counted in the total.`], { class: 'amber stop-through' }));
  }
  if (r.unresolved.length) lines.push(richText('p', ['Stop level not decided yet: ', tickerList(r.unresolved.map((u) => u.ticker), state), ' — left out.'], { class: 'amber' }));
  if (r.noStop.length) lines.push(richText('p', ['No exit level set: ', tickerList(r.noStop, state), '.'], { class: 'amber stop-none' }));
  if (r.notValued.length) lines.push(richText('p', ['Not valued by this scan, left out: ', tickerList(r.notValued, state), '.'], { class: 'amber' }));
  lines.forEach((l) => p.appendChild(l));
  const valued = [...r.rows, ...r.through];
  p.appendChild(text('p', `Each line is units × (price − stop level), in ${cur}${cur === 'NOK' ? ' at the scan\'s USDNOK rate for a US name' : ''}, at ${closesWords(valued)}; the stop level is the position's highest active exit or invalidation level. A name past its stop level has no cushion left to it and is left out of the total. `
    + `The share is of the book's total (${bookBasisText(scan.book)}).${r.approximate ? ' ≈: a price is not the session\'s confirmed close.' : ''} `
    + 'Levels are judged on a daily close, so a gap past one loses more than shown; an invalidation level means re-underwrite, not an order.', { class: 'muted chart-caption' }));
  return p;
}

// --- Concentration and exposure --------------------------------------------------------------------------------------

/** The most holdings the Concentration panel lists by name; the rest are counted. */
export const TOP_HOLDINGS_SHOWN = 10;

/**
 * Command view: the holdings by share of the book (a fund is one holding), the largest holding and the largest single
 * name, the top five together, and the book by sector. A position with no `sector` shows as "sector not set"; a
 * diversified fund is shown under its bucket, never split across sectors. Null with no holdings in state.
 */
export function concentrationPanel({ state, scan }) {
  if (!Object.keys(state?.positions ?? {}).length && !(state?.portfolio?.funds ?? []).length) return null;
  const p = panel('Concentration', 'share of the book', 'concentration-panel');
  if (!hasScan(scan) || !scan.book) {
    p.appendChild(text('p', 'no scan yet — shares of the book need the scan\'s prices.', { class: 'muted' }));
    return p;
  }
  const x = exposure({ state, scan });
  const a = x.approximate ? '≈ ' : '';
  const label = (h) => (h.kind === 'fund' ? fundShort(h.label) : h.label);
  p.appendChild(el('div', { class: 'perf-stats' }, [
    stat(x.largest ? ['Largest · ', x.largest.kind === 'fund' ? label(x.largest) : tickerLink(x.largest.label, state)] : 'Largest', x.largest ? `${a}${pct2(x.largest.pct)}` : '—'),
    stat(x.largestName ? ['Largest name · ', tickerLink(x.largestName.label, state)] : 'Largest name', x.largestName ? `${a}${pct2(x.largestName.pct)}` : 'no stocks'),
    stat(`Top ${x.top5Count}`, `${a}${pct2(x.top5Pct)}`),
  ]));
  const shown = x.holdings.slice(0, TOP_HOLDINGS_SHOWN);
  p.appendChild(text('h3', 'Holdings', { class: 'brief-h' }));
  p.appendChild(hbarList(shown.map((h) => ({ label: h.label, href: h.kind === 'stock' ? tickerHref(h.key, state) : null, value: h.pct, text: `${a}${pct2(h.pct)}` })), { wide: true, max: 100, label: 'Holdings by share of the book' }));
  if (x.holdings.length > shown.length) p.appendChild(text('p', `and ${x.holdings.length - shown.length} more, each smaller.`, { class: 'muted' }));

  p.appendChild(text('h3', 'By sector', { class: 'brief-h' }));
  const sectorRows = [
    ...x.sectors.map((g) => ({ label: g.sector, value: g.pct, text: `${a}${pct2(g.pct)}`, note: tickerCommaList(g.members, state) })),
    ...x.fundBuckets.map((g) => ({ label: `Funds: ${g.bucket}`, value: g.pct, text: `${a}${pct2(g.pct)}`, note: `${g.members.join(', ')} · diversified, not split by sector` })),
    ...(x.notSet ? [{ label: 'Sector not set', value: x.notSet.pct, text: `${a}${pct2(x.notSet.pct)}`, note: tickerCommaList(x.notSet.members, state) }] : []),
    ...(x.cash && x.cash.value > 0 ? [{ label: 'Cash', value: x.cash.pct, text: `${a}${pct2(x.cash.pct)}`, note: null }] : []),
  ];
  p.appendChild(hbarList(sectorRows, { wide: true, max: 100, label: 'The book by sector' }));
  if (x.notSet) p.appendChild(richText('p', ['Sector not set: ', tickerList(x.notSet.members, state), `. Add \`sector:\` (a GICS sector) to ${x.notSet.members.length === 1 ? 'its position file' : 'their position files'} to place ${x.notSet.members.length === 1 ? 'it' : 'them'}.`], { class: 'amber sector-unset' }));
  if (x.notValued.length) p.appendChild(richText('p', ['Not valued by this scan, left out: ', tickerList(x.notValued, state), '.'], { class: 'amber' }));
  p.appendChild(text('p', `Each share is the holding's value over the book's total, as the Holdings panel values it (${bookBasisText(scan.book)}${x.approximate ? '; ≈ while the book is approximate' : ''}). `
    + 'A fund counts as one holding. A stock\'s sector is the GICS sector in its file; a fund sits in a sector only when its file names one, otherwise under its bucket, since its own holdings are not looked through. The largest name is the largest stock.', { class: 'muted chart-caption' }));
  return p;
}

// --- Target allocation and drift ---------------------------------------------------------------------------------------

/** The one line the panel shows when portfolio.yaml has no `targets` block. */
export const NO_TARGETS_HINT = 'Add a `targets:` block to portfolio.yaml, one line per class: `- { id: bonds, target_pct: 15, band_pp: 3, members: [fund-id] }` (members: fund ids, tickers, `stocks`, `cash`; targets add up to 100).';

const signedPp2 = (n) => (isNum(n) ? `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)} pp` : '—');

/** One class: name and drift, a track with the band and the target tick, and the figures in words. */
function driftRow(c, a, cur, scale, state) {
  const at = (v) => `${Math.max(0, Math.min(100, (v / scale) * 100)).toFixed(2)}%`;
  const track = el('div', { class: 'drift-track', attrs: { 'aria-hidden': 'true' } }, [
    isNum(c.band) ? el('span', { class: 'drift-band', attrs: { style: `left:${at(Math.max(0, c.target - c.band))};width:${at(Math.min(c.band * 2, c.target + c.band))}` } }) : null,
    isNum(c.current) ? el('span', { class: `drift-fill${c.outside ? ' is-outside' : ''}`, attrs: { style: `width:${at(c.current)}` } }) : null,
    el('span', { class: 'drift-target', attrs: { style: `left:${at(c.target)}` } }),
  ].filter(Boolean));
  const trade = isNum(c.trade) && Math.round(c.trade) !== 0
    ? `trade to consider: ${a}${whole(Math.abs(c.trade))} ${cur} ${c.trade > 0 ? 'into' : 'out of'} this class`
    : isNum(c.trade) ? 'at target' : null;
  return el('li', { class: `drift-row${c.outside ? ' is-outside' : ''}` }, [
    el('div', { class: 'drift-head' }, [
      text('span', c.label, { class: 'drift-name' }),
      c.outside ? text('span', 'drift alert', { class: 'chip hud-chip hud-chip-amber drift-alert' }) : null,
      text('span', signedPp2(c.driftPp), { class: `drift-pp${c.outside ? ' amber' : ''}` }),
    ].filter(Boolean)),
    track,
    richText('p', [`${a}${pct2(c.current)} against ${c.target}%${isNum(c.band) ? ` ± ${c.band}` : ', no band'} · `, c.members.length ? tickerCommaList(c.members.map(fundShort), state) : 'no members held'], { class: 'drift-words' }),
    trade ? text('p', trade, { class: `drift-trade${c.outside ? ' amber' : ' muted'}` }) : null,
  ].filter(Boolean));
}

/**
 * Command view: each target class's weight against its target, the drift in percentage points, a "drift alert" when
 * outside its band, and the trade that would bring it back to target ("trade to consider"). With no `targets` block,
 * "No targets set" and the one line that adds them. Null with nothing held.
 */
export function targetsPanel({ state, scan }) {
  if (!state?.portfolio) return null;
  const cur = ccy();
  const p = panel('Targets', 'weight against target', 'targets-panel');
  const d = drift({ state, scan });
  if (!d) {
    p.appendChild(text('p', 'No targets set.', { class: 'targets-none' }));
    p.appendChild(text('p', NO_TARGETS_HINT, { class: 'muted targets-hint' }));
    return p;
  }
  if (!hasScan(scan) || !scan.book) {
    p.appendChild(text('p', 'no scan yet — weights against target need the scan\'s prices.', { class: 'muted' }));
    return p;
  }
  const a = d.approximate ? '≈ ' : '';
  const biggest = [...d.classes].filter((c) => isNum(c.driftPp)).sort((x, y) => Math.abs(y.driftPp) - Math.abs(x.driftPp))[0];
  p.appendChild(el('div', { class: 'perf-stats is-two' }, [
    stat('Outside band', `${d.outside} of ${d.classes.length}`),
    stat(biggest ? `Largest drift · ${fundShort(biggest.label)}` : 'Largest drift', biggest ? `${a}${signedPp2(biggest.driftPp)}` : '—'),
  ]));
  const scale = Math.max(...d.classes.map((c) => Math.max(isNum(c.current) ? c.current : 0, c.target + (isNum(c.band) ? c.band : 0)))) * 1.1 || 100;
  p.appendChild(el('ul', { class: 'drift-list', attrs: { 'aria-label': 'Weight of each target class against its target' } }, d.classes.map((c) => driftRow(c, a, cur, scale, state))));
  if (d.unassigned.length) p.appendChild(richText('p', ['In no target class, left out of the drift: ', tickerList(d.unassigned.map((u) => fundShort(u.label)), state), '.'], { class: 'amber' }));
  if (d.missing.length) p.appendChild(richText('p', ['No value in this scan, counted as 0: ', tickerList(d.missing.map((m) => fundShort(m.label)), state), ' (≈).'], { class: 'amber' }));
  p.appendChild(text('p', `A class's weight is its holdings' value over the book's total (${bookBasisText(scan.book)}); drift is weight minus target, in percentage points, and a drift alert means it is outside its ± band. `
    + `The trade to consider is the target share of today's book minus the class's value, in ${cur}, before fees and tax; across all classes these add up to zero. A figure to check against the plan, not an order.`, { class: 'muted chart-caption' }));
  return p;
}

// --- Tax view ------------------------------------------------------------------------------------------------------------

/** The flag on a position or fund at a loss in a taxable account: a fact, in these words, never advice. */
export const TAXABLE_LOSS_FLAG = 'unrealised loss in a taxable account';

const signedMoneyWhole = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${whole(Math.abs(n))}`;

/**
 * Command view: unrealised gain or loss on each position and fund, units × (price − GAV), under its account's kind
 * (taxable, sheltered), with each kind's gains, losses and net. A holding at a loss in a taxable account is flagged
 * "unrealised loss in a taxable account". No tax rate and no advice. Null with nothing held.
 */
export function taxPanel({ state, scan }) {
  if (!Object.keys(state?.positions ?? {}).length && !(state?.portfolio?.funds ?? []).length) return null;
  const cur = ccy();
  const p = panel('Tax view', 'unrealised, by account kind', 'tax-panel');
  if (!hasScan(scan) || !scan.book) {
    p.appendChild(text('p', 'no scan yet — unrealised gains need the scan\'s prices.', { class: 'muted' }));
    return p;
  }
  const t = taxView({ state, scan });
  // ≈ goes where it belongs: on a line whose price or cost is approximate, on a kind's figures when one of its lines
  // is, and everywhere when the book itself is approximate.
  const bookA = scan.book.approximate === true;
  const kindA = (kind) => (bookA || t.kinds[kind].approximate ? '≈ ' : '');
  p.appendChild(el('div', { class: 'perf-stats is-two' }, [
    stat('Taxable · net', `${kindA('taxable')}${signedMoneyWhole(t.kinds.taxable.net)} ${cur}`),
    stat('Sheltered · net', `${kindA('sheltered')}${signedMoneyWhole(t.kinds.sheltered.net)} ${cur}`),
  ]));
  for (const kind of ['taxable', 'sheltered']) {
    const g = t.kinds[kind];
    if (!g.accounts.length && !g.rows.length) continue;
    const names = g.accounts.map((id) => (acctName(id) === id ? id : `${acctName(id)} (${id})`)).join(', ');
    p.appendChild(text('h3', `${kind === 'taxable' ? 'Taxable' : 'Sheltered'}${names ? ` · ${names}` : ''}`, { class: 'brief-h' }));
    if (!g.rows.length) { p.appendChild(text('p', 'Nothing held.', { class: 'muted' })); continue; }
    const multi = new Set((state.portfolio?.funds ?? []).filter((f) => Object.keys(f.units ?? {}).length > 1).map((f) => f.id));
    p.appendChild(hbarList(g.rows.map((r) => {
      const pa = r.approximate ? '≈ ' : '';                                       // the price is not the confirmed close
      const ra = pa || r.basis === 'today-rate' || bookA ? '≈ ' : '';
      const flag = kind === 'taxable' && r.pnl < 0 ? ` · ${TAXABLE_LOSS_FLAG}` : '';
      const pctText = isNum(r.pnlPct) ? ` · ${r.pnlPct > 0 ? '+' : ''}${r.pnlPct.toFixed(1)}%` : '';
      const how = r.basis === 'journal'
        ? `${r.units} × ${pa}${priceFigure(r.price)} ${r.currency} at today's rate − ${whole(r.costBase)} ${cur} cost from the journal`
        : `${r.units} × (${pa}${priceFigure(r.price)} − ${priceFigure(r.gav)})${r.currency && r.currency !== cur ? ` ${r.currency}` : ''}${r.basis === 'today-rate' ? ' · ≈ at today\'s rate' : ''}`;
      return {
        label: r.kind === 'fund' ? fundShort(r.label) : r.label,
        href: r.kind === 'stock' ? tickerHref(r.key, state) : null,
        value: r.pnl,
        text: `${ra}${signedMoneyWhole(r.pnl)} ${cur}`,
        note: `${how}${pctText}${r.kind === 'fund' && multi.has(r.key.split(':')[0]) ? ` · ${acctName(r.account)} units` : ''}${flag}`,
      };
    }), { diverging: true, wide: true, label: `Unrealised gain or loss in ${kind} accounts` }));
    const a = kindA(kind);
    p.appendChild(text('p', `Gains ${a}${signedMoneyWhole(g.gain)}, losses ${a}${signedMoneyWhole(g.loss)}, net ${a}${signedMoneyWhole(g.net)} ${cur}.`, { class: 'tax-sum' }));
  }
  if (t.lossesTaxable.length) {
    const parts = ['Unrealised loss in a taxable account: '];
    t.lossesTaxable.forEach((r, i) => {
      if (i) parts.push(i === t.lossesTaxable.length - 1 ? ' and ' : ', ');
      parts.push(r.kind === 'fund' ? fundShort(r.label) : tickerLink(r.label, state), ` ${signedMoneyWhole(r.pnl)} ${cur}`);
    });
    p.appendChild(richText('p', [...parts, '.'], { class: 'amber tax-loss-flag' }));
  }
  if (t.notValued.length) p.appendChild(richText('p', ['No price or no GAV, left out: ', tickerList(t.notValued, state), '.'], { class: 'amber' }));
  const fx = t.basis.journal.length || t.basis.todayRate.length;
  const allRows = [...t.kinds.taxable.rows, ...t.kinds.sheltered.rows];
  const nameOf = (key) => { const r = allRows.find((x) => x.key === key); return r ? (r.kind === 'fund' ? fundShort(r.label) : r.label) : key; };
  const journalNames = t.basis.journal.map(nameOf);
  const rateNames = [...new Set(t.basis.todayRate.map(nameOf))];
  p.appendChild(richText('p', [`Each line is units × (price − GAV), the average cost copied from the broker, in ${cur}. `,
    ...(fx ? [`A holding priced in another currency is valued at today's rate; a stock's cost is the ${cur} its buys and adds cost, from the journal (each contract note's amount plus fees, at average cost), where the journal has every trade`,
      ...(journalNames.length ? [' (', tickerList(journalNames, state), ')'] : []), '. ',
      `Where it does not (an opening balance has no ${cur} amount), and for a fund, the cost is units × GAV at today's rate, marked "≈ at today's rate"`,
      ...(rateNames.length ? [' (', tickerList(rateNames, state), ')'] : []), ': not the tax cost, which uses the rate on the day it was bought. '] : []),
    'A fund held in two accounts has a line for each, with that account\'s units and GAV. Grouped by each account\'s kind in portfolio.yaml. Unrealised: nothing here has been sold. No tax rate is applied.'], { class: 'muted chart-caption' }));
  return p;
}
