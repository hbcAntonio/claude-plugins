// Checks a refined plan before build. Run from the project root.
//   node check-plan.mjs <brief.json> [--kinds <dir>]      reads plan.json beside the brief
//     exit 0 DONE (writes the plan's page next to it) | 1 START (no plan yet), ASK (one question) | 2 BROKEN
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkBrief, kindsOf, openKinds } from '../intake/check-brief.mjs';
import { FIELDS as BRIEF, fillTemplate, findTemplate, reportData } from '../intake/report.mjs';
import { jobChart } from '../intake/chart.mjs';

const text = (v) => typeof v === 'string' && v.trim() !== '';
const texts = (v) => Array.isArray(v) && v.every(text);
// what the user reads fits two lines on a phone
const MAX = { name: 60, stepName: 40, what: 84, builds: 80, done: 76, risks: 84, tradeoffs: 80, end: 60, later: 76, possible: 80, notPossible: 80, ask: 160, suggest: 160, why: 120 };

// `brief` is a finished one, `hash` its version, `fixed` the ids that are always the user's call.
// { status: 'DONE' | 'ASK' | 'BROKEN', problems, question, open }
export function checkPlan(plan, brief, hash, fixed = []) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const short = (at, k, v) => {
    if (!text(v)) bad(`${at} is missing`);
    else if (v.length > MAX[k]) bad(`${at} is ${v.length} characters, at most ${MAX[k]}: shorten it`);
  };
  const lines = (at, k, v) => { if (!texts(v)) bad(`${at} must be a list of lines, or []`); else v.forEach((l) => short(`${at}: "${l}"`, k, l)); };
  if (plan.brief !== hash) return { status: 'BROKEN', problems: [`the brief is not the one this plan was made from: look at what is new, then set brief to ${hash}`] };

  short('name', 'name', plan.name);
  short('end', 'end', plan.end);
  lines('later', 'later', plan.later);
  lines('possible', 'possible', plan.possible);
  if (!Array.isArray(plan.notPossible)) bad('notPossible must be a list of { what, instead }, or []');
  else for (const n of plan.notPossible) {
    short(`notPossible: "${n?.what}": what`, 'notPossible', n?.what);
    short(`notPossible: "${n?.what}": instead (what the user gets in its place)`, 'notPossible', n?.instead);
  }
  if (plan.possible?.length === 0 && plan.notPossible?.length === 0) bad('possible and notPossible are both empty: say what the research found for each thing the user asked for');
  if (!texts(plan.waits)) bad('waits must be a list: each place where the build would have waited for the user, and how it goes on, or []');
  const byId = new Map(brief.decisions.map((d) => [d.id, d]));
  const covered = new Set();
  const cover = (at, ids) => {
    if (!texts(ids)) { bad(`${at} must be a list of decision ids, or []`); return; }
    for (const id of ids) { if (!byId.has(id)) bad(`${at}: the brief has no decision ${id}`); covered.add(id); }
  };
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  if (!steps.length) bad('steps is missing');
  steps.forEach((s, i) => {
    const at = `step ${i + 1}`;
    short(`${at}: name`, 'stepName', s?.name);
    short(`${at}: what`, 'what', s?.what);
    short(`${at}: done`, 'done', s?.done);
    if (Array.isArray(s?.builds) && !s.builds.length) bad(`${at}: builds is empty, and a step that builds nothing is not a step`);
    for (const k of ['builds', 'risks', 'tradeoffs']) lines(`${at}: ${k}`, k, s?.[k]);
    cover(`${at}: decisions`, s?.decisions);
    const needs = Array.isArray(s?.needs) ? s.needs : [];
    if (!needs.length) bad(`${at}: needs is empty: what must exist or be possible for it, and how do you know?`);
    needs.forEach((n, j) => {
      const here = `${at}, need ${j + 1}`;
      if (!text(n?.need) || !text(n.found)) bad(`${here}: it needs need (what must exist or be possible) and found (what you opened or tried, and what it showed)`);
      if (!['yes', 'no', 'unknown'].includes(n?.answer)) bad(`${here}: answer must be yes, no or unknown`);
      else if (n.answer !== 'yes' && !text(n.how)) bad(`${here}: answer ${n.answer} needs how: the way the step still comes through`);
      if (n?.answer === 'unknown' && !(Array.isArray(s.risks) && s.risks.length)) bad(`${here}: what stays unknown is a risk, so name it in risks of this step`);
    });
  });
  cover('general', plan.general);
  const lost = [...byId.keys()].filter((id) => !covered.has(id));
  if (lost.length) bad(`no step has these decisions, and they are not in general: ${lost.join(', ')}`);

  const { left } = plan;
  if (left !== undefined && (!text(left?.asked) || !text(left.quote))) bad("left needs asked and quote (the user's exact words)");
  const questions = Array.isArray(plan.questions) ? plan.questions : [];
  if (!Array.isArray(plan.questions)) bad('questions must be a list, or []');
  const answers = new Map();
  const open = [];
  for (const q of questions) {
    if (!text(q?.id)) { bad('a question has no id'); continue; }
    if (answers.has(q.id) || open.some((o) => o.id === q.id)) bad(`question ${q.id}: listed twice`);
    if (q.by === undefined) {
      for (const k of ['ask', 'suggest', 'why']) short(`question ${q.id}: ${k}`, k, q[k]);
      if (left && !fixed.includes(q.id)) bad(`question ${q.id}: the user left it to you, so answer it yourself, by delegated`);
      open.push(q);
      continue;
    }
    answers.set(q.id, q);
    if (!text(q.answer)) bad(`question ${q.id}: answer is empty`);
    if (q.by === 'user') { if (!text(q.quote)) bad(`question ${q.id}: by user needs their exact words in quote`); }
    else if (q.by !== 'delegated') bad(`question ${q.id}: by must be user or delegated`);
    else if (!left) bad(`question ${q.id}: by delegated needs left, the words with which the user left it to you`);
    else if (fixed.includes(q.id)) bad(`question ${q.id}: always the user's call, cannot be delegated`);
  }
  if (!Array.isArray(plan.changes)) bad('changes must be a list, or []');
  for (const c of Array.isArray(plan.changes) ? plan.changes : []) {
    const d = byId.get(c?.id);
    if (!d) { bad(`changes: the brief has no decision ${c?.id}`); continue; }
    if (!text(c.now) || !text(c.why)) bad(`changes: ${c.id} needs now and why`);
    // what the user decided is changed by them, or by us only after they left it to us
    if ((d.by === 'user' || fixed.includes(c.id)) && !answers.has(c.id) && !open.some((q) => q.id === c.id)) bad(`changes: ${c.id} is the user's decision, so it needs a question they answered`);
  }
  if (problems.length) return { status: 'BROKEN', problems };
  if (open.length) return { status: 'ASK', problems, question: open[0], open: open.length, ours: open.filter((q) => !fixed.includes(q.id)).length };
  return { status: 'DONE', problems };
}

