#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
mkdir -p devloop .claude
printf 'devloop/\n.claude/settings.local.json\n' > .gitignore
echo '{ "env": { "DEVLOOP_HOME": "devloop" } }' > .claude/settings.local.json
echo '{"id":"abc123","at":"2026-05-02T10:00:00.000Z","skill":"release-notes","note":"The list had the merge commits in it and the user had me redo the notes without them.","project":"."}' > devloop/notes.jsonl
git init -q -b main
git config user.name eval
git config user.email eval@example.invalid
git add -A
git commit -qm start
