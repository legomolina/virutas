// Serves the production build (`pnpm build`) for the offline e2e when it runs locally, the way
// Cloudflare Pages serves it in CI: a file when one matches the path, else `index.html`, so the app
// routes every other address itself.
// Usage: node e2e/serve-build.mjs <port>
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const port = Number(process.argv[2]);
const root = join(import.meta.dirname, '..', 'dist', 'virutas', 'browser');

const CONTENT_TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
};

/** The file a request path names inside the build, or `undefined` when there is none. */
async function fileFor(pathname) {
  const file = normalize(join(root, decodeURIComponent(pathname)));
  if (!file.startsWith(root + sep)) {
    return undefined;
  }
  const stats = await stat(file).catch(() => undefined);
  return stats?.isFile() ? file : undefined;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const file = (await fileFor(pathname)) ?? join(root, 'index.html');
  response.writeHead(200, {
    'Content-Type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
  });
  createReadStream(file).pipe(response);
}).listen(port, () => {
  console.log(`Serving ${root} at http://localhost:${port}`);
});
