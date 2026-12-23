// ローカル確認用のサーバー。ランキングはメモリに保存する。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from './dodge-maru/lib/scores.js';
import { memoryStore } from './dodge-maru/lib/memory-store.js';
import { handle as rendaHandle } from './renda-wari/lib/scores.js';
import { memoryStore as rendaStore } from './renda-wari/lib/memory-store.js';

const root = fileURLToPath(new URL('./dist', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const apis = {
  '/api/dodge-maru/scores': [handle, memoryStore()],
  '/api/renda-wari/scores': [rendaHandle, rendaStore()],
};
const port = Number(process.env.PORT ?? 3000);

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://x').pathname;
    if (apis[path]) {
      const [api, store] = apis[path];
      let raw = '';
      for await (const chunk of req) raw += chunk;
      let body;
      try { body = raw ? JSON.parse(raw) : undefined; } catch { body = undefined; }
      const { status, json } = await api(req.method, body, store, { platform: new URL(req.url, 'http://x').searchParams.get('platform') ?? undefined });
      res.writeHead(status, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(json));
    }
    const file = join(root, normalize(path.endsWith('/') ? `${path}index.html` : path));
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
