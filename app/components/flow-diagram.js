// The "How it works" diagram (demo v2, 2026-12-01): price fetch → scan → scan files → build → site, with the state
// edited only by the owner through pull requests and read, never written, by the scan and the build. Hand-written SVG,
// no library: one function returns the markup, so the demo's page (inline, styled by hud.css tokens) and the public
// README's image (scripts/build-site.js writes assets/how-it-works.svg with `standalone: true`, colours and fonts
// inlined, since an <img> cannot see the page's stylesheet) are the same picture.
//
// Two layouts: `wide` (five steps in a row, for ≥ 900 px and the README) and `tall` (the same steps in a column, so
// nothing is scaled below a readable size at 360 px). The page carries both; CSS shows one. Pure: no DOM, no data.

/** The five steps of the daily flow, in order: a name and two short lines under it. */
export const FLOW_STEPS = Object.freeze([
  { name: 'Price fetch', lines: ['Yahoo Finance', 'daily closes'] },
  { name: 'Scan', lines: ['GitHub Actions,', 'after each close'] },
  { name: 'Scan files', lines: ['one JSON file', 'per close'] },
  { name: 'Build', lines: ['validate, test,', 'leak check'] },
  { name: 'Site', lines: ['static pages,', 'display only'] },
]);
const OWNER = { name: 'Owner', lines: ['the only editor'] };
const STATE = { name: 'State', lines: ['positions, levels,', 'reasons (YAML, MD)'] };

/** The colours and fonts of docs/design-system.md, for the standalone file (the page uses the tokens themselves). */
const STANDALONE_STYLE = `
.flow-bg{fill:#05080c}
.flow-box{fill:#0a121c;stroke:#163244;stroke-width:1}
.flow-box.is-step{fill:#0a1c28;stroke:#2ad0ff}
.flow-box.is-state{fill:#0a1f1a;stroke:#2ee59d}
.flow-name{fill:#f4f9fc;font:600 16px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.06em}
.flow-sub{fill:#7f95a6;font:14px ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
.flow-note{fill:#7f95a6;font:13px ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
.flow-label{fill:#dbe7f0;font:13px ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
.flow-arrow{stroke:#7f95a6;stroke-width:1.5;fill:none}
.flow-read{stroke:#2ee59d;stroke-width:1.5;fill:none;stroke-dasharray:5 4}
.flow-head{fill:none;stroke:#7f95a6;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.flow-head.is-read{stroke:#2ee59d}`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A box with its name and lines, centred. `kind` is `step`, `state` or `person`. */
function box(x, y, w, h, { name, lines }, kind) {
  const cx = x + w / 2;
  const lineH = 18;
  const top = y + h / 2 - ((lines.length) * lineH) / 2;
  return `<rect class="flow-box is-${kind}" x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>`
    + `<text class="flow-name" x="${cx}" y="${top + 4}" text-anchor="middle" dominant-baseline="central">${esc(name.toUpperCase())}</text>`
    + lines.map((l, i) => `<text class="flow-sub" x="${cx}" y="${top + 4 + (i + 1) * lineH + 2}" text-anchor="middle" dominant-baseline="central">${esc(l)}</text>`).join('');
}

const arrow = (d, id, read = false) => `<path class="${read ? 'flow-read' : 'flow-arrow'}" d="${d}" marker-end="url(#${id}${read ? '-read' : ''})"/>`;
const label = (x, y, s, anchor = 'middle', extra = '') => `<text class="flow-label" x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="central"${extra}>${esc(s)}</text>`;
const note = (x, y, s, anchor = 'start') => `<text class="flow-note" x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="central">${esc(s)}</text>`;

function markers(id) {
  const head = (suffix, cls) => `<marker id="${id}${suffix}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`
    + `<path class="flow-head${cls}" d="M2 1L8.5 5L2 9"/></marker>`;
  return `<defs>${head('', '')}${head('-read', ' is-read')}</defs>`;
}

