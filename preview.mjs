// Serves dist/ with the headers from firebase.json. For local checks only.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const config = JSON.parse(await readFile(new URL('firebase.json', import.meta.url), 'utf8'));
// A later rule wins, as on Firebase Hosting. Sources here are "**" or one exact path.
const headersFor = (path) =>
  Object.fromEntries(
    config.hosting.headers
      .filter(({ source }) => source === '**' || source === path)
      .flatMap(({ headers }) => headers.map((h) => [h.key, h.value])),
  );
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};
const file = (path) => readFile(new URL(`dist${path}`, import.meta.url));
const port = Number(process.env.PORT) || 5050;

createServer(async (request, response) => {
  let path = new URL(request.url, 'http://localhost').pathname;
  const moved = config.hosting.redirects.find(({ source }) => source === path);
  if (moved) return response.writeHead(moved.type, { Location: moved.destination }).end();
  const headers = headersFor(path);
  if (path === '/') path = '/index';
  if (!extname(path)) path += '.html';
  let status = 200;
  let body = await file(path).catch(() => null);
  if (!body) [status, path, body] = [404, '/404.html', await file('/404.html')];
  response.writeHead(status, { ...headers, 'Content-Type': types[extname(path)] });
  response.end(body);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
