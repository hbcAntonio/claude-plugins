import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { briefHash } from '../intake/check-brief.mjs';
import { buildReport, checkBuild, planHash } from './check-build.mjs';

const plan = { name: 'CSV export', steps: [{ name: 'Button', done: 'the file has every order' }, { name: 'Chart', done: 'the totals match' }] };
const brief = { done: ['the file opens', 'the totals match'] };
const built = () => ({
  plan: planHash(plan),
  steps: plan.steps.map((s) => ({ name: s.name, builder: 'builder', built: 'src/a.js' })),
  review: { by: 'reviewer', findings: [{ what: 'no header row', fixed: 'added' }, { what: 'slow on 10,000 orders', left: 'you have 200' }] },
  verify: ['the file has every order', 'the totals match', 'the file opens'].map((check) => ({ check, ok: true, saw: 'ran it' })),
});
const after = (change) => { const b = built(); change(b); return checkBuild(b, plan, brief); };

test('done only with every step built, reviewed by another agent and every check run and passed', () => {
  assert.equal(after(() => {}).status, 'DONE');
  assert.deepEqual(after((b) => b.steps.pop()), { status: 'BUILD', todo: ['Chart'] });
  assert.equal(after((b) => delete b.review).status, 'REVIEW');
  assert.equal(after((b) => { b.review.by = 'builder'; }).status, 'BROKEN');
  assert.deepEqual(after((b) => delete b.review.findings[0].fixed), { status: 'FIX', todo: ['no header row'] });
  assert.deepEqual(after((b) => b.verify.pop()), { status: 'VERIFY', todo: ['the file opens'] });
  assert.deepEqual(after((b) => { b.verify[0].ok = false; }), { status: 'FIX', todo: ['the file has every order'] });
  assert.equal(after((b) => { b.plan = 'old'; }).status, 'BROKEN');
  assert.equal(after((b) => { b.try = ['x'.repeat(101)]; }).status, 'BROKEN');
});

test('the report: what to try and what is left first, the detail folded away', () => {
  const html = buildReport({ ...built(), try: ['Press <Export>'] }, plan, brief);
  const [seen, folded] = html.split('<details>');
  assert.match(seen, /Try this[^]+Press &lt;Export&gt;[^]+Not fixed[^]+slow on 10,000 orders[^]+3 of 3 checks passed[^]+2 found, 1 fixed/);
  assert.doesNotMatch(seen, /src\/a\.js/);
  assert.match(folded, /src\/a\.js/);
});

test('command line: from a finished plan to the report, with the chart saved to the project', () => {
  const said = (id) => ({ id, decision: `${id} x`, by: 'user', quote: 'button' });
  const agreed = { types: [{ kind: 'generic' }], request: 'Make the button larger', checkpoints: [], goal: 'g', summary: ['s'], done: ['it opens'], limits: ['l'], risks: [], questions: [],
    recheck: { hash: 'x', looked: ['l'] },
    decisions: [...['outcome', 'reference', 'scope', 'keep', 'place'].map(said), { id: 'paid', decision: 'nothing is paid for', by: 'none' }] };
  const signed = { ...agreed, blindRead: { hash: briefHash(agreed), readers: 2, differences: [] } };
  const made = { brief: briefHash(signed), name: 'Larger button', possible: ['A larger button'], notPossible: [], end: 'a larger button', later: [], waits: [], changes: [], questions: [],
    general: ['reference', 'scope', 'keep', 'paid'],
    steps: [{ name: 'Button', what: 'The button.', builds: ['A larger button'], done: 'it is larger', risks: [], tradeoffs: [], decisions: ['outcome', 'place'], needs: [{ need: 'it fits', answer: 'yes', found: 'opened the page' }] }] };
  const root = mkdtempSync(join(tmpdir(), 'build-'));
  const put = (n, v) => writeFileSync(join(root, n), JSON.stringify(v));
  const cli = () => spawnSync(process.execPath, [fileURLToPath(new URL('./check-build.mjs', import.meta.url)), join(root, 'plan.json')], { cwd: root, encoding: 'utf8' });
  put('brief.json', signed);
  put('plan.json', made);
  assert.match(cli().stdout, /^START\n/);
  const build = { plan: planHash(made), steps: [{ name: 'Button', builder: 'a', built: 'page.html' }], review: { by: 'b', findings: [] },
    verify: ['it is larger', 'it opens'].map((check) => ({ check, ok: true, saw: 'opened it' })) };
  put('build.json', build);
  assert.match(cli().stdout, /^CHART\nBring chart\.json/);
  put('build.json', { ...build, charted: true });
  assert.match(cli().stdout, /^CHART\nBefore the hand-over/);
  put('chart.json', { name: 'App', pages: [{ id: 'main', name: 'Overview', rows: [{ boxes: [{ id: 'a', name: 'Button', status: 'built', try: true }] }] }] });
  const done = cli();
  assert.equal(done.status, 0, done.stdout + done.stderr);
  assert.ok(existsSync(join(root, 'build-report.html')));
  assert.equal(readFileSync(join(root, '.claude', 'intake', 'chart.json'), 'utf8'), readFileSync(join(root, 'chart.json'), 'utf8'));
});
