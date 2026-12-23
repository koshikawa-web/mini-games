// 「いつ、誰が、どの版（PC・スマホ）で遊び始めたか」を書いた、書き換えられない合図。
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');

// 版は 'pc' か 'mobile'。それ以外や、指定がないときは 'mobile'（版を知らない古い画面もスマホ版）
export const normalizePlatform = (value) => (value === 'pc' ? 'pc' : 'mobile');

export function issue({ game, playerId, platform, secret, now = Date.now() }) {
  const text = [game, playerId, normalizePlatform(platform), now, randomBytes(12).toString('base64url')].join('.');
  return `${text}.${sign(text, secret)}`;
}

// 正しければ、経過秒数と、1回限りにするための番号と、版を返す
export function verify(token, { game, playerId, secret, now = Date.now() }) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  // 6個: 名前.識別用の値.版.開始時刻.番号.署名。5個は、版が入る前の古い合図で、スマホ版として扱う
  if (parts.length !== 5 && parts.length !== 6) return null;
  const withPlatform = parts.length === 6;
  const given = Buffer.from(parts[parts.length - 1]);
  const expected = Buffer.from(sign(parts.slice(0, -1).join('.'), secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (parts[0] !== game || parts[1] !== playerId) return null;
  const platform = withPlatform ? parts[2] : 'mobile';
  if (platform !== 'pc' && platform !== 'mobile') return null;
  const issuedAt = Number(parts[withPlatform ? 3 : 2]);
  const elapsed = (now - issuedAt) / 1000;
  if (!(elapsed >= 0 && elapsed <= 3600)) return null;
  return { elapsed, nonce: parts[withPlatform ? 4 : 3], platform };
}
