// 効果音。音源ファイルを使わず、WebAudioでその場で作る。
let ctx, noiseBuffer;
let muted = false;

export const setMuted = (value) => { muted = value; };

export function context() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) return null;
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// 音量が立ち上がって消える包絡線
function envelope(at, length, volume) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(ctx.destination);
  return gain;
}

function tone({ type = 'sine', from, to = from, length, volume, delay = 0 }) {
  const at = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(envelope(at, length, volume));
  osc.start(at);
  osc.stop(at + length);
}

function noise({ filter = 'lowpass', from, to = from, length, volume, delay = 0 }) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const at = ctx.currentTime + delay;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const biquad = ctx.createBiquadFilter();
  biquad.type = filter;
  biquad.frequency.setValueAtTime(from, at);
  biquad.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(biquad).connect(envelope(at, length, volume));
  source.start(at);
  source.stop(at + length);
}

const sounds = {
  button: () => tone({ type: 'triangle', from: 880, to: 440, length: 0.07, volume: 0.25 }),
  whistle: () => {
    for (const from of [2300, 2380]) tone({ type: 'square', from, length: 0.35, volume: 0.06 });
  },
  hit: () => {
    noise({ from: 2500, to: 200, length: 0.25, volume: 0.8 });
    tone({ from: 180, to: 50, length: 0.3, volume: 0.7 });
  },
  near: () => noise({ filter: 'bandpass', from: 700, to: 3000, length: 0.22, volume: 1 }),
  point: () => {
    tone({ type: 'triangle', from: 988, length: 0.09, volume: 0.2 });
    tone({ type: 'triangle', from: 1319, length: 0.18, volume: 0.2, delay: 0.08 });
  },
  step: () => noise({ from: 600, to: 200, length: 0.05, volume: 0.18 }),
  // 「タタタ ターン」のあと、和音を伸ばす
  best: () => {
    [523, 659, 784].forEach((from, i) =>
      tone({ type: 'square', from, length: 0.13, volume: 0.22, delay: 0.5 + i * 0.13 }));
    for (const from of [1047, 1319, 1568]) {
      tone({ type: 'square', from, length: 0.9, volume: 0.13, delay: 0.91 });
    }
  },
};

export function play(name) {
  if (muted || !context()) return;
  sounds[name]();
}
