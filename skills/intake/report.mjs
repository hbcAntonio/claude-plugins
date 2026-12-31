// Fills a report template with a brief. The format (sections, order, wording, styling) is all in the template; this file
// only turns the brief into the fields below. No dates and no paths: the same brief and template give the same bytes.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const LINE = ['text'];
const KIND = ['name', 'why', 'quote'];
const DECISION = ['number', 'name', 'short', 'decision', 'question', 'quote', 'suggestion', 'reason', 'was', 'by', 'user', 'delegated', 'assumption', 'none', 'open',
  'expensive', 'agreed', 'differed', 'noReason'];
// every field a template can use; a list says which fields each of its items has
export const FIELDS = {
  goal: null, request: null, version: null, enough: null,
  total: null, yoursCount: null, settledCount: null, openCount: null, toCheckCount: null, moreSettledCount: null, noReasonCount: null, questionsAnswered: null, answersChanged: null,
  includedKinds: KIND, refusedKinds: KIND,
  summary: LINE, limits: LINE, done: LINE, risks: LINE, questions: LINE, looked: LINE, readerNotes: LINE,
  decisions: DECISION, yours: DECISION, settled: DECISION, toCheck: DECISION, openDecisions: DECISION, spending: DECISION, changed: DECISION, assumed: DECISION, withoutReason: DECISION,
  missingSummary: null, missingRisks: null, missingQuestions: null, missingReasons: null, missingSpending: null, missingLooked: null, missingRead: null, complete: null,
};

const text = (v) => typeof v === 'string' && v.trim() !== '';
const lines = (v) => (Array.isArray(v) ? v : []).filter(text).map((s) => ({ text: s }));

// `job` is what mergeKinds returns, `kindName` turns a kind into the name the user knows, `result` is what checkBrief returned
export function reportData(brief, { job, kindName, result }) {
  const all = (brief.decisions ?? []).map((d, i) => {
    const place = job.decisions.findIndex((f) => f.id === d.id);
    const f = job.decisions[place];
    const name = f?.name ?? d.id.replaceAll('-', ' ');
    const own = !['user', 'open'].includes(d.by);
    return {
      rank: f ? place : d.expensive ? 1e6 : 2e6, spends: f?.delegable === false, own,
      item: {
        // the place in the brief, so it stays the same from one report to the next
        number: i + 1, name: name.charAt(0).toUpperCase() + name.slice(1), short: d.short, decision: d.decision,
        // older briefs repeat the suggestion inside the question
        question: (text(d.asked) && text(d.suggest) ? d.asked.split(' Suggested: ')[0] : d.asked) ?? (d.by === 'open' ? d.ask ?? f?.ask : undefined),
        quote: d.quote, suggestion: d.suggest, reason: d.why, was: d.was, by: d.by,
        user: d.by === 'user', delegated: d.by === 'delegated', assumption: d.by === 'assumption', none: d.by === 'none', open: d.by === 'open',
        expensive: Boolean(f || d.expensive), agreed: d.matched === true, differed: d.matched === false, noReason: own && d.by !== 'none' && !text(d.why),
      },
    };
  }).sort((a, b) => a.rank - b.rank || a.item.number - b.item.number);
  const pick = (test) => all.filter(test).map((x) => x.item);
  const kinds = (refused) => (brief.types ?? []).filter((t) => (t.answer === 'no') === refused)
    .map((t) => ({ name: kindName(t.kind).replace(/^./, (c) => c.toUpperCase()), why: t.why, quote: t.quote }));
  const data = {
    goal: brief.goal, request: brief.request, version: result.hash, enough: result.enough,
    questionsAnswered: result.asked, answersChanged: result.corrected,
    includedKinds: kinds(false), refusedKinds: kinds(true),
    summary: lines(brief.summary), limits: lines(brief.limits), done: lines(brief.done), risks: lines(brief.risks), questions: lines(brief.questions),
    looked: lines(brief.recheck?.looked), readerNotes: lines(brief.blindRead?.notes),
    decisions: pick(() => true), yours: pick((x) => x.item.user), settled: pick((x) => x.own), toCheck: pick((x) => x.own && !x.spends && text(x.item.short)), openDecisions: pick((x) => x.item.open),
    spending: pick((x) => x.spends), changed: pick((x) => text(x.item.was)), assumed: pick((x) => x.item.assumption), withoutReason: pick((x) => x.item.noReason),
  };
  Object.assign(data, { total: all.length, yoursCount: data.yours.length, settledCount: data.settled.length, openCount: data.openDecisions.length, toCheckCount: data.toCheck.length, moreSettledCount: data.settled.length - data.toCheck.length, noReasonCount: data.withoutReason.length });
  const missing = {
    missingSummary: !data.summary.length, missingRisks: !Array.isArray(brief.risks), missingQuestions: !Array.isArray(brief.questions), missingReasons: data.noReasonCount > 0,
    missingSpending: !data.spending.length, missingLooked: !data.looked.length, missingRead: !brief.blindRead,
  };
  return { ...data, ...missing, complete: !Object.values(missing).some(Boolean) };
}

