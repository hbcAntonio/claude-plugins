import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FIELDS = ['id', 'title', 'body', 'updated'];

export const load = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);

export function save(file, notes) {
  const rows = notes.map((n) => Object.fromEntries(FIELDS.map((k) => [k, n[k]])));
  writeFileSync(file, JSON.stringify(rows, null, 2));
}

export function remove(file, id) {
  save(file, load(file).filter((n) => n.id !== id));
}