/** Five steps in a row, the state above them. 860 × 340. */
function wide(id) {
  const W = 860; const H = 340; const w = 148; const gap = 30; const col = (i) => i * (w + gap);
  const rowY = 176; const rowH = 84; const topY = 20; const topH = 80;
  let s = '';
  s += box(col(0), topY, w, topH, OWNER, 'person');
  s += box(col(2), topY, w, topH, STATE, 'state');
  s += arrow(`M${col(0) + w + 4} ${topY + topH / 2} L${col(2) - 6} ${topY + topH / 2}`, id);
  s += label((col(0) + w + col(2)) / 2, topY + topH / 2 - 14, 'pull request');
  s += label((col(0) + w + col(2)) / 2, topY + topH / 2 + 16, 'checks must pass');
  FLOW_STEPS.forEach((step, i) => {
    s += box(col(i), rowY, w, rowH, step, 'step');
    if (i < FLOW_STEPS.length - 1) s += arrow(`M${col(i) + w + 3} ${rowY + rowH / 2} L${col(i + 1) - 5} ${rowY + rowH / 2}`, id);
  });
  // The state is read by the scan and by the build, never written by either.
  const sx = col(2) + w / 2; const sy = topY + topH;
  s += arrow(`M${sx - 30} ${sy + 2} L${col(1) + w / 2} ${rowY - 6}`, id, true);
  s += arrow(`M${sx + 30} ${sy + 2} L${col(3) + w / 2} ${rowY - 6}`, id, true);
  s += label(col(1) + w / 2 + 6, (sy + rowY) / 2 + 2, 'read only', 'end');
  s += label(col(3) + w / 2 - 6, (sy + rowY) / 2 + 2, 'read only', 'start');
  // Legend.
  const ly = 306;
  s += `<path class="flow-arrow" d="M0 ${ly} L36 ${ly}"/>` + note(46, ly, 'passes data on');
  s += `<path class="flow-read" d="M180 ${ly} L216 ${ly}"/>` + note(226, ly, 'reads, never writes');
  s += note(W, ly, 'Nothing in the bottom row writes to the state.', 'end');
  return { W, H, body: s };
}

/** The same picture in a column, for a phone. 340 × 760. */
function tall(id) {
  const W = 340; const H = 760; const x = 0; const w = 230; const h = 76; const gap = 30;
  const topY = 0; const stateY = 128; const firstY = 262;
  const y = (i) => firstY + i * (h + gap);
  let s = '';
  s += box(x, topY, w, 62, OWNER, 'person');
  s += arrow(`M${w / 2} ${topY + 64} L${w / 2} ${stateY - 6}`, id);
  s += label(w / 2 + 10, (topY + 62 + stateY) / 2 - 9, 'pull request,', 'start');
  s += label(w / 2 + 10, (topY + 62 + stateY) / 2 + 9, 'checks must pass', 'start');
  s += box(x, stateY, w, 80, STATE, 'state');
  FLOW_STEPS.forEach((step, i) => {
    s += box(x, y(i), w, h, step, 'step');
    if (i < FLOW_STEPS.length - 1) s += arrow(`M${w / 2} ${y(i) + h + 3} L${w / 2} ${y(i + 1) - 5}`, id);
  });
  // Read-only lines from the state down the right side, into the scan and the build.
  const rx = 290; const fromY = stateY + 40;
  s += `<path class="flow-read" d="M${w + 2} ${fromY} L${rx} ${fromY} L${rx} ${y(3) + h / 2}"/>`;
  s += arrow(`M${rx} ${y(1) + h / 2} L${w + 6} ${y(1) + h / 2}`, id, true);
  s += arrow(`M${rx} ${y(3) + h / 2} L${w + 6} ${y(3) + h / 2}`, id, true);
  s += label(rx + 16, (y(1) + y(3)) / 2 + h / 2, 'read only', 'middle', ` transform="rotate(-90 ${rx + 16} ${(y(1) + y(3)) / 2 + h / 2})"`);
  const ly = y(4) + h + 34;
  s += `<path class="flow-arrow" d="M0 ${ly} L30 ${ly}"/>` + note(38, ly, 'passes data on');
  s += `<path class="flow-read" d="M170 ${ly} L200 ${ly}"/>` + note(208, ly, 'reads only');
  return { W, H: ly + 14, body: s };
}

/**
 * The diagram as SVG markup.
 * @param {{layout?: 'wide'|'tall', standalone?: boolean}} [opts]   `standalone`: a complete file with its own colours,
 *   fonts, background and XML namespace (the README's image); otherwise markup for the page, styled by hud.css
 */
export function flowDiagramSvg({ layout = 'wide', standalone = false } = {}) {
  const id = `flow-${layout}`;
  const { W, H, body } = layout === 'tall' ? tall(id) : wide(id);
  const pad = standalone ? 24 : 2;
  const title = 'How the demo updates each weekday';
  const desc = 'Price fetch, then the scan on GitHub Actions after each US close, then one scan file per close, then the '
    + 'build with its checks, then the static site, which only displays. The owner changes the state only through a pull '
    + 'request whose checks pass; the scan and the build read the state and never write it.';
  const style = standalone ? `<style>${STANDALONE_STYLE}</style>` : '';
  const bg = standalone ? `<rect class="flow-bg" x="${-pad}" y="${-pad}" width="${W + 2 * pad}" height="${H + 2 * pad}" rx="12"/>` : '';
  const ns = standalone ? ' xmlns="http://www.w3.org/2000/svg"' : '';
  const size = standalone ? ` width="${W + 2 * pad}" height="${H + 2 * pad}"` : '';
  return `<svg${ns} class="flow-diagram flow-${layout}" viewBox="${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}"${size} role="img" aria-labelledby="${id}-t ${id}-d">`
    + `<title id="${id}-t">${esc(title)}</title><desc id="${id}-d">${esc(desc)}</desc>${style}${markers(id)}${bg}${body}</svg>`;
}
