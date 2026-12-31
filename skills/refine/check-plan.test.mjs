// node --test check-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { briefHash } from '../intake/check-brief.mjs';
import { fillTemplate } from '../intake/report.mjs';
import { CLOSING, FIELDS, checkPlan, planData } from './check-plan.mjs';

const said = (id) => ({ id, decision: `${id} x`, by: 'user', quote: 'button' });
const read = (b) => ({ ...b, blindRead: { hash: briefHash(b), readers: 2, differences: [] } });
const brief = read({
  types: [{ kind: 'generic' }], request: 'Make the button larger', checkpoints: [], goal: 'g', summary: ['s'], done: ['d'], limits: ['l'], risks: [], questions: [],
  recheck: { hash: 'x', looked: ['l'] },
  decisions: [...['outcome', 'reference', 'scope', 'keep', 'place'].map(said), { id: 'paid', decision: 'nothing is paid for', by: 'none' },
    { id: 'tint', decision: 'ask the user', by: 'assumption', expensive: false, why: 'w', short: 'Tint: ask' }],
});
const hash = briefHash(brief);
const need = { need: 'it fits', answer: 'yes', found: 'opened the page' };
const step = { name: 'Button', what: 'The button.', builds: ['A larger button'], done: 'it is larger', risks: [], tradeoffs: [], decisions: ['outcome', 'place', 'tint'], needs: [need] };
const plan = { brief: hash, name: 'Larger button', possible: ['A larger button'], notPossible: [], steps: [step], end: 'a larger button', later: [], general: ['reference', 'scope', 'keep', 'paid'], waits: [], changes: [], questions: [] };
const run = (more) => checkPlan({ ...plan, ...more }, brief, hash, ['paid']);
const one = (more) => run({ steps: [{ ...step, ...more }] });
const broken = (r, words) => {
  assert.equal(r.status, 'BROKEN');
  assert.ok(r.problems.some((p) => p.includes(words)), `wanted "${words}" in ${JSON.stringify(r.problems)}`);
};

test('every step is researched, with what was found', () => {
  assert.equal(run().status, 'DONE');
  broken(one({ needs: [] }), 'step 1: needs is empty');
  broken(one({ needs: [{ ...need, found: '' }] }), 'step 1, need 1: it needs need');
  broken(one({ needs: [{ ...need, answer: 'maybe' }] }), 'answer must be yes, no or unknown');
  // a no is only half an answer, and what stays unknown is a risk
  broken(one({ needs: [{ ...need, answer: 'no' }] }), 'answer no needs how');
  assert.equal(one({ needs: [{ ...need, answer: 'no', how: 'widen the panel' }] }).status, 'DONE');
  broken(one({ needs: [{ ...need, answer: 'unknown', how: 'h' }] }), 'name it in risks');
  assert.equal(one({ needs: [{ ...need, answer: 'unknown', how: 'h' }], risks: ['r'] }).status, 'DONE');
});

test('a step builds something and reads at a glance', () => {
  broken(one({ builds: [] }), 'a step that builds nothing is not a step');
  broken(one({ builds: ['x'.repeat(81)] }), 'at most 80');
  broken(one({ done: undefined }), 'step 1: done is missing');
  broken(run({ steps: [] }), 'steps is missing');
  broken(run({ name: undefined }), 'name is missing');
  broken(run({ waits: undefined }), 'waits must be a list');
});

test('the user is told what is possible and what is not', () => {
  const no = { what: 'A round button', instead: 'a square one' };
  assert.equal(run({ notPossible: [no] }).status, 'DONE');
  assert.equal(run({ possible: [], notPossible: [no] }).status, 'DONE');
  broken(run({ possible: undefined }), 'possible must be a list');
  broken(run({ notPossible: undefined }), 'notPossible must be a list');
  broken(run({ possible: [] }), 'both empty');
  broken(run({ notPossible: [{ what: 'A round button' }] }), 'instead');
  const page = (p) => fillTemplate(template, planData({ ...plan, ...p }, brief, about), 'plan.html', FIELDS).text.split('<details>')[0];
  assert.match(page({ notPossible: [no] }), /Possible<\/h2>\n<ul>\n<li>A larger button[^]+Not possible<\/h2>[^]+A round button<br><i>Instead: a square one/);
  assert.match(page({}), /all you asked for can be done/);
});

test('no decision drops out, and a plan belongs to one version of the brief', () => {
  broken(run({ general: ['reference', 'scope', 'paid'] }), 'not in general: keep');
  broken(one({ decisions: ['nope'] }), 'the brief has no decision nope');
  broken(run({ brief: 'old' }), `set brief to ${hash}`);
});

