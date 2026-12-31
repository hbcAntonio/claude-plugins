// The app chart: one page a person reads at a glance. Checks chart.json and draws it as a single HTML file.
//   node chart.mjs <chart.json> [out.html]      exit 0 written | 2 BROKEN (the problems, printed)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const STATUS = { built: 'Built', partly: 'Partly built', idea: 'Idea', step: 'Just a step' };
const KIND = { data: 'Data', service: 'Outside service', person: 'Person' };
// short enough to read in one look
const MAX = { name: 24, line: 40, title: 30, label: 14, rows: 4, boxes: 5 };

export const FORMAT = `The chart is the whole app at a glance, this job included, for a person who does not read code.
{ "name": "the app's name",
  "pages": [ { "id": "main", "name": "Overview", "rows": [ { "title": "What you see", "flow": true,
      "boxes": [ { "id": "notes", "name": "Notes page", "line": "Write and read notes", "status": "built" },
                 { "id": "edit", "name": "Editor", "line": "Change one note", "status": "idea", "page": "editor" } ] },
    { "title": "What it keeps", "boxes": [ { "id": "file", "name": "Notes file", "status": "built", "kind": "data" } ] } ],
    "links": [ ["notes", "file", "saves"] ] },
    { "id": "editor", "name": "Editing a note", "rows": [ ... ] } ],
  "notes": ["for agents only, folded away: how to build and check this app"] }
- status: built (works now, and what the person gets from it stays the same, even if its code is touched), partly (unfinished, or what the person gets from it is changing), idea (not built yet), step (nothing to build; avoid it).
- "try": true marks something the user should try now.
- kind (optional): ${Object.keys(KIND).join(', ')}.
- A part with parts of its own gets its own page, opened by its box ("page"), instead of more boxes here.
- "flow": true draws arrows along the row; "links" join boxes of two rows that touch.
- Every part of the app is somewhere. Plain words: what the thing does for the person ("Keeps your notes", never "Notes service"). No file names, no code terms (server, service, API), no figures of speech.
- At most ${MAX.rows} rows of ${MAX.boxes} boxes a page; box name ${MAX.name} characters, line ${MAX.line}, row or page name ${MAX.title}, link label ${MAX.label}.`;

const text = (v) => typeof v === 'string' && v.trim() !== '';

