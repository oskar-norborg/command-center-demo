// Sortable holdings (SPEC.md §5.14, 2026-12-04): the command view's Holdings panel can be ordered by name, value,
// price, day move or P&L against GAV. Pure: the panel reads each row's figures from the scan and hands them here.
// A row with no figure for the chosen column (no scan value, no price) always goes last, in either direction.

/** The columns, in the header's order, with the direction a first click picks. */
export const SORT_COLUMNS = Object.freeze([
  { key: 'name', label: 'Name', first: 'asc' },
  { key: 'value', label: 'Value', first: 'desc' },
  { key: 'price', label: 'Price', first: 'desc' },
  { key: 'day', label: 'Day', first: 'desc' },
  { key: 'pnl', label: 'P&L against GAV', first: 'desc' },
]);

/** Today's order before this change: value, largest first. */
export const DEFAULT_SORT = Object.freeze({ key: 'value', dir: 'desc' });

const KEYS = new Set(SORT_COLUMNS.map((c) => c.key));
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

/** A stored choice (`"day:asc"`), checked; anything else, the default. */
export function parseSort(stored) {
  const [key, dir] = String(stored ?? '').split(':');
  return KEYS.has(key) && (dir === 'asc' || dir === 'desc') ? { key, dir } : { ...DEFAULT_SORT };
}

export const serializeSort = (s) => `${s.key}:${s.dir}`;

/** A header click: the active column flips its direction; another column starts at its own first direction. */
export function nextSort(current, key) {
  if (!KEYS.has(key)) return { ...current };
  if (current?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: SORT_COLUMNS.find((c) => c.key === key).first };
}

/**
 * Compare two holdings for `sort`. Each is `{ticker, value, price, day, pnl}` with null for a missing figure; `pnl` is
 * the P&L against GAV in percent. Missing figures go last whichever way; ties by ticker, A to Z.
 */
export function compareHoldings(a, b, sort = DEFAULT_SORT) {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const byTicker = String(a.ticker).localeCompare(String(b.ticker), 'en');
  if (sort.key === 'name') return sign * byTicker;
  const x = a[sort.key];
  const y = b[sort.key];
  const hx = isNum(x);
  const hy = isNum(y);
  if (!hx && !hy) return byTicker;
  if (!hx) return 1;
  if (!hy) return -1;
  return sign * (x - y) || byTicker;
}

/** `rows` sorted (a copy). */
export const sortHoldings = (rows, sort) => [...rows].sort((a, b) => compareHoldings(a, b, sort));

// How each direction reads, per column: [the column's first direction, the other]. P&L sorts on the percentage.
const DIR_WORDS = { name: ['A to Z', 'Z to A'], value: ['largest first', 'smallest first'], price: ['highest first', 'lowest first'], day: ['best first', 'worst first'], pnl: ['highest % first', 'lowest % first'] };

/** A sort in words: `Day, best first`. `short` uses `P&L` for the P&L column (the phone's select). */
export function sortWords(sort, { short = false } = {}) {
  const col = SORT_COLUMNS.find((c) => c.key === sort.key) ?? SORT_COLUMNS[1];
  const [first, other] = DIR_WORDS[col.key];
  const name = short && col.key === 'pnl' ? 'P&L' : col.label;
  return `${name}, ${sort.dir === col.first ? first : other}`;
}

/**
 * A header button's accessible name, with its state: the active column says what it shows now
 * (`Sort by Day, best first (current)`), another what a click would give (`Sort by Value, largest first`).
 */
export function sortButtonLabel(sort, key) {
  if (sort.key === key) return `Sort by ${sortWords(sort)} (current)`;
  return `Sort by ${sortWords(nextSort(sort, key))}`;
}

/** The polite announcement after a change: `Sorted by Day, best first`. */
export const sortAnnouncement = (sort) => `Sorted by ${sortWords(sort)}`;

/** The phone's "Sort by" choices: every column both ways, in words. */
export function sortChoices() {
  return SORT_COLUMNS.flatMap((c) => {
    const other = c.first === 'asc' ? 'desc' : 'asc';
    return [c.first, other].map((dir) => ({ value: `${c.key}:${dir}`, label: sortWords({ key: c.key, dir }, { short: true }) }));
  });
}
