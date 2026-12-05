// Jump search (SPEC.md §5.14, 2026-12-04): the index and the ranking, pure. The component (components/jump-search.js)
// only draws what `search` returns. Nothing here reads the DOM, the clock or storage.

/** The kinds, in the order a tie is broken. */
export const KIND_ORDER = Object.freeze(['position', 'watchlist', 'page', 'journal']);

/** The most journal entries a result list shows (newest first). */
export const JOURNAL_LIMIT = 8;

/** The pages, in the top nav's order. `demoOnly` pages are left out of a private build's index. */
export const PAGES = Object.freeze([
  { label: 'Command', href: '#/' },
  { label: 'Positions', href: '#/positions' },
  { label: 'Watchlist', href: '#/watchlist' },
  { label: 'Journal', href: '#/journal' },
  { label: 'Scan', href: '#/scan' },
  { label: 'State', href: '#/state' },
  { label: 'Settings', href: '#/settings' },
  { label: 'Print', href: '#/print' },
  { label: 'How it works', href: '#/how', demoOnly: true },
]);

/**
 * Lower case with accents removed, so "abcd" finds ABCD.OL and "alesund" finds "Ålesund". Letters that are not a base
 * letter plus an accent (ø, æ, ß, đ, ł) are spelled out, so "orsta" finds "Ørsta" too.
 */
export function fold(s) {
  return String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/đ/g, 'd').replace(/ł/g, 'l').trim();
}

const enc = encodeURIComponent;
const JOURNAL_ACTION = { buy: 'bought', add: 'added', trim: 'trimmed', sell: 'sold', hold: 'hold', opening: 'opening balance' };

/**
 * Everything the search can open: held positions, watchlist names, journal entries and pages. Funds have no page and
 * are not in it.
 * @param {{state: object, demo?: boolean}} args
 * @returns {{kind: string, key: string, ticker: string|null, label: string, hint: string, href: string, date?: string, text: string}[]}
 */
export function buildIndex({ state, demo = false }) {
  const items = [];
  for (const [ticker, p] of Object.entries(state?.positions ?? {})) {
    items.push({ kind: 'position', key: `p:${ticker}`, ticker, label: ticker, hint: p?.name ?? '', href: `#/p/${enc(ticker)}`, text: fold(`${ticker} ${p?.name ?? ''}`) });
  }
  for (const [ticker, w] of Object.entries(state?.watchlist ?? {})) {
    items.push({ kind: 'watchlist', key: `w:${ticker}`, ticker, label: ticker, hint: w?.name ? `${w.name} · watchlist` : 'watchlist', href: `#/w/${enc(ticker)}`, text: fold(`${ticker} ${w?.name ?? ''}`) });
  }
  for (const page of PAGES) {
    if (page.demoOnly && !demo) continue;
    items.push({ kind: 'page', key: `page:${page.href}`, ticker: null, label: page.label, hint: 'page', href: page.href, text: fold(page.label) });
  }
  for (const j of Object.values(state?.journal ?? {})) {
    if (!j?.id) continue;
    const action = JOURNAL_ACTION[j.action] ?? j.action ?? '';
    items.push({
      kind: 'journal', key: `j:${j.id}`, ticker: j.ticker ?? null, label: `${j.ticker ?? ''} · ${action}`.trim(), hint: `journal · ${j.date ?? ''}`,
      href: `#/journal/${enc(j.id)}`, date: j.date ?? '', text: fold(`${j.ticker ?? ''} ${j.action ?? ''} ${action} ${j.date ?? ''}`),
    });
  }
  return items;
}

/** Does `q` start a word of `hay` (at its start, or after a character that is not a letter or digit)? */
function wordPrefix(hay, q) {
  for (let i = hay.indexOf(q); i !== -1; i = hay.indexOf(q, i + 1)) {
    if (i === 0 || !/[\p{L}\p{N}]/u.test(hay[i - 1])) return true;
  }
  return false;
}

/**
 * The tier of a match, lower is better: 0 the exact ticker, 1 a ticker prefix, 2 a word prefix in the name or label,
 * 3 a substring anywhere; null for no match. `q` is already folded.
 */
export function matchTier(item, q) {
  if (!q) return null;
  const tk = fold(item.ticker);
  if (tk && tk === q) return 0;
  if (tk && tk.startsWith(q)) return 1;
  if (wordPrefix(item.text, q)) return 2;
  if (item.text.includes(q)) return 3;
  return null;
}

const kindRank = (k) => { const i = KIND_ORDER.indexOf(k); return i === -1 ? KIND_ORDER.length : i; };

/**
 * Order two results of the same tier: by kind (position, watchlist, page, journal), then a journal entry newest first
 * and anything else alphabetically by its label.
 */
function byKindThenName(a, b) {
  const k = kindRank(a.kind) - kindRank(b.kind);
  if (k) return k;
  if (a.kind === 'journal') return String(b.date).localeCompare(String(a.date)) || a.key.localeCompare(b.key);
  return a.label.localeCompare(b.label, 'en') || a.key.localeCompare(b.key);
}

/**
 * The results for a query, best first, at most `JOURNAL_LIMIT` journal entries. An empty query lists the held names
 * and the pages (pages in the nav's order).
 */
export function search(index, query) {
  const q = fold(query);
  if (!q) {
    const held = index.filter((i) => i.kind === 'position').sort(byKindThenName);
    return [...held, ...index.filter((i) => i.kind === 'page')];
  }
  const hits = [];
  for (const item of index) {
    const tier = matchTier(item, q);
    if (tier !== null) hits.push({ item, tier });
  }
  hits.sort((a, b) => a.tier - b.tier || byKindThenName(a.item, b.item));
  let journals = 0;
  const out = [];
  for (const { item } of hits) {
    if (item.kind === 'journal' && ++journals > JOURNAL_LIMIT) continue;
    out.push(item);
  }
  return out;
}

/**
 * Should this key press open the search? Cmd+K or Ctrl+K anywhere; "/" with no modifier, but not while typing in an
 * input, a textarea, a select or an editable element (the sizer has inputs).
 * @param {{key: string, metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean}} event
 * @param {{tagName?: string, isContentEditable?: boolean}|null} target   the focused element
 */
export function opensSearch(event, target) {
  if (!event) return false;
  if ((event.metaKey || event.ctrlKey) && !event.altKey && String(event.key).toLowerCase() === 'k') return true;
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return false;
  const tag = String(target?.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
  if (target?.isContentEditable) return false;
  return true;
}
