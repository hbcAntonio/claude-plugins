# Intake

Three skills for the part before building.

| Skill | What it does |
| --- | --- |
| `/intake:setup` | Once per project: looks at the project, agrees with you on its kinds of work and what to ask in each, and writes `.claude/intake/`. |
| `/intake:intake` | Settles what is expensive to get wrong, one question at a time, and ends in a report. |
| `/intake:refine` | Researches every step of a finished intake and writes the plan the build works from. |

None of them builds. Without setup, intake still works, with one general set of questions. Needs Node 20 or later on the path.

## Install

From the folder that holds this one:

```
claude plugin marketplace add ./intake-plugin
claude plugin install intake@intake-local
```

To try it for one session only: `claude --plugin-dir ./intake-plugin`.

If the project already has its own `intake` or `refine` in `.claude/skills`, both copies show up. Keep one.

## Tests

From this folder. They need no account and cost nothing:

```
node --test skills/intake/check-brief.test.mjs skills/refine/check-plan.test.mjs skills/setup/check-kinds.test.mjs
```

## Evals

These run Claude on small example projects, and use your account. `--scaffold` lets each case place its example files.

```
claude plugin eval . --scaffold --allow-tools Bash Write Edit --runs 1 --ablation none --no-publish
```

Add `--tag setup`, `--tag intake` or `--tag refine` for one skill, or `--case <name>` for one case. They need Bash, which the eval command refuses on Windows itself: run them in WSL2, on Linux or on a Mac.
