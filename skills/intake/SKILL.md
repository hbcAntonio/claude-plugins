---
name: intake
description: Use first on any request to make or change something, before building. Quick ones get a one-line plan; risky ones a checked brief and a report. Intake never builds.
---

# Intake

First stage of a job: route it, settle what is expensive to get wrong, and end in a report on which the user revises what was agreed. The `refine` skill then researches it and writes the plan the build works from. **Intake never builds, never offers to, and never moves on to the build. The build is a separate step: the user calls it and hands it the plan.** Whether the project can do what was agreed is not looked at here; `refine` finds that out. This folder knows nothing about the project. The project's kinds of work live in `.claude/intake/kinds/<kind>.json` (its expensive decisions, biggest first, and its gotcha files); questions several kinds ask are in `shared.json` beside them. A job can be several kinds at once. No such folder, or no kind fits: say so and use the kind `generic`, which comes with this skill and only asks.

Files go in `<scratch>`, the project's scratch folder: `SCRATCH_DIR` under `env` in `.claude/settings.local.json`. Not set: ask the user once where this project's scratch folder should go (suggest a drive with room, and say why), save it there, and make sure git ignores the folder and that file. Set but not reachable: tell the user, use no other place.

`CHECK` below is `node "${CLAUDE_SKILL_DIR}/check-brief.mjs"` (the file next to this one), run from the project root.

## 1. Route

**The first message goes out fast. Until the user has settled the kinds and described what they want, read nothing of the project beyond what `CHECK` prints: no code, docs, folder tree, glossary, notes or earlier jobs.** After that, look up only what the second look at the kinds (`RECHECK`) or the question you are about to ask needs, in source folders, never in build output.

1. `CHECK --list` prints all that routing needs: every kind with its decisions, what settles each, and the scratch folder. Guess the kinds from the request's words alone: the few it plainly points at. A shallow guess is fine and is not final; leave out the ones you are unsure of, `RECHECK` is there to catch them. `generic` is used alone; its questions are in `generic.json` next to this file. A part no kind covers: add its expensive decisions to the brief yourself.
2. Go through the decisions of every kind you picked, a shared one once, by the request's words alone. **Quick means no expensive decision is left open; size does not matter.** A decision is settled by the user's words, or as its `settledWhen` says. A thing the request names counts as one thing; if the build finds two that fit, ask then.
   - Nothing open: no brief, no questions. Read every file `CHECK --gotchas <kind,kind>` prints, and only them. Then answer in three lines at most, all told: what will be done, which is the plan of a quick job, and the kinds you picked in a few words. No headings, nothing about what you read, no offer and no question. Intake ends there; the user calls the build. If the build later shows that the job touches another kind, the build stops and the user decides whether to run intake on it.
   - Anything open: write the brief with only `types`, `request` and `"checkpoints": []`, and run `CHECK` on it in the same command. Once the user has settled the kinds, read their gotcha files the same way, in the same step as you write the decisions.

## 2. Brief

Write `<scratch>/<job>/brief.json` (never over an existing file you have not read):

```json
{
  "types": [
    { "kind": "<kind>", "why": "a few words", "answer": "yes", "quote": "their words" },
    { "kind": "<kind>", "why": "a few words" }
  ],
  "request": "the user's request, verbatim",
  "checkpoints": [],
  "goal": "one line",
  "summary": ["the plan in at most 6 short lines"],
  "done": ["checks someone else could run"],
  "limits": ["what is out of scope or must not happen"],
  "risks": ["what could still go wrong when all of it is built as planned"],
  "questions": ["up to three questions still worth asking"],
  "decisions": [
    { "id": "place", "decision": "the settings page", "by": "user", "quote": "words copied from the request" },
    { "id": "reference", "decision": "the user's sketch 2", "by": "user", "asked": "the question put to them", "suggest": "your answer", "why": "its reason", "matched": false, "quote": "their answer, verbatim" },
    { "id": "feel", "by": "open", "suggest": "your answer", "why": "the reason for it" },
    { "id": "tint", "decision": "a shade darker", "by": "assumption", "expensive": false, "why": "the reason for it", "short": "Colour: a shade darker" }
  ]
}
```

