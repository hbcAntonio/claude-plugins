// Checks an intake brief before build. Run from the project root.
//   node check-brief.mjs <brief.json> [--kinds <dir>]
//     exit 0 DONE (the plan is finished, intake ends) | 1 TYPES (yes or no is due on one or more kinds), RECHECK (the types are due a second look), CHECKPOINT (ask whether that was enough), ASK (one question) or READ (blind read due) | 2 BROKEN
//     DONE also writes the report next to the brief, in the format of the project's template (report.html beside its kinds folder) or the one here
//   node check-brief.mjs --list [--kinds <dir>]             prints all that routing needs: kinds, decisions, scratch folder
//   node check-brief.mjs --reader <brief.json>                 prints what a blind reader gets
//   node check-brief.mjs --gotchas <kind,kind> [--kinds <dir>]   prints the gotcha files, one per line
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findTemplate, makeReport } from './report.mjs';
import { jobChart } from './chart.mjs';

const BY = ['user', 'delegated', 'assumption', 'open', 'none'];
const text = (v) => typeof v === 'string' && v.trim() !== '';
const list = (v) => Array.isArray(v) && v.length > 0 && v.every(text);
// what the user reads must be answerable at a glance, so its parts have a length limit
const MAX = { typeWhy: 80, ask: 160, suggest: 160, why: 120, short: 110 };
// the plan in the user's few lines, and how many of our own decisions we ask them to look at
const LINES = { summary: 6, check: 5 };
const long = (what, v) => (text(v) && v.length > MAX[what] ? `${what} is ${v.length} characters, at most ${MAX[what]}: shorten it` : null);
// after this many answers the user is asked whether that is enough: a check-in, not a limit
const CHECK_IN = 10;
// how many of the coming questions that check-in shows, so the user can judge whether they matter
const PREVIEW = 3;
// readers can always find one more detail, so what this many rounds leave open is settled without another one
const ROUNDS = 2;
const flat = (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();

// One job from one or more kinds: every gotcha file once, every decision once. A kind may list a decision by the id
// it has in `shared`. Order: each kind is biggest first, so all the first places come before all the second places.
export function mergeKinds(kinds, shared = []) {
  const byId = new Map();
  for (const kind of kinds) kind.decisions.forEach((d, place) => {
    const f = typeof d === 'string' ? shared.find((s) => s.id === d) : d;
    if (!f) throw new Error(`"${kind.name}" lists "${d}", which is not in shared.json`);
    const seen = byId.get(f.id);
    if (seen && JSON.stringify(seen.f) !== JSON.stringify(f)) throw new Error(`two kinds define "${f.id}" differently: move it to shared.json or rename one`);
    byId.set(f.id, { f, place: Math.min(place, seen?.place ?? place) });
  });
  return {
    // each kind's biggest decision: together they describe the idea
    first: [...byId.values()].filter(({ place }) => place === 0).map(({ f }) => f.id),
    gotchas: [...new Set(kinds.flatMap((k) => k.gotchas))],
    decisions: [...byId.values()].sort((a, b) => a.place - b.place).map(({ f }) => f),
  };
}

// the kinds the user said yes to; with only one kind to choose from nobody is asked
export const kindsOf = (brief) => (brief.types ?? []).filter((t) => t.answer === 'yes' || t.answer === undefined).map((t) => t.kind);

// what a blind reader sees: the brief's own words, without who decided, the suggestions or their reasons
export function readerText(brief) {
  const { request, goal, done, limits } = brief;
  return JSON.stringify({ request, goal, kinds: kindsOf(brief), done, limits, decisions: (brief.decisions ?? []).map(({ id, decision }) => ({ id, decision })) }, null, 2);
}
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
export const briefHash = (brief) => sha(readerText(brief));
// the idea as described so far; a second look at the types holds for this version of it
export const ideaHash = (brief, first) =>
  sha(JSON.stringify([brief.request, first.map((id) => [id, (brief.decisions ?? []).find((d) => d?.id === id)?.decision])]));

// { status: 'DONE' | 'TYPES' | 'RECHECK' | 'CHECKPOINT' | 'ASK' | 'READ' | 'BROKEN', problems, question, hash, asked, corrected }
// The kinds come first: a kind left out is a set of questions nobody asks, and only the user can see it is missing.
// The first pick is a guess from the request alone; RECHECK is due once the idea is described and the source can be looked at.
// `types` lists every kind suggested or added, in asking order; the job's kinds are the ones the user said yes to.
export function checkTypes(brief, known) {
  const problems = [];
  const types = Array.isArray(brief.types) ? brief.types : [];
  if (!types.length) problems.push('types needs at least one entry');
  const seen = new Set();
  const open = [];
  types.forEach((t, i) => {
    if (!known.includes(t?.kind)) { problems.push(`types: unknown kind ${t?.kind}; known: ${known.join(', ')}`); return; }
    if (seen.has(t.kind)) problems.push(`types: ${t.kind} is listed twice`);
    seen.add(t.kind);
    if (known.length === 1) return;
    if (t.answer === undefined) {
      if (!text(t.why)) problems.push(`types: ${t.kind} needs a short why`);
      else if (long('typeWhy', t.why)) problems.push(`types: ${t.kind}: ${long('typeWhy', t.why)}`);
      open.push({ ...t, place: i + 1 });
    } else if (!['yes', 'no'].includes(t.answer)) problems.push(`types: ${t.kind}: answer must be yes or no`);
    else if (!text(t.quote)) problems.push(`types: ${t.kind}: an answer needs the user's exact words in quote`);
  });
  const kinds = kindsOf(brief);
  if (!problems.length && !open.length && !kinds.length) problems.push('the user refused every type: ask which one fits; if none does, add generic with their words');
  return { problems, open, total: types.length, kinds };
}

// `jobFor` turns kinds into what mergeKinds returns; `known` is every kind there is to choose from
export function checkBrief(brief, jobFor, known) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const points = Array.isArray(brief.checkpoints) ? brief.checkpoints : [];
  const last = points.at(-1);
  const enough = last?.enough === true;
  // what the user left to us by saying "enough" is not a question they answered
  const leftToUs = (d) => points.some((c) => c?.asked === d.asked);
  const answered = (Array.isArray(brief.decisions) ? brief.decisions : []).filter((d) => text(d?.asked) && typeof d.matched === 'boolean' && !leftToUs(d));
  // a brief that already has answers but no checkpoints is from before they existed: it finishes the way it started
  if (!Array.isArray(brief.checkpoints) && !answered.length) return { status: 'BROKEN', problems: ['checkpoints is missing: start with "checkpoints": []'] };
  if (points.some((c) => !Number.isInteger(c?.at) || !text(c.asked) || !text(c.quote) || typeof c.enough !== 'boolean'))
    return { status: 'BROKEN', problems: ["a checkpoint needs at (the number of answers), asked, quote (the user's exact words) and enough (true or false)"] };
  const types = checkTypes(brief, known);
  if (types.problems.length) return { status: 'BROKEN', problems: types.problems };
  if (types.open.length) return { status: 'TYPES', problems, types };
  const job = jobFor(types.kinds);
  for (const k of ['request', 'goal']) if (!text(brief[k])) bad(`${k} is missing`);
  for (const k of ['done', 'limits']) if (!list(brief[k])) bad(`${k} needs at least one entry`);

  const given = Array.isArray(brief.decisions) ? brief.decisions : [];
  if (!given.length) bad('decisions is missing');
  const byId = new Map();
  for (const d of given) {
    if (!text(d?.id)) { bad('a decision has no id'); continue; }
    if (byId.has(d.id)) bad(`${d.id}: listed twice`);
    byId.set(d.id, d);
    const inKind = job.decisions.some((f) => f.id === d.id);
    if (!BY.includes(d.by)) bad(`${d.id}: by must be one of ${BY.join(', ')}`);
    if (inKind && d.expensive === false) bad(`${d.id}: the kind file says it is expensive; a brief cannot downgrade it`);
    if (!inKind && typeof d.expensive !== 'boolean') bad(`${d.id}: not in the kind file, so it must say expensive true or false`);
    if (d.by === 'none' && !job.decisions.some((f) => f.id === d.id && f.canBeNone)) bad(`${d.id}: by none is only for a decision the kind file marks canBeNone`);
    if (d.by !== 'open' && !text(d.decision)) bad(`${d.id}: decision is empty`);
    if (d.by !== 'open' && text(d.asked) && text(d.suggest) && typeof d.matched !== 'boolean' && !leftToUs(d))
      bad(`${d.id}: matched must say whether the answer was the suggested one (true or false)`);
    if (d.by === 'user' || d.by === 'delegated') {
      if (!text(d.quote)) bad(`${d.id}: by ${d.by} needs the user's exact words in quote`);
      else if (!text(d.asked) && !flat(brief.request ?? '').includes(flat(d.quote)))
        bad(`${d.id}: the quote is not in the request, so asked must hold the question it answers`);
    }
  }

  for (const f of job.decisions) {
    const d = byId.get(f.id);
    if (!d) bad(`${f.id}: missing (${f.name})`);
    else if (d.by === 'delegated' && f.delegable === false) bad(`${f.id}: always the user's call, cannot be delegated`);
  }

  // what the last round still found: new decisions we settled, which no reader sees again
  const read = brief.blindRead;
  const settled = read?.settled ?? [];
  if (!Array.isArray(settled) || settled.length && read.round !== ROUNDS) bad(`blindRead: settled is a list of decision ids, and only for what round ${ROUNDS} found`);
  else for (const id of settled) {
    if (job.decisions.some((f) => f.id === id)) bad(`blindRead: ${id} is in the kind file, so the user decides it`);
    else if (!['assumption', 'delegated'].includes(byId.get(id)?.by)) bad(`blindRead: settled lists ${id}, so it must be a decision you settled yourself, by assumption`);
  }

  // the job's order is biggest first; the brief's own expensive decisions follow
  const extra = given.filter((d) => d?.expensive === true && !job.decisions.some((f) => f.id === d.id));
  const open = [...job.decisions.map((f) => ({ f, d: byId.get(f.id) })), ...extra.map((d) => ({ f: null, d }))]
    .filter(({ d }) => d && (d.by === 'open' || (d.by === 'assumption' && !settled.includes(d.id))));
  // before the next question, not after the last: an added type changes which question is next
  const unlisted = known.filter((k) => k !== 'generic' && !brief.types.some((t) => t.kind === k));
  const described = job.first.every((id) => byId.has(id) && !['open', 'assumption'].includes(byId.get(id).by));
  const idea = ideaHash(brief, job.first);
  const recheck = described && unlisted.length > 0 && brief.recheck?.hash !== idea && !(enough && brief.recheck);
  if (brief.recheck !== undefined && !list(brief.recheck?.looked)) bad('recheck needs looked: what you opened or searched, and what it showed');

  // what "enough" would leave to us; the rest is always the user's call
  const ours = open.filter(({ f }) => f?.delegable !== false);
  if (enough && !recheck) for (const { d } of ours) bad(`${d.id}: the user said enough, so settle it yourself: by delegated, with asked and quote from the checkpoint`);
  const checkpoint = Array.isArray(brief.checkpoints) && !enough && !recheck && ours.length > 0 && answered.length >= (last?.at ?? 0) + CHECK_IN;

  const next = ours.slice(0, PREVIEW).map(({ f, d }) => ({ id: d.id, ask: d.ask ?? f?.ask ?? d.id.replaceAll('-', ' ') }));
  if (checkpoint) for (const q of next) if (long('ask', q.ask)) bad(`${q.id}: ${long('ask', q.ask)}`);

  // only the question that is up next needs its suggestion: later ones are better written after this answer
  if (open.length && !recheck && !checkpoint && !(enough && ours.length)) {
    const { f, d } = open[0];
    if (!text(d.suggest) || !text(d.why)) bad(`${d.id}: it is the next question, so it needs suggest and why`);
    for (const m of [long('ask', d.ask ?? f?.ask), long('suggest', d.suggest), long('why', d.why)]) if (m) bad(`${d.id}: ${m}`);
  }

  if (problems.length) return { status: 'BROKEN', problems };
  if (recheck) return { status: 'RECHECK', problems, hash: idea, unlisted };
  if (checkpoint) return { status: 'CHECKPOINT', problems, asked: answered.length, ours: ours.length, next: next.map((q) => q.ask), theirs: open.filter((o) => !ours.includes(o)).map(({ f }) => f.name) };
  if (!open.length) {
    const hash = briefHash(brief);
    const r = read;
    const seen = settled.length ? briefHash({ ...brief, decisions: given.filter((d) => !settled.includes(d.id)) }) : hash;
    if (r?.hash !== seen) {
      if (r?.round === ROUNDS) return { status: 'BROKEN', problems: [`${ROUNDS} rounds of blind readers are done, and the brief is not the one they read. What they found goes in as new decisions, listed in settled, with nothing else changed. Only if the user changed or answered something since: take blindRead out, and the rounds start again`] };
      return { status: 'READ', problems, hash, round: r?.round === 1 ? 2 : 1 };
    }
    if (!Array.isArray(r.differences) || r.readers !== 2) return { status: 'BROKEN', problems: ['blindRead needs readers: 2 and differences: []'] };
    if (r.differences.length) return { status: 'BROKEN', problems: ['blindRead found differences: add each as an open decision, ask it, then read again'] };
    // what the report needs and only the brief can say; a brief from before checkpoints lacks it, and its report says so
    if (Array.isArray(brief.checkpoints)) {
      for (const [k, what] of [['risks', 'what could go wrong or is not tested yet'], ['questions', 'up to three questions still worth asking']])
        if (!Array.isArray(brief[k]) || !brief[k].every(text)) bad(`${k} is missing: ${what}, one line each, or [] when there is nothing`);
      if (!list(brief.summary) || brief.summary.length > LINES.summary) bad(`summary needs 1 to ${LINES.summary} lines: the plan for someone who reads nothing else`);
      else for (const s of brief.summary) if (long('short', s)) bad(`summary: ${long('short', s)}`);
      for (const d of given) if (long('short', d.short)) bad(`${d.id}: ${long('short', d.short)}`);
      for (const f of job.decisions) if (f.delegable === false && !text(byId.get(f.id).short) && long('short', byId.get(f.id).decision)) bad(`${f.id}: it needs short, one line of at most ${MAX.short} characters`);
      const own = given.filter((d) => ['assumption', 'delegated'].includes(d.by));
      const check = own.filter((d) => text(d.short)).length;
      if (own.length && (!check || check > LINES.check)) bad(`give 1 to ${LINES.check} of the decisions you settled a short: the ones the user is most likely to want different`);
      for (const d of given) if (['assumption', 'delegated'].includes(d.by) && !text(d.why)) bad(`${d.id}: it needs why you settled it this way`);
      if (problems.length) return { status: 'BROKEN', problems };
    }
    return { status: 'DONE', problems, hash, asked: answered.length, corrected: answered.filter((d) => !d.matched).length, enough, settled: settled.length };
  }
  const { f, d } = open[0];
  return { status: 'ASK', problems, left: open.length, question: { id: d.id, ask: d.ask ?? f?.ask ?? d.id, suggest: d.suggest, why: d.why } };
}

