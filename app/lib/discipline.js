// The discipline record's summary (overnight 2026-12-03, SPEC.md §5.6b): counts over the build's discipline.json
// (scripts/build-discipline.js). Pure; computes no price.

/** Words for the entry that followed a breach. */
export const RESPONSE_WORDS = Object.freeze({ sell: 'sell entry', trim: 'trim entry', hold: 'hold entry' });

/**
 * @param {{breaches: object[]}|null} d   discipline.json
 * @returns {{total: number, sold: number, held: number, none: number, min: number|null, max: number|null, median: number|null}}
 *   `sold` counts sell and trim entries; min, max and median are over the closes to an entry, where there was one.
 */
export function disciplineSummary(d) {
  const bs = Array.isArray(d?.breaches) ? d.breaches : [];
  const answered = bs.filter((b) => b.response);
  const lags = answered.map((b) => b.response.closes_later).filter((n) => typeof n === 'number').sort((a, b) => a - b);
  const mid = lags.length ? (lags.length % 2 ? lags[(lags.length - 1) / 2] : (lags[lags.length / 2 - 1] + lags[lags.length / 2]) / 2) : null;
  return {
    total: bs.length,
    sold: answered.filter((b) => b.response.action === 'sell' || b.response.action === 'trim').length,
    held: answered.filter((b) => b.response.action === 'hold').length,
    none: bs.length - answered.length,
    min: lags.length ? lags[0] : null,
    max: lags.length ? lags.at(-1) : null,
    median: mid,
  };
}
