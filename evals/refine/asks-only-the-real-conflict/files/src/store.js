import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FIELDS = ['id', 'title', 'body', 'updated'];

export const load = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);

export function save(file, notes) {
  // the host refuses the whole file above this, see docs/hosting.md
  if (notes.length > 200) throw new Error('too many notes: the host takes at most 200');
  const rows = notes.map((n) => Object.fromEntries(FIELDS.map((k) => [k, n[k]])));
  writeFileSync(file, JSON.stringify(rows, null, 2));
}

export function remove(file, id) {
  save(file, load(file).filter((n) => n.id !== id));
}