export const closing = (enough) =>
  `Tell me what to change${enough ? '' : ', or say "keep going" for more questions'}. When it's right, say "go plan it": I'll research every step and write the plan. Nothing gets built.`;

const SEND = 'Send the user exactly this, nothing before or after:';

// the kinds of work a project has: { known, load, shared, loadJob }
export function openKinds(kinds = join('.claude', 'intake', 'kinds')) {
  // the project's kinds, then the skill's own generic one, which needs nothing from the project
  const known = [...(existsSync(kinds) ? readdirSync(kinds).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((n) => n !== 'generic' && n !== 'shared').sort() : []), 'generic'];
  const load = (name) => {
    if (!known.includes(name)) throw new Error(`unknown kind ${name}; known: ${known.join(', ')}`);
    return JSON.parse(readFileSync(join(name === 'generic' ? dirname(fileURLToPath(import.meta.url)) : kinds, `${name}.json`), 'utf8'));
  };
  const shared = () => { const p = join(kinds, 'shared.json'); return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).decisions : []; };
  // checks that the gotcha files are really there, so none is skipped in silence
  const loadJob = (names) => {
    if (names.length > 1 && names.includes('generic')) throw new Error('generic is for a job no other kind fits: use it alone, or take its entry out');
    const job = mergeKinds(names.map(load), shared());
    const all = job.gotchas;
    const gone = all.filter((p) => !existsSync(p));
    if (gone.length) throw new Error(`gotcha file not found: ${gone.join(', ')}`);
    return job;
  };
  return { known, load, shared, loadJob };
}

