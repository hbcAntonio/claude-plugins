// Checks a project's kinds of work. Run from the project root: node check-kinds.mjs
//   exit 0 OK, or NONE when there are no kinds yet | 2 BROKEN
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openKinds } from '../intake/check-brief.mjs';

const MAX_ASK = 160; // the brief check refuses a longer question
const text = (v) => typeof v === 'string' && v.trim() !== '';

export function checkKinds(dir = join('.claude', 'intake')) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const { load, shared, loadJob, known } = openKinds(join(dir, 'kinds'));
  const names = known.filter((n) => n !== 'generic');
  if (existsSync(join(dir, 'kinds', 'generic.json'))) bad('generic.json: this name belongs to the intake skill, rename the kind');
  const read = (n, f) => { try { return f(); } catch (e) { bad(`${n}: ${e.message}`); return undefined; } };

  const common = read('shared', shared) ?? [];
  if (!Array.isArray(common)) { bad('shared: decisions must be a list'); return { names, problems }; }
  const decision = (where, d) => {
    if (!text(d?.id)) { bad(`${where}: a decision has no id`); return; }
    for (const f of ['name', 'ask', 'settledWhen']) if (!text(d[f])) bad(`${where}: ${d.id} has no ${f}`);
    if (text(d.ask) && d.ask.length > MAX_ASK) bad(`${where}: the question of ${d.id} is ${d.ask.length} characters, at most ${MAX_ASK}`);
  };
  common.forEach((d) => decision('shared', d));

  const used = new Set();
  const listed = new Set();
  const whole = [];
  for (const n of names) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n)) bad(`${n}: use lower case and dashes in the file name`);
    const kind = read(n, () => load(n));
    if (!kind) continue;
    if (!text(kind.name)) bad(`${n}: name is missing`);
    if (!Array.isArray(kind.gotchas) || !kind.gotchas.every(text)) { bad(`${n}: gotchas must be a list of files, [] when there are none`); continue; }
    if (!Array.isArray(kind.decisions) || !kind.decisions.length) { bad(`${n}: decisions is missing`); continue; }
    kind.gotchas.forEach((g) => used.add(g.replaceAll('\\', '/').split('/').pop()));
    const ids = kind.decisions.map((d) => (typeof d === 'string' ? d : d?.id));
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) bad(`${n}: lists ${id} twice`);
    kind.decisions.forEach((d) => (typeof d === 'string' ? listed.add(d) : decision(n, d)));
    const job = read(n, () => loadJob([n]));
    if (!job) continue;
    whole.push(n);
    const paid = job.decisions.find((d) => d.id === 'paid');
    if (!paid) bad(`${n}: does not ask about spending, add "paid"`);
    else if (paid.delegable !== false || paid.canBeNone !== true) bad(`${n}: paid needs "canBeNone": true and "delegable": false`);
  }
  // a job can be several kinds at once, so they must also fit together
  if (whole.length > 1) read('all kinds together', () => loadJob(whole));
  for (const d of common) if (text(d?.id) && names.length && !listed.has(d.id)) bad(`shared: no kind lists ${d.id}`);
  const gotchas = join(dir, 'gotchas');
  if (existsSync(gotchas)) for (const f of readdirSync(gotchas)) if (!used.has(f)) bad(`gotchas/${f}: no kind lists it, so nobody reads it`);
  return { names, problems };
}

function main() {
  const { names, problems } = checkKinds();
  const local = join('.claude', 'settings.local.json');
  const scratch = existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')).env?.SCRATCH_DIR : undefined;
  const folder = `Scratch folder: ${scratch ?? 'not set'}`;
  if (problems.length) { console.log(['BROKEN', ...problems.map((p) => `- ${p}`)].join('\n')); return 2; }
  console.log(names.length ? `OK ${names.length} kinds: ${names.join(', ')}\n${folder}` : `NONE\nThis project has no kinds yet.\n${folder}`);
  return 0;
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/check-kinds.mjs')) {
  try { process.exitCode = main(); } catch (e) { console.log(`BROKEN\n- ${e.message}`); process.exitCode = 2; }
}