// the project's own template when it has one, else the default that comes with the skill
export function findTemplate(project, skill, name = 'report') {
  const own = ['.html', '.md', '.txt'].map((e) => join(project, `${name}${e}`)).filter((p) => existsSync(p));
  if (own.length > 1) throw new Error(`two report templates, keep one: ${own.join(', ')}`);
  // not report.html: `claude plugin eval` takes a folder holding that name for eval output and hides it from the run
  return own[0] ?? join(skill, `${name}-template.html`);
}

// {{field}}, {{#field}} shown when it is there, once per item of a list {{/field}}, {{^field}} shown when it is not {{/field}},
// {{<piece}} text to reuse {{/piece}}, {{>piece}}, {{!-- note --}}
function parse(source, file, fields) {
  const fail = (at, m) => { throw new Error(`report template ${file}, line ${source.slice(0, at).split('\n').length}: ${m}`); };
  const pieces = {};
  const root = { kids: [] };
  const stack = [root];
  // a tag that has its line to itself leaves no empty line behind
  const tag = /(?:(?<=^|\n)[ \t]*(?:\{\{!--[^]*?--\}\}|\{\{\s*[#^/<>]\s*[\w-]+\s*\}\})[ \t]*(?:\r?\n|$))|\{\{!--[^]*?--\}\}|\{\{\s*[#^/<>]?\s*[\w-]+\s*\}\}|\{\{/g;
  let from = 0;
  for (const m of source.matchAll(tag)) {
    const top = stack.at(-1);
    const at = m.index + m[0].indexOf('{{');
    top.kids.push(source.slice(from, m.index));
    from = m.index + m[0].length;
    if (m[0].includes('{{!--')) continue;
    const [, sign, name] = m[0].match(/\{\{\s*([#^/<>]?)\s*([\w-]+)\s*\}\}/) ?? fail(at, 'a {{ that is not a field, or a note without its --}}');
    if (sign === '/') {
      if (top.name !== name) fail(at, `{{/${name}}} closes ${top.name ? `{{${top.sign}${top.name}}} from line ${source.slice(0, top.at).split('\n').length}` : 'nothing'}`);
      stack.pop();
    } else if (sign === '' || sign === '>') top.kids.push({ sign, name, at });
    else {
      const node = { sign, name, at, kids: [] };
      if (sign !== '<') top.kids.push(node);
      else if (pieces[name]) fail(at, `the piece ${name} is there twice`);
      else pieces[name] = node;
      stack.push(node);
    }
  }
  if (stack.length > 1) fail(stack.at(-1).at, `{{${stack.at(-1).sign}${stack.at(-1).name}}} is never closed`);
  root.kids.push(source.slice(from));
  // every name is checked before anything is filled in, so a wrong one shows even where this brief has nothing to say
  const check = (kids, scopes, using) => {
    for (const k of kids) {
      if (typeof k === 'string') continue;
      if (k.sign === '>') {
        if (!pieces[k.name]) fail(k.at, `there is no piece "${k.name}"; pieces: ${Object.keys(pieces).join(', ') || 'none'}`);
        if (using.includes(k.name)) fail(k.at, `the piece ${k.name} uses itself`);
        check(pieces[k.name].kids, scopes, [...using, k.name]);
        continue;
      }
      const scope = scopes.find((s) => (Array.isArray(s) ? s.includes(k.name) : Object.hasOwn(s, k.name)));
      if (!scope) fail(k.at, `there is no field "${k.name}"; fields here: ${scopes.flatMap((s) => (Array.isArray(s) ? s : Object.keys(s))).join(', ')}`);
      const items = Array.isArray(scope) ? null : scope[k.name]; // the fields of its items: a list of names, or an object when an item holds a list itself
      if (k.sign === '' && items) fail(k.at, `"${k.name}" is a list: write {{#${k.name}}} ... {{/${k.name}}}, with these fields inside: ${(Array.isArray(items) ? items : Object.keys(items)).join(', ')}`);
      if (k.kids) check(k.kids, k.sign === '#' && items ? [items, ...scopes] : scopes, using);
    }
  };
  check(root.kids, [fields], []);
  return { root, pieces };
}

// { text, omitted }: `omitted` holds the numbers of the decisions the template never shows
export function fillTemplate(source, data, file = 'report.html', fields = FIELDS) {
  const { root, pieces } = parse(source, file, fields);
  const escape = extname(file) === '.html' ? (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) : (s) => s;
  const shown = new Set();
  const fill = (kids, scopes) => kids.map((k) => {
    if (typeof k === 'string') return k;
    if (k.sign === '>') return fill(pieces[k.name].kids, scopes);
    const scope = scopes.find((s) => Object.hasOwn(s, k.name));
    const v = scope[k.name];
    if (k.name === 'decision') shown.add(scope.number);
    if (k.sign === '') return escape(String(v ?? ''));
    const there = Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? text(v) : Boolean(v);
    if (k.sign === '^') return there ? '' : fill(k.kids, scopes);
    if (!there) return '';
    return Array.isArray(v) ? v.map((item) => fill(k.kids, [item, ...scopes])).join('') : fill(k.kids, scopes);
  }).join('');
  const out = fill(root.kids, [data]);
  return { text: out, omitted: data.decisions.map((d) => d.number).filter((n) => !shown.has(n)).sort((a, b) => a - b) };
}

export function makeReport(template, brief, about) {
  return fillTemplate(readFileSync(template, 'utf8'), reportData(brief, about), template);
}
