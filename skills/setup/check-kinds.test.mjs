// node --test check-kinds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-kinds.mjs', import.meta.url));
const generic = JSON.parse(readFileSync(new URL('../intake/generic.json', import.meta.url), 'utf8'));
const paid = generic.decisions.find((d) => d.id === 'paid');
const q = (id, more) => ({ id, name: id, ask: `${id}?`, settledWhen: 'said', ...more });
const good = {
  'kinds/shared.json': { decisions: [q('keep'), paid] },
  'kinds/screens.json': { name: 'Screens: pages', gotchas: ['.claude/intake/gotchas/screens.md'], decisions: [q('task'), 'keep', 'paid'] },
  'kinds/data.json': { name: 'Data: storage', gotchas: [], decisions: [q('shape'), 'keep', 'paid'] },
  'gotchas/screens.md': 'x',
};
const run = (files) => {
  const root = mkdtempSync(join(tmpdir(), 'kinds-'));
  for (const d of ['kinds', 'gotchas']) mkdirSync(join(root, '.claude', 'intake', d), { recursive: true });
  for (const [n, v] of Object.entries(files)) if (v !== undefined) writeFileSync(join(root, '.claude', 'intake', n), typeof v === 'string' ? v : JSON.stringify(v));
  const r = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
};
const broken = (change, words) => {
  const r = run({ ...good, ...change });
  assert.equal(r.status, 2, r.out);
  assert.ok(r.out.includes(words), `wanted "${words}" in ${r.out}`);
};
const screens = good['kinds/screens.json'];

test('good kinds pass, a project without any says so', () => {
  const r = run(good);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^OK 2 kinds: data, screens\nScratch folder: not set\n$/);
  assert.match(run({}).out, /^NONE\n/);
});

test('what would break or weaken intake is refused', () => {
  broken({ 'kinds/data.json': '{' }, 'data: ');
  broken({ 'kinds/screens.json': { ...screens, name: '' } }, 'name is missing');
  broken({ 'kinds/screens.json': { ...screens, decisions: [] } }, 'decisions is missing');
  broken({ 'kinds/screens.json': { ...screens, decisions: [q('task', { settledWhen: '' }), 'keep', 'paid'] } }, 'task has no settledWhen');
  broken({ 'kinds/screens.json': { ...screens, decisions: [q('task', { ask: 'x'.repeat(161) }), 'keep', 'paid'] } }, 'at most 160');
  broken({ 'kinds/screens.json': { ...screens, decisions: [q('task'), 'keep', 'keep', 'paid'] } }, 'lists keep twice');
  broken({ 'kinds/screens.json': { ...screens, decisions: [q('task'), 'gone', 'paid'] } }, 'not in shared.json');
  broken({ 'kinds/data.json': { ...good['kinds/data.json'], decisions: [q('task', { ask: 'Other?' }), 'keep', 'paid'] } }, 'define "task" differently');
  broken({ 'kinds/Big Kind.json': good['kinds/data.json'] }, 'lower case and dashes');
  broken({ 'kinds/generic.json': good['kinds/data.json'] }, 'belongs to the intake skill');
});

test('spending is asked in every kind and stays the user\'s call', () => {
  broken({ 'kinds/data.json': { ...good['kinds/data.json'], decisions: [q('shape'), 'keep'] } }, 'data: does not ask about spending');
  broken({ 'kinds/shared.json': { decisions: [q('keep'), { ...paid, delegable: true }] } }, 'paid needs');
});

test('gotcha files are there and used, shared questions are used', () => {
  broken({ 'gotchas/screens.md': undefined }, 'gotcha file not found');
  broken({ 'gotchas/old.md': 'x' }, 'gotchas/old.md: no kind lists it');
  broken({ 'kinds/shared.json': { decisions: [q('keep'), q('extra'), paid] } }, 'no kind lists extra');
});