const LINE = ['text'];
const DECISION = [...BRIEF.decisions, 'why'];
// the fields a template can use: those of the intake report, and the plan's own
export const FIELDS = {
  ...BRIEF,
  name: null, end: null, stepCount: null, possibleCount: null,
  steps: { number: null, name: null, what: null, done: null, builds: LINE, risks: LINE, tradeoffs: LINE, needs: ['need', 'answer', 'found', 'how'], covers: DECISION },
  possible: LINE, notPossible: ['what', 'instead'], later: LINE, waits: LINE, general: DECISION, replaced: DECISION, answers: ['question', 'answer', 'quote', 'delegated'],
};

export function planData(plan, brief, about) {
  const base = reportData(brief, about);
  const lines = (v) => v.map((s) => ({ text: s }));
  const change = new Map(plan.changes.map((c) => [c.id, c]));
  const rows = new Map(base.decisions.map((row) => {
    const { id } = brief.decisions[row.number - 1];
    const c = change.get(id);
    return [id, { ...row, why: c?.why, ...(c && { was: row.decision, decision: c.now }) }];
  }));
  const pick = (ids) => ids.map((id) => rows.get(id));
  return {
    ...base, decisions: base.decisions.map((r) => rows.get(brief.decisions[r.number - 1].id)),
    name: plan.name, end: plan.end, stepCount: plan.steps.length, possibleCount: plan.possible.length,
    steps: plan.steps.map((s, i) => ({
      number: i + 1, name: s.name, what: s.what, done: s.done, builds: lines(s.builds), risks: lines(s.risks), tradeoffs: lines(s.tradeoffs),
      needs: s.needs.map(({ need, answer, found, how }) => ({ need, answer, found, how })), covers: pick(s.decisions),
    })),
    possible: lines(plan.possible), notPossible: plan.notPossible.map(({ what, instead }) => ({ what, instead })), later: lines(plan.later), waits: lines(plan.waits), general: pick(plan.general), replaced: pick(plan.changes.map((c) => c.id)),
    answers: plan.questions.map((q) => ({ question: q.ask, answer: q.answer, quote: q.quote, delegated: q.by === 'delegated' })),
  };
}

