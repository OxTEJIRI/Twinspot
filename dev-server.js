// Local server: serves the static app and mounts the same handlers Vercel runs in production.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
try {
  process.loadEnvFile(join(here, '.env'));
} catch {
  /* no .env file: rely on real environment variables */
}

const root = join(here, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const routes = {
  '/api/check': (await import('./api/check.js')).default,
  '/api/wallet': (await import('./api/wallet.js')).default,
  '/api/radar': (await import('./api/radar.js')).default,
  '/api/originals': (await import('./api/originals.js')).default,
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.status = (code) => ((res.statusCode = code), res);
    res.json = (obj) => (res.setHeader('content-type', 'application/json'), res.end(JSON.stringify(obj)));
    const route = routes[url.pathname];
    if (route) {
      req.query = Object.fromEntries(url.searchParams);
      return route(req, res);
    }
    const file = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    try {
      const body = await readFile(join(root, file));
      res.setHeader('content-type', types[extname(file)] || 'application/octet-stream');
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.setHeader('content-type', types['.html']);
      res.end(await readFile(join(root, '404.html')).catch(() => 'Not found'));
    }
  })
  .listen(process.env.PORT || 3000, () => console.log(`Twinspot running on http://localhost:${process.env.PORT || 3000}`));
