import { TILES, LIMIT, progress, tapSound, cleared, isNewTap, countsAsTap } from './logic.js';
import { createView } from './view.js';
import * as sfx from './sfx.js';
import { setMusic, pauseMusic, setMusicMuted } from './music.js';

import { detectPlatform, LABELS } from './platform.js';

const $ = (id) => document.getElementById(id);

// 版（PC版・スマホ版）。開始の合図、名前の確認、ランキングの取得に付けて、版ごとに分ける
const platform = detectPlatform();
document.body.dataset.platform = platform;
$('ranking-title').textContent = `ランキング（${LABELS[platform]}）`;
$('hint').textContent = platform === 'pc'
  ? '30秒間クリックして、瓦を割ろう\n50枚すべて割ると殿堂入り！'
  : '30秒間タップして、瓦を割ろう\n50枚すべて割ると殿堂入り！';

// プライベートモードなどで保存できなくても遊べるようにする
const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* 保存しない */ } },
};
function remembered(key, create) {
  let value = storage.get(key);
  if (!value) storage.set(key, (value = create()));
  return value;
}

// 名前と識別用の値は、同じサイトのドッジ丸と共通にする（キー名はドッジ丸のもの）
const playerId = remembered('dodge.id', () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
const fallbackName = remembered('dodge.fallback', () => `ユーザー#${Math.floor(10000 + Math.random() * 90000)}`);
const playerName = () => $('name').value.trim() || fallbackName;

const show = (screen) => { document.body.dataset.screen = screen; };

// 音
let muted = storage.get('dodge.muted') === '1';
function renderSound() {
  $('sound').classList.toggle('muted', muted);
  $('sound').setAttribute('aria-pressed', muted);
  setMusicMuted(muted);
  sfx.setMuted(muted);
}
const playBgm = () => setMusic(document.body.dataset.screen === 'play' ? 'play' : 'menu');
$('sound').addEventListener('click', () => {
  muted = !muted;
  storage.set('dodge.muted', muted ? '1' : '0');
  renderSound();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseMusic();
  else playBgm();
});
document.addEventListener('click', playBgm);
renderSound();

// 開始の合図。点数を登録するときに、いつ始めたかをサーバーが確かめる
let ticket = Promise.resolve(null);
function requestTicket() {
  ticket = fetch('/api/renda-wari/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start: true, playerId, platform }),
    signal: AbortSignal.timeout(8000),
  }).then((res) => res.json()).then((json) => json.token ?? null).catch(() => null);
}

// スコア登録。失敗したら同じ内容を送り直せるようにしておく
let pending = null;
let sending = Promise.resolve();
function submit(entry) {
  pending = entry;
  $('resend').hidden = true;
  $('status').textContent = '登録中…';
  const { ticket: started, ...score } = entry;
  sending = started.then((token) => fetch('/api/renda-wari/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...score, token }),
    signal: AbortSignal.timeout(8000),
  })).then((res) => {
    if (!res.ok) throw new Error(res.status);
    if (pending === entry) $('status').textContent = 'ランキングに登録しました';
  }).catch(() => {
    if (pending !== entry) return;
    $('status').textContent = '登録できませんでした';
    $('resend').hidden = false;
  });
}
$('resend').addEventListener('click', () => submit(pending));

// ゲーム: idle → countdown → playing → idle
const COUNT = 3;
const STEP_MS = 1000;
const view = createView($('game'));
let state = 'idle';
let lastTapAt = -Infinity;
let taps = 0, startedAt = 0, endedAt = 0, frame = 0, timer = 0;

function renderHud(seconds) {
  $('time').textContent = Math.max(0, seconds).toFixed(1);
  $('count').textContent = taps;
  $('left').textContent = `残り ${TILES - progress(taps).broken} 枚`;
}

function countdown(n) {
  if (n === 0) {
    $('countdown').textContent = '';
    state = 'playing';
    startedAt = performance.now();
    // 曲は30秒ちょうどなので、スタートの瞬間に頭から聞かせる
    $('bgm-play').currentTime = 0;
    tick();
    return;
  }
  $('countdown').textContent = n;
  sfx.play('countdown');
  timer = setTimeout(countdown, STEP_MS, n - 1);
}

function start() {
  $('name').blur();
  show('play');
  setMusic('play', { delay: COUNT * STEP_MS / 1000, fade: 0.05, restart: true }); // カウント中は無音
  sfx.context();
  requestTicket();
  state = 'countdown';
  taps = 0;
  lastTapAt = -Infinity;
  renderHud(LIMIT);
  view.start();
  countdown(COUNT);
}

function tick() {
  if (state !== 'playing') return;
  const rest = LIMIT - (performance.now() - startedAt) / 1000;
  if (rest <= 0) return finish(null);
  renderHud(rest);
  frame = requestAnimationFrame(tick);
}

function finish(seconds) {
  state = 'idle';
  cancelAnimationFrame(frame);
  endedAt = performance.now();
  sfx.play('finish');
  renderHud(seconds === null ? 0 : LIMIT - seconds);
  $('score').textContent = taps;
  $('result-title').textContent = seconds === null ? '終了！' : '殿堂入り！';
  $('detail').textContent = seconds === null
    ? `瓦を ${progress(taps).broken} 枚割った`
    : `${TILES}枚すべてを ${seconds.toFixed(2)} 秒で割り切った`;
  // 最後の1枚が割れるのを少し見せてから、結果画面へ
  timer = setTimeout(() => {
    view.stop();
    show('result');
    setMusic('menu', { fade: 3 }); // 終了と同時に、ゆっくり大きくする
  }, 500);
  if (taps > 0) {
    submit({ playerId, name: playerName(), score: taps, seconds, ticket });
  } else {
    pending = null;
    $('resend').hidden = true;
    $('status').textContent = '0回はランキングに載りません';
  }
}

