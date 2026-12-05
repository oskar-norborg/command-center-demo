// A ticker as a link to its dossier: a held position to `#/p/`, a watchlist name to `#/w/`, anything else (a fund, an
// exited name) as plain text. Shared by the command view and the book panels (SPEC.md §5.14).
import { el, text } from '../dom.js';

export function tickerHref(ticker, state) {
  if (state?.positions?.[ticker]) return `#/p/${encodeURIComponent(ticker)}`;
  if (state?.watchlist?.[ticker]) return `#/w/${encodeURIComponent(ticker)}`;
  return null;
}

export function tickerLink(ticker, state, cls = 'ticker-link') {
  const href = tickerHref(ticker, state);
  return href ? el('a', { class: cls, attrs: { href }, text: ticker }) : text('span', ticker, { class: cls });
}

/** `X, Y and Z` as nodes, each name a tickerLink (a fund or unknown name stays text). */
export function tickerList(names, state) {
  const out = [];
  names.forEach((n, i) => {
    if (i) out.push(document.createTextNode(i === names.length - 1 ? ' and ' : ', '));
    out.push(tickerLink(n, state));
  });
  return out;
}

/** `X, Y, Z` (comma-joined, no "and") as nodes. */
export function tickerCommaList(names, state) {
  const out = [];
  names.forEach((n, i) => {
    if (i) out.push(document.createTextNode(', '));
    out.push(tickerLink(n, state));
  });
  return out;
}

/** A paragraph built from strings and nodes. */
export function richText(tag, parts, opts = {}) {
  const node = el(tag, opts);
  for (const p of parts.flat()) {
    if (p == null || p === false) continue;
    node.appendChild(typeof p === 'string' ? document.createTextNode(p) : p);
  }
  return node;
}
