// BGMの切り替え。iPhoneは audio.volume を変えられないので、WebAudioの音量でフェードする。
import { context } from './sfx.js';

const FADE_OUT = 0.25;
let nodes, current = null, muted = false;

const elements = () => ({
  play: document.getElementById('bgm-play'),
  menu: document.getElementById('bgm-menu'),
});

function graph() {
  if (nodes) return nodes;
  const ctx = context();
  if (!ctx) return null;
  nodes = Object.fromEntries(Object.entries(elements()).map(([name, el]) => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(ctx.destination);
    el.muted = muted;
    // 最初の操作のうちに両方を再生しておく（あとから自動で切り替えられるように）
    el.play().catch(() => {});
    return [name, { el, gain: gain.gain, timer: 0 }];
  }));
  return nodes;
}

function ramp(gain, to, delay, length) {
  const now = context().currentTime;
  const from = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(from, now);
  gain.setValueAtTime(to ? 0 : from, now + delay);
  gain.linearRampToValueAtTime(to, now + delay + length);
}

// name の曲へ切り替える。delay 秒おいてから、fade 秒かけて大きくする。
export function setMusic(name, { delay = 0, fade = 0.6, restart = false } = {}) {
  if (!graph()) return;
  context(); // 止まっていたら再開する
  const next = nodes[name];
  if (current === name && !next.el.paused && !restart) return;
  current = name;
  for (const [key, track] of Object.entries(nodes)) {
    if (key === name) continue;
    clearTimeout(track.timer);
    ramp(track.gain, 0, 0, FADE_OUT);
    track.timer = setTimeout(() => track.el.pause(), FADE_OUT * 1000 + 50);
  }
  clearTimeout(next.timer);
  if (restart) {
    next.el.currentTime = 0;
    next.gain.cancelScheduledValues(0);
    next.gain.value = 0;
  }
  next.el.play().catch(() => { /* 音源がないときは無音 */ });
  ramp(next.gain, 1, delay, fade);
}

export function pauseMusic() {
  for (const track of Object.values(nodes ?? {})) track.el.pause();
  current = null;
}

export function setMusicMuted(value) {
  muted = value;
  for (const el of Object.values(elements())) el.muted = value;
}
