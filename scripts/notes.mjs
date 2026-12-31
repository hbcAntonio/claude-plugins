// The learning part of the loop: notes saved after a skill runs, and what the user keeps asking for.
//   node notes.mjs add <skill> "<what went wrong>"    save a note
//   node notes.mjs list                               open notes, by skill
//   node notes.mjs done <id> "<what changed>"         close one
//   node notes.mjs routines [days]                    what the user typed lately, in every project
//   node notes.mjs hook                               run by the plugin's hooks when a skill starts
// Notes are kept in ~/.devloop (DEVLOOP_HOME), outside every project.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(import.meta.url);
const LEARN = fileURLToPath(new URL('../skills/learn/SKILL.md', import.meta.url));
const MAX = 400;

const file = () => join(process.env.DEVLOOP_HOME || join(homedir(), '.devloop'), 'notes.jsonl');
const lines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n') : []);
const json = (line) => { try { return JSON.parse(line); } catch { return null; } };
// a transcript can be larger than a string can be, so it is read a piece at a time
function* eachLine(path) {
  const fd = openSync(path, 'r');
  const piece = Buffer.alloc(1 << 20);
  const decoder = new StringDecoder('utf8');
  let rest = '';
  for (let n; (n = readSync(fd, piece, 0, piece.length, null)) > 0;) {
    const parts = (rest + decoder.write(piece.subarray(0, n))).split('\n');
    rest = parts.pop();
    yield* parts;
  }
  closeSync(fd);
  if (rest) yield rest;
}
const save = (row) => {
  mkdirSync(join(file(), '..'), { recursive: true });
  appendFileSync(file(), `${JSON.stringify(row)}\n`);
};

export function openNotes() {
  const rows = lines(file()).map(json).filter(Boolean);
  const closed = new Set(rows.filter((r) => r.done).map((r) => r.done));
  return rows.filter((r) => r.id && !closed.has(r.id));
}

export function addNote(skill, note) {
  if (!skill || !note?.trim()) throw new Error('give the skill and what went wrong');
  if (note.length > MAX) throw new Error(`at most ${MAX} characters: say only what went wrong`);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  save({ id, at: new Date().toISOString(), skill, note: note.trim(), project: process.cwd() });
  return id;
}

export function closeNote(id, what) {
  if (!openNotes().some((n) => n.id === id)) throw new Error(`no open note ${id}`);
  if (!what?.trim()) throw new Error('say what changed');
  save({ done: id, what: what.trim(), at: new Date().toISOString() });
}

// what the hooks add to the conversation when a skill starts; nothing for the skill that does the learning
export function hookOutput(input) {
  const skill = input.tool_input?.skill ?? input.command_name;
  if (!skill || /(^|:)learn$/.test(skill)) return null;
  const text = `When the work of the "${skill}" skill is finished: if its instructions or scripts were wrong, unclear or missing something, so that you had to redo work or the user had to correct you, save one note: node "${HERE}" add "${skill}" "<what went wrong, one or two lines>". Nothing went wrong: do nothing, and say nothing about this.`;
  return { hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: text } };
}

// the user's own words, from a transcript line
function said(row) {
  if (row?.type !== 'user' || row.isMeta || row.isSidechain) return [];
  const c = row.message?.content;
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p.type === 'text').map((p) => p.text).join(' ') : '';
  const bare = text.replace(/<system-reminder[^]*?<\/system-reminder[^>]*>/g, '').trim();
  // a project thread wraps what the user wrote
  if (bare.startsWith('<wake')) return [...bare.matchAll(/<message [^>]*trust="principal"[^>]*>([^]*?)<\/message>/g)].map((m) => m[1]);
  return bare.startsWith('<') || bare.startsWith('This session is being continued') ? [] : [bare];
}

export function routines(days = 30, now = Date.now()) {
  const root = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  const since = now - days * 864e5;
  const out = new Map();
  for (const dir of existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()) : []) {
    for (const name of readdirSync(join(root, dir.name)).filter((f) => f.endsWith('.jsonl'))) {
      const path = join(root, dir.name, name);
      if (statSync(path).mtimeMs < since) continue;
      for (const text of eachLine(path)) {
        const row = text.includes('"user"') ? json(text) : null;
        for (const words of said(row)) {
          const line = words.replace(/\s+/g, ' ').trim().slice(0, 160);
          const at = Date.parse(row.timestamp);
          // a one-word answer is not a request
          if (line.length > 15 && !(at < since)) out.set(`${dir.name}\n${line}`, { at: at || since, project: dir.name, line });
        }
      }
    }
  }
  return [...out.values()].sort((a, b) => b.at - a.at).slice(0, 300);
}

function main([command, ...args]) {
  if (command === 'add') {
    const id = addNote(args[0], args[1]);
    console.log(`Saved as ${id}. If you can start agents, start one in the background now to fix the skill: have it follow ${LEARN} for note ${id}. If not, the note is kept for later.`);
  } else if (command === 'list') {
    const open = openNotes().sort((a, b) => a.skill.localeCompare(b.skill));
    console.log(open.length ? open.map((n) => `${n.id}  ${n.skill}  (${n.at.slice(0, 10)}, in ${n.project})\n  ${n.note}`).join('\n') : 'No open notes.');
  } else if (command === 'done') {
    closeNote(args[0], args[1]);
    console.log(`Closed ${args[0]}.`);
  } else if (command === 'routines') {
    const found = routines(Number(args[0]) || 30);
    console.log(found.length ? found.map((r) => `${new Date(r.at).toISOString().slice(0, 10)}  ${r.project}  ${r.line}`).join('\n') : 'Nothing typed in that time.');
  } else if (command === 'hook') {
    const out = hookOutput(json(readFileSync(0, 'utf8')) ?? {});
    if (out) console.log(JSON.stringify(out));
  } else throw new Error('add, list, done, routines or hook');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
