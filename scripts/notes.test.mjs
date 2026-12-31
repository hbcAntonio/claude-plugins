import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addNote, closeNote, hookOutput, openNotes, routines } from './notes.mjs';

const temp = () => mkdtempSync(join(tmpdir(), 'devloop-'));

test('a note stays open until it is closed with what changed', () => {
  process.env.DEVLOOP_HOME = temp();
  const a = addNote('one:build', 'the check asked for a file the skill never named');
  addNote('two', 'had to redo the list');
  assert.equal(openNotes().length, 2);
  assert.throws(() => closeNote(a, ''), /what changed/);
  closeNote(a, 'named the file');
  assert.deepEqual(openNotes().map((n) => n.skill), ['two']);
  assert.throws(() => closeNote(a, 'again'), /no open note/);
  assert.throws(() => addNote('two', 'x'.repeat(401)), /at most 400/);
});

test('the hook asks for a note when a skill starts, but not for the learning itself', () => {
  const by = (more) => hookOutput({ hook_event_name: 'PostToolUse', ...more });
  assert.match(by({ tool_input: { skill: 'ponytail' } }).hookSpecificOutput.additionalContext, /"ponytail" skill[^]+notes\.mjs" add "ponytail"/);
  assert.match(by({ command_name: 'devloop:build' }).hookSpecificOutput.additionalContext, /devloop:build/);
  assert.equal(by({ tool_input: { skill: 'devloop:learn' } }), null);
  assert.equal(by({}), null);
});

test('routines: what the user typed, without what the app added', () => {
  const home = temp();
  process.env.CLAUDE_CONFIG_DIR = home;
  mkdirSync(join(home, 'projects', 'D--app'), { recursive: true });
  const row = (content, more) => JSON.stringify({ type: 'user', timestamp: '2026-05-10T10:00:00Z', message: { content }, ...more });
  writeFileSync(join(home, 'projects', 'D--app', 'a.jsonl'), [
    row('<system-reminder>\nrules\n</system-reminder>\nexport my orders to a spreadsheet'),
    row([{ type: 'text', text: 'resize the screenshots for the store page' }]),
    row('<wake reason="mention"><message from="human" trust="principal" id="m">post the weekly numbers again</message></wake>'),
    row('<command-name>/clear</command-name>'),
    row('text the skill loaded by itself, long enough', { isMeta: true }),
    row([{ type: 'tool_result', content: 'ok' }]),
    row('yes'),
    'not json',
  ].join('\n'));
  const lines = routines(30, Date.parse('2026-05-20T00:00:00Z')).map((r) => r.line).sort();
  assert.deepEqual(lines, ['export my orders to a spreadsheet', 'post the weekly numbers again', 'resize the screenshots for the store page']);
  assert.deepEqual(routines(5, Date.parse('2026-05-20T00:00:00Z')), []);
});