// 画面のどこを叩いても数える。同時押しは1回
$('game').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!countsAsTap(e)) return; // マウスの右・中クリックは数えない（キーボードも数えない）
  if (state !== 'playing') return;
  const elapsed = (performance.now() - startedAt) / 1000;
  if (elapsed >= LIMIT) return finish(null);
  if (!isNewTap(e.timeStamp, lastTapAt)) return;
  lastTapAt = e.timeStamp;
  taps += 1;
  view.tap(taps, e.clientX, e.clientY);
  const sound = tapSound(taps);
  if (sound) sfx.play(sound);
  renderHud(LIMIT - elapsed);
  if (cleared(taps)) finish(Math.round(elapsed * 100) / 100);
});
for (const type of ['contextmenu', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault());

// 別の人が使っている名前なら、始める前に知らせる。確認できないときはそのまま始める
let accepted = null; // 「このまま遊ぶ」を選んだ名前は、何度も聞かない
let checking = false;
async function tryStart() {
  if (checking) return;
  const name = $('name').value.trim();
  if (!name || name === accepted) return start();
  checking = true;
  let taken = false;
  try {
    const res = await fetch('/api/renda-wari/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ check: true, playerId, name, platform }),
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) ({ taken } = await res.json());
  } catch { /* 確認できなければ、警告なしで始める */ }
  checking = false;
  if (!taken) return start();
  $('taken').showModal();
}
$('taken-play').addEventListener('click', () => {
  accepted = $('name').value.trim();
  $('taken').close();
  start();
});
$('taken-rename').addEventListener('click', () => {
  $('taken').close();
  show('start');
  $('name').select();
});
$('play').addEventListener('click', tryStart);
// 連打の指がそのまま結果画面のボタンに当たらないように、少し待つ
const settled = () => performance.now() - endedAt > 1500;
$('retry').addEventListener('click', () => { if (settled()) tryStart(); });

$('name').value = storage.get('dodge.name') ?? '';
$('name').addEventListener('input', () => storage.set('dodge.name', $('name').value.trim()));
$('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 2500);
}
for (const button of document.querySelectorAll('.share')) {
  button.addEventListener('click', async () => {
    const fromResult = button.closest('#result');
    if (fromResult && !settled()) return;
    const url = new URL('./', document.baseURI).href;
    const text = fromResult ? `連打割りで${taps}回！勝てる？` : '連打割りで勝負しよう';
    try {
      if (navigator.share) return await navigator.share({ title: '連打割り', text, url });
      await navigator.clipboard.writeText(url);
      toast('URLをコピーしました');
    } catch (e) {
      if (e.name !== 'AbortError') toast(url);
    }
  });
}

// ランキング。開いている間は5秒ごとに取り直す
let data = null;
let tab = 'best';
let loading = false;
let refreshTimer;
function renderList() {
  $('tab-best').setAttribute('aria-pressed', tab === 'best');
  $('tab-all').setAttribute('aria-pressed', tab === 'all');
  if (!data) return $('list').replaceChildren();
  $('ranking-status').textContent = data[tab].length ? '' : 'まだ記録がありません';
  $('list').replaceChildren(...data[tab].map(({ name, score, seconds }) => {
    const li = document.createElement('li');
    for (const text of [name, seconds === null ? score : `${seconds.toFixed(2)}秒`]) {
      const span = document.createElement('span');
      span.textContent = text;
      li.append(span);
    }
    if (seconds !== null) {
      const mark = document.createElement('small');
      mark.textContent = '皆伝';
      li.firstChild.after(mark);
    }
    return li;
  }));
}
async function refreshRanking() {
  clearTimeout(refreshTimer);
  if (loading || document.body.dataset.screen !== 'ranking' || document.hidden) return;
  loading = true;
  try {
    await sending;
    const res = await fetch(`/api/renda-wari/scores?platform=${platform}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
    renderList();
  } catch {
    if (!data) $('ranking-status').textContent = '読み込めませんでした';
  }
  loading = false;
  refreshTimer = setTimeout(refreshRanking, 5000);
}
for (const b of document.querySelectorAll('.to-ranking')) {
  b.addEventListener('click', () => {
    if (b.closest('#result') && !settled()) return;
    show('ranking');
    data = null;
    renderList();
    $('ranking-status').textContent = '読み込み中…';
    refreshRanking();
  });
}
for (const b of document.querySelectorAll('.to-start')) {
  b.addEventListener('click', () => { if (!b.closest('#result') || settled()) show('start'); });
}
document.addEventListener('visibilitychange', refreshRanking);
$('tab-best').addEventListener('click', () => { tab = 'best'; renderList(); });
$('tab-all').addEventListener('click', () => { tab = 'all'; renderList(); });

// 左右のスワイプでもタブを切り替える（左へ払うと全スコア、右へ払うと自己ベスト）
let swipe = null;
$('ranking').addEventListener('pointerdown', (e) => { swipe = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
$('ranking').addEventListener('pointercancel', () => { swipe = null; });
$('ranking').addEventListener('pointerup', (e) => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  swipe = null;
  const next = dx < 0 ? 'all' : 'best';
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || next === tab) return;
  tab = next;
  renderList();
  // 払った向きから一覧が入ってくる
  $('list').animate(
    [{ transform: `translateX(${dx < 0 ? 40 : -40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 180, easing: 'ease-out' },
  );
});

// あそび方。外側の暗い部分を押しても閉じる
$('help-open').addEventListener('click', () => {
  $('help').showModal();
  $('help').scrollTop = 0;
});
$('help-close').addEventListener('click', () => $('help').close());
$('help').addEventListener('click', (e) => { if (e.target === $('help')) $('help').close(); });
