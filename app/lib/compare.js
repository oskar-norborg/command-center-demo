// Compare on the main chart (SPEC.md §5.14, 2026-12-04): a held stock's price change over the chart's range, from
// data/series.json, lined up with the chart's own closes by session date. Pure. A close with no price stays a gap
// (null), never filled in; it is a price change only (no dividends) and says nothing of the stock's part in the book.

/** The most stocks the chart compares at once. */
export const COMPARE_MAX = 2;

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

/**
 * The stock's closes for each of `sessions` (ISO dates), null where series.json has none for that date.
 * @param {string[]} sessions   the chart's closes, oldest first
 * @param {{sessions: string[], prices: Object<string, (number|null)[]>}} series
 */
export function alignedPrices(sessions, series, ticker) {
  const all = series?.prices?.[ticker];
  if (!Array.isArray(all) || !Array.isArray(series?.sessions)) return sessions.map(() => null);
  const at = new Map(series.sessions.map((s, i) => [s, all[i]]));
  return sessions.map((s) => (isNum(at.get(s)) && at.get(s) > 0 ? at.get(s) : null));
}

/**
 * The line to draw: percent change from the first close in the range that has a price; null at every close with no
 * price. `count` is how many prices the range has.
 */
export function compareLine(sessions, series, ticker) {
  const prices = alignedPrices(sessions, series, ticker);
  const base = prices.find(isNum) ?? null;
  const values = prices.map((p) => (isNum(p) && isNum(base) ? (p / base - 1) * 100 : null));
  const firstAt = prices.findIndex(isNum);
  return { values, count: prices.filter(isNum).length, base, baseSession: firstAt >= 0 ? sessions[firstAt] : null };
}

/** Can the stock be compared over this range? Not with fewer than two prices in it; `reason` is the chip's title. */
export function compareEligibility(sessions, series, ticker) {
  const { count } = compareLine(sessions, series, ticker);
  if (count >= 2) return { ok: true, count, reason: null };
  return { ok: false, count, reason: count === 0 ? `No ${ticker} prices in this range` : `Only one ${ticker} price in this range: a line needs two` };
}

/** The caption line for a compared stock (SPEC.md §5.14). */
export const compareCaption = (ticker) => `${ticker}: price change only, no dividends; not its contribution to the book.`;
