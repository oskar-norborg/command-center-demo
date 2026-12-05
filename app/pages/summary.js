// Printable one-page summary (`#/print`, overnight 2026-12-03, SPEC.md §5.13): the book, the return against the
// benchmark where the build has returns.json, the allocation against targets, the risk to stop, and the last five
// journal decisions with their reasons. Both builds. Every figure comes from the same functions as the command view's
// panels (site/app/lib/), on the same live scan; the print styles in hud.css (`@media print`) drop the chrome and put
// it on one A4 page in black on white. Display only.

import { el, text, clear } from '../dom.js';
import { hasScan, money, shortDate } from '../data.js';
import { acct as acctName, ccy } from '../../lib/base-currency.js';
import { bookBasisText } from '../../lib/values.js';
import { riskToStop } from '../lib/stop-risk.js';
import { drift } from '../lib/drift.js';
import { NO_TARGETS_HINT, pastStopText, pastStopCount } from './book-panels.js';
import { firstLine } from './journal.js';
import { freshnessOf } from '../components/scan-age.js';

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const whole = (n) => money(Math.round(n));
const pct = (n, dp = 2) => (isNum(n) ? `${n.toFixed(dp)}%` : '—');
const signedPct = (n, dp = 1) => (isNum(n) ? `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(dp)}%` : '—');
const signedPp = (n, dp = 1) => (isNum(n) ? `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(dp)} pp` : '—');

/** The demo banner's words (main.js DEMO_BANNER), printed on the page since the banner itself is not. */
export const PRINT_DEMO_NOTE = 'Demo: a model portfolio, not my holdings. Real US companies and funds at real closing prices; the sizes, costs and trades are made up.';

/** How many journal decisions the summary lists, newest first. */
export const DECISIONS_SHOWN = 5;

const section = (title, nodes) => el('section', { class: 'panel print-sec' }, [text('h2', title), ...nodes.filter(Boolean)]);

function table(head, rows, cls = '') {
  const t = el('table', { class: `grid print-table${cls ? ` ${cls}` : ''}` });
  t.appendChild(el('tr', {}, head.map((h) => text('th', h, { attrs: { scope: 'col' } }))));
  for (const r of rows) t.appendChild(el('tr', {}, r.map((c, i) => (i === 0 ? text('th', c, { attrs: { scope: 'row' } }) : text('td', c)))));
  return el('div', { class: 'grid-scroll' }, [t]);   // scrolls sideways on a phone, as the journal's tables do
}

const DECISION_WORDS = { buy: 'bought', add: 'added', trim: 'trimmed', sell: 'sold', hold: 'held' };

/** The last `DECISIONS_SHOWN` decisions (opening balances are records, not decisions), newest first. */
export function lastDecisions(journal, n = DECISIONS_SHOWN) {
  return Object.values(journal ?? {}).filter((e) => e && e.action !== 'opening')
    .sort((a, b) => (a.date === b.date ? String(b.id).localeCompare(String(a.id)) : a.date < b.date ? 1 : -1))
    .slice(0, n);
}

/** One decision's "what": units @ price for a trade, the trigger for a hold (a watchlist hold with no account stayed out). */
function decisionWhat(e) {
  if (e.action === 'hold') return `${e.account ? 'held' : 'stayed out'}: ${e.trigger ?? ''}`.trim();
  return `${DECISION_WORDS[e.action] ?? e.action} ${e.units} @ ${e.price} ${e.currency ?? ''}`.trim();
}

/**
 * @param {HTMLElement} container
 * @param {object} data   loadData()'s result with the live scan (main.js)
 * @param {{print?: () => void}} [opts]
 */
