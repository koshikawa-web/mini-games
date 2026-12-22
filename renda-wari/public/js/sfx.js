// 効果音。assets/ の音源を読み込んでおき、連打でも重ねて鳴らせるようにする。
let ctx;
let muted = false;

// 同じ場面の音は、この中からランダムに1つ鳴らす（assets/<名前>.mp3）
const VARIANTS = {
  hit: ['hit1', 'hit2', 'hit3', 'hit4'],
  break: ['break'],
  countdown: ['countdown'],
  finish: ['finish'],
};
// 音源の大きさに掛ける倍率。割れた音が引き立つように、ヒビの音は控えめにする
const VOLUME = { hit: 0.4, break: 1.7, countdown: 1, finish: 1 };

// 開始ボタンの直後から鳴らせるように、ファイルはページを開いた時点で取りに行く
const files = Object.fromEntries(Object.values(VARIANTS).flat().map((name) => [name,
  fetch(`assets/${name}.mp3`)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null)]));
const buffers = {};
const decoding = {};

export const setMuted = (value) => { muted = value; };

export function context() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) return null;
  if (!ctx) {
    ctx = new AudioContext();
    for (const [name, file] of Object.entries(files)) {
      decoding[name] = file
        .then((data) => data && ctx.decodeAudioData(data))
        .then((buffer) => { buffers[name] = buffer; })
        .catch(() => { /* 音源がないときは無音 */ });
    }
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

function start(name, file) {
  const source = ctx.createBufferSource();
  source.buffer = buffers[file];
  const gain = ctx.createGain();
  gain.gain.value = VOLUME[name];
  source.connect(gain).connect(ctx.destination);
  source.start();
}

export function play(name) {
  if (muted || !context()) return;
  const ready = VARIANTS[name].filter((file) => buffers[file]);
  if (ready.length) return start(name, ready[Math.floor(Math.random() * ready.length)]);
  // 読み込みの途中なら、すぐ終わる場合に限って鳴らす（遅れて鳴ると邪魔になる）
  const asked = performance.now();
  const file = VARIANTS[name][0];
  decoding[file]?.then(() => {
    if (buffers[file] && !muted && performance.now() - asked < 300) start(name, file);
  });
}
