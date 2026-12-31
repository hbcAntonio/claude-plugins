// node --test check-brief.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { briefHash, checkBrief, closing, checkTypes, ideaHash, mergeKinds, readerText } from './check-brief.mjs';
import { FIELDS, fillTemplate, findTemplate, reportData } from './report.mjs';

const shared = [{ id: 'feel', name: 'feel', ask: 'Feel?' }, { id: 'spend', name: 'spend', ask: 'Spend?', canBeNone: true, delegable: false }];
const art = { name: 'Art', gotchas: ['a.md', 'b.md'], decisions: ['feel', { id: 'place', name: 'place', ask: 'Where?' }, 'spend'] };
const fight = { name: 'Fight', gotchas: ['a.md', 'c.md'], decisions: [{ id: 'hit', name: 'hit', ask: 'Hit?' }, 'feel', 'spend'] };
const job = mergeKinds([art], shared);
const said = (id, quote, more) => ({ id, decision: 'x', by: 'user', quote, ...more });
// the user's yes to each kind
const typed = (...k) => ({ types: k.map((kind) => ({ kind, why: 'why', answer: 'yes', quote: 'yes' })) });
const known = ['art', 'fight', 'generic'];
// a brief whose types had their second look
const looked = (b) => ({ ...b, recheck: { hash: ideaHash(b, job.first), looked: ['searched button: one file'] } });
const brief = (decisions, more) => looked({
  ...typed('art'), request: 'Make the button larger on Settings', checkpoints: [], goal: 'g', summary: ['s'], done: ['d'], limits: ['l'], risks: [], questions: [], decisions, ...more,
});
const free = { id: 'spend', decision: 'nothing is paid for', by: 'none' };
const ready = [said('feel', 'button larger'), said('place', 'Settings'), free];
const run = (b) => checkBrief(b, () => job, known);
// the brief as it stands after a clean blind read
const passed = (b) => ({ ...b, blindRead: { hash: briefHash(b), readers: 2, differences: [] } });
const broken = (b, words) => {
  const r = run(b);
  assert.equal(r.status, 'BROKEN');
  assert.ok(r.problems.some((p) => p.includes(words)), `wanted "${words}" in ${JSON.stringify(r.problems)}`);
};

test('a settled brief needs a blind read, then intake is done', () => {
  const b = brief(ready);
  assert.equal(run(b).status, 'READ');
  assert.equal(run(passed(b)).status, 'DONE');
});

test('nothing the user says to intake starts a build, and an old go means nothing', () => {
  const done = passed(brief(ready));
  for (const quote of ['build it', 'enough questions']) assert.deepEqual(run({ ...done, go: { hash: briefHash(done), asked: 'Q?', quote } }), run(done));
});

test('a change after the report needs a new read', () => {
  const done = passed(brief(ready));
  const changed = { ...done, decisions: [ready[0], said('place', 'on the map too', { decision: 'y', was: 'x', asked: closing(false) }), free] };
  assert.equal(run(changed).status, 'READ');
  assert.equal(run(passed(changed)).status, 'DONE');
});

test('intake ends with the report and does not offer to build', () => {
  for (const enough of [true, false]) {
    assert.match(closing(enough), /^Tell me what to change.+When it's right, say "go plan it": I'll research every step and write the plan\. Nothing gets built\.$/);
    assert.doesNotMatch(closing(enough), /\?|I'll build|build it/);
  }
  const skill = readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /\*\*Intake never builds/);
  assert.doesNotMatch(skill, /build without waiting|start the build|READY|CONFIRM/);
});

test('the report has what it needs before it is written', () => {
  const lacks = (more, words) => broken(passed(brief(ready, more)), words);
  lacks({ risks: undefined }, 'risks is missing');
  lacks({ questions: undefined }, 'questions is missing');
  lacks({ risks: [''] }, 'risks is missing');
  // the user's page stays short: few lines, short ones, and only a few of our own decisions to look at
  lacks({ summary: undefined }, 'summary needs 1 to 6 lines');
  lacks({ summary: Array(7).fill('s') }, 'summary needs 1 to 6 lines');
  lacks({ summary: ['x'.repeat(111)] }, 'at most 110');
  const own = (n, short) => ({ decisions: [...ready, ...Array.from({ length: n }, (_, i) => ({ id: `t${i}`, decision: 'x', by: 'assumption', expensive: false, why: 'w', short }))] });
  lacks(own(1), 'give 1 to 5');
  lacks(own(6, 's'), 'give 1 to 5');
  lacks(own(1, 'x'.repeat(111)), 'at most 110');
  assert.equal(run(passed(brief(ready, own(5, 's')))).status, 'DONE');
  lacks({ decisions: [ready[0], ready[1], { ...free, decision: 'x'.repeat(111) }] }, 'spend: it needs short');
  lacks({ decisions: [...ready, { id: 'tint', decision: 'x', by: 'assumption', expensive: false }] }, 'tint: it needs why');
  // not asked for while the brief is still being settled
  assert.equal(run(brief(ready, { risks: undefined, questions: undefined })).status, 'READ');
});