- `types`, `request` and the empty `checkpoints` come first and are enough for the first check; write the rest once the user has settled the types. `types` holds every kind you suggest, in the order to ask: first your guess, later what `RECHECK` adds. Do not add near misses to the guess: nothing has been looked at yet. The job's kinds are the ones answered `yes`.
- An open decision needs `suggest` and `why` only when it is the next question; write them then, using the answers so far. Add `ask` to word a question for this job. Plain words, one short sentence each; the check refuses long ones.
- `by`: `user`, `delegated` (they said you decide), `assumption`, `open`, or `none`: it does not apply to this job, and `decision` says why. Only for decisions the kind file marks `canBeNone`; when unsure, use `open`.
- `user` and `delegated` carry the user's exact words. Words that are not in the request also need `asked`: a bare "yes" proves nothing without its question. Never write a quote the user did not say.
- The report is made from the brief alone, so what the brief lacks the user never sees. Every `assumption` and `delegated` decision has a `why`; `summary`, `risks` and `questions` are due before the report, the last two `[]` when there is nothing. Never invent an entry to fill a list.
- `summary` is the plan for a person who reads nothing else: what is made, how it plays or works, what is left out. Every number, time and "no …" the user set has its words in a line of it. An answer that changes what was agreed changes it too: rewrite it before the report. `short` is a decision in one line; give it to the spending decision and to at most 5 of those you settled, the ones the user is most likely to want different. Plain words, no file names, no terms of the code; the check refuses long ones. Both only repeat what `decisions` and `limits` say.
- **The plan is told one step after another because that is easier for a person to read. The order is not a build order.** Intake does not plan what runs in parallel, and the report says so. The build step must: it works out which steps really need another's result and runs the rest at the same time. The plan itself is strictly linear: do not mark dependencies between steps.
- A risk is something that can really go wrong for the result, with what it would do. Work that belongs to the job, and what research can find out, is not a risk.
- The user names a decision by its number, its place in `decisions`: add new ones at the end and never reorder them.
- An answered question keeps its `suggest`; `matched` says whether the user took it.
- **Never ask for a blank check on paid work.** Before the `paid` question, list every item that would spend credits: what it is, how many runs, the credits for each, and the total next to the balance; an unknown price is written as unknown, never guessed. Put the list in `suggest` or show it with the question. A "yes", "ok" or "go ahead" approves only the items on that list: a new item, a retry or a higher price is asked again. No list yet: `paid` stays open, and nothing paid starts.
- A decision several kinds share is asked once and must hold for every part of the job; when the parts differ, `decision` says so for each.
- Ids from the kind files are always expensive. Any other decision you find states `expensive` itself: true when getting it wrong means redoing the work.
- Flag what the user may be missing: add it as a decision, not as prose.

## 3. Check and ask

Run `CHECK <scratch>/<job>/brief.json` after every change to the brief. **One question per message.** `TYPES` and `ASK` print whole messages: send it as printed, with no introduction, status, extra advice or second question. Reasons and background only when the user asks for them.

