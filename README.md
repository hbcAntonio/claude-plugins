# Dev loop

Skills for one job, from the first question to the checked result.

| Skill | What it does |
| --- | --- |
| `/devloop:setup` | Once per project: looks at the project, agrees with you on its kinds of work and what to ask in each, and writes `.claude/intake/`. |
| `/devloop:intake` | Settles what is expensive to get wrong, one question at a time, and ends in a report and a chart of the whole app. |
| `/devloop:refine` | Researches every step of a finished intake and writes the plan the build works from, with the chart brought up to date. |
| `/devloop:build` | Builds a plan when you call it: builder agents write it, a second agent reviews it, every check runs, then a short report. |
| `/devloop:learn` | Fixes skills from the notes saved after their runs, keeping a change only when its tests pass, and suggests new skills from what you keep asking for. |

Whenever any skill starts, a hook asks for one note afterwards if the skill got something wrong. Notes are kept in `~/.devloop`.

Build changes your project, and learn changes skills. Without setup, intake still works, with one general set of questions. Needs Node 20 or later on the path.

## Install

From the folder that holds this one:

```
claude plugin marketplace add ./intake-plugin
claude plugin install devloop@devloop-local
```

To try it for one session only: `claude --plugin-dir ./intake-plugin`.

If the project already has its own `intake` or `refine` in `.claude/skills`, both copies show up. Keep one.

## Tests

From this folder. They need no account and cost nothing:

```
node --test skills/intake/chart.test.mjs skills/intake/check-brief.test.mjs skills/refine/check-plan.test.mjs skills/build/check-build.test.mjs skills/setup/check-kinds.test.mjs scripts/notes.test.mjs
```

## Evals

These run Claude on small example projects, and use your account. `--scaffold` lets each case place its example files.

```
bash evals/run.sh --runs 1
```

Add `--tag setup`, `--tag intake` or `--tag refine` for one skill, or `--case <name>` for one case. Run them in WSL2 or on Linux: the eval command refuses Bash on Windows itself. The script tests the last commit of the current branch.

## Chart

`chart.json` describes the whole app: parts, how they connect, and whether each is built, partly built or an idea. Intake and refine write it beside the brief, starting from `.claude/intake/chart.json` when the project has one. `node skills/intake/chart.mjs chart.json` draws it.