// what the user answered is easy to record as a decision and leave out of the plan they read
export function summaryDue(brief) {
  const answers = [...new Set(brief.decisions.filter((d) => d.asked && d.quote).map((d) => d.quote.slice(0, 160)))];
  if (!answers.length) return '';
  return `\nFirst: every number, time and "no …" in these answers of the user has its words in a line of "summary". One missing: add it and run the check again.\n${answers.map((q) => `- ${q}`).join('\n')}`;
}

function main(argv) {
  const args = [...argv];
  const k = args.indexOf('--kinds');
  const kinds = k >= 0 ? args.splice(k, 2)[1] : join('.claude', 'intake', 'kinds');
  const { known, load, shared, loadJob } = openKinds(kinds);
  if (args[0] === '--list') {
    const own = known.filter((n) => n !== 'generic');
    const ids = (n) => load(n).decisions.map((d) => d.id ?? d).join(', ');
    for (const n of known) console.log(`${n}: ${load(n).name} [${ids(n)}]`);
    console.log('\nDecisions:');
    for (const d of mergeKinds((own.length ? own : known).map(load), shared()).decisions)
      console.log(`${d.id}: ${d.ask}${d.settledWhen ? ` Settled when: ${d.settledWhen}` : ''}${d.canBeNone ? ' Can be none.' : ''}`);
    const local = join('.claude', 'settings.local.json');
    const dir = existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')).env?.SCRATCH_DIR : undefined;
    console.log(`\nScratch folder: ${!dir ? 'not set' : existsSync(dir) ? dir : `${dir} (not reachable)`}`);
    return 0;
  }
  if (args[0] === '--gotchas') {
    const names = (args[1] ?? '').split(',').filter(Boolean);
    if (!names.length) throw new Error('give at least one kind');
    console.log(loadJob(names).gotchas.join('\n'));
    return 0;
  }
  if (args[0] === '--reader') { console.log(readerText(JSON.parse(readFileSync(args[1], 'utf8')))); return 0; }
  if (!args[0]) throw new Error('give a brief.json');
  const brief = JSON.parse(readFileSync(args[0], 'utf8'));
  const r = checkBrief(brief, loadJob, known);
  if (r.status === 'BROKEN') { console.log(['BROKEN', ...r.problems.map((p) => `- ${p}`)].join('\n')); return 2; }
  if (r.status === 'TYPES') {
    // all the messages at once, so nothing has to run between two answers
    const { open, total } = r.types;
    const later = brief.recheck !== undefined; // suggested by the second look, not by the first guess
    const intro = !later && open.length === total ? "My first guess at the types of work, one at a time, yes or no. Add one any time; I'll check again once I know the idea.\n" : '';
    const line = (t, i) => {
      const name = load(t.kind).name.split(':')[0];
      return later ? `${open.length > 1 ? `${i + 1} of ${open.length}: ` : ''}Add **${name}** too? ${t.why}` : `${t.place} of ${total}: **${name}?** ${t.why}`;
    };
    console.log(`TYPES ${open.length} to ask\nSend one message at a time, exactly as printed, and run nothing in between:`);
    open.forEach((t, i) => console.log(`\n--- message ${i + 1}\n${i ? '' : intro}${line(t, i)}`));
    return 1;
  }
  if (r.status === 'RECHECK') {
    console.log(`RECHECK ${r.hash}\nThe idea is described. Look in the source at what it touches, then check the types again.\nNot in the brief yet: ${r.unlisted.join(', ')}`);
    return 1;
  }
  if (r.status === 'CHECKPOINT') {
    const theirs = r.theirs.length ? ` You'd still decide ${r.theirs.join(' and ')}.` : '';
    console.log(`CHECKPOINT ${r.asked}\n${SEND}\nThat's ${r.asked} questions. Is this enough, or do you want to keep aligning? If it's enough, I'll settle the other ${r.ours} myself and send you the full report. Intake never builds.${theirs}\n\nNext I'd ask:\n${r.next.map((q) => `- ${q}`).join('\n')}${r.ours > r.next.length ? `\n- and ${r.ours - r.next.length} more` : ''}`);
    return 1;
  }
  if (r.status === 'READ') { console.log(`READ ${r.hash}${summaryDue(brief)}\nNo expensive decision is open. Two blind readers are due on this version: round ${r.round} of ${ROUNDS}.${r.round === ROUNDS ? ' It is the last: what they still find you settle yourself.' : ''}`); return 1; }
  if (r.status === 'DONE') {
    const chart = jobChart(dirname(args[0]));
    if (chart.message) { console.log(chart.message); return chart.status; }
    const template = findTemplate(dirname(kinds), dirname(fileURLToPath(import.meta.url)));
    const { text: filled, omitted } = makeReport(template, brief, { job: loadJob(kindsOf(brief)), kindName: (k) => load(k).name.split(':')[0], result: r });
    const report = join(dirname(args[0]), `intake-report${extname(template)}`);
    writeFileSync(report, filled);
    const warning = omitted.length ? `\nWarning: this report's format leaves out ${omitted.length} of the ${brief.decisions.length} decisions: ${omitted.map((n) => `#${n}`).join(', ')}.` : '';
    console.log(`DONE ${r.hash}\n${r.settled ? 'The rounds of blind readers are done, and you settled what they still found.' : 'Both blind readers would build the same thing.'} Intake ends here: build nothing.\nReport: ${report}\nChart: ${chart.page}\nHand the user those two files as they are, with exactly this, nothing before or after:\n${closing(r.enough)}\nThe plan: ${report}\nThe chart: ${chart.page}${warning}`);
    return 0;
  }
  const q = r.question;
  console.log(`ASK ${q.id} (${r.left} open)\n${SEND}\n${q.ask}\nSuggested: ${q.suggest}\nWhy: ${q.why}`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.log(`BROKEN\n- ${e.message}`); process.exitCode = 2; }
}
