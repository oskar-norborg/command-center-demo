// Risk to stop (overnight 2026-12-03, SPEC.md §5.3 item 3a): for each held stock with a stop level, what the book
// would lose if the price fell to that level, in the base currency and as a share of the book, and the total. Pure
// arithmetic on numbers the page already has: the scan's valuation of each position (the live book, lib/book.js,
// at the scan's prices and FX) and the levels in the position files. Nothing is fetched, stored or written, and
// nothing here says to trade (Appendix B).
//
// The amount is units × (price − level) × FX. The book already worked out units × price × FX as `value_nok`, so it is
// `value_nok × (price − level) ÷ price`: the same price, the same rate and the same rounding as every other figure on
// the page, with no second FX lookup.

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const round2 = (x) => Math.round(x * 100) / 100 + 0;

/** Level types that work as a stop for a long position (the sizing panel's own choice, site/app/lib/sizing.js). */
export const STOP_TYPES = Object.freeze(['exit', 'invalidation']);

/**
 * A position's stop: its highest active `exit` or `invalidation` level with a price, the first a falling price
 * reaches. An exit level is preferred over an invalidation at the same price. Null when it has none; an unresolved
 * stop (two candidates, no decision yet) is reported as such rather than guessed.
 * @returns {{id: string, type: string, price: number}|{unresolved: true, id: string, type: string}|null}
 */
export function stopLevelOf(levels) {
  const stops = (levels ?? []).filter((l) => STOP_TYPES.includes(l?.type));
  const active = stops.filter((l) => l.status === 'active' && isNum(l.price) && l.price > 0)
    .sort((a, b) => b.price - a.price || (a.type === 'exit' ? -1 : 1));
  if (active.length) return { id: active[0].id, type: active[0].type, price: active[0].price };
  const unresolved = stops.find((l) => l.status === 'unresolved');
  return unresolved ? { unresolved: true, id: unresolved.id, type: unresolved.type } : null;
}

/**
 * @param {object} a
 * @param {Record<string, object>} a.positions     state.json `positions` (units, levels, currency)
 * @param {Record<string, object>} a.valued        the scan's positions as the command view reads them (`value_nok`,
 *   `priced: {price, as_of, source}`), from `withLiveState`
 * @param {object} a.book                          the scan's book (`total_nok`, `approximate`, `unconfirmed_prices`)
 * @returns {{rows: object[], through: object[], noStop: string[], unresolved: object[], notValued: string[],
 *   total: number, totalPct: number|null, approximate: boolean, pctApproximate: boolean}}
 *   `rows`, largest amount first: `{ticker, level, price, priceDate, approximate, amount, pct, distancePct}`, the
 *   amount in the base currency (never negative). `through`: positions whose price is already at or under their stop
 *   ("past stop", the owner 2026-12-03), with `belowPct`, how far the price is under the level as a share of the level
 *   (`past stop: 5.6% below 288`); they have no amount and are left out of the total and its share. `noStop`: held names with no stop level ("no exit level
 *   set"). `notValued`: names the scan could not value, left out of every figure.
 */
export function riskToStop({ positions, valued, book }) {
  const unconfirmed = new Set((book?.unconfirmed_prices ?? []).map((u) => u.ticker));
  const total = isNum(book?.total_nok) && book.total_nok > 0 ? book.total_nok : null;
  const out = { rows: [], through: [], noStop: [], unresolved: [], notValued: [], total: 0, totalPct: null, approximate: false, pctApproximate: false };
  for (const [ticker, pos] of Object.entries(positions ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const level = stopLevelOf(pos?.levels);
    if (!level) { out.noStop.push(ticker); continue; }
    if (level.unresolved) { out.unresolved.push({ ticker, level }); continue; }
    const v = valued?.[ticker];
    const price = v?.priced?.price;
    if (!isNum(v?.value_nok) || !isNum(price) || price <= 0) { out.notValued.push(ticker); continue; }
    // Not the session's confirmed close (an intraday print, an earlier session, a last good price): ≈ (Appendix B).
    const approximate = unconfirmed.has(ticker) || v.priced.source === 'last-good';
    const distancePct = round2(((level.price - price) / price) * 100);
    const base = { ticker, level, price, priceDate: v.priced.as_of ?? null, currency: pos.currency ?? null, approximate, distancePct };
    if (price <= level.price) {
      out.through.push({ ...base, amount: null, pct: null, belowPct: round2(((level.price - price) / level.price) * 100) });
      continue;
    }
    const amount = (v.value_nok * (price - level.price)) / price;
    out.rows.push({ ...base, amount: round2(amount), pct: total ? round2((amount / total) * 100) : null });
    out.total += amount;
    if (approximate) out.approximate = true;
  }
  out.rows.sort((a, b) => b.amount - a.amount || a.ticker.localeCompare(b.ticker));
  out.total = round2(out.total);
  out.totalPct = total ? round2((out.total / total) * 100) : null;
  // A share of the book is approximate when the book is (a stale NAV, a price not at the close) or an amount is.
  out.pctApproximate = out.approximate || book?.approximate === true;
  return out;
}
