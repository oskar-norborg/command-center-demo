// Jump search (SPEC.md §5.14, 2026-12-04): a dialog with one combobox that opens a position, a watchlist name, a
// journal entry or a page. Opened with Cmd+K / Ctrl+K, with "/" when no field has focus, or with the search button in
// the top bar (a phone has no keyboard shortcut). The ranking is lib/search.js; this file only draws it.
//
// Keyboard: arrows move the active option, Enter opens it, Esc closes and gives focus back to where it was. The open
// and close are an opacity and transform fade (hud.css), off under reduced motion (§5.9).

import { el, text } from '../dom.js';
import { buildIndex, opensSearch, search } from '../lib/search.js';

const KIND_WORD = { position: 'held', watchlist: 'watch', page: 'page', journal: 'journal' };

let instance = null;

/**
 * Install the search once for this page load: the dialog (hidden) and the key listener on the document.
 * @param {{state: object, config?: object}} data
 * @returns {{open: () => void, close: () => void, root: HTMLElement}}
 */
export function installJumpSearch(data, { doc = document, navigate = (href) => { doc.defaultView.location.hash = href; } } = {}) {
  if (instance && instance.doc === doc) return instance;
  const index = buildIndex({ state: data?.state, demo: data?.config?.demo === true });
  const listId = 'jump-search-list';
  const input = el('input', {
    class: 'jump-input',
    attrs: {
      type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': listId, 'aria-autocomplete': 'list',
      'aria-label': 'Jump to a holding, watchlist name, journal entry or page', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: 'Ticker, name, page…',
    },
  });
  const list = el('ul', { class: 'jump-list', attrs: { id: listId, role: 'listbox', 'aria-label': 'Results' } });
  const empty = text('p', '', { class: 'jump-empty muted', attrs: { 'aria-live': 'polite' } });
  const box = el('div', { class: 'jump-box', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Jump to' } }, [
    el('div', { class: 'jump-field' }, [text('span', '/', { class: 'jump-glyph', attrs: { 'aria-hidden': 'true' } }), input]),
    list,
    empty,
    text('p', '↑ ↓ to move · Enter to open · Esc to close', { class: 'jump-help muted', attrs: { 'aria-hidden': 'true' } }),
  ]);
  const root = el('div', { class: 'jump-search', attrs: { hidden: '' } }, [el('div', { class: 'jump-backdrop' }), box]);
  doc.body.appendChild(root);

  let results = [];
  let active = 0;
  let returnTo = null;

  const optionId = (i) => `jump-opt-${i}`;
  const paint = () => {
    const options = list.children;
    for (let i = 0; i < options.length; i += 1) {
      const on = i === active;
      options[i].classList.toggle('is-active', on);
      options[i].setAttribute('aria-selected', String(on));
    }
    if (results.length) {
      input.setAttribute('aria-activedescendant', optionId(active));
      options[active]?.scrollIntoView?.({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const render = () => {
    results = search(index, input.value);
    active = 0;
    list.replaceChildren(...results.map((r, i) => {
      const li = el('li', { class: `jump-opt is-${r.kind}`, attrs: { id: optionId(i), role: 'option', 'aria-selected': 'false', 'data-href': r.href } }, [
        text('span', r.label, { class: 'jump-label' }),
        r.hint ? text('span', r.hint, { class: 'jump-hint' }) : null,
        text('span', KIND_WORD[r.kind] ?? r.kind, { class: 'jump-kind', attrs: { 'aria-hidden': 'true' } }),
      ].filter(Boolean));
      li.addEventListener('mousedown', (e) => e.preventDefault());   // keep focus in the input
      li.addEventListener('click', () => go(i));
      li.addEventListener('mousemove', () => { if (active !== i) { active = i; paint(); } });
      return li;
    }));
    empty.textContent = results.length ? '' : `Nothing matches “${input.value.trim()}”.`;
    paint();
  };

  const isOpen = () => !root.hidden;
  function open() {
    if (isOpen()) { input.focus(); input.select(); return; }
    returnTo = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    input.value = '';
    render();
    root.hidden = false;
    // The next frame adds the class the fade-in keys on, so the transition has a start state (none under reduced motion).
    const raf = doc.defaultView?.requestAnimationFrame ?? ((f) => setTimeout(f, 0));
    raf(() => root.classList.add('is-open'));
    input.focus();
  }
  function close({ restore = true } = {}) {
    if (!isOpen()) return;
    root.classList.remove('is-open');
    root.hidden = true;
    if (restore && returnTo && returnTo.isConnected && typeof returnTo.focus === 'function') returnTo.focus();
    returnTo = null;
  }
  function go(i) {
    const r = results[i];
    if (!r) return;
    close({ restore: false });
    navigate(r.href);
  }

  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { if (results.length) { active = (active + 1) % results.length; paint(); } e.preventDefault(); }
    else if (e.key === 'ArrowUp') { if (results.length) { active = (active - 1 + results.length) % results.length; paint(); } e.preventDefault(); }
    else if (e.key === 'Home' && results.length && !input.value) { active = 0; paint(); e.preventDefault(); }
    else if (e.key === 'Enter') { go(active); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'Tab') e.preventDefault();   // the input is the dialog's one stop: focus stays in it
  });
  root.querySelector('.jump-backdrop').addEventListener('click', () => close());
  doc.addEventListener('keydown', (e) => {
    if (isOpen()) {
      if (e.key === 'Escape') { close(); e.preventDefault(); }
      return;
    }
    if (opensSearch(e, doc.activeElement)) { e.preventDefault(); open(); }
  });

  instance = { open, close, root, doc, isOpen };
  return instance;
}

/** The top bar's search button (SPEC.md §5.14): the way in on a phone. */
export function searchButton(onOpen) {
  const b = el('button', { class: 'search-button', attrs: { type: 'button', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'Meta+K Control+K /', title: 'Search (⌘K, Ctrl+K or /)' } }, [
    el('span', { class: 'search-icon', attrs: { 'aria-hidden': 'true' } }),
    text('span', 'Search', { class: 'search-word' }),
    text('kbd', '/', { class: 'search-kbd', attrs: { 'aria-hidden': 'true' } }),
  ]);
  b.addEventListener('click', () => onOpen());
  return b;
}

/** For tests: forget the installed instance. */
export function resetJumpSearch() {
  instance?.root?.remove();
  instance = null;
}