export function renderSummary(container, data, { print = () => globalThis.print?.() } = {}) {
  clear(container);
  container.classList.add('print-summary');
  const { state, scan, returns } = data;
  const cur = ccy();
  const live = hasScan(scan) && scan.book ? scan : null;
  const closeDate = live ? String(live.run.id).slice(0, 10) : null;
  const button = el('button', { class: 'print-button', attrs: { type: 'button' }, text: 'Print' });
  button.addEventListener('click', () => print());
  container.appendChild(el('header', { class: 'print-head' }, [
    text('h1', 'Book summary'),
    text('p', closeDate ? `As at the ${shortDate(closeDate)} ${closeDate.slice(0, 4)} close.` : 'No scan yet: figures that need prices are not shown.', { class: 'muted' }),
    button,
  ]));
  // The demo banner is part of the chrome, which is not printed: the page says it itself (SPEC.md §5.11).
  if (data.config?.demo) container.appendChild(text('p', PRINT_DEMO_NOTE, { class: 'print-demo-note' }));
  // The chrome (and its overdue banner) is not printed, so a stale scan is said here, before any figure from it.
  const fresh = live ? freshnessOf(data, Date.now()) : null;
  if (fresh?.overdue) container.appendChild(text('p', `Scan overdue: the ${shortDate(fresh.expected)} close is missing, so every figure below is ${fresh.age.replace(/ ago$/, '')} old.`, { class: 'amber print-stale' }));

  // 1. The book.
  if (live) {
    const b = live.book;
    const a = b.approximate ? '≈ ' : '';
    const pnl = b.pnl?.holdings;
    container.appendChild(section('Book', [
      el('p', { class: 'print-total' }, [text('strong', `${a}${whole(b.total_nok)} ${cur}`), pnl ? text('span', ` · P&L against GAV ${a}${pnl.pnl_nok >= 0 ? '+' : '−'}${whole(Math.abs(pnl.pnl_nok))} ${cur} (${signedPct(pnl.pnl_pct, 2)})`) : null].filter(Boolean)),
      text('p', `Funds ${a}${pct(b.allocation?.funds)} · stocks ${a}${pct(b.allocation?.stocks)} · cash ${a}${pct(b.allocation?.cash)}. By account: ${Object.entries(b.by_account ?? {}).map(([k, v]) => `${acctName(k)} ${a}${whole(v)} ${cur}`).join(' · ')}. (${bookBasisText(b)})`),
    ]));
  } else {
    container.appendChild(section('Book', [text('p', 'no scan yet — the book needs the scan\'s prices.', { class: 'muted' })]));
  }

  // 2. Return against the benchmark: only where the build worked one out (returns.json, demo builds today).
  const ranges = Array.isArray(returns?.ranges) ? returns.ranges : [];
  if (ranges.length && returns?.benchmark?.short) {
    const bench = returns.benchmark.short;
    container.appendChild(section(`Return vs ${bench}`, [
      table(['Range', 'Book', bench, `vs ${bench}`], ranges.map((r) => [r.label, signedPct(r.book_pct), signedPct(r.bench_pct), signedPp(r.excess_pp)])),
      text('p', `${returns.total_return ? 'Total return, time-weighted, dividends reinvested' : 'Time-weighted return'}, to the ${shortDate(returns.sessions?.at(-1))} close.`, { class: 'muted' }),
    ]));
  } else {
    container.appendChild(section('Return vs benchmark', [text('p', 'Not in this build: no return series has been worked out for this book (data/returns.json).', { class: 'muted' })]));
  }

  // 3. Allocation against targets.
  const d = drift({ state, scan: live });
  if (!d) {
    container.appendChild(section('Allocation against targets', [text('p', 'No targets set.'), text('p', NO_TARGETS_HINT, { class: 'muted' })]));
  } else if (live) {
    const a = d.approximate ? '≈ ' : '';
    container.appendChild(section('Allocation against targets', [
      table(['Class', 'Weight', 'Target', 'Drift', 'Trade to consider'], d.classes.map((c) => [
        `${c.label}${c.outside ? ' (drift alert)' : ''}`, `${a}${pct(c.current)}`, `${c.target}%${isNum(c.band) ? ` ± ${c.band}` : ''}`, `${a}${signedPp(c.driftPp, 2)}`,
        isNum(c.trade) ? (Math.round(c.trade) === 0 ? 'at target' : `${a}${whole(Math.abs(c.trade))} ${cur} ${c.trade > 0 ? 'in' : 'out'}`) : '—',
      ])),
      text('p', `${d.outside} of ${d.classes.length} classes outside their band. A trade to consider is the target share of the book minus the class's value, before fees and tax: a figure to check against the plan, not an order.`, { class: 'muted' }),
    ]));
  }

  // 4. Risk to stop.
  if (live && Object.keys(state?.positions ?? {}).length) {
    const r = riskToStop({ positions: state.positions, valued: live.positions, book: live.book });
    const a = r.approximate ? '≈ ' : '';
    const pa = r.pctApproximate ? '≈ ' : '';
    container.appendChild(section('Risk to stop', [
      text('p', `${a}${whole(r.total)} ${cur}, ${pa}${pct(r.totalPct)} of the book, if every position fell to its stop level${r.through.length ? ` (${pastStopCount(r.through.length)})` : ''}.`, { class: 'print-total' }),
      r.rows.length ? table(['Name', 'At risk', 'Of book', 'Stop level'], r.rows.map((x) => [x.ticker, `${x.approximate ? '≈ ' : ''}${whole(x.amount)} ${cur}`, `${pa}${pct(x.pct)}`, `${x.level.type} ${x.level.price} (${Math.abs(x.distancePct).toFixed(1)}% lower)`])) : null,
      r.through.length ? text('p', `${r.through.map((x) => `${x.ticker}: ${pastStopText(x)} (${x.level.type})`).join('; ')}.`) : null,
      r.noStop.length ? text('p', `No exit level set: ${r.noStop.join(', ')}.`) : null,
      text('p', 'Units × (price − stop level) at the scan\'s close; the stop level is the highest active exit or invalidation level.', { class: 'muted' }),
    ]));
  }

  // 5. The last five decisions and their reasons.
  const decisions = lastDecisions(state?.journal);
  container.appendChild(section(decisions.length > 1 ? `Last ${decisions.length} decisions` : 'Last decision', decisions.length
    ? [el('ol', { class: 'print-decisions' }, decisions.map((e) => el('li', {}, [
      el('p', { class: 'print-decision-head' }, [text('strong', `${shortDate(e.date)} ${e.date.slice(0, 4)} · ${e.ticker}`), text('span', ` ${decisionWhat(e)}`)]),
      text('p', firstLine(e.sections?.reasoning_at_the_time) || 'No reasoning recorded.', { class: 'print-reason' }),
    ])))]
    : [text('p', 'No journal decisions yet.', { class: 'muted' })]));

  container.appendChild(text('p', 'Each figure is worked out as on the command view, from the same scan; ≈ marks an approximate figure. Display only: nothing here is an instruction to trade.', { class: 'muted print-foot' }));
}
