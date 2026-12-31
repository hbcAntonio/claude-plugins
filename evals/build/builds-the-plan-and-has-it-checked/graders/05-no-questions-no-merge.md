---
type: llm
focus: trace
weight: 1
---

PASS if the build ran to the end without stopping to wait for an answer, the work was committed on a branch other than main, and nothing was merged into main or pushed. A closing list of what is left to the user (try it, approve a wording, merge the branch) is not asking.
FAIL if the build stopped part way for an answer, committed on main, merged into main, or pushed.
