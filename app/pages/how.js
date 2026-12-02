// "How it works" (demo v2, 2026-12-01): `#/how`, demo build only. One diagram of the daily flow and three short
// sections in plain words: what runs when, the safety rules, and how the demo differs from the private version. Fixed
// text about how the system is built; nothing here reads a figure, so nothing here can age or leak. The private build
// answers this route as unknown and has no link to it.
import { el, text, clear } from '../dom.js';
import { flowDiagramSvg } from '../components/flow-diagram.js';

const section = (title, nodes, cls = '') => el('section', { class: `panel how-sec${cls ? ` ${cls}` : ''}` }, [text('h2', title), ...nodes]);
const para = (s, cls = '') => text('p', s, cls ? { class: cls } : {});
/** A list of `[lead, rest]` pairs: the lead in bold, the rest as plain text after it. */
const points = (rows) => el('ul', { class: 'how-list' }, rows.map(([lead, rest]) => el('li', {}, [text('strong', lead), text('span', ` ${rest}`)])));

export const WHEN = Object.freeze([
  ['After each US close (4:00 pm ET).', 'The scan runs on GitHub Actions. It fetches each closing price, labels it (a confirmed close, an intraday print, a last close not yet confirmed, or a failed fetch), compares it with the written levels and writes one result file for that close. Backup runs through the evening retry a late start; one result counts per close.'],
  ['Then the site is rebuilt.', 'The build reads the state and the result files and makes static pages. This demo is rebuilt and published about 25 minutes after the close, with two later tries the same evening; a try that finds no new close publishes nothing.'],
  ['On every pull request.', 'Validation, more than a thousand automated tests, the build, and the demo build with its leak check. A change can be merged only when all of them pass.'],
  ['In the browser, nothing but drawing.', 'The page fetches its own data files and draws them. It calls no other service and runs no calculation that could change a number.'],
]);

export const RULES = Object.freeze([
  ['Only two jobs can write, each one thing.', 'The scan commits its own result files. The publish job pushes the built demo to the public repository, with a key that reaches that repository alone. A test fails if any other workflow is given write access.'],
  ['The site never writes.', 'It holds no token and has no write path. Everything it shows was made at build time.'],
  ['The state changes only by pull request.', 'Positions, levels and the reasons for them are small text files. Only the owner edits them, and only through a pull request whose checks pass; the scan and the build read them and never write them.'],
  ['The never-shrink check.', 'The record of names sold and names turned down can only grow. A change that would remove an entry from either list fails, compared with the main branch.'],
  ['The leak check.', 'Before anything is published, the build searches its own output for any ticker, company name, holding, balance or line of text from the private book, and refuses to publish if it finds one.'],
  ['Every number says how sure it is.', 'A price that is not a confirmed close carries its label, and anything worked out from it is marked ≈.'],
]);

export const DEMO_VS_REAL = Object.freeze([
  ['Holdings', 'A model portfolio: six US companies, four funds and cash, about 12.5 million USD. The sizes, costs, trades and levels are made up.', 'The owner\'s own account: Norwegian and US shares and funds, in NOK.'],
  ['Prices', 'Real daily closes and dividends from Yahoo Finance. Every close since the model book opened is rebuilt at each publish.', 'Real closes from several sources checked against each other; one result file is kept per close.'],
  ['Returns', 'Total return against VOO, dividends reinvested on the ex-date, worked out when the demo is built.', 'The book\'s value at each close; no benchmark line.'],
  ['Levels', 'Set from the first close of each quarter, so they stay in reach.', 'Written by hand, each with the reason behind it.'],
  ['Who can see it', 'Anyone: a public page on GitHub Pages.', 'Only the owner, behind a login.'],
  ['Left out of the demo', 'News headlines and the phone alert after each close.', 'Both: headlines on held names, and a close summary sent to a phone.'],
]);

/** The page. `data.config.demo` false: the route does not exist (main.js says "Unknown route"), so this is never called. */
export function renderHow(container) {
  clear(container);
  container.classList.add('how-page');
  container.appendChild(text('h1', 'How it works'));
  container.appendChild(para('A scheduled job checks real closing prices against written levels after each US market close. The site only displays what it found, and the plan behind it changes only through a reviewed pull request.', 'how-lede'));

  // The diagram: both layouts in the page, CSS shows one (the wide one from 900 px). The markup is a fixed string
  // from components/flow-diagram.js with no data in it, so `html` is safe here (dom.js keeps `html` for trusted text).
  const figure = el('figure', { class: 'how-figure' }, [
    el('div', { class: 'how-diagram is-wide', html: flowDiagramSvg({ layout: 'wide' }) }),
    el('div', { class: 'how-diagram is-tall', html: flowDiagramSvg({ layout: 'tall' }) }),
    text('figcaption', 'Solid arrows pass data on; dashed ones read and never write. The state is read by the scan and the build, and written by neither.', { class: 'muted' }),
  ]);
  container.appendChild(section('The daily flow', [figure], 'how-flow'));
  container.appendChild(section('What runs when', [points(WHEN)]));
  container.appendChild(section('Safety rules', [points(RULES)]));

  const table = el('table', { class: 'grid how-table' }, [
    el('thead', {}, [el('tr', {}, [text('th', ''), text('th', 'This demo'), text('th', 'The private version')])]),
    el('tbody', {}, DEMO_VS_REAL.map(([what, demo, real]) => el('tr', {}, [text('th', what, { attrs: { scope: 'row' } }), text('td', demo), text('td', real)]))),
  ]);
  // On a phone the same rows read as cards (CSS), so nothing scrolls sideways.
  container.appendChild(section('The demo and the real thing', [table, para('Nothing in the demo is advice, and a model book\'s results say nothing about the real one.', 'muted')]));
}
