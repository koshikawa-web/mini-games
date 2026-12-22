import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sweptFigure, figureDistance, difficulty, FIGURES } from '../public/js/logic.js';
import { handle as api } from '../lib/scores.js';
import { issue } from '../../shared/token.js';
import { memoryStore } from '../lib/memory-store.js';

const p = (x, y) => ({ x, y });
const id = (c) => c.repeat(32);
const ticket = (playerId, ago = 600) =>
  issue({ game: 'dodge-maru', playerId, secret: 'local-dev', now: Date.now() - ago * 1000 });
// 登録には、10分前に始めた合図を付ける
const handle = (method, body, store) =>
  api(method, body?.score === undefined ? body : { token: ticket(body.playerId), ...body }, store);

test('手足の形どおりに当たる', () => {
  // size=256 なら画像の座標と同じ。中心は(128, 128)
  const c = p(128, 128);
  const hit = (name, facing, x, y) => figureDistance(FIGURES[name], c, facing, 256, x, y) < 5;
  assert.equal(hit('stand', 1, 48, 62), true); // 手の先
  assert.equal(hit('stand', 1, 128, 220), false); // 脚の間
  assert.equal(hit('run1', 1, 196, 62), true);
  assert.equal(hit('run1', -1, 196, 62), false); // 反転すると手は反対側
  assert.equal(hit('run1', -1, 60, 62), true);
});

test('1フレームですり抜ける動きも当たりになる', () => {
  const run = (p0, p1, b0, b1) => sweptFigure(FIGURES.stand, 1, 256, p0, p1, b0, b1, 10);
  assert.equal(run(p(0, 128), p(600, 128), p(300, 128), p(300, 128)), true);
  assert.equal(run(p(128, 128), p(128, 128), p(-200, 100), p(500, 100)), true);
  assert.equal(run(p(0, 128), p(600, 128), p(300, 600), p(300, 600)), false);
});

test('時間が経つと出る間隔が短く、速くなる', () => {
  assert.ok(difficulty(60).interval < difficulty(0).interval);
  assert.ok(difficulty(60).speed > difficulty(0).speed);
});

test('自己ベストは1人1件、全スコアは全件。0点は載せない', async () => {
  const store = memoryStore();
  for (const [c, name, score] of [['a', 'かとう', 3], ['a', 'かとう', 9], ['d', 'れん', 4], ['d', 'れん', 2], ['c', 'x', 0]]) {
    const res = await handle('POST', { playerId: id(c), name, score }, store);
    assert.equal(res.status, 201);
  }
  const { json } = await handle('GET', undefined, store);
  assert.deepEqual(json.best.map((r) => r.score), [9, 4]);
  assert.deepEqual(json.all.map((r) => r.score), [9, 4, 3, 2]);
});

test('不正な内容は登録しない', async () => {
  const res = await handle('POST', { playerId: id('a'), name: 'x', score: -1 }, memoryStore());
  assert.equal(res.status, 400);
});

test('別の人が使っている名前は知らせる。登録はできる', async () => {
  const store = memoryStore();
  const post = (c, extra) => handle('POST', { playerId: id(c), name: 'かとう', ...extra }, store);
  assert.equal((await post('a', { score: 10 })).status, 201);
  assert.equal((await post('b', { check: true })).json.taken, true);
  assert.equal((await post('a', { check: true })).json.taken, false);
  assert.equal((await post('b', { score: 20 })).status, 201);
});

test('開始の合図がない、書き換えた、時間が合わない点数は登録しない', async () => {
  const store = memoryStore();
  const playerId = id('a');
  const send = (extra) => api('POST', { playerId, name: 'x', ...extra }, store);
  const good = { score: 100 };
  assert.equal((await send(good)).status, 400);
  assert.equal((await send({ ...good, token: ticket(playerId) + 'x' })).status, 400);
  assert.equal((await send({ ...good, token: ticket(id('b')) })).status, 400);
  assert.equal((await send({ ...good, token: ticket(playerId, 2) })).status, 400);
  const token = ticket(playerId);
  assert.equal((await send({ ...good, token })).status, 201);
  await send({ ...good, token }); // 使い回しても増えない
  assert.equal((await api('GET', undefined, store)).json.all.length, 1);
});

test('短時間に開始しすぎると、合図を出さない', async () => {
  const store = memoryStore();
  const start = (c, ipKey) => api('POST', { start: true, playerId: id(c) }, store, { ipKey });
  for (let i = 0; i < 40; i++) assert.equal((await start('a', 'ip1')).status, 200);
  assert.equal((await start('a', 'ip1')).status, 429); // 同じ識別用の値は40回まで
  assert.equal((await start('b', 'ip1')).status, 200); // 別の人は使える
  const other = (i) => api('POST', { start: true, playerId: i.toString(16).padStart(32, '0') }, store, { ipKey: 'ip2' });
  for (let i = 1; i <= 120; i++) assert.equal((await other(i)).status, 200); // 別の人でも、同じ接続元から
  assert.equal((await other(121)).status, 429); // 120回まで
});
