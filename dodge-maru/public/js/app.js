import { createGame } from './game.js';
import * as sfx from './sfx.js';
import { setMusic, pauseMusic, setMusicMuted } from './music.js';

import { detectPlatform, LABELS } from './platform.js';

const $ = (id) => document.getElementById(id);

// 版（PC版・スマホ版）。開始の合図、名前の確認、ランキングの取得に付けて、版ごとに分ける
const platform = detectPlatform();
document.body.dataset.platform = platform;
$('ranking-title').textContent = `ランキング（${LABELS[platform]}）`;
$('hint').textContent = platform === 'pc'
  ? 'マウスを動かすか、矢印キー・WASDで動かして、球をかわそう\nギリギリでかわすと追加で1点！'
  : '指を動かして、球をかわそう\nギリギリでかわすと追加で1点！';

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

// crypto.randomUUID は http のLAN内確認で使えないため、getRandomValues を使う
const playerId = remembered('dodge.id', () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
const fallbackName = remembered('dodge.fallback', () => `ユーザー#${Math.floor(10000 + Math.random() * 90000)}`);
const playerName = () => $('name').value.trim() || fallbackName;

const show = (screen) => { document.body.dataset.screen = screen; };

// 音。プレイ中の曲と、それ以外の画面の曲を切り替える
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
// ブラウザは操作前の自動再生を止めるので、最初のタップで鳴らし始める
document.addEventListener('click', playBgm);
renderSound();

// 開始ボタンは笛が鳴るので、ほかのボタンだけ
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button && button.id !== 'play' && button.id !== 'retry') sfx.play('button');
});

// 開始の合図。点数を登録するときに、いつ始めたかをサーバーが確かめる
let ticket = Promise.resolve(null);
function requestTicket() {
  ticket = fetch('/api/dodge-maru/scores', {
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
  sending = started.then((token) => fetch('/api/dodge-maru/scores', {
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

// ゲーム
let overAt = 0;
const game = createGame($('game'), {
  onScore: (score) => {
    $('score').textContent = score;
    if (score && score % 10 === 0) sfx.play('point');
  },
  onNear: () => sfx.play('near'),
  onStep: () => sfx.play('step'),
  platform,
  onOver: (score) => {
    overAt = performance.now();
    sfx.play('hit');
    const newBest = score > Number(storage.get('dodge.best3') ?? 0);
    $('new-best').hidden = !newBest;
    if (newBest) {
      storage.set('dodge.best3', String(score));
      sfx.play('best');
    }
    $('result').textContent = score;
    show('gameover');
    // 当たった音（と自己ベストの音）が聞こえてから、次の曲を入れる
    setMusic('menu', { delay: newBest ? 2.0 : 0.9, fade: 1.2 });
    if (score > 0) {
      submit({ playerId, name: playerName(), score, ticket });
    } else {
      // 0点は登録しない。前の回の結果表示も消しておく
      pending = null;
      $('resend').hidden = true;
      $('status').textContent = '0点はランキングに載りません';
    }
  },
});

function start() {
  $('name').blur();
  show('play');
  // 笛が鳴り終わるころに、プレイ中の曲を入れる
  setMusic('play', { delay: 0.45, fade: 0.8, restart: true });
  sfx.play('whistle');
  requestTicket();
  game.start();
}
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
    const res = await fetch('/api/dodge-maru/scores', {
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
// 操作中の指がそのまま「もう一度遊ぶ」に当たらないように、少し待つ
$('retry').addEventListener('click', () => { if (performance.now() - overAt > 500) tryStart(); });

$('name').value = storage.get('dodge.name') ?? '';
$('name').addEventListener('input', () => storage.set('dodge.name', $('name').value.trim()));
$('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

// URLの共有。共有メニューがない環境では、クリップボードにコピーする
let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 2500);
}
for (const button of document.querySelectorAll('.share')) {
  button.addEventListener('click', async () => {
    const url = new URL('./', document.baseURI).href;
    const text = button.closest('#gameover')
      ? `ドッジ丸で${$('result').textContent}点！勝てる？`
      : 'ドッジ丸で勝負しよう';
    try {
      if (navigator.share) return await navigator.share({ title: 'ドッジ丸', text, url });
      await navigator.clipboard.writeText(url);
      toast('URLをコピーしました');
    } catch (e) {
      if (e.name === 'AbortError') return; // 共有メニューを閉じただけ
      toast(url);
    }
  });
}

// ランキング
let data = null;
let tab = 'best';
function renderList() {
  $('tab-best').setAttribute('aria-pressed', tab === 'best');
  $('tab-all').setAttribute('aria-pressed', tab === 'all');
  if (!data) return $('list').replaceChildren();
  $('ranking-status').textContent = data[tab].length ? '' : 'まだ記録がありません';
  $('list').replaceChildren(...data[tab].map(({ name, score }) => {
    const li = document.createElement('li');
    for (const text of [name, score]) {
      const span = document.createElement('span');
      span.textContent = text;
      li.append(span);
    }
    return li;
  }));
}
// 開いている間は5秒ごとに取り直す。画面を閉じたり、別のアプリに切り替えたりした間は止める
let loading = false;
let refreshTimer;
async function refreshRanking() {
  clearTimeout(refreshTimer);
  if (loading || document.body.dataset.screen !== 'ranking' || document.hidden) return;
  loading = true;
  try {
    await sending; // 直前のスコアが載ってから取得する
    const res = await fetch(`/api/dodge-maru/scores?platform=${platform}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
    renderList();
  } catch {
    // 一度表示できていれば、そのまま残して次の回を待つ
    if (!data) $('ranking-status').textContent = '読み込めませんでした';
  }
  loading = false;
  refreshTimer = setTimeout(refreshRanking, 5000);
}
function openRanking() {
  show('ranking');
  data = null;
  renderList();
  $('ranking-status').textContent = '読み込み中…';
  refreshRanking();
}
document.addEventListener('visibilitychange', refreshRanking);
for (const b of document.querySelectorAll('.to-ranking')) b.addEventListener('click', openRanking);
for (const b of document.querySelectorAll('.to-start')) b.addEventListener('click', () => show('start'));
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
