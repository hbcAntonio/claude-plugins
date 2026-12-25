---
name: setup
description: Use once per project, or when the user wants to add or change a category. Looks at the project, agrees with the user on its kinds of work, and writes the files the intake skill asks from.
---

# Setup

Intake asks good questions only when it knows which kinds of work a project has and what is expensive to get wrong in each. Setup gathers that with the user and writes it to `.claude/intake/`. Nothing here describes the project's files, so nothing has to be kept up when the code changes. Setup changes nothing outside `.claude/intake/`, except the scratch folder setting in step 5, and never commits.

`CHECK` below is `node "${CLAUDE_SKILL_DIR}/check-kinds.mjs"`, run from the project root.

**One question per message, in plain words. Write no file before the user has agreed to what goes in it.**

## 1. Look

Run `CHECK`. If kinds exist already, this is an addition: read them, keep every one as it is unless the user asks for a change, and go on only with what is new.

Then read enough to know what people do in this project: its README and docs, its instructions for agents, the top of its folder tree, and the subjects of its last 50 or so commits. Commits say best what is really asked for. An empty project: ask the user in one question what they will make.

## 2. Agree on the kinds

A kind is a sort of work with its own expensive decisions, such as "Screens", "Data and storage" or "Sound". Two sorts that would ask the same questions are one kind; a folder or a technology is not a kind. Most projects need 3 to 8.

Test your list before you show it: take ten real pieces of work from the commits or docs and name the kind each falls in. One that fits nowhere means a kind is missing; a kind that nothing falls in goes.

Send the list, one line each, a name and a few words, and ask one question: what is missing or wrong? Then stop and wait.

## 3. Agree on the questions

For each agreed kind, draft its decisions, biggest first: what, if guessed wrong, means redoing the work? Usually 2 to 5 of its own, and the ones it shares with others. The first one makes the user describe the idea.

Send one message per kind: its questions as short lines, then ask whether to keep them. "All fine" or "you decide" settles the kinds that are left: stop asking.

Then ask once: what went wrong before in this project that must not happen again? Their answers become gotchas.

## 4. Write

`.claude/intake/kinds/<kind>.json`, the name in lower case with dashes:

```json
{
  "name": "Screens: pages, forms and what the user is told",
  "gotchas": [".claude/intake/gotchas/screens.md"],
  "decisions": [
    { "id": "screen-task", "name": "what the user is trying to do", "ask": "What is the user trying to do here?", "settledWhen": "The request says it, or changes a screen whose task stays the same." },
    "keep",
    "paid"
  ]
}
```

- `name`: a short label, a colon, what it covers. Intake shows the user the label.
- `ask`: one short question, at most 160 characters, about what the user wants and not how it is built.
- `settledWhen`: when the request alone answers it, so that intake does not ask what it was already told.
- A decision that several kinds ask goes into `.claude/intake/kinds/shared.json`, `{ "decisions": [ ... ] }`, and each kind lists its id only.
- `paid` is in `shared.json` and in every kind. Copy it from `${CLAUDE_SKILL_DIR}/../intake/generic.json` as it is: spending is always the user's call. That file also has general wordings for `reference`, `scope`, `keep` and `place`; fit them to this project.
- `gotchas`: short files of rules to follow in that kind of work, in `.claude/intake/gotchas/`. Only what the user said, or what the project's own docs state, with where it comes from. Never make one up; no rules means `[]` and no file.

Never overwrite a file you have not read.

## 5. Check and hand over

Run `CHECK` until it prints `OK`; on `BROKEN`, fix the files. If it says the scratch folder is not set, ask the user where this project's scratch files should go, save the path as `SCRATCH_DIR` under `env` in `.claude/settings.local.json` (keep what is in that file), and make sure git ignores the folder and that file.

End with the list of kinds in a few lines, and that `intake` now asks from them. Later changes: run setup again, or edit the files and run `CHECK`.
