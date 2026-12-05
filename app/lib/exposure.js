// Concentration and exposure (overnight 2026-12-03, SPEC.md §5.3a): the book's holdings by size, the largest single
// name, and the book by sector. Pure arithmetic on numbers the page already has: the live book's value and share of
// the book for each position and fund (lib/book.js, at the scan's prices), and the optional `sector` fields in the
// state files. A fund counts as one holding. A diversified fund (no `sector`) is never split across sectors by a
// guess: it is shown under its `bucket`. Nothing is fetched, stored or written.

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const round2 = (x) => Math.round(x * 100) / 100 + 0;

/** The eleven GICS sectors, the values the schemas allow for `sector`. */
export const GICS_SECTORS = Object.freeze(['Energy', 'Materials', 'Industrials', 'Consumer Discretionary', 'Consumer Staples', 'Health Care',
  'Financials', 'Information Technology', 'Communication Services', 'Utilities', 'Real Estate']);

/**
 * @param {object} a
 * @param {object} a.state   state.json (`positions`, `portfolio.funds`)
 * @param {object} a.scan    the scan as the command view reads it: `positions`, `funds` and `book` from the live book
 * @returns {{holdings: object[], largest: object|null, largestName: object|null, top5Pct: number|null, sectors: object[],
 *   fundBuckets: object[], notSet: object|null, cash: object|null, notValued: string[], approximate: boolean}}
 *   `holdings`: every position and fund with a value, largest first, `{key, label, kind, value, pct}` with `pct` the
 *   book's own published share. `sectors`: `{sector, value, pct, members}` for each sector with a holding in it,
 *   largest first; `fundBuckets` the same for diversified funds by bucket; `notSet` the positions with no sector.
 */
export function exposure({ state, scan }) {
  const book = scan?.book ?? {};
  const total = isNum(book.total_nok) && book.total_nok > 0 ? book.total_nok : null;
  const share = (v) => (total ? round2((v / total) * 100) : null);
  const holdings = [];
  const notValued = [];
  for (const [ticker, pos] of Object.entries(state?.positions ?? {})) {
    const v = scan?.positions?.[ticker];
    if (!isNum(v?.value_nok)) { notValued.push(ticker); continue; }
    holdings.push({ key: ticker, label: ticker, kind: 'stock', value: v.value_nok, pct: isNum(v.pct_of_book) ? v.pct_of_book : share(v.value_nok), sector: pos.sector ?? null });
  }
  for (const fund of state?.portfolio?.funds ?? []) {
    const v = scan?.funds?.[fund.id];
    if (!isNum(v?.value_nok)) { notValued.push(fund.name ?? fund.id); continue; }
    holdings.push({ key: fund.id, label: fund.name ?? fund.id, kind: 'fund', value: v.value_nok, pct: isNum(v.pct_of_book) ? v.pct_of_book : share(v.value_nok), sector: fund.sector ?? null, bucket: fund.bucket ?? null });
  }
  holdings.sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  const names = holdings.filter((h) => h.kind === 'stock');

  const group = (map, key, h) => {
    const g = map.get(key) ?? { value: 0, members: [] };
    g.value += h.value;
    g.members.push(h.kind === 'fund' ? fundShort(h.label) : h.label);
    map.set(key, g);
  };
  const bySector = new Map();
  const byBucket = new Map();
  const unset = { value: 0, members: [] };
  for (const h of holdings) {
    if (h.sector) group(bySector, h.sector, h);
    else if (h.kind === 'fund') group(byBucket, h.bucket ?? 'no bucket', h);
    else { unset.value += h.value; unset.members.push(h.label); }
  }
  const rows = (map, name) => [...map].map(([k, g]) => ({ [name]: k, value: round2(g.value), pct: share(g.value), members: g.members }))
    .sort((a, b) => b.value - a.value || String(a[name]).localeCompare(String(b[name])));
  const top5 = holdings.slice(0, 5);
  return {
    holdings,
    largest: holdings[0] ?? null,
    largestName: names[0] ?? null,
    top5Pct: total && top5.length ? round2(top5.reduce((s, h) => s + h.value, 0) / total * 100) : null,
    top5Count: top5.length,
    sectors: rows(bySector, 'sector'),
    fundBuckets: rows(byBucket, 'bucket'),
    notSet: unset.members.length ? { value: round2(unset.value), pct: share(unset.value), members: unset.members } : null,
    cash: isNum(book.cash_nok) ? { value: book.cash_nok, pct: share(book.cash_nok) } : null,
    notValued,
    approximate: book.approximate === true,
  };
}

/** `Vanguard S&P 500 ETF (VOO)` → `VOO`; a name with no ticker in brackets stays as it is. */
export function fundShort(name) {
  const m = /\(([A-Z0-9.]{1,8})\)\s*$/.exec(name ?? '');
  return m ? m[1] : name;
}
