// prints the commits since the last tag, one a line
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

export function list(cwd = process.cwd()) {
  const tag = git(cwd, 'describe', '--tags', '--abbrev=0');
  return git(cwd, 'log', '--format=%s', `${tag}..HEAD`).split('\n').filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(list().join('\n'));
