---
name: build
description: Use only when the user asks to build and names a plan the refine skill wrote ("build <path>"). Has builder agents write it, has another agent review it, runs every check, then reports.
---

# Build

The plan is settled and the user called the build. **From here on they are out of the loop: build all of it without stopping to ask.** Stop only for these: spending money, merging or pushing to the main branch, deleting or changing something that cannot be undone, or a finding that changes what the user decided. Put each in `waits` and go on with what does not depend on it.

`CHECK` below is `node "${CLAUDE_SKILL_DIR}/check-build.mjs" <scratch>/<job>/plan.json`, run from the project root. Run it first and after every change to `build.json`, and do what it says until it says `DONE`. Never work around it, and never write that something was run or reviewed when it was not.

## Build

- Read `brief.json` beside the plan: it is what the user agreed to. The plan says how.
- In a git project, work on a new branch and commit there.
- Give each step to a builder agent, picked by what the agents say they are for: the default builder for a step that is well defined, a stronger one for an open one, a specialist when one fits the work. No such agents: any agent that can edit and run. A builder that is stuck twice: hand the step to a stronger one with what was tried.
- Tell each builder the step, its `needs`, what its `done` check is and which files are its own. Steps that need no other step's result run at the same time, and never two writers on one file.
- Look at what a builder changed before you record the step.

## Review and checks

The reviewer built none of it. Fix what it finds; `left` is for what is not worth fixing or not yours to decide, and the user reads it. A check is passed only by what you saw: a test that ran, a page you opened, a file you read.

## The job touches something new

The build shows that the job touches a kind of work the brief does not cover: stop that part, and let the user decide whether to run intake on it.
