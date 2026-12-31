#!/bin/bash
# Run the plugin's evals on Linux or WSL2: bash evals/run.sh [claude plugin eval options, e.g. --case <name>]
# `claude plugin eval` as of 2.1.358 only works with this layout:
#   - the plugin outside $HOME, or the run cannot read it: it is copied to /var/tmp
#   - TMPDIR outside /tmp, or shell commands cannot write (anthropics/claude-code#104631)
# Tests the committed state of the current branch. Results are copied back to evals/results/.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
work=/var/tmp/plugin-eval/$(basename "$here")
export TMPDIR=$HOME/.cache/plugin-eval-tmp
[ -e "$work" ] && chmod -R u+rwX "$work" && rm -rf "$work"
mkdir -p "$work" "$TMPDIR"
git -c safe.directory='*' clone -q --branch "$(git -c safe.directory='*' -C "$here" branch --show-current)" "$here" "$work"
cd "$work"
status=0
claude plugin eval . --scaffold --allow-tools Bash Write Edit --ablation none --no-publish --trust-plugin --max-cost-usd 40 "$@" < /dev/null || status=$?
[ -d evals/results ] && mkdir -p "$here/evals/results" && cp -r evals/results/. "$here/evals/results/"
exit $status
