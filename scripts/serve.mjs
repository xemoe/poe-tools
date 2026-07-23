// Static dev server for tools/ — loopback only, fronted by portless (https://poe-tools.local).
// Mirrors GitHub Pages: / serves economy-review.html. Needs nothing installed (node stdlib).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../tools/', import.meta.url));
const PORT = Number(process.env.PORT) || 8321;
const HOST = '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const rel =
    pathname === '/'
      ? 'economy-review.html'
      : normalize(pathname).replace(/^[/\\]+/, '');
  if (rel.split(/[/\\]/).includes('..')) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  try {
    const body = await readFile(join(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[extname(rel)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}).listen(PORT, HOST, () => {
  console.log(`poe-tools serving tools/ at http://${HOST}:${PORT} (portless: https://poe-tools.local)`);
});
