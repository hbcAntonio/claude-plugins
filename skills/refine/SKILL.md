---
name: refine
description: Use after intake, when the user says "go plan it" or "refine". Researches until every step of the job can be done, then writes the plan the build works from. Never builds.
---

# Refine

Second stage of a job: intake settled what the user wants, refine finds out how each step of it comes through, and the build follows. **Do the research yourself, all of it, now. The user is asked only what nothing else can answer, and the build should have no reason to stop and ask.** Refine never builds, never offers to, and never moves on to the build: the user calls it and hands it the plan.

It starts from a finished intake brief, `<scratch>/<job>/brief.json`. No finished brief: say so and use `intake` first. The brief is the record of what was agreed: never edit it here. Everything refine finds goes into `plan.json` beside it.

`CHECK` below is `node "${CLAUDE_SKILL_DIR}/check-plan.mjs" <scratch>/<job>/brief.json`, run from the project root.

## 1. Steps

Read the brief and the gotcha files of its kinds (`node "${CLAUDE_SKILL_DIR}/../intake/check-brief.mjs" --gotchas <kind,kind>`). Split the job into the things that get built, in the order that is easiest to follow. A step is a thing ("CSV download", "2 summary charts"), never an activity: no "research", "test", "review" or "plan" step, and none that waits for the user. The order is strictly linear and marks no dependencies; it is for reading, and the build works out itself what can run at the same time.

## 2. Research every step

For each step, ask what must exist or be possible for it to come through: the engine, a tool, a file, a format, a limit, a number. Then find out.

- Read the source and data, run what exists, look up documentation. Where that does not settle it, make a small throwaway try in `<scratch>`. Never change the project, and start nothing paid.
- **Never write a yes you have not seen.** `found` says what you opened or tried and what it showed, with the file or command, so the build can start from it.
- **A no is where the research starts, not where it ends.** Find the way that does work, down to where the change goes, and write it in `how`. More work, such as new code, is part of the step: not a question and not a risk.
- No way works: change the step so that one does, and record what it changes (`changes`).
- `unknown` is for what only building can show. Say in `how` how the build deals with either outcome, and name the risk in the step.
- Go through the steps once more as the one who builds them. Every place where you would stop for the user (an approval, a choice, a look at something, a "stop and ask" in the brief) goes into `waits` with how the build goes on without them: "the columns: the build takes the ones the orders page shows".
- Steps that need wide reading can each go to a read-only agent, at the same time. Give it the step, its decisions and the gotcha files, and ask for needs with evidence. Look at a surprising answer yourself before you rely on it.

## 3. Plan

Write `<scratch>/<job>/plan.json`:

```json
{
  "brief": "<hash printed by CHECK>",
  "name": "the name of what is built, in plain words",
  "possible": ["A full year of orders in one go"],
  "notPossible": [{ "what": "Refunds from before refunds were recorded", "instead": "left out" }],
  "steps": [
    {
      "name": "CSV download",
      "what": "A button that saves the orders as a spreadsheet file.",
      "builds": ["Download button: on the orders page, one month or one year at a time"],
      "done": "the file's total matches the total on the orders page",
      "risks": [],
      "tradeoffs": [],
      "decisions": ["columns", "period"],
      "needs": [{ "need": "what must exist or be possible", "answer": "yes", "found": "what you opened or tried, and what it showed", "how": "the way it is done" }]
    }
  ],
  "end": "a version you can use",
  "later": ["what is not in this build"],
  "general": ["ids of decisions that hold for the whole job, or for later"],
  "waits": [],
  "changes": [{ "id": "refunds", "now": "what holds instead", "why": "what the research showed" }],
  "questions": []
}
```

- `possible` and `notPossible` come first on the page and tell the user what the research found. Everything they asked for is in exactly one of them, one line each, and nothing they did not ask for: when all of it can be done, `notPossible` is `[]`. Go by what you saw, not by what a document or the request claims. Something that works only after more work is possible. Something that can be done only in part: the part that works in one, the part that does not in the other. `instead` is what they get in its place, or "left out". What is not possible does not go into `later` too: that list is for what could still be built another time.
- The user reads those two, `name`, `what`, `builds`, `done`, `risks`, `tradeoffs`, `end` and `later`, and must get each at a glance. Plain words: what the thing is and what it does, with its amounts. No terms of the code, no file names, no decision numbers, no cost line. `builds` and `possible` hold only what the user asked for or agreed to: how it is done, and small things the build needs anyway (a way back, a label), are not lines of their own. The check refuses long ones.
- `done` is something the build can check itself, never "the user has seen it".
- A risk is something that can still go wrong when all of it is built as planned, with what it would do. A trade-off is what the user gives up. Most steps have neither: never fill the list.
- `needs`: at least one for each step. `how` is due for a `no` and an `unknown`.
- Every decision of the brief is in the `decisions` of the steps it belongs to, or in `general`, so that none drops out unseen.

Then bring `chart.json` beside the brief up to date with what the research found: a part that turns out to exist is built or partly, a new piece the steps need is an idea.

## 4. Check and ask

Run `CHECK` after every change to `plan.json`.

- `START` (exit 1): there is no plan yet. It prints the hash of the brief.
- `ASK` (exit 1): send the message as printed, nothing before or after, then stop and wait. One question per message.
  - Ask only this: a finding that changes something the user decided, or a choice that is expensive to redo and that neither the brief, the project nor a sensible default settles. Often there is nothing. Finish the research first, so they all come together at the end.
  - A question is `{ "id": "<the decision it changes, or a new id>", "ask": "...", "suggest": "...", "why": "..." }`. Answered, it gets `"by": "user"`, `answer`, and `quote` with their exact words.
  - They leave it to you ("you decide", "I don't want to answer"): add `"left": { "asked": "...", "quote": "their words" }`, answer every open question yourself with `"by": "delegated"`, and ask nothing more. Spending stays the user's call.
  - Work the answer into the steps. One that changes a decision also goes into `changes`.
- `CHART` (exit 1): there is no chart for this job yet. Write the file it names, in the format it prints, and run the check again.
- `DONE` (exit 0): it wrote the plan and the chart. Hand them over as it says. Refine ends here.
  - The user wants a change: put it in `plan.json`, research what it touches, and run the check again. A change to one of their decisions is a question they answered. As many rounds as they want.
  - "Yes", "ok", "build it": starts nothing here. Say only that the plan is finished, and give its path. A build is called with that path, by a build command or in words ("build <path>"); that is new work, not refine.
- `BROKEN` (exit 2): fix the plan; never work around the check. If the brief changed, look at what is new and set the new hash.

The script writes the plan's page, not you: never edit, shorten or retell it. Its format is the template `plan-template.html` next to this file, or the project's own in `.claude/intake/` (`plan.html`, `.md` or `.txt`). The user wants it to look different: change the template, nothing else.
