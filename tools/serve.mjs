// Small static file server for the preview and for the renderer.
// Usage: node tools/serve.mjs [port]     (default 5173)

import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
};

export function startServer(port = 5173) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const rel = decodeURIComponent(url.pathname);
      if (rel === '/') {
        res.writeHead(302, { location: '/episodes/my-film/' }).end();
        return;
      }
      let file = path.join(ROOT, rel);
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      let info = await stat(file).catch(() => null);
      if (info && info.isDirectory()) {
        if (!rel.endsWith('/')) {
          res.writeHead(302, { location: rel + '/' + url.search }).end();
          return;
        }
        file = path.join(file, 'index.html');
        info = await stat(file).catch(() => null);
      }
      if (!info) {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found: ' + rel);
        return;
      }
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      let data = await readFile(file);
      // A link (episodes/my-film/lines.json) that was carried to Windows by git, or by a Mac on a USB disk ("XSym"),
      // is a small file that holds the way to the real one.
      const link = path.extname(file) === '.json' && data.length < 1100 && data.toString('utf8').match(/^(?:XSym\n\d+\n\w+\n)?(\.\.?\/[\w./-]+\.json)\s*$/);
      if (link) {
        const real = path.resolve(path.dirname(file), link[1]);
        if (real.startsWith(ROOT + path.sep)) data = await readFile(real);
      }
      res.end(data);
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain' }).end(String(error));
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || process.argv[2] || 5173);
  await startServer(port);
  console.log(`Preview running: http://localhost:${port}/episodes/my-film/`);
}
