// 瓦の画像（public/assets/tile.png）を描く。波打った焼き物の板を、斜め上から見た形。
// 使い方: node tile.cjs <sharpの場所>
const sharp = require(process.argv[2]);
const path = require('path');

const W = 800, H = 560;
const DEPTH = 300;   // 上の面の奥行き
const THICK = 92;    // 手前の厚み
const N = 160;       // 縦の帯の数
// 手前の辺の高さ。左に深い谷、右に丸い山（桟瓦の形）
const wave = (u) => 46 * Math.sin(u * Math.PI * 2 - 0.35) + (u > 0.76 ? -34 * Math.sin((u - 0.76) / 0.24 * Math.PI) : 0);
const front = (u) => [30 + u * 740, 410 + wave(u)];
const back = (u) => [66 + u * 668, 410 + wave(u) - DEPTH];
const p = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))));
const rgb = (c) => `rgb(${c.join(',')})`;
const line = (edge, dy = 0) => Array.from({ length: N + 1 }, (_, i) => { const [x, y] = edge(i / N); return p([x, y + dy]); }).join(' ');

let top = '', face = '';
for (let i = 0; i < N; i++) {
  const a = i / N, b = (i + 1.6) / N > 1 ? 1 : (i + 1.6) / N;
  const slope = (wave(b) - wave(a)) / ((b - a) * 740);
  // 左上から光が当たる。斜面の向きで明るさを変える
  const light = 0.5 - slope * 1.25;
  const tone = light < 0.5 ? mix([38, 44, 52], [92, 101, 112], light * 2) : mix([92, 101, 112], [184, 194, 204], (light - 0.5) * 2);
  top += `<polygon points="${p(back(a))} ${p(back(b))} ${p(front(b))} ${p(front(a))}" fill="${rgb(tone)}"/>`;
  const [ax, ay] = front(a), [bx, by] = front(b);
  face += `<polygon points="${p([ax, ay])} ${p([bx, by])} ${p([bx, by + THICK])} ${p([ax, ay + THICK])}" fill="${rgb(mix([30, 33, 40], [74, 80, 90], light))}"/>`;
}
const topShape = `${line(back)} ${line(front).split(' ').reverse().join(' ')}`;
const faceShape = `${line(front)} ${line(front, THICK).split(' ').reverse().join(' ')}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
  <filter id="grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="3" seed="7"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.5 0 0 0 -0.55"/>
  </filter>
  <filter id="mottle" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="3" seed="3"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0.85  0 0 0 0 0.9  0 0 0 0 1  1.1 0 0 0 -0.45"/>
  </filter>
  <linearGradient id="sheen" x1="0" y1="0" x2="0.35" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity="0.28"/>
  </linearGradient>
  <clipPath id="all"><polygon points="${topShape}"/><polygon points="${faceShape}"/></clipPath>
</defs>
${face}${top}
<polygon points="${topShape}" fill="url(#sheen)"/>
<g clip-path="url(#all)">
  <rect width="${W}" height="${H}" filter="url(#mottle)" opacity="0.35"/>
  <rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.5"/>
</g>
<polyline points="${line(back, 16)}" fill="none" stroke="#1d222a" stroke-width="5" opacity="0.55"/>
<polyline points="${line(back, 21)}" fill="none" stroke="#dfe7ee" stroke-width="2" opacity="0.35"/>
<polyline points="${line(front, -3)}" fill="none" stroke="#e8f0f6" stroke-width="5" opacity="0.75"/>
<polyline points="${line(front, THICK - 8)}" fill="none" stroke="#aab4c0" stroke-width="3" opacity="0.25"/>
<polygon points="${topShape}" fill="none" stroke="#14171c" stroke-width="5" stroke-linejoin="round"/>
<polygon points="${faceShape}" fill="none" stroke="#14171c" stroke-width="5" stroke-linejoin="round"/>
</svg>`;

sharp(Buffer.from(svg)).trim({ threshold: 1 }).png().toFile(path.join(__dirname, '../public/assets/tile.png'))
  .then((r) => console.log(r.width, r.height));
