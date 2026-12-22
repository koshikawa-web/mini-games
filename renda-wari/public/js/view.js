// 積まれた瓦の描画。瓦は1枚の画像を並べ、ヒビと割れ方はコードで描く。
import { TILES, progress } from './logic.js';
import { drawCracks, halfShape } from './crack.js';

// 叩く瓦の高さ（画面の割合）と、次の瓦がせり上がる時間（秒）
const TOP = 0.4;
const LIFT = 0.16;

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  const tile = Object.assign(new Image(), { src: 'assets/tile.png' });
  let w = 0, h = 0, taps = 0, frame = 0, pieces = [], chips = [], marks = [], shake = 0;
  let cracked = null, crackedKey = '';
  let lifted = 1; // 次の瓦が持ち上がる進み具合（0〜1）

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function size() {
    const width = Math.min(w * 0.86, h * 0.6, 520);
    const ratio = tile.naturalWidth ? tile.naturalHeight / tile.naturalWidth : 0.7;
    return { width, height: width * ratio };
  }

  // ひびを描いた瓦。同じ段階の間は使い回す
  function crackedTile(number, stage) {
    const key = `${number}:${stage}`;
    if (key === crackedKey) return cracked;
    const image = document.createElement('canvas');
    image.width = tile.naturalWidth;
    image.height = tile.naturalHeight;
    const c = image.getContext('2d');
    c.drawImage(tile, 0, 0);
    drawCracks(c, number, stage, image.width, image.height);
    cracked = image;
    crackedKey = key;
    return image;
  }

  // 割れた瓦は、ひびに沿って左右に分かれて落ちていく。かけらも飛ばす
  function shatter(number, x, y) {
    const source = crackedTile(number, 4);
    for (const side of [-1, 1]) {
      const image = document.createElement('canvas');
      image.width = source.width;
      image.height = source.height;
      const c = image.getContext('2d');
      c.beginPath();
      halfShape(number, side, image.width, image.height)
        .forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
      c.clip();
      c.drawImage(source, 0, 0);
      pieces.push({ image, side, x, y, t: 0 });
    }
    const { width, height } = size();
    for (let i = 0; i < 14; i++) {
      chips.push({
        x: x + (Math.random() - 0.5) * width * 0.3, y: y + height * 0.45,
        vx: (Math.random() - 0.5) * w * 1.6, vy: -Math.random() * h * 0.6,
        r: 4 + Math.random() * 10, t: 0,
      });
    }
    if (chips.length > 80) chips.splice(0, chips.length - 80);
  }

  function draw(dt) {
    ctx.clearRect(0, 0, w, h);
    if (!tile.complete || !tile.naturalWidth) return;
    const { broken, stage } = progress(taps);
    const { width, height } = size();
    const step = height * 0.175; // 瓦の厚みの分だけずらして積む
    const left = TILES - broken;
    // 一番上の瓦は画面の同じ高さに置き、下に残りを積む（割るほど山が低くなる）
    const x = w / 2 + (shake > 0 ? (Math.random() - 0.5) * 10 : 0);
    const top = h * TOP;
    shake -= dt;
    const visible = Math.min(left - 1, Math.ceil((h - top) / step) + 1);
    // 割れた直後は山全体が1段低い位置から、せり上がってくる
    lifted = Math.min(1, lifted + dt / LIFT);
    // 少し行き過ぎてから収まる
    const t = lifted - 1;
    const offset = -t * t * (2.7 * t + 1.7) * step;
    for (let i = visible; i >= 1; i--) {
      ctx.drawImage(tile, x - width / 2, top + i * step + offset, width, height);
    }
    if (left > 0) {
      const image = stage ? crackedTile(broken, stage) : tile;
      ctx.drawImage(image, x - width / 2, top + offset, width, height);
    }
    pieces = pieces.filter((p) => (p.t += dt) < 0.4);
    for (const p of pieces) {
      ctx.save();
      ctx.globalAlpha = 1 - p.t / 0.4;
      ctx.translate(p.x + p.side * p.t * width * 0.9, p.y + height / 2 + p.t * p.t * h);
      ctx.rotate(p.side * p.t * 1.8);
      ctx.drawImage(p.image, -width / 2, -height / 2, width, height);
      ctx.restore();
    }
    chips = chips.filter((c) => (c.t += dt) < 0.6);
    ctx.fillStyle = '#4a525d';
    for (const c of chips) {
      c.vy += h * 2.2 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      ctx.beginPath();
      ctx.moveTo(c.x - c.r, c.y);
      ctx.lineTo(c.x + c.r * 0.4, c.y - c.r * 0.8);
      ctx.lineTo(c.x + c.r * 0.7, c.y + c.r * 0.6);
      ctx.fill();
    }
    // タップした場所の波紋
    marks = marks.filter((m) => (m.t += dt) < 0.25);
    for (const m of marks) {
      ctx.strokeStyle = `rgb(255 216 74 / ${1 - m.t / 0.25})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 14 + m.t * 180, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  let last = 0;
  function loop(now) {
    draw(Math.min((now - last) / 1000, 0.05));
    last = now;
    frame = requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);

  return {
    start() {
      cancelAnimationFrame(frame);
      resize();
      taps = 0;
      pieces = [];
      chips = [];
      marks = [];
      crackedKey = '';
      lifted = 1;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    },
    tap(total, x, y) {
      const before = progress(taps).broken;
      taps = total;
      marks.push({ x, y, t: 0 });
      shake = 0.06;
      if (progress(taps).broken > before && tile.naturalWidth) {
        shatter(before, w / 2, h * TOP);
        lifted = 0; // 連打の邪魔をしないよう、持ち上がり中のタップも数える
        if (pieces.length > 12) pieces.splice(0, pieces.length - 12);
      }
    },
    stop() { cancelAnimationFrame(frame); },
  };
}
