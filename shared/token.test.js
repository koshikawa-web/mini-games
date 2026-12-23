import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { issue, verify, normalizePlatform } from './token.js';

const base = { game: 'g', playerId: 'a'.repeat(32), secret: 's' };

test('版は pc と mobile だけ。ほかや指定なしはスマホ版', () => {
  assert.equal(normalizePlatform('pc'), 'pc');
  assert.deepEqual([undefined, null, 'mobile', 'PC', 'tablet', 5].map(normalizePlatform), Array(6).fill('mobile'));
});

test('合図に版が入り、取り出せる', () => {
  for (const platform of ['pc', 'mobile']) {
    const v = verify(issue({ ...base, platform }), base);
    assert.equal(v.platform, platform);
  }
});

test('版を書き換えた合図は無効になる', () => {
  const token = issue({ ...base, platform: 'mobile' });
  const forged = token.replace('.mobile.', '.pc.');
  assert.notEqual(forged, token);
  assert.equal(verify(forged, base), null);
});

test('版が入る前の古い合図は、スマホ版として使える', () => {
  const text = [base.game, base.playerId, Date.now(), 'nonce123'].join('.');
  const old = `${text}.${createHmac('sha256', base.secret).update(text).digest('base64url')}`;
  const v = verify(old, base);
  assert.equal(v.platform, 'mobile');
  assert.equal(v.nonce, 'nonce123');
});

test('別のゲーム・別の人の合図は無効', () => {
  const token = issue({ ...base, platform: 'pc' });
  assert.equal(verify(token, { ...base, game: 'other' }), null);
  assert.equal(verify(token, { ...base, playerId: 'b'.repeat(32) }), null);
});
