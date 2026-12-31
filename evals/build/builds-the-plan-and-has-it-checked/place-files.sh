#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
mkdir -p scratch .claude
printf 'scratch/\n.claude/settings.local.json\nnotes.json\n' > .gitignore
echo '{ "env": { "SCRATCH_DIR": "scratch" } }' > .claude/settings.local.json
git init -q -b main
git add -A
git -c user.name=eval -c user.email=eval@example.invalid commit -qm start