test('only what research cannot settle is asked, and the user can leave it to us, except spending', () => {
  const q = { id: 'place', ask: 'Where?', suggest: 's', why: 'w' };
  const change = { id: 'place', now: 'the menu', why: 'no room' };
  const left = { asked: 'Where?', quote: 'you decide' };
  // our own decision changes on what was found; the user's needs their answer
  assert.equal(run({ changes: [{ ...change, id: 'tint' }] }).status, 'DONE');
  broken(run({ changes: [change] }), "place is the user's decision");
  const r = run({ changes: [change], questions: [q] });
  assert.deepEqual([r.status, r.question.id, r.open, r.ours], ['ASK', 'place', 1, 1]);
  assert.equal(run({ changes: [change], questions: [{ ...q, by: 'user', answer: 'a', quote: 'fine' }] }).status, 'DONE');
  broken(run({ questions: [{ ...q, by: 'user', answer: 'a' }] }), 'exact words in quote');
  broken(run({ questions: [q], left }), 'the user left it to you');
  broken(run({ questions: [{ ...q, by: 'delegated', answer: 'a' }] }), 'needs left');
  assert.equal(run({ questions: [{ ...q, by: 'delegated', answer: 'a' }], left }).status, 'DONE');
  broken(run({ questions: [{ ...q, id: 'paid', by: 'delegated', answer: 'a' }], left }), "always the user's call");
  assert.deepEqual([run({ questions: [{ ...q, id: 'paid' }], left }).status, run({ questions: [{ ...q, id: 'paid' }], left }).ours], ['ASK', 0]);
  broken(run({ questions: [{ ...q, ask: 'x'.repeat(161) }] }), 'at most 160');
});

const template = readFileSync(new URL('./plan-template.html', import.meta.url), 'utf8');
const job = { decisions: [{ id: 'paid', name: 'spending', delegable: false }] };
const about = { job, kindName: (k) => k, result: { hash, asked: 0, corrected: 0, enough: false } };
const full = { ...plan, later: ['A sound'], waits: ['the tint: picked by the build'], changes: [{ id: 'tint', now: 'a shade darker', why: 'contrast' }], steps: [{ ...step, risks: ['it may <wrap>'], needs: [{ ...need, answer: 'no', how: 'widen the panel' }] }] };

test('people get the roadmap, the research and the decisions are folded away for the build', () => {
  const { text, omitted } = fillTemplate(template, planData(full, brief, about), 'plan.html', FIELDS);
  assert.deepEqual(omitted, []);
  const [page, rest] = text.slice(text.indexOf('<main>')).split('<details>');
  for (const s of ['<h1>Larger button</h1>', '1. Button', 'A larger button', '</b> it is larger', 'it may &#60;wrap&#62;', 'with a larger button.', 'A sound']) assert.ok(page.includes(s), s);
  assert.doesNotMatch(page, /[ >]#\d|credit|widen|opened|parallel|depend/i);
  for (const s of ['it fits: <b>no</b>. opened the page<br>How: widen the panel', 'a shade darker', 'Before the research: ask the user Changed because: contrast', 'the tint: picked by the build', 'You must plan it', 'Do not stop to ask the user']) assert.ok(rest.includes(s), s);
  // same plan, same bytes; a format of one's own; a wrong field inside a step is an error
  assert.equal(fillTemplate(template, planData(full, brief, about), 'plan.html', FIELDS).text, text);
  const fill = (t) => fillTemplate(t, planData(full, brief, about), 'plan.md', FIELDS).text;
  assert.equal(fill('{{#steps}}{{number}} {{name}}: {{#builds}}{{text}}{{/builds}}{{/steps}}'), '1 Button: A larger button');
  assert.throws(() => fill('{{#steps}}{{#builds}}{{txet}}{{/builds}}{{/steps}}'), /no field "txet"/);
  assert.throws(() => fill('{{steps}}'), /with these fields inside: number, name/);
});

test('refine never builds', () => {
  const skill = readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /Refine never builds/);
  assert.doesNotMatch(CLOSING, /\?|I'll build/);
});

test('command line', () => {
  const root = mkdtempSync(join(tmpdir(), 'refine-'));
  const file = join(root, 'brief.json');
  const cli = () => spawnSync(process.execPath, [fileURLToPath(new URL('./check-plan.mjs', import.meta.url)), file], { cwd: root, encoding: 'utf8' });
  const put = (n, v) => writeFileSync(join(root, n), JSON.stringify(v));
  put('brief.json', { ...brief, blindRead: undefined });
  assert.match(cli().stdout, /intake is not finished on this brief \(READ\)/);
  put('brief.json', brief);
  const start = cli();
  assert.equal(start.status, 1);
  assert.ok(start.stdout.startsWith(`START ${hash}\n`));
  put('plan.json', { ...full, questions: [{ id: 'q', ask: 'Where?', suggest: 's', why: 'w' }] });
  assert.match(cli().stdout, /^ASK q \(1 open\)\nSend .+:\nOne question I must ask.+settle it myself\.\n\nWhere\?\nSuggested: s\nWhy: w\n$/);
  put('plan.json', full);
  assert.match(cli().stdout, /^CHART\n/);
  put('chart.json', { name: 'App', pages: [{ id: 'main', name: 'Overview', rows: [{ boxes: [{ id: 'a', name: 'Page', status: 'built' }] }] }] });
  const before = readFileSync(file, 'utf8');
  const done = cli();
  assert.equal(done.status, 0, done.stdout + done.stderr);
  const page = join(root, 'plan.html');
  assert.equal(done.stdout, `DONE ${hash}\nEvery step is researched. Refine ends here: build nothing.\nPlan: ${page}\nChart: ${join(root, 'chart.html')}\nHand the user those two files as they are, with exactly this, nothing before or after:\n${CLOSING}\nThe plan: ${page}\nThe chart: ${join(root, 'chart.html')}\n`);
  assert.match(readFileSync(page, 'utf8'), /^<!doctype html>/);
  assert.equal(readFileSync(file, 'utf8'), before);
  put('plan.json', { ...full, steps: [] });
  assert.equal(cli().status, 2);
});