const templateFile = new URL('./report-template.html', import.meta.url);
const standard = readFileSync(templateFile, 'utf8');
const about = (b, result = run(b)) => ({ job, kindName: (k) => k, result: { hash: briefHash(b), asked: 0, corrected: 0, enough: false, ...result } });
const html = (b, result) => fillTemplate(standard, reportData(b, about(b, result))).text;
const sections = (h) => [...h.matchAll(/<h2 id="s\d+">\d+\. (.+?)<\/h2>/g)].map((m) => m[1]);
const SECTIONS = ['Summary', 'Request', 'Changes since the first report', 'Scope', 'Spending', 'Decided by you', 'Settled by intake',
  'Open questions', 'Risks and untested assumptions', 'Checked in the project', 'How the result is checked', 'Missing from the brief', 'Next step'];
const section = (h, name) => h.split('<section>').find((s) => s.includes(`. ${name}</h2>`));
const full = () => {
  const b = brief([
    said('feel', 'button larger', { asked: 'Feel? Suggested: Soft.', suggest: 'Soft.', why: 'calm', matched: false }),
    { ...said('place', 'Settings'), was: 'the menu' }, free,
    { id: 'tint', decision: 'darker', by: 'assumption', expensive: false, why: 'contrast', short: 'Tint: darker' },
    { id: 'edge-width', decision: 'thin', by: 'delegated', expensive: true, asked: 'Edge?', quote: 'you choose', why: 'as elsewhere' },
    { id: 'sound', by: 'open', expensive: false, ask: 'Which click?' },
  ], { risks: ['it may not fit'], questions: ['On phones too?'], types: [...typed('art').types, { kind: 'fight', why: 'w', answer: 'no', quote: 'no fights' }] });
  return passed(b);
};

test('the same brief gives the same report, to the byte', () => {
  assert.equal(html(full()), html(JSON.parse(JSON.stringify(full()))));
  assert.notEqual(html(full()), html({ ...full(), risks: ['other'] }));
});

test('every report has the same sections in the same order, empty ones included', () => {
  assert.deepEqual(sections(html(full())), SECTIONS);
  const old = passed(brief(ready, { checkpoints: undefined, summary: undefined, risks: undefined, questions: undefined, types: [...typed('art').types, { kind: 'fight', answer: 'no', quote: 'no' }] }));
  delete old.recheck;
  old.decisions = [...ready, { id: 'tint', decision: 'x', by: 'assumption', expensive: false }];
  const h = html(old);
  assert.deepEqual(sections(h), SECTIONS);
  // what the brief does not hold is said, not filled in
  const gone = section(h, 'Missing from the brief');
  for (const s of ['No short version of the plan', 'No list of risks', 'No list of questions', 'No reason for 1 of the 2 decisions', 'No record of what was looked at']) assert.ok(gone.includes(s), s);
  assert.match(section(h, 'Settled by intake'), /<dt>Reason<\/dt><dd class="none">Not in the brief/);
  assert.match(section(html(full()), 'Missing from the brief'), />Nothing\.</);
});

test('the report holds every decision once, with who made it and why', () => {
  const b = full();
  const h = html(b);
  b.decisions.forEach((d, i) => assert.equal(h.split(`<article id="d${i + 1}">`).length, 2, d.id));
  assert.equal(h.match(/<article /g).length, b.decisions.length);
  assert.match(section(h, 'Decided by you'), /You decided[^]+<dt>Question<\/dt><dd>Feel\?<\/dd>\s*<dt>Your words<\/dt><dd>button larger<\/dd>\s*<dt>Suggested \(you chose otherwise\)<\/dt><dd>Soft\.<\/dd>\s*<dt>Reason for the suggestion<\/dt><dd>calm/);
  const ours = section(h, 'Settled by intake');
  for (const s of ['Intake assumed', 'contrast', 'You left it to intake', 'Edge width', 'as elsewhere', 'Does not apply']) assert.ok(ours.includes(s), s);
  assert.match(section(h, 'Open questions'), /Not decided yet[^]+Which click\?[^]+On phones too\?/);
  assert.match(section(h, 'Changes since the first report'), /Before: the menu<br>Now: x/);
  assert.match(section(h, 'Scope'), /no fights/);
  assert.match(section(h, 'Spending'), /nothing is paid for/);
  assert.match(section(h, 'Risks and untested assumptions'), /it may not fit[^]+Tint/);
});