export function checkChart(chart) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const short = (where, v, max) => {
    if (!text(v)) bad(`${where} is missing`);
    else if (v.length > MAX[max]) bad(`${where} is ${v.length} characters, at most ${MAX[max]}: shorten it`);
  };
  if (!text(chart?.name)) bad('name is missing');
  const pages = Array.isArray(chart?.pages) ? chart.pages : [];
  if (!pages.length) return [...problems, 'pages is empty'];
  const pageIds = new Set();
  const pageNames = new Set();
  const boxIds = new Set();
  const opened = [];
  for (const [i, page] of pages.entries()) {
    const at = `page "${page.id ?? i + 1}"`;
    if (!/^[a-z0-9-]+$/.test(page.id ?? '')) bad(`${at}: id is lower-case letters, digits and dashes`);
    if (pageIds.has(page.id)) bad(`${at}: id used twice`);
    pageIds.add(page.id);
    short(`${at}: name`, page.name, 'title');
    if (/^(page|chart|sheet)\s*\d*$/i.test(page.name ?? '')) bad(`${at}: name it after what it shows`);
    if (pageNames.has(page.name)) bad(`${at}: name used twice`);
    pageNames.add(page.name);
    const rows = Array.isArray(page.rows) ? page.rows : [];
    if (!rows.length || rows.length > MAX.rows) bad(`${at}: 1 to ${MAX.rows} rows; move detail to its own page`);
    const rowOf = new Map();
    for (const [r, row] of rows.entries()) {
      if (row.title !== undefined) short(`${at}: row ${r + 1} title`, row.title, 'title');
      const boxes = Array.isArray(row.boxes) ? row.boxes : [];
      if (!boxes.length || boxes.length > MAX.boxes) bad(`${at}: row ${r + 1} has 1 to ${MAX.boxes} boxes; move detail to its own page`);
      for (const b of boxes) {
        const box = `${at}: box "${b.id ?? b.name}"`;
        if (!text(b.id)) bad(`${box}: id is missing`);
        if (boxIds.has(b.id)) bad(`${box}: id used twice`);
        boxIds.add(b.id);
        rowOf.set(b.id, r);
        short(`${box}: name`, b.name, 'name');
        if (b.line !== undefined) short(`${box}: line`, b.line, 'line');
        if (!Object.hasOwn(STATUS, b.status)) bad(`${box}: status is one of ${Object.keys(STATUS).join(', ')}`);
        if (b.kind !== undefined && !Object.hasOwn(KIND, b.kind)) bad(`${box}: kind is one of ${Object.keys(KIND).join(', ')}`);
        if (b.page !== undefined) opened.push(b.page);
      }
    }
    for (const [from, to, label] of page.links ?? []) {
      if (!rowOf.has(from) || !rowOf.has(to) || Math.abs(rowOf.get(from) - rowOf.get(to)) !== 1) bad(`${at}: link ${from} to ${to} joins two boxes of this page in rows that touch`);
      if (label !== undefined) short(`${at}: link ${from} to ${to} label`, label, 'label');
    }
  }
  for (const id of opened) if (id === pages[0].id || !pageIds.has(id)) bad(`a box opens page "${id}", which is not a sub-page`);
  for (const id of [...pageIds].slice(1)) if (opened.filter((o) => o === id).length !== 1) bad(`page "${id}" is opened by exactly one box`);
  return problems;
}

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function renderChart(chart) {
  const all = chart.pages.flatMap((p) => p.rows.flatMap((r) => r.boxes));
  const used = Object.keys(STATUS).filter((s) => all.some((b) => b.status === s));
  const key = [...used.map((s) => `<span><i class="${s}"></i>${STATUS[s]}</span>`),
    all.some((b) => b.try) ? '<span><i class="try"></i>Try it</span>' : ''].join('');
  const parent = (id) => chart.pages.find((p) => p.rows.some((r) => r.boxes.some((b) => b.page === id)));
  const box = (b) => {
    const inner = `${b.kind ? `<small>${KIND[b.kind]}</small>` : ''}<b>${esc(b.name)}</b>${b.line ? `<span>${esc(b.line)}</span>` : ''}${b.page ? '<u>Open</u>' : ''}`;
    const attrs = `id="b-${esc(b.id)}" class="box ${b.status}${b.kind ? ` ${b.kind}` : ''}${b.try ? ' try' : ''}" title="${STATUS[b.status]}${b.try ? ', try it' : ''}"`;
    return b.page ? `<a ${attrs} href="#${esc(b.page)}">${inner}</a>` : `<div ${attrs}>${inner}</div>`;
  };
  const section = (p, main) => `<section id="${esc(p.id)}" class="page${main ? ' main' : ''}" data-links="${esc(JSON.stringify(p.links ?? []))}">
<h2>${main ? '' : `<a href="#${esc(parent(p.id).id)}">&#8592; ${esc(parent(p.id).name)}</a> `}${esc(p.name)}</h2>
<div class="rows"><svg aria-hidden="true"></svg>
${p.rows.map((r) => `<div class="row${r.flow ? ' flow' : ''}">${r.title ? `<h3>${esc(r.title)}</h3>` : ''}<div>${r.boxes.map(box).join('')}</div></div>`).join('\n')}
</div></section>`;
  const [first, ...subs] = chart.pages;
  return `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(chart.name)}: chart</title>