- `TYPES` (exit 1): it prints one message per type. Send the first, stop and wait; on the answer send the next at once, with no command and no file change in between. Skip a type that an earlier answer already settled ("only the first three", "no art at all"). When none is left, record them all in one go: `answer` and `quote` for each, the same quote where one answer settled several. A type the user adds gets its own entry, answered `yes` with their words; asked which types exist, name them. A kind you want to add later is a new entry without an answer: the check asks for it.
- `RECHECK` (exit 1): due once each kind's biggest decision is settled, so the idea is described. Send the user nothing for it. Look in the source at what the idea touches, only that, then go through the kinds it lists as not in the brief. In one go, add `"recheck": { "hash": "<printed>", "looked": ["what you opened or searched, and what it showed"] }` and an entry without an answer for each kind the look shows is missing; its `why` says what the idea touches ("it touches combat"). Leave out what is only possible. Run the check again: it asks for the new kinds one at a time, or goes on if there are none. It comes back when the idea changes or an added kind brings its own biggest decision: look only at what is new. If a kind fits a `generic` job after all and the user says yes, take the `generic` entry out.
- `ASK` (exit 1): send the message, then stop and wait. Record the answer, and any other decision the user's words settled. A number, a time or a "no …" in it goes into `limits` and into a `summary` line, in their words. Then run it again. There is no cap on the number of questions.
- `CHECKPOINT` (exit 1): due after every 10 answered questions while something is still open; yes or no to a type does not count. A check-in, not a limit. It shows the next three questions so the user can judge whether they matter; if one reads too general, word it for this job (`ask`) and run the check again first. Send the message, stop and wait, then add `{ "at": <printed number>, "asked": "...", "quote": "their words", "enough": true or false }` to `checkpoints`. Keep aligning: the questions go on. Enough: settle every open decision yourself, normally as you would have suggested, `by` `delegated` with `asked` and `quote` from the checkpoint and no `matched`; do the same with what the blind read finds, and point out the biggest of these in the report. Enough ends the questions only; it is never the go to build, here or later. What is always the user's call, such as spending, is still asked. If the user says "enough" unasked, record it the same way, `at` being the answers so far.
- `READ` (exit 1): run the blind read below.
- `CHART` (exit 1): the user also gets the whole app as one chart, with this job on it. Write the file it names, in the format it prints, and run the check again. Reading the source for it is fine.
- `DONE` (exit 0): hand over the report and the chart it wrote (see Report). Intake ends here. What the user may answer:
  - A change, however positive it sounds: put it in the brief (the decision, `asked`, `quote`, and whatever else it affects) and run the check again; a changed brief needs a new read, so take `blindRead` out. Every decision that changed gets `"was"`: what the first report said, or "not in the first report"; set it once. `DONE` then writes the updated report: hand it over. As many rounds as the user wants.
  - "Keep going": ask what `questions` holds, biggest first, one per message, as open decisions, and take each out of the list; if they had said enough, first add a checkpoint with `enough` false and `at` the number of questions asked.
  - "Go plan it", "go build the plan", or a plain yes: their go to plan. Use the `refine` skill on this brief. It is never a go to build.
  - "Build it": there is no researched plan yet. Say so in one line, and that "go plan it" makes one. A build is called when the user asks for it and names a plan `refine` wrote; that is new work, not intake.
- `BROKEN` (exit 2): fix the brief; never work around the check.

A subagent or worker session sends the question to the session that started it.

## Report

`DONE` writes the report next to the brief, and the user revises the plan on it. Its format is not intake's business: it lives in a template, `report-template.html` next to this file, or the project's own in `.claude/intake/` (`report.html`, `.md` or `.txt`). The note at its top says how to change it.

- The script writes the report, not you. Never edit, shorten, summarize or retell it. Something is wrong or unclear in it: fix the brief and run the check again.
- Send both files with the tool that puts a file in front of the user, or link them when there is none, and with them only the closing lines as printed.
- The user asks to see the plan: the same file, from a new run of the check.
- The user wants the report to look different: change the template, never the brief or this skill. An error that names the template is about that file, not the brief: tell the user, and fix it only if they say so.

## Blind read

You fill the brief's gaps from the chat without noticing; a reader who never saw the chat cannot.

1. Start two fresh agents at once (not forks). Each gets the output of `CHECK --reader <brief>` and this, nothing else: "Read no files. For each decision id, say in one or two concrete lines what you would build. Then list everything you had to guess that would be expensive to redo if wrong, with your guess."
2. Compare the two answers yourself. A difference counts when choosing wrong means redoing work; so does a guess both had to make, even the same one. Wording and cheap details do not count. Look up what the project can answer (does it have room to grow, is the file shared) and write the fact into the brief; only what is left goes to the user.
3. Write down every round, whatever it found: `"blindRead": { "hash": "<printed by READ>", "readers": 2, "round": 1, "differences": [] }`. Nothing found: that ends the read. Otherwise add each find as an open decision (`expensive: true`, `suggest`, `why`; after "enough" settle it, by `delegated`) and run the check again: it asks them one at a time, then a second round is due on the changed brief.
4. **There are at most two rounds.** Readers always find one more detail, and a third round costs more than it saves. Settle what the second one still finds yourself: add each as a new decision, by `assumption` with `expensive` and `why`, change nothing else in the brief, and list their ids: `"blindRead": { "hash": "<printed by READ>", "readers": 2, "round": 2, "differences": [], "settled": ["<id>"] }`. Only something that costs money still goes to the user.

Two readers can share a wrong guess, so the user has the last word.

## After the job

When the user corrects something a question would have caught, propose that question as a new decision in the kind file.

## The user does not know what they want

Make two or three cheap, clearly different sketches, each named by the decision it answers, and ask which is closest. Their pick settles those decisions: `asked` says what was shown, `quote` is their reply. A sketch is for choosing a direction, never a review of finished work.
