// Says what a build still owes: every step built, a review by another agent, every check run, the chart updated.
//   node check-build.mjs <plan.json> [--kinds <dir>]     reads brief.json, build.json and chart.json beside the plan
//     exit 0 DONE (writes build-report.html, saves the chart to the project) | 1 START, BUILD, REVIEW, VERIFY, FIX or CHART | 2 BROKEN
// Run from the project root.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkBrief, openKinds } from '../intake/check-brief.mjs';
import { jobChart } from '../intake/chart.mjs';
import { checkPlan } from '../refine/check-plan.mjs';

// what the user reads fits one line
const MAX = 100;
const text = (v) => typeof v === 'string' && v.trim() !== '';
const list = (v) => (Array.isArray(v) ? v : []);

export const planHash = (plan) => createHash('sha256').update(JSON.stringify(plan)).digest('hex').slice(0, 12);
// every check that has to pass: what the plan says each step is done by, and what the user agreed
export const checksOf = (plan, brief) => [...new Set([...plan.steps.map((s) => s.done), ...list(brief.done)])];

export const FORMAT = `build.json, beside the plan:
{ "plan": "<hash>",
  "steps": [ { "name": "<step name from the plan>", "builder": "the agent that built it", "built": "what was made and in which files" } ],
  "review": { "by": "the agent that reviewed, not a builder", "findings": [ { "what": "one line", "fixed": "how" }, { "what": "one line", "left": "why, one line" } ] },
  "verify": [ { "check": "<a check, word for word>", "ok": true, "saw": "what you ran or looked at, and what it showed" } ],
  "try": ["what the user should try, one line each"],
  "waits": ["what needs the user: spending, merging, something only they can do"] }`;

// { status: 'BUILD' | 'REVIEW' | 'VERIFY' | 'FIX' | 'DONE' | 'BROKEN', todo: [lines] }
export function checkBuild(build, plan, brief) {
  const hash = planHash(plan);
  if (build.plan !== hash) return { status: 'BROKEN', todo: [`the plan is not the one this build was started from: look at what is new, then set plan to ${hash}`] };
  const built = new Set(list(build.steps).filter((s) => text(s.built) && text(s.builder)).map((s) => s.name));
  const unbuilt = plan.steps.map((s) => s.name).filter((n) => !built.has(n));
  if (unbuilt.length) return { status: 'BUILD', todo: unbuilt };
  const { review } = build;
  if (!text(review?.by) || !Array.isArray(review.findings)) return { status: 'REVIEW', todo: [] };
  if (list(build.steps).some((s) => s.builder === review.by)) return { status: 'BROKEN', todo: ['the reviewer must be an agent that built none of it'] };
  const open = review.findings.filter((f) => !text(f.fixed) && !text(f.left)).map((f) => f.what);
  if (open.length) return { status: 'FIX', todo: open };
  const long = [...review.findings.filter((f) => text(f.left)).flatMap((f) => [f.what, f.left]), ...list(build.try), ...list(build.waits)].filter((l) => !text(l) || l.length > MAX);
  if (long.length) return { status: 'BROKEN', todo: long.map((l) => `at most ${MAX} characters, shorten it: "${l}"`) };
  const seen = new Map(list(build.verify).map((v) => [v.check, v]));
  const checks = checksOf(plan, brief);
  const unrun = checks.filter((c) => !text(seen.get(c)?.saw));
  if (unrun.length) return { status: 'VERIFY', todo: unrun };
  const failed = checks.filter((c) => seen.get(c).ok !== true);
  if (failed.length) return { status: 'FIX', todo: failed };
  return { status: 'DONE', todo: [] };
}

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ul = (lines) => `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
const part = (title, lines) => (lines.length ? `<h2>${title}</h2>${ul(lines)}` : '');

export function buildReport(build, plan, brief) {
  const left = build.review.findings.filter((f) => text(f.left)).map((f) => `${f.what}. Left: ${f.left}`);
  const checks = checksOf(plan, brief);
  return `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(plan.name)}: built</title>
