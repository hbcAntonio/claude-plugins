---
name: learn
description: Use to improve skills from the notes saved after skill runs, or when the user asks what they keep doing that could become a skill.
---

# Learn

`NOTES` below is `node "${CLAUDE_PLUGIN_ROOT}/scripts/notes.mjs"`.

The user lets a skill change itself without seeing the change first, **as long as its tests and evals keep passing.** That is the whole permission: nothing is pushed or merged, and nothing is kept that was not tried.

## Fix skills from notes

1. `NOTES list`. Take the note you were given, or every open one, one skill at a time.
2. Find the skill's source folder. A cached copy of a plugin is not it: edit where it is installed from. A skill the user did not write and does not keep (someone else's plugin): change nothing, and tell them what the note says.
3. Make the smallest change that would have prevented what the note says. What a script can check belongs in the script, with a test, not in more instructions. Keep the skill portable: no project names, no names of other skills.
4. Add or extend an eval case or test that fails without the change.
5. Run the skill's tests and eval cases. A plugin with evals: `claude plugin eval` (on Windows it needs WSL2; the plugin may have a script for it). A skill with no plugin: give the case to a fresh agent that reads the changed skill, and check what it does against what the case expects.
6. A change that removes or loosens anything (a rule, a check, a step, a test) gets a harder look: run every eval case of the skill, and have a fresh agent argue for keeping what you took out. Removing is welcome when that argument loses.
7. All pass: commit this skill's change alone, on the branch its folder is on, then `NOTES done <id> "<what changed>"`. A change to a skill installed from a folder can be live at once; one installed as a copy arrives only after its version is raised and it is updated. Any fail: undo the change and leave the note open. Never weaken a test or a grader to get there.
8. Your whole report is two lines at most: what changed and that it passed, or what is stuck. The rest only if they ask.

Evals that cost money beyond the user's plan: ask first.

## Spot repeated work

`NOTES routines` prints what the user typed in the last 30 days, in every project. Something asked for three times or more, in much the same shape, is a routine. Suggest at most three, each with a name, what it would do and two of their own requests as proof. Build none until they say yes. A new skill ships with eval cases made from their real requests, and is kept only when they pass.
