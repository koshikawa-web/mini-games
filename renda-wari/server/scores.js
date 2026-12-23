import { createHash } from 'node:crypto';
import { handle } from '../lib/scores.js';
import { neonStore } from '../lib/neon-store.js';

let store;
// 合図の署名に使う値。データベースの接続情報から作るので、別の設定はいらない
const secret = createHash('sha256').update(`score-token:${process.env.DATABASE_URL}`).digest('hex');

// 接続元は、そのまま保存せず、変換した値にする
function ipKeyOf(req) {
  const ip = String(req.headers['x-real-ip'] ?? req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
  return ip ? createHash('sha256').update(`ip:${secret}:${ip}`).digest('hex').slice(0, 24) : undefined;
}

export default async function handler(req, res) {
  try {
    store ??= neonStore(process.env.DATABASE_URL);
    const { status, json } = await handle(req.method, req.body, store, { secret, ipKey: ipKeyOf(req), platform: req.query?.platform });
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(json);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
}
