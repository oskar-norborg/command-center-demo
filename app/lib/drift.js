// Target allocation and drift (overnight 2026-12-03, SPEC.md §5.3a): each target class's share of the book against
// its target, the drift in percentage points, whether it is outside its band, and the trade that would bring it back
// to target in the base currency. Pure arithmetic on the live book's values (lib/book.js, at the scan's prices) and
// `portfolio.targets`. The trade is a figure to consider, never an order (Appendix B). Nothing is fetched or written.

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const round2 = (x) => Math.round(x * 100) / 100 + 0;

/**
 * @param {object} a
 * @param {object} a.state   state.json (`portfolio.targets`, `portfolio.funds`, `positions`)
 * @param {object} a.scan    the scan as the command view reads it (`positions`, `funds`, `book` from the live book)
 * @returns {null | {classes: object[], unassigned: object[], missing: object[], total: number|null, approximate: boolean,
 *   outside: number}}  null when no targets are set. `classes`: `{id, label, target, band, value, current, driftPp,
 *   outside, trade, members}`, in the file's order; `current` and `driftPp` null when the book has no total. `trade`:
 *   target share × book − value, in the base currency (positive: the class is under target). `unassigned`: holdings
 *   in no class. `missing`: members with no value in this scan (a fund with no NAV, a name not valued), left out.
 */
export function drift({ state, scan }) {
  const targets = state?.portfolio?.targets;
  if (!targets || !Array.isArray(targets.classes) || !targets.classes.length) return null;
  const book = scan?.book ?? {};
  const total = isNum(book.total_nok) && book.total_nok > 0 ? book.total_nok : null;
  const defaultBand = isNum(targets.band_pp) ? targets.band_pp : null;
  const fundName = new Map((state?.portfolio?.funds ?? []).map((f) => [f.id, f.name ?? f.id]));
  const tickers = Object.keys(state?.positions ?? {});
  const listed = new Set(targets.classes.flatMap((c) => c.members ?? []));
  const missing = [];
  const valueOf = (member) => {
    if (member === 'cash') return { value: isNum(book.cash_nok) ? book.cash_nok : null, names: ['cash'] };
    if (member === 'stocks') {
      const rest = tickers.filter((t) => !listed.has(t));
      let sum = 0;
      for (const t of rest) {
        const v = scan?.positions?.[t]?.value_nok;
        if (isNum(v)) sum += v; else missing.push({ key: t, label: t });
      }
      return { value: sum, names: rest };
    }
    if (fundName.has(member)) {
      const v = scan?.funds?.[member]?.value_nok;
      if (!isNum(v)) { missing.push({ key: member, label: fundName.get(member) }); return { value: 0, names: [fundName.get(member)] }; }
      return { value: v, names: [fundName.get(member)] };
    }
    const v = scan?.positions?.[member]?.value_nok;
    if (!isNum(v)) { missing.push({ key: member, label: member }); return { value: 0, names: [member] }; }
    return { value: v, names: [member] };
  };
  const classes = targets.classes.map((c) => {
    let value = 0;
    const names = [];
    for (const m of c.members ?? []) {
      const r = valueOf(m);
      if (isNum(r.value)) value += r.value;
      names.push(...r.names);
    }
    const band = isNum(c.band_pp) ? c.band_pp : defaultBand;
    const current = total ? round2((value / total) * 100) : null;
    const driftPp = current === null ? null : round2(current - c.target_pct);
    return {
      id: c.id, label: c.label ?? c.id, target: c.target_pct, band, value: round2(value), current, driftPp,
      outside: driftPp !== null && isNum(band) && Math.abs(driftPp) > band,
      trade: total ? round2((c.target_pct / 100) * total - value) : null,
      members: names,
    };
  });
  const unassigned = [];
  if (!listed.has('stocks')) for (const t of tickers) if (!listed.has(t)) unassigned.push({ key: t, label: t, value: scan?.positions?.[t]?.value_nok ?? null });
  for (const [id, name] of fundName) if (!listed.has(id)) unassigned.push({ key: id, label: name, value: scan?.funds?.[id]?.value_nok ?? null });
  if (!listed.has('cash') && isNum(book.cash_nok) && book.cash_nok > 0) unassigned.push({ key: 'cash', label: 'cash', value: book.cash_nok });
  return {
    classes, unassigned, missing, total,
    approximate: book.approximate === true || missing.length > 0,
    outside: classes.filter((c) => c.outside).length,
  };
}
