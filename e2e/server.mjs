// Minimal static server for Playwright smoke tests.
// Serves only two roots: the fixture pages and the built @dridha/ui output. Nothing else is reachable.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const roots = {
  '/ui/': resolve(here, '../packages/ui/dist'),
  '/': resolve(here, 'fixtures'),
};
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

/** Map a URL path to a file inside one of the allowed roots, or null if it escapes them. */
export function resolvePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  } catch {
    return null;
  }
  for (const [prefix, root] of Object.entries(roots)) {
    if (!decoded.startsWith(prefix)) continue;
    let rel = decoded.slice(prefix.length) || 'index.html';
    const file = normalize(join(root, rel));
    return file === root || file.startsWith(root + sep) ? file : null;
  }
  return null;
}

export function start(port = Number(process.env.PORT ?? 4173)) {
  return createServer(async (req, res) => {
  const file = resolvePath(req.url ?? '/');
  const type = file ? types[extname(file)] : undefined;
  if (!file || !type) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': type }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
  }).listen(port, '127.0.0.1', () => console.log(`e2e server on http://127.0.0.1:${port}`));
}

// Start only when run directly (`node e2e/server.mjs`), not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) start();