<style>
:root{color-scheme:light dark}
body{font:15px/1.35 system-ui,sans-serif;margin:24px auto;max-width:980px;padding:0 16px}
header{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:baseline}h1{font-size:22px;margin:0}h2{font-size:18px}h3{font-size:13px;margin:0 0 10px;opacity:.7}
.key{display:flex;gap:14px;font-size:13px}.key i{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px}
.built{background:#57c458}.partly{background:#f28c5b}.idea{background:#6aa9f0}.step{background:#b5b5b5}i.try{background:#ffe14d}
.page{display:none}.page:target,.page.main{display:block}.page:target~.page.main{display:none}
.rows{position:relative}svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;fill:none;stroke:currentColor}
svg text{fill:currentColor;stroke:none;font-size:12px}
.row{border:1px solid #8886;border-radius:12px;padding:12px 18px 18px;margin-bottom:44px;overflow-x:auto}
.row>div{display:flex;gap:30px;justify-content:center;padding:6px}
.box{position:relative;flex:0 1 150px;display:flex;flex-direction:column;justify-content:center;gap:3px;min-height:64px;padding:8px 10px;border-radius:10px;border:2px solid transparent;text-align:center;color:#111;text-decoration:none}
.box span{font-size:13px}.box small{font-size:10px;text-transform:uppercase;letter-spacing:.05em}
.box.data{border-radius:50%/14px;border-color:#111a;padding-block:14px}.box.service{border-style:dashed;border-color:#111a}.box.person{border-radius:999px;border-color:#111a}
.box.try{box-shadow:0 0 0 5px #ffe14d}
.flow .box:not(:last-child)::after{content:"\\2192";position:absolute;right:-26px;top:50%;translate:0 -50%;font-size:18px;color:CanvasText}
details{margin-top:8px;font-size:13px}
</style>
<header><h1>${esc(chart.name)}</h1><div class="key">${key}</div></header>
${subs.map((p) => section(p, false)).join('\n')}
${section(first, true)}
${chart.notes?.length ? `<details><summary>Notes for agents</summary><ul>${chart.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}
<script>
function draw() {
  for (const page of document.querySelectorAll('.page')) {
    const area = page.querySelector('.rows'), svg = area.querySelector('svg'), o = area.getBoundingClientRect();
    if (!o.width) continue;
    let out = '<marker id="tip-' + page.id + '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8z" fill="currentColor" stroke="none"/></marker>';
    JSON.parse(page.dataset.links).forEach(([from, to, label], n) => {
      const a = page.querySelector('#b-' + CSS.escape(from)).getBoundingClientRect(), b = page.querySelector('#b-' + CSS.escape(to)).getBoundingClientRect();
      const down = a.top < b.top, x1 = a.left + a.width / 2 - o.left, x2 = b.left + b.width / 2 - o.left;
      const y1 = (down ? a.bottom : a.top) - o.top, y2 = (down ? b.top : b.bottom) - o.top, mid = (y1 + y2) / 2 + (n % 3 - 1) * 7;
      out += '<path marker-end="url(#tip-' + page.id + ')" d="M' + x1 + ' ' + y1 + 'V' + mid + 'H' + x2 + 'V' + y2 + '"/>';
      if (label) out += '<text x="' + (x2 + 6) + '" y="' + (down ? y2 - 8 : y2 + 16) + '">' + label.replace(/[&<]/g, (c) => c === '&' ? '&amp;' : '&lt;') + '</text>';
    });
    svg.innerHTML = out;
  }
}
addEventListener('resize', draw); addEventListener('hashchange', draw); draw();
</script>
`;
}

// Checks the file and writes the page; returns the problems, none when written.
export function makeChart(from, to) {
  let chart;
  try { chart = JSON.parse(readFileSync(from, 'utf8')); } catch (e) { return [`${from}: ${e.message}`]; }
  const problems = checkChart(chart);
  if (!problems.length) writeFileSync(to, renderChart(chart));
  return problems;
}

// A job's chart sits beside its brief, and nothing is handed over without it: { page } when drawn, else { status, message }.
export function jobChart(dir) {
  const file = join(dir, 'chart.json');
  if (!existsSync(file)) return { status: 1, message: `CHART\nBefore the hand-over, write ${file}, then run the check again. Start from .claude/intake/chart.json; none yet: draw it from a look at the project's source. What works today is built. What this job adds is idea, and a part whose job visibly changes is partly.\n\n${FORMAT}` };
  const page = join(dir, 'chart.html');
  const problems = makeChart(file, page);
  return problems.length ? { status: 2, message: ['BROKEN', ...problems.map((p) => `- ${p}`)].join('\n') } : { page };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to = from?.replace(/\.json$/, '') + '.html'] = process.argv.slice(2);
  const problems = from ? makeChart(from, to) : ['give a chart.json'];
  console.log(problems.length ? ['BROKEN', ...problems.map((p) => `- ${p}`)].join('\n') : `Chart: ${to}`);
  process.exitCode = problems.length ? 2 : 0;
}
