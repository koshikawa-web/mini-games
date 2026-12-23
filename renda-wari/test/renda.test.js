import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progress, tapSound, cleared, isNewTap } from '../public/js/logic.js';
import { handle as api } from '../lib/scores.js';
import { issue, verify } from '../../shared/token.js';
import { detectPlatform } from '../public/js/platform.js';
import { countsAsTap } from '../public/js/logic.js';
import { memoryStore } from '../lib/memory-store.js';

const id = (c) => c.repeat(32);
const ticket = (playerId, ago = 600) =>
  issue({ game: 'renda-wari', playerId, secret: 'local-dev', now: Date.now() - ago * 1000 });
// 登録には、10分前に始めた合図を付ける
const handle = (method, body, store) =>
  api(method, body?.score === undefined ? body : { token: ticket(body.playerId), ...body }, store);

test('2タップごとにヒビが進み、10タップで1枚割れる', () => {
  assert.deepEqual(progress(1), { broken: 0, stage: 0 });
  assert.deepEqual(progress(2), { broken: 0, stage: 1 });
  assert.deepEqual(progress(9), { broken: 0, stage: 4 });
  assert.deepEqual(progress(10), { broken: 1, stage: 0 });
  assert.equal(cleared(499), false);
  assert.equal(cleared(500), true);
});

test('2、4、6、8タップ目はボン、10タップ目は割れる音', () => {
  assert.deepEqual([1, 2, 8, 9, 10, 20].map(tapSound), [null, 'hit', 'hit', null, 'break', 'break']);
});

test('同時押しは1回、交互の連打は別々に数える', () => {
  assert.equal(isNewTap(1010, 1000), false);
  assert.equal(isNewTap(1060, 1000), true);
});

test('割り切った人は上位に、秒数の短い順で並ぶ', async () => {
  const store = memoryStore();
  for (const [c, score, seconds] of [['a', 499, null], ['b', 500, 28], ['c', 500, 25], ['a', 120, null]]) {
    const res = await handle('POST', { playerId: id(c), name: c, score, seconds }, store);
    assert.equal(res.status, 201);
  }
  const { json } = await handle('GET', undefined, store);
  assert.deepEqual(json.best.map((r) => r.name), ['c', 'b', 'a']);
  assert.equal(json.all.length, 4);
});

test('不正な内容は登録しない', async () => {
  for (const [score, seconds] of [[0, null], [501, 10], [500, null], [100, 5]]) {
    const res = await handle('POST', { playerId: id('a'), name: 'x', score, seconds }, memoryStore());
    assert.equal(res.status, 400);
  }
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

test('人の指では届かない速さの割り切りは登録しない', async () => {
  const res = await handle('POST', { playerId: id('a'), name: 'x', score: 500, seconds: 2 }, memoryStore());
  assert.equal(res.status, 400);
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
  token: issue({ game: 'renda-wari', playerId: id(c), platform, secret: 'local-dev', now: Date.now() - 600_000 }),
}, store);

test('開始の要求の版が合図に入る。版がなければスマホ版', async () => {
  const store = memoryStore();
  const start = async (extra) => verify((await api('POST', { start: true, playerId: id('a'), ...extra }, store)).json.token,
    { game: 'renda-wari', playerId: id('a'), secret: 'local-dev' });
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
  const token = issue({ game: 'renda-wari', playerId: id('a'), platform: 'mobile', secret: 'local-dev', now: Date.now() - 600_000 });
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

test('マウスは左クリックだけ数える。タッチはそのまま数える', () => {
  assert.equal(countsAsTap({ pointerType: 'mouse', button: 0 }), true);
  assert.equal(countsAsTap({ pointerType: 'mouse', button: 2 }), false); // 右クリック
  assert.equal(countsAsTap({ pointerType: 'mouse', button: 1 }), false); // 中クリック
  assert.equal(countsAsTap({ pointerType: 'touch', button: 0 }), true);
  assert.equal(countsAsTap({ pointerType: 'touch', button: -1 }), true);
  assert.equal(countsAsTap({ pointerType: 'pen', button: 0 }), true);
});
