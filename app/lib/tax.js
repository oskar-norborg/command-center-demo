// Tax view (overnight 2026-12-03, SPEC.md §5.3a): unrealised gain or loss on each position and on each fund in each
// account, units × (price − GAV), grouped by the account's kind (taxable or sheltered, `portfolio.accounts.<id>.kind`).
// Facts only: no tax rate (none is in the repository), no advice. Pure arithmetic on the live book (lib/book.js, at the
// scan's prices and FX) and the units and GAVs in the state files. Nothing is fetched or written.
//
// A position in the base currency: the book's own `pnl_nok`, units × (price − GAV). A position in another currency (a
// US name in a NOK book), the owner 2026-12-03: its value in the base currency minus its cost in the base currency from the
// journal, where the journal has every trade's amount (`nokCostFromJournal`): `nok_value` + `fees` (both in NOK, as the
// contract note prints them, §4.10) for each buy and add, at average cost, so a trim or sell takes its share of the
// cost out. Where it does not (an opening balance, which has no NOK amount, or a replay whose units disagree with the
// position file), it falls back to the book's units × (price − GAV) × today's rate and says so ("≈ at today's rate").
// A fund held in two accounts is split by account: each account's units × (NAV − that account's GAV), converted with
// the rate the book used for the fund's value.

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const round2 = (x) => Math.round(x * 100) / 100 + 0;

const UNITS_TOLERANCE = 1e-6;

/**
 * A position's cost in the base currency from its journal (the owner 2026-12-03): every buy and add adds `nok_value` +
 * `fees`; a trim or sell takes out its share of the cost (average cost, as the broker's GAV is); a holding sold to
 * zero starts again. Null when the journal cannot give it: an opening balance still in the holding (it has no NOK
 * amount), a trade with no `nok_value`, or replayed units that disagree with the position file's.
 * @param {object[]} entries  the position's journal entries (any order; holds are ignored)
 * @param {number} units      the position file's units
 * @returns {number|null}
 */
export function nokCostFromJournal(entries, units) {
  const trades = (entries ?? []).filter((e) => e && e.action !== 'hold')
    .sort((a, b) => (a.date === b.date ? (a.action === 'opening' ? -1 : b.action === 'opening' ? 1 : String(a.id).localeCompare(String(b.id))) : a.date < b.date ? -1 : 1));
  let held = 0;
  let cost = 0;
  let unknown = false;
  for (const e of trades) {
    if (!isNum(e.units) || e.units <= 0) return null;
    if (e.action === 'opening') { held += e.units; unknown = true; continue; }
    if (e.action === 'buy' || e.action === 'add') {
      if (!isNum(e.nok_value)) return null;
      held += e.units;
      cost += e.nok_value + (isNum(e.fees) ? e.fees : 0);
    } else if (e.action === 'trim' || e.action === 'sell') {
      if (e.units > held + UNITS_TOLERANCE) return null;
      cost -= held > 0 ? cost * (e.units / held) : 0;
      held -= e.units;
    }
    if (held <= UNITS_TOLERANCE) { held = 0; cost = 0; unknown = false; }
  }
  if (unknown || !isNum(units) || Math.abs(held - units) > UNITS_TOLERANCE || cost <= 0) return null;
  return round2(cost);
}

/**
 * @param {object} a
 * @param {object} a.state   state.json (`positions`, `portfolio.accounts`, `portfolio.funds`)
 * @param {object} a.scan    the scan as the command view reads it (`positions`, `funds`, `book` from the live book)
 * @returns {{kinds: {taxable: object, sheltered: object}, lossesTaxable: object[], notValued: string[], approximate: boolean}}
 *   Each kind: `{rows, gain, loss, net, accounts}`; a row `{key, label, kind: 'stock'|'fund', account, units, price,
 *   gav, pnl, pnlPct, basis: 'gav'|'journal'|'today-rate', costBase, approximate}`, largest gain first and largest loss last. `lossesTaxable`: the rows at a loss in a
 *   taxable account. `notValued`: holdings with no price or no GAV, left out.
 */
