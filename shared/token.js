// 「いつ、誰が遊び始めたか」を書いた、書き換えられない合図。
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');

export function issue({ game, playerId, secret, now = Date.now() }) {
  const text = [game, playerId, now, randomBytes(12).toString('base64url')].join('.');
  return `${text}.${sign(text, secret)}`;
}

// 正しければ、経過秒数と、1回限りにするための番号を返す
export function verify(token, { game, playerId, secret, now = Date.now() }) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 5) return null;
  const given = Buffer.from(parts[4]);
  const expected = Buffer.from(sign(parts.slice(0, 4).join('.'), secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (parts[0] !== game || parts[1] !== playerId) return null;
  const elapsed = (now - Number(parts[2])) / 1000;
  if (!(elapsed >= 0 && elapsed <= 3600)) return null;
  return { elapsed, nonce: parts[3] };
}
