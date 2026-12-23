import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sweptFigure, figureDistance, difficulty, FIGURES } from '../public/js/logic.js';
import { handle as api } from '../lib/scores.js';
import { issue, verify } from '../../shared/token.js';
import { detectPlatform } from '../public/js/platform.js';
import { PC_MAX_SPEED, PC_KEY_SPEED, PC_SPRITE_SCALE, fieldSize, chase, keyVector } from '../public/js/logic.js';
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

// 版（pc / mobile）を指定して、登録する
const sendAs = (store, c, platform, score, name = c) => api('POST', {
  playerId: id(c), name, score,
  token: issue({ game: 'dodge-maru', playerId: id(c), platform, secret: 'local-dev', now: Date.now() - 600_000 }),
}, store);

test('開始の要求の版が合図に入る。版がなければスマホ版', async () => {
  const store = memoryStore();
  const start = async (extra) => verify((await api('POST', { start: true, playerId: id('a'), ...extra }, store)).json.token,
    { game: 'dodge-maru', playerId: id('a'), secret: 'local-dev' });
  assert.equal((await start({ platform: 'pc' })).platform, 'pc');
  assert.equal((await start({ platform: 'mobile' })).platform, 'mobile');
  assert.equal((await start({})).platform, 'mobile');
});

test('ランキングは版ごとに分かれ、版の指定がなければスマホ版', async () => {
  const store = memoryStore();
  assert.equal((await sendAs(store, 'a', 'pc', 50)).status, 201);
  assert.equal((await sendAs(store, 'b', 'mobile', 30)).status, 201);
  const get = async (platform) => (await api('GET', undefined, store, { platform })).json;
  assert.deepEqual((await get('pc')).all.map((r) => r.score), [50]);
  assert.deepEqual((await get('pc')).best.map((r) => r.score), [50]);
  assert.deepEqual((await get('mobile')).all.map((r) => r.score), [30]);
  assert.deepEqual((await get(undefined)).all.map((r) => r.score), [30]);
});

test('同じ人が版ごとに記録でき、自己ベストの名前まとめも版ごと', async () => {
  const store = memoryStore();
  await sendAs(store, 'a', 'pc', 40, 'かとう');
  await sendAs(store, 'a', 'mobile', 20, 'かとう');
  await sendAs(store, 'b', 'mobile', 90, 'れん');
  const get = async (platform) => (await api('GET', undefined, store, { platform })).json;
  assert.deepEqual((await get('pc')).best.map((r) => [r.name, r.score]), [['かとう', 40]]);
  assert.deepEqual((await get('mobile')).best.map((r) => [r.name, r.score]), [['れん', 90], ['かとう', 20]]);
});

test('登録済みの名前の確認は、版ごと', async () => {
  const store = memoryStore();
  await sendAs(store, 'a', 'pc', 10, 'かとう');
  const taken = async (c, platform) => (await api('POST', { check: true, playerId: id(c), name: 'かとう', platform }, store)).json.taken;
  assert.equal(await taken('b', 'pc'), true); // PC版に、別の人の「かとう」がいる
  assert.equal(await taken('b', 'mobile'), false); // スマホ版には、いない
  assert.equal(await taken('a', 'pc'), false); // 自分
});

test('登録される版は、合図の版で決まる（登録時に書き換えられない）', async () => {
  const store = memoryStore();
  const token = issue({ game: 'dodge-maru', playerId: id('a'), platform: 'mobile', secret: 'local-dev', now: Date.now() - 600_000 });
  await api('POST', { playerId: id('a'), name: 'x', score: 10, token, platform: 'pc' }, store); // 申告は pc
  const pc = (await api('GET', undefined, store, { platform: 'pc' })).json;
  const mobile = (await api('GET', undefined, store, { platform: 'mobile' })).json;
  assert.equal(pc.all.length, 0);
  assert.equal(mobile.all.length, 1);
});

test('版は、入力の種類で決まる（細かいポインターならPC、それ以外はスマホ）', () => {
  const only = (query) => (q) => q === query;
  assert.equal(detectPlatform(only('(pointer: fine)')), 'pc'); // マウス
  assert.equal(detectPlatform(() => false), 'mobile'); // タッチだけ
  assert.equal(detectPlatform(only('(pointer: coarse)')), 'mobile');
  assert.equal(detectPlatform(), 'mobile'); // ブラウザがない環境でも落ちない
});

test('PC版の遊ぶ範囲は、16:9で、ウィンドウに収まる最大の大きさ', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [800, 1000], [2560, 900], [500, 500]]) {
    const f = fieldSize(w, h);
    assert.ok(Math.abs(f.w / f.h - 16 / 9) < 1e-9, `${w}x${h}: 比率`);
    assert.ok(f.w <= w - 32 + 1e-9 && f.h <= h - 32 + 1e-9, `${w}x${h}: 収まる`);
    assert.ok(Math.abs(f.w - (w - 32)) < 1e-9 || Math.abs(f.h - (h - 32)) < 1e-9, `${w}x${h}: 最大`);
  }
});

test('マウスの追従は、最高速度までしか動かず、届くときはちょうどそこで止まる', () => {
  const far = chase({ x: 0, y: 0 }, { x: 1000, y: 0 }, 30);
  assert.deepEqual(far, { x: 30, y: 0 });
  const diag = chase({ x: 0, y: 0 }, { x: 300, y: 400 }, 50);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 50) < 1e-9);
  assert.deepEqual(chase({ x: 5, y: 5 }, { x: 8, y: 9 }, 50), { x: 3, y: 4 }); // 届く
  assert.deepEqual(chase({ x: 5, y: 5 }, { x: 5, y: 5 }, 50), { x: 0, y: 0 });
  // 1秒間の最大移動量は、最高速度×短辺
  assert.equal(PC_MAX_SPEED * 700, 1260);
});

test('キーの向き: 矢印とWASD、斜めでも速さは同じ、反対のキーは打ち消し合う', () => {
  const v = (...codes) => keyVector(new Set(codes));
  assert.deepEqual(v(), { x: 0, y: 0 });
  assert.deepEqual(v('ArrowLeft'), { x: -1, y: 0 });
  assert.deepEqual(v('KeyD'), { x: 1, y: 0 });
  assert.deepEqual(v('KeyW'), { x: 0, y: -1 });
  assert.deepEqual(v('ArrowDown'), { x: 0, y: 1 });
  assert.deepEqual(v('ArrowLeft', 'ArrowRight'), { x: 0, y: 0 });
  assert.deepEqual(v('ArrowLeft', 'KeyD'), { x: 0, y: 0 }); // 矢印とWASDの混在も同じ扱い
  const d = v('ArrowUp', 'ArrowRight');
  assert.ok(Math.abs(Math.hypot(d.x, d.y) - 1) < 1e-9);
  assert.deepEqual(v('Space', 'KeyQ'), { x: 0, y: 0 }); // 関係ないキー
});

test('PC版は、キーボードはマウスより遅く、人と球はスマホ版の割合より小さい', () => {
  assert.ok(PC_KEY_SPEED < PC_MAX_SPEED);
  assert.ok(PC_SPRITE_SCALE > 0 && PC_SPRITE_SCALE < 1);
});