export function taxView({ state, scan }) {
  const accounts = state?.portfolio?.accounts ?? {};
  const kindOf = (acct) => (accounts[acct]?.kind === 'sheltered' ? 'sheltered' : accounts[acct]?.kind === 'taxable' ? 'taxable' : null);
  const unconfirmed = new Set((scan?.book?.unconfirmed_prices ?? []).map((u) => u.ticker));
  const rows = [];
  const notValued = [];
  const base = state?.portfolio?.base_currency ?? 'NOK';
  const journal = Object.values(state?.journal ?? {});
  for (const [ticker, pos] of Object.entries(state?.positions ?? {})) {
    const v = scan?.positions?.[ticker];
    if (!isNum(v?.pnl_nok) || !isNum(v?.cost_nok)) { notValued.push(ticker); continue; }
    const row = {
      key: ticker, label: ticker, kind: 'stock', account: pos.account, units: pos.units, price: v.priced?.price ?? null, gav: pos.gav,
      currency: pos.currency ?? null, pnl: v.pnl_nok, pnlPct: isNum(v.pnl_pct) ? v.pnl_pct : null, basis: 'gav', costBase: null,
      approximate: unconfirmed.has(ticker) || v.priced?.source === 'last-good',
    };
    if (pos.currency && pos.currency !== base) {
      const cost = isNum(v.value_nok) ? nokCostFromJournal(journal.filter((e) => e.ticker === ticker && (e.account ?? pos.account) === pos.account), pos.units) : null;
      if (cost !== null) Object.assign(row, { basis: 'journal', costBase: cost, pnl: round2(v.value_nok - cost), pnlPct: round2(((v.value_nok - cost) / cost) * 100) });
      else row.basis = 'today-rate';
    }
    rows.push(row);
  }
  for (const fund of state?.portfolio?.funds ?? []) {
    const v = scan?.funds?.[fund.id];
    const units = fund.units ?? {};
    const totalUnits = Object.values(units).reduce((s, u) => s + (isNum(u) ? u : 0), 0);
    if (!isNum(v?.value_nok) || !isNum(v?.nav) || v.nav <= 0 || totalUnits <= 0) { notValued.push(fund.name ?? fund.id); continue; }
    // Base currency per unit of the NAV's currency, as the book valued the fund: 1 when they are the same.
    const fx = v.value_nok / (totalUnits * v.nav);
    for (const [acct, u] of Object.entries(units)) {
      const gav = fund.gav?.[acct];
      if (!isNum(u) || !isNum(gav) || gav <= 0) { notValued.push(`${fund.name ?? fund.id} (${acct})`); continue; }
      const pnl = u * (v.nav - gav) * fx;
      rows.push({ key: `${fund.id}:${acct}`, label: fund.name ?? fund.id, kind: 'fund', account: acct, units: u, price: v.nav, gav, currency: fund.nav_currency ?? null, pnl: round2(pnl), pnlPct: round2(((v.nav - gav) / gav) * 100), basis: fund.nav_currency && fund.nav_currency !== base ? 'today-rate' : 'gav', costBase: null, approximate: false });
    }
  }
  const group = (kind) => {
    const rs = rows.filter((r) => kindOf(r.account) === kind).sort((a, b) => b.pnl - a.pnl || a.key.localeCompare(b.key));
    const gain = rs.filter((r) => r.pnl > 0).reduce((s, r) => s + r.pnl, 0);
    const loss = rs.filter((r) => r.pnl < 0).reduce((s, r) => s + r.pnl, 0);
    return { rows: rs, gain: round2(gain), loss: round2(loss), net: round2(gain + loss), accounts: Object.keys(accounts).filter((a) => kindOf(a) === kind), approximate: rs.some((r) => r.approximate || r.basis === 'today-rate') };
  };
  const kinds = { taxable: group('taxable'), sheltered: group('sheltered') };
  // An account with no kind the schema knows cannot happen (the schema requires one); a row in one would be dropped
  // silently, so it is reported as not valued instead.
  for (const r of rows) if (!kindOf(r.account)) notValued.push(`${r.label} (${r.account}: no account kind)`);
  return {
    kinds,
    lossesTaxable: kinds.taxable.rows.filter((r) => r.pnl < 0).sort((a, b) => a.pnl - b.pnl),   // largest loss first
    notValued,
    approximate: scan?.book?.approximate === true || rows.some((r) => r.approximate || r.basis === 'today-rate'),
    // How many foreign-currency positions have their cost from the journal, and how many fell back to today's rate.
    basis: { journal: rows.filter((r) => r.basis === 'journal').map((r) => r.key), todayRate: rows.filter((r) => r.basis === 'today-rate').map((r) => r.key) },
  };
}