<style>:root{color-scheme:light dark}body{font:16px/1.45 system-ui,sans-serif;margin:24px auto;max-width:640px;padding:0 16px}h1{font-size:22px}h2{font-size:15px;margin-bottom:4px}ul{margin-top:4px;padding-left:20px}details{margin-top:24px;font-size:13px}</style>
<h1>${esc(plan.name)}: built</h1>
${part('Try this', list(build.try))}${part('Waiting on you', list(build.waits))}${part('Not fixed', left)}
${part('What was built', plan.steps.map((s) => s.name))}
<p>${checks.length} of ${checks.length} checks passed. A second agent reviewed it: ${build.review.findings.length} found, ${build.review.findings.length - left.length} fixed.</p>
<details><summary>For agents</summary>
${part('Built', build.steps.map((s) => `${s.name} (${s.builder}): ${s.built}`))}
${part('Review', build.review.findings.map((f) => `${f.what}: ${f.fixed ?? f.left}`))}
${part('Checks', build.verify.map((v) => `${v.check}: ${v.saw}`))}
</details>
`;
}

const SAY = {
  START: (hash, file) => `No build yet. Write ${file} with "plan": "${hash}" and run the check again after every change.\n\n${FORMAT}`,
  BUILD: (todo) => `Steps still to build:\n${todo}\nRun at the same time every step that needs no other step's result.`,
  REVIEW: () => 'Start a fresh agent that built none of this, not a fork. Give it the brief, the plan and the diff, and ask for: errors, security holes, near-copies of code the project already has, code that is not needed, and anything that does not do what the brief says. Put what it finds under "review".',
  VERIFY: (todo) => `Checks still to run. Run each and write what you saw; look at anything that is seen (open it, take a picture):\n${todo}`,
  FIX: (todo) => `Not passing yet. Fix, then run it again:\n${todo}`,
};

function main(argv) {
  const args = [...argv];
  const k = args.indexOf('--kinds');
  const kinds = k >= 0 ? args.splice(k, 2)[1] : join('.claude', 'intake', 'kinds');
  if (!args[0]) throw new Error('give a plan.json');
  const dir = dirname(args[0]);
  const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
  const plan = read(args[0]);
  const brief = read(join(dir, 'brief.json'));
  const { known, loadJob } = openKinds(kinds);
  const intake = checkBrief(brief, loadJob, known);
  if (intake.status !== 'DONE' || checkPlan(plan, brief, intake.hash).status !== 'DONE') throw new Error('this plan is not finished: it has to be finished before it is built');
  const file = join(dir, 'build.json');
  if (!existsSync(file)) { console.log(`START\n${SAY.START(planHash(plan), file)}`); return 1; }
  const build = read(file);
  const r = checkBuild(build, plan, brief);
  const todo = r.todo.map((t) => `- ${t}`).join('\n');
  if (r.status === 'BROKEN') { console.log(`BROKEN\n${todo}`); return 2; }
  if (r.status !== 'DONE') { console.log(`${r.status}\n${SAY[r.status](todo)}`); return 1; }
  if (build.charted !== true) { console.log('CHART\nBring chart.json beside the plan up to date: what you built is built, or partly if unfinished; "try": true on what the user should try now, and off what was tried. Then set "charted": true in build.json.'); return 1; }
  const chart = jobChart(dir);
  if (chart.message) { console.log(chart.message); return chart.status; }
  // the chart is the app's own description: the next job starts from it
  mkdirSync(join('.claude', 'intake'), { recursive: true });
  copyFileSync(join(dir, 'chart.json'), join('.claude', 'intake', 'chart.json'));
  const report = join(dir, 'build-report.html');
  writeFileSync(report, buildReport(build, plan, brief));
  console.log(`DONE\nReport: ${report}\nChart: ${chart.page}\nHand the user those two files as they are. Your whole reply is them and two short lines: how to try it, and what waits on them. No headings, nothing about checks or how it was built: the report has that.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.log(`BROKEN\n- ${e.message}`); process.exitCode = 2; }
}