export const CLOSING = 'Tell me what to change. To build it, call the build step yourself and give it this plan.';
const SEND = 'Send the user exactly this, nothing before or after:';

function main(argv) {
  const args = [...argv];
  const k = args.indexOf('--kinds');
  const kinds = k >= 0 ? args.splice(k, 2)[1] : join('.claude', 'intake', 'kinds');
  if (!args[0]) throw new Error('give a brief.json');
  const { known, load, loadJob } = openKinds(kinds);
  const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
  const brief = read(args[0]);
  const intake = checkBrief(brief, loadJob, known);
  if (intake.status !== 'DONE') throw new Error(`intake is not finished on this brief (${intake.status}): finish it first`);
  const file = join(dirname(args[0]), 'plan.json');
  if (!existsSync(file)) { console.log(`START ${intake.hash}\nNo plan yet. Research every step, then write ${file} with this hash as brief.`); return 1; }
  const plan = read(file);
  const job = loadJob(kindsOf(brief));
  const r = checkPlan(plan, brief, intake.hash, job.decisions.filter((f) => f.delegable === false).map((f) => f.id));
  if (r.status === 'BROKEN') { console.log(['BROKEN', ...r.problems.map((p) => `- ${p}`)].join('\n')); return 2; }
  if (r.status === 'ASK') {
    const q = r.question;
    const one = r.ours === 1;
    const head = r.ours ? `${one ? 'One question' : `${r.ours} questions`} I must ask before the plan is ready. Say "you decide" and I'll settle ${one ? 'it' : 'them all'} myself.\n\n` : '';
    console.log(`ASK ${q.id} (${r.open} open)\n${SEND}\n${head}${q.ask}\nSuggested: ${q.suggest}\nWhy: ${q.why}`);
    return 1;
  }
  const chart = jobChart(dirname(args[0]));
  if (chart.message) { console.log(chart.message); return chart.status; }
  const here = dirname(fileURLToPath(import.meta.url));
  const template = findTemplate(dirname(kinds), here, 'plan');
  const data = planData(plan, brief, { job, kindName: (n) => load(n).name.split(':')[0], result: intake });
  const { text: filled, omitted } = fillTemplate(readFileSync(template, 'utf8'), data, template, FIELDS);
  const page = join(dirname(args[0]), `plan${extname(template)}`);
  writeFileSync(page, filled);
  const warning = omitted.length ? `\nWarning: this plan's format leaves out ${omitted.length} of the ${brief.decisions.length} decisions: ${omitted.map((n) => `#${n}`).join(', ')}.` : '';
  console.log(`DONE ${intake.hash}\nEvery step is researched. Refine ends here: build nothing.\nPlan: ${page}\nChart: ${chart.page}\nHand the user those two files as they are, with exactly this, nothing before or after:\n${CLOSING}\nThe plan: ${page}\nThe chart: ${chart.page}${warning}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.log(`BROKEN\n- ${e.message}`); process.exitCode = 2; }
}