test('people get a short page, the whole plan is folded away for agents', () => {
  const h = html(full());
  const [page, rest] = h.split('<details>');
  assert.match(rest, /^\s*<summary>For agents/);
  // the order is for reading: people are told, and the build step is told to plan the parallel work itself
  assert.match(page, /The build can work on several parts at once/);
  assert.match(rest, /not a build order[^]+The build must plan it/);
  assert.ok(!/<details[^>]*open/.test(h));
  assert.equal(page.includes('<article'), false);
  assert.deepEqual([...page.matchAll(/<h2>(.+?)<\/h2>/g)].map((m) => m[1]), ['The plan', 'Cost', 'Decided for you: worth a look', 'Still open']);
  for (const s of ['<li>s</li>', 'nothing is paid for', '<b>#4</b> Tint: darker', '2 smaller ones', 'On phones too?']) assert.ok(page.includes(s), s);
  for (const s of ['button larger', 'contrast', 'calm']) assert.ok(!page.slice(page.indexOf('<main')).includes(s), s);
});

test('a template is all it takes to change the report', () => {
  const b = full();
  const data = reportData(b, about(b));
  const fill = (t, file) => fillTemplate(t, data, file);
  assert.equal(fill('{{goal}}: {{#decisions}}{{number}}={{decision}};{{/decisions}}', 'r.md').text, 'g: 1=x;2=x;3=nothing is paid for;5=thin;4=darker;6=;');
  // a tag alone on its line leaves no empty line, a piece is written once and used often, a list can be empty
  assert.equal(fill('{{!-- note {{x}} --}}\n{{<p}}<{{text}}>{{/p}}{{#limits}}\n{{>p}}\n{{/limits}}\n{{^changed}}\nno\n{{/changed}}\nend', 'r.md').text, '\n<l>end');
  assert.equal(fill('{{#risks}}{{text}}{{/risks}}{{^risks}}none{{/risks}}').text, 'it may not fit');
  // a wrong name is an error with its line, also where this brief has nothing to say
  const wrong = (t, words) => assert.throws(() => fill(t), (e) => e.message.includes(words), `${t}: ${words}`);
  wrong('a\n{{gaol}}', 'line 2: there is no field "gaol"; fields here: goal,');
  wrong('{{#changed}}{{wsa}}{{/changed}}', 'no field "wsa"; fields here: number');
  wrong('{{^goal}}{{nope}}{{/goal}}', 'no field "nope"');
  wrong('{{limits}}', '"limits" is a list');
  wrong('{{#goal}}', 'never closed');
  wrong('{{#goal}}{{/request}}', 'closes {{#goal}} from line 1');
  wrong('{{>card}}', 'no piece "card"');
  wrong('{{<a}}{{>a}}{{/a}}{{>a}}', 'uses itself');
  wrong('{{ goal', 'not a field');
  // leaving decisions out is allowed, and known
  assert.deepEqual(fill('{{goal}}').omitted, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(fill('{{#yours}}{{decision}}{{/yours}}').omitted, [3, 4, 5, 6]);
  assert.deepEqual(fill(standard).omitted, []);
});

test('the fields a template can use are the ones it gets, and the note in the default one names them all', () => {
  const data = reportData(full(), about(full()));
  assert.deepEqual(Object.keys(data).sort(), Object.keys(FIELDS).sort());
  const note = standard.slice(0, standard.indexOf('--}}'));
  for (const [name, items] of Object.entries(FIELDS)) {
    assert.match(note, new RegExp(`\\b${name}\\b`));
    assert.equal(Array.isArray(data[name]), Boolean(items), name);
    for (const i of items ?? []) assert.match(note, new RegExp(`\\b${i}\\b`));
    for (const row of items ? data[name] : []) assert.deepEqual(Object.keys(row).sort(), [...items].sort(), name);
  }
});

test('words in a brief cannot break the report', () => {
  const b = { ...full(), goal: '<script>alert(1)</script> & "x"' };
  assert.doesNotMatch(html(b), /<script/);
  assert.match(html(b), /&#60;script&#62;/);
});

test('a brief changed after the read loses it', () => {
  const done = passed(brief(ready));
  assert.equal(run({ ...done, goal: 'other' }).status, 'READ');
  broken({ ...done, blindRead: { ...done.blindRead, differences: ['size'] } }, 'found differences');
  broken({ ...done, blindRead: { ...done.blindRead, readers: 1 } }, 'readers: 2');
});

test('it counts the answers that differed from the suggestion', () => {
  const ans = (id, matched) => said(id, 'no, smaller', { asked: 'Size?', suggest: 's', why: 'w', matched });
  const b = passed(brief([ans('feel', false), ans('place', true), free]));
  const r = run(b);
  assert.deepEqual([r.asked, r.corrected], [2, 1]);
  broken(brief([ans('feel', undefined), ready[1]]), 'matched');
});

test('after every ten answers the user is asked whether that is enough', () => {
  const ten = (n = 10) => Array.from({ length: n }, (_, i) => said(`q${i}`, 'a', { asked: `Q${i}?`, suggest: 's', why: 'w', matched: true, expensive: true }));
  const open = (id) => ({ id, by: 'open' });
  const at = (n, enough) => ({ at: n, asked: 'Is this enough?', quote: enough ? 'enough' : 'keep going', enough });
  const b = (n, checkpoints, ...rest) => brief([ready[0], ...rest, ...ten(n)], { checkpoints });
  const left = [{ ...open('place'), suggest: 's', why: 'w' }, open('spend')];
  assert.equal(run(b(9, [], ...left)).status, 'ASK');
  const r = run(b(10, [], open('place'), open('spend')));
  assert.deepEqual([r.status, r.asked, r.ours, r.theirs], ['CHECKPOINT', 10, 1, ['spend']]);
  // it shows the questions that would come next, worded for the job where the brief does so
  assert.deepEqual(r.next, ['Where?']);
  const extra = (id, ask) => ({ ...open(id), expensive: true, ask });
  const four = run(b(10, [], { ...open('place'), ask: 'Which page?' }, extra('a', 'A?'), extra('save-slot'), extra('c', 'C?'), open('spend')));
  assert.deepEqual([four.ours, four.next], [4, ['Which page?', 'A?', 'save slot']]);
  broken(b(10, [], { ...open('place'), ask: 'x'.repeat(161) }, open('spend')), 'ask is 161 characters');
  // nothing left that could be settled without the user: no check-in
  assert.equal(run(b(10, [], ready[1], left[1])).status, 'BROKEN');
  assert.equal(run(b(10, [], ready[1], { ...left[1], suggest: 's', why: 'w' })).status, 'ASK');
  assert.equal(run(b(10, [], ready[1], free)).status, 'READ');
  // keep going: ten more before the next one
  assert.equal(run(b(19, [at(10, false)], ...left)).status, 'ASK');
  assert.equal(run(b(20, [at(10, false)], ...left)).status, 'CHECKPOINT');
  // enough: what is open is settled by us, but never the spend
  broken(b(10, [at(10, true)], ...left), 'place: the user said enough');
  const ours = { id: 'place', decision: 'x', by: 'delegated', asked: 'Is this enough?', quote: 'enough', suggest: 's', why: 'w', short: 's' };
  assert.equal(run(b(10, [at(10, true)], ours, { ...left[1], suggest: 's', why: 'w' })).question.id, 'spend');
  const done = b(10, [at(10, true)], ours, free);
  assert.equal(run(done).status, 'READ');
  // a decision left to us is not an answered question; no new look at the types after enough
  const c = run(passed(done));
  assert.deepEqual([c.status, c.asked, c.enough], ['DONE', 10, true]);
  assert.equal(run({ ...done, recheck: { ...done.recheck, hash: 'old' } }).status, 'READ');
  assert.equal(run({ ...done, recheck: undefined }).status, 'RECHECK');
  // they may change their mind
  assert.equal(run(b(10, [at(10, true), at(10, false)], ...left)).status, 'ASK');
  broken(b(10, [{ ...at(10, true), quote: '' }], ...left), 'a checkpoint needs');
});

test('a brief from before checkpoints finishes without them, a new one must have them', () => {
  const old = brief([said('feel', 'a', { asked: 'Q?', suggest: 's', why: 'w', matched: true }), { ...said('place', 'Settings'), by: 'open', suggest: 's', why: 'w' }, free], { checkpoints: undefined });
  const many = { ...old, decisions: [...old.decisions, ...Array.from({ length: 12 }, (_, i) => said(`q${i}`, 'a', { asked: 'Q?', suggest: 's', why: 'w', matched: true, expensive: true }))] };
  assert.equal(run(old).status, 'ASK');
  assert.equal(run(many).status, 'ASK');
  assert.equal(run({ ...many, checkpoints: [] }).status, 'CHECKPOINT');
  broken(brief(ready, { checkpoints: undefined }), 'checkpoints is missing');
  // caught at the very first check, before any type is asked
  broken({ types: [{ kind: 'art', why: 'w' }], request: 'r' }, 'checkpoints is missing');
});

test('a blind reader gets the decisions, not the suggestions, reasons or quotes', () => {
  const t = readerText(brief([said('feel', 'SECRETQUOTE', { suggest: 'SECRETSUGGEST', why: 'SECRETWHY', asked: 'SECRETASK' })]));
  assert.match(t, /"feel"/);
  assert.doesNotMatch(t, /SECRET/);
});

test('missing parts are refused', () => {
  for (const k of ['request', 'goal', 'done', 'limits', 'types']) broken(brief(ready, { [k]: undefined }), k);
  broken(brief([ready[0]]), 'place: missing');
  broken(brief([]), 'decisions is missing');
  broken(brief([...ready, ready[0]]), 'listed twice');
});

test('an expensive decision cannot be downgraded or left unlabelled', () => {
  broken(brief([{ ...ready[0], expensive: false }, ready[1]]), 'cannot downgrade');
  broken(brief([...ready, { id: 'new', decision: 'x', by: 'assumption' }]), 'expensive true or false');
});

test("a user decision carries the user's words, and a bare yes carries its question", () => {
  broken(brief([said('feel', ''), ready[1]]), 'exact words');
  broken(brief([said('feel', 'yes'), ready[1]]), 'asked');
  assert.equal(run(brief([said('feel', 'yes', { asked: 'Heavier?' }), ready[1], free])).status, 'READ');
  broken(brief([{ id: 'feel', decision: 'x', by: 'delegated' }, ready[1]]), 'exact words');
});

test('it asks one question, biggest first, with a suggestion and a why', () => {
  const open = (id) => ({ id, by: 'open', suggest: 's', why: 'w' });
  const r = run(brief([open('place'), open('feel'), free]));
  assert.equal(r.status, 'ASK');
  assert.deepEqual(r.question, { id: 'feel', ask: 'Feel?', suggest: 's', why: 'w' });
  assert.equal(r.left, 2);
  broken(brief([{ id: 'feel', by: 'open', suggest: 's' }, ready[1]]), 'suggest and why');
  // a later question gets its suggestion when it is next
  assert.equal(run(brief([open('feel'), { id: 'place', by: 'open' }, free])).question.id, 'feel');
  broken(brief([ready[0], { id: 'place', by: 'open' }, free]), 'place: it is the next question');
});

test('what the user must read stays short', () => {
  const open = (more) => brief([{ id: 'feel', by: 'open', suggest: 's', why: 'w', ...more }, ready[1], free]);
  assert.equal(run(open({ suggest: 'x'.repeat(160), why: 'x'.repeat(120) })).status, 'ASK');
  broken(open({ suggest: 'x'.repeat(161) }), 'suggest is 161 characters');
  broken(open({ why: 'x'.repeat(121) }), 'why is 121 characters');
  broken(open({ ask: 'x'.repeat(161) }), 'ask is 161 characters');
  broken({ ...open(), types: [{ kind: 'art', why: 'x'.repeat(81) }] }, 'typeWhy is 81 characters');
});

test('an expensive assumption is asked, a cheap one passes', () => {
  const guess = { id: 'feel', decision: 'x', by: 'assumption', suggest: 's', why: 'w' };
  assert.equal(run(brief([guess, ready[1], free])).status, 'ASK');
  assert.equal(run(brief([...ready, { id: 'tint', decision: 'x', by: 'assumption', expensive: false }])).status, 'READ');
  assert.equal(run(brief([...ready, { id: 'big', decision: 'x', by: 'open', expensive: true, suggest: 's', why: 'w' }])).question.id, 'big');
});

test('the types get a second look once the idea is described, before the next question', () => {
  const open = (id) => ({ id, by: 'open' });
  const first = (b) => ({ ...b, recheck: undefined });
  // not described yet: the question comes first
  assert.equal(run(first(brief([{ ...open('feel'), suggest: 's', why: 'w' }, open('place'), free]))).status, 'ASK');
  // described: the look is due, and the next question needs no suggestion yet
  const b = brief([ready[0], open('place'), free]);
  const r = run(first(b));
  assert.deepEqual([r.status, r.unlisted], ['RECHECK', ['fight']]);
  assert.equal(r.hash, b.recheck.hash);
  broken(b, 'place: it is the next question');
  // an idea that changed needs a new look, another decision does not
  assert.equal(run({ ...brief(ready), decisions: [{ ...ready[0], decision: 'other' }, ready[1], free] }).status, 'RECHECK');
  assert.equal(run({ ...brief(ready), decisions: [ready[0], { ...ready[1], decision: 'other' }, free] }).status, 'READ');
  broken({ ...b, recheck: { hash: b.recheck.hash, looked: [] } }, 'needs looked');
  // a refused type counts as listed; with every type listed, or only generic to choose from, there is nothing to look for
  const no = { kind: 'fight', why: 'w', answer: 'no', quote: 'no' };
  assert.equal(run(first(brief(ready, { types: [...typed('art').types, no] }))).status, 'READ');
  assert.equal(checkBrief(first(brief(ready)), () => job, ['art', 'generic']).status, 'READ');
  // with several kinds, each one's biggest decision has to be settled
  assert.deepEqual(mergeKinds([art, fight], shared).first, ['feel', 'hit']);
});

test('several kinds: every question once, the first places first', () => {
  const both = mergeKinds([art, fight], shared);
  assert.deepEqual(both.decisions.map((f) => f.id), ['feel', 'hit', 'place', 'spend']);
  assert.deepEqual(both.gotchas, ['a.md', 'b.md', 'c.md']);
  const r = checkBrief(brief(ready, typed('art', 'fight')), () => both, known);
  assert.deepEqual(r.problems, ['hit: missing (hit)']);
});

test('every suggested type gets a yes or no before any question, and so does one added later', () => {
  const b = brief([{ id: 'feel', by: 'open', suggest: 's', why: 'w' }, ready[1], free]);
  const [yes] = typed('art').types;
  const more = { kind: 'fight', why: 'it hits' };
  const types = (...t) => ({ ...b, types: t });
  assert.equal(run(b).status, 'ASK');
  assert.equal(run({ ...types({ kind: 'art', why: 'w' }), decisions: undefined }).status, 'TYPES');
  // one answered, one not: only the open one is left, and it keeps its place
  const r = run(types(yes, more));
  assert.equal(r.status, 'TYPES');
  assert.deepEqual(r.types.open.map((t) => [t.kind, t.place]), [['fight', 2]]);
  // a refused type brings no questions
  const no = { ...more, answer: 'no', quote: 'yes to art, no to the rest' };
  assert.equal(run(types(yes, no)).status, 'ASK');
  assert.deepEqual(checkTypes(types(yes, no), known).kinds, ['art']);
  assert.match(readerText(types(yes, no)), /"kinds": \[\s*"art"\s*\]/);
  // one the user added needs no reason, only their words
  assert.deepEqual(checkTypes(types(yes, { kind: 'fight', answer: 'yes', quote: 'add fights' }), known).kinds, ['art', 'fight']);
  broken(types(no), 'refused every type');
  broken(types(yes, { ...no, quote: '' }), 'exact words');
  broken(types(yes, { ...no, answer: 'maybe' }), 'yes or no');
  broken(types({ kind: 'art' }), 'needs a short why');
  broken(types(yes, yes), 'listed twice');
  broken(types({ ...yes, kind: 'nope' }), 'unknown kind nope');
});

test('a question two kinds word differently, or a shared id that is not there, is refused', () => {
  const other = { name: 'Other', gotchas: [], decisions: [{ id: 'place', name: 'place', ask: 'Which?' }] };
  assert.throws(() => mergeKinds([art, other], shared), /define "place" differently/);
  assert.throws(() => mergeKinds([art], []), /not in shared\.json/);
});

test('every brief says whether it spends; only a spend is asked, and it cannot be delegated', () => {
  const [feel, place] = ready;
  broken(brief([feel, place]), 'spend: missing');
  assert.equal(run(brief(ready)).status, 'READ');
  assert.equal(run(brief([feel, place, { id: 'spend', by: 'open', suggest: 's', why: 'w' }])).question.id, 'spend');
  broken(brief([feel, place, { ...free, decision: '' }]), 'decision is empty');
  broken(brief([feel, place, { ...free, by: 'delegated', quote: 'you decide', asked: 'Spend?' }]), 'cannot be delegated');
  broken(brief([{ ...feel, by: 'none' }, place, free]), 'canBeNone');
});

const script = fileURLToPath(new URL('./check-brief.mjs', import.meta.url));
const project = () => mkdtempSync(join(tmpdir(), 'intake-'));
const cliIn = (cwd) => (...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });

test('there are at most two rounds of blind readers', () => {
  const b = brief(ready);
  const round = (x, n, more) => ({ ...x, blindRead: { hash: briefHash(x), readers: 2, round: n, differences: [], ...more } });
  assert.equal(run(b).round, 1);
  assert.equal(run(round(b, 1)).status, 'DONE');
  // round 1 found something: it goes in, and the second round reads the new version
  const two = { ...round(b, 1), decisions: [...b.decisions, said('size', 'larger', { expensive: true })] };
  assert.deepEqual([run(two).status, run(two).round], ['READ', 2]);
  // what round 2 finds is settled, even when it is expensive: no question and no third round
  const late = { id: 'mark', decision: 'a date', by: 'assumption', expensive: true, why: 'w', short: 'Mark: a date' };
  const read = round(two, 2, { settled: ['mark'] });
  const end = { ...read, decisions: [...two.decisions, late] };
  assert.deepEqual([run(end).status, run(end).settled], ['DONE', 1]);
  broken({ ...end, blindRead: { ...end.blindRead, settled: undefined } }, 'needs suggest and why');
  broken({ ...end, goal: 'other' }, 'rounds of blind readers are done');
  // never the user's own decisions, and only after the last round
  broken({ ...end, decisions: [...two.decisions, { ...late, by: 'open' }] }, 'settled lists mark');
  broken({ ...read, blindRead: { ...read.blindRead, settled: [ready[0].id] } }, 'the user decides it');
  broken({ ...end, blindRead: { ...end.blindRead, round: 1 } }, 'only for what round 2 found');
});

test('command line, in a project with its own kinds', () => {
  const root = project();
  const cli = cliIn(root);
  mkdirSync(join(root, '.claude', 'intake', 'kinds'), { recursive: true });
  const put = (n, v) => writeFileSync(join(root, '.claude', 'intake', 'kinds', `${n}.json`), JSON.stringify(v));
  put('art', art); put('fight', fight); put('shared', { decisions: shared });
  for (const f of ['a.md', 'b.md']) writeFileSync(join(root, f), 'x');
  const file = join(root, 'brief.json');
  const write = (b) => writeFileSync(file, JSON.stringify(b));
  assert.equal(cli('--list').stdout.split('\n').slice(0, 3).map((l) => l.split(':')[0]).join(), 'art,fight,generic');
  const all = cli('--list').stdout;
  assert.match(all, /^art: Art \[feel, place, spend\]\n/);
  assert.equal(all.match(/^feel: Feel\?$/gm).length, 1);
  assert.match(all, /Scratch folder: not set\n$/);
  const local = (dir) => writeFileSync(join(root, '.claude', 'settings.local.json'), JSON.stringify({ env: { SCRATCH_DIR: dir } }));
  local(root);
  assert.ok(cli('--list').stdout.endsWith(`Scratch folder: ${root}\n`));
  local(join(root, 'gone'));
  assert.match(cli('--list').stdout, /gone \(not reachable\)\n$/);
  write(brief([ready[0], { id: 'place', by: 'open', suggest: 's', why: 'w' }, free]));
  const ask = cli(file);
  assert.equal(ask.status, 1, ask.stdout + ask.stderr);
  assert.match(ask.stdout, /^ASK place \(1 open\)\nSend the user exactly this.*:\nWhere\?\nSuggested: s\nWhy: w\n$/);
  const open = [{ kind: 'art', why: 'it shows' }, { kind: 'fight', why: 'it hits' }];
  write({ ...brief(ready), types: open, recheck: undefined });
  const types = cli(file);
  assert.equal(types.status, 1);
  const head = 'Send one message at a time, exactly as printed, and run nothing in between:\n\n--- message 1\n';
  assert.equal(types.stdout, `TYPES 2 to ask\n${head}My first guess at the types of work, one at a time, yes or no. Add one any time; I'll check again once I know the idea.\n1 of 2: **Art?** it shows\n\n--- message 2\n2 of 2: **Fight?** it hits\n`);
  write({ ...brief(ready), recheck: undefined });
  const again = cli(file);
  assert.equal(again.status, 1);
  assert.match(again.stdout, /^RECHECK [0-9a-f]{12}\n.+\nNot in the brief yet: fight\n$/);
  // what the second look adds is asked as an addition, one message each
  write({ ...brief(ready), types: [typed('art').types[0], open[1]] });
  assert.equal(cli(file).stdout, `TYPES 1 to ask\n${head}Add **Fight** too? it hits\n`);
  write({ ...brief(ready), types: open });
  assert.match(cli(file).stdout, /1 of 2: Add \*\*Art\*\* too\? it shows\n\n--- message 2\n2 of 2: Add \*\*Fight\*\* too\? it hits\n$/);
  write(brief(ready));
  assert.match(cli(file).stdout, /^READ [0-9a-f]{12}\n/);
  assert.equal(cli('--reader', file).status, 0);
  const answers = Array.from({ length: 10 }, (_, i) => said(`q${i}`, 'a', { asked: 'Q?', suggest: 's', why: 'w', matched: true, expensive: true }));
  const more = ['a', 'b', 'c'].map((id) => ({ id, by: 'open', expensive: true, ask: `${id}?` }));
  write(brief([ready[0], { id: 'place', by: 'open' }, { id: 'spend', by: 'open' }, ...answers, ...more]));
  const point = cli(file);
  assert.equal(point.status, 1);
  assert.match(point.stdout, /^CHECKPOINT 10\nSend .+\nThat's 10 questions\. Is this enough.+the other 4 myself.+Intake never builds\. You'd still decide spend\.\n\nNext I'd ask:\n- Where\?\n- a\?\n- b\?\n- and 1 more\n$/);
  const file2 = join(root, 'intake-report.html');
  const tint = { id: 'tint', decision: 'x', by: 'assumption', expensive: false, why: 'w', short: 'Tint: x' };
  write(passed(brief([...ready, tint])));
  const before = readFileSync(file, 'utf8');
  writeFileSync(join(root, 'chart.json'), JSON.stringify({ name: 'App', pages: [{ id: 'main', name: 'Overview', rows: [{ boxes: [{ id: 'a', name: 'Page', status: 'built' }] }] }] }));
  const due = cli(file);
  assert.equal(due.status, 0);
  assert.equal(due.stdout.replace(/^DONE [0-9a-f]{12}\n/, ''),
    `Both blind readers would build the same thing. Intake ends here: build nothing.\nReport: ${file2}\nChart: ${join(root, 'chart.html')}\nHand the user those two files as they are, with exactly this, nothing before or after:\n${closing(false)}\nThe plan: ${file2}\nThe chart: ${join(root, 'chart.html')}\n`);
  // written twice, it is the same file, and the brief is left alone
  const one = readFileSync(file2, 'utf8');
  cli(file);
  assert.equal(readFileSync(file2, 'utf8'), one);
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.deepEqual(sections(one), SECTIONS);
  // the project's own template changes the report and nothing of intake
  const intake = () => readdirSync(dirname(script), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(dirname(script), f.name), 'utf8')).join();
  const was = intake();
  const own = join(root, '.claude', 'intake', 'report.md');
  writeFileSync(own, '# {{goal}}\n{{#yours}}\n- {{decision}}\n{{/yours}}\n');
  const other = cli(file);
  assert.equal(other.status, 0);
  assert.equal(readFileSync(join(root, 'intake-report.md'), 'utf8'), '# g\n- x\n- x\n');
  assert.ok(other.stdout.endsWith("Warning: this report's format leaves out 2 of the 4 decisions: #3, #4.\n"));
  assert.equal(readFileSync(file2, 'utf8'), one);
  writeFileSync(own, '{{gaol}}');
  const bad = cli(file);
  assert.equal(bad.status, 2);
  assert.match(bad.stdout, /report template .+report\.md, line 1: there is no field "gaol"/);
  assert.equal(intake(), was);
  writeFileSync(join(root, '.claude', 'intake', 'report.html'), 'x');
  assert.throws(() => findTemplate(join(root, '.claude', 'intake'), 'skill'), /two report templates/);
  write(brief(ready, typed('art', 'fight')));
  assert.match(cli(file).stdout, /not found: c\.md/);
  writeFileSync(join(root, 'c.md'), 'x');
  assert.match(cli(file).stdout, /hit: missing/);
  write({ ...brief(ready), types: undefined });
  assert.equal(cli(file).status, 2);
  assert.equal(cli('nowhere.json').status, 2);
  assert.equal(cli('--gotchas', 'art,fight').stdout, 'a.md\nb.md\nc.md\n');
  for (const k of ['typo', 'shared', '', 'art,generic']) assert.equal(cli('--gotchas', k).status, 2, k);
});

test('command line, in a project without an intake folder: the generic kind', () => {
  const root = project();
  const cli = cliIn(root);
  assert.match(cli('--list').stdout, /^generic: .+\n\nDecisions:\noutcome: /);
  assert.match(cli('--gotchas', 'k').stdout, /unknown kind k; known: generic/);
  assert.equal(cli('--gotchas', 'generic').status, 0);
  const file = join(root, 'brief.json');
  const write = (b) => writeFileSync(file, JSON.stringify({ ...b, types: [{ kind: 'generic' }] }));
  const ids = ['outcome', 'reference', 'scope', 'keep', 'place'].map((i) => said(i, 'button'));
  write(brief([...ids, { id: 'paid', by: 'open', suggest: 's', why: 'w' }]));
  assert.match(cli(file).stdout, /^ASK paid \(1 open\)/);
  const done = brief([...ids, { ...free, id: 'paid' }], { types: [{ kind: 'generic' }] });
  write(done);
  assert.match(cli(file).stdout, /^READ /);
  write(passed(done));
  assert.match(cli(file).stdout, /^CHART\n[^\n]+chart\.json, then run the check again/);
  writeFileSync(join(root, 'chart.json'), JSON.stringify({ name: 'App', pages: [{ id: 'main', name: 'Overview', rows: [{ boxes: [{ id: 'a', name: 'Page', status: 'built' }] }] }] }));
  assert.match(cli(file).stdout, /^DONE [^]+The chart: [^\n]+chart\.html\n$/);
});

// `claude plugin eval` takes a folder holding a report.html for eval output, and the run then sees it empty
test('no skill ships a file named report.html', () => {
  const found = readdirSync(new URL('../', import.meta.url), { recursive: true }).filter((n) => /(^|[\\/])report\.html$/.test(n));
  assert.deepEqual(found, []);
});
