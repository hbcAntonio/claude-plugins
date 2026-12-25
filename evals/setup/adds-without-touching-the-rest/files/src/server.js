import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { load, remove } from './store.js';

const FILE = process.env.NOTES ?? 'notes.json';

createServer((req, res) => {
  const id = req.url.match(/^\/notes\/(\w+)$/)?.[1];
  if (req.method === 'DELETE' && id) { remove(FILE, id); res.writeHead(204).end(); return; }
  if (req.url === '/notes') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(load(FILE))); return; }
  res.setHeader('content-type', 'text/html');
  res.end(readFileSync('web/index.html'));
}).listen(8080);
