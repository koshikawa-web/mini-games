// 画面に依存しない計算。
// 経過秒数に応じた球の出る間隔（秒）と速さ（画面の短辺/秒）。
export function difficulty(t) {
  return {
    interval: Math.max(0.16, 1.0 / (1 + t / 20)),
    speed: Math.min(1.1, 0.45 + t * 0.008),
  };
}

// 人の形。画像（256×256）と同じ座標で、頭の円と、胴・腕・脚の太い折れ線で表す。
// limbs の各要素は [太さ, x1, y1, x2, y2, ...]。画像を差し替えるときは、ここも合わせる。
export const FIGURES = {
  stand: {
    head: [128, 44, 28],
    limbs: [[44, 128, 100, 128, 152], [24, 122, 98, 74, 96, 48, 62], [24, 134, 98, 182, 96, 208, 62],
      [28, 122, 156, 88, 192, 84, 236], [28, 134, 156, 168, 192, 172, 236]],
  },
  run1: {
    head: [128, 46, 28],
    limbs: [[40, 118, 100, 100, 158], [24, 116, 100, 160, 92, 196, 62], [24, 112, 104, 72, 100, 48, 132],
      [28, 100, 158, 140, 188, 138, 236], [28, 100, 158, 72, 196, 36, 226]],
  },
  run2: {
    head: [150, 44, 28],
    limbs: [[40, 134, 94, 108, 150], [24, 132, 96, 168, 118, 200, 96], [24, 128, 96, 90, 90, 68, 122],
      [28, 108, 150, 152, 176, 140, 230], [28, 108, 150, 84, 196, 40, 196]],
  },
};

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

// 球の中心(x, y)から人の表面までの距離。size は画面上の画像の一辺、facing が -1 なら左右反転。
export function figureDistance(figure, center, facing, size, x, y) {
  const scale = size / 256;
  const px = ((x - center.x) / scale) * facing + 128;
  const py = (y - center.y) / scale + 128;
  const [hx, hy, hr] = figure.head;
  let best = Math.hypot(px - hx, py - hy) - hr;
  for (const [width, ...points] of figure.limbs) {
    for (let i = 0; i + 3 < points.length; i += 2) {
      best = Math.min(best, segmentDistance(px, py, ...points.slice(i, i + 4)) - width / 2);
    }
  }
  return best * scale;
}

// 1フレームの移動を細かく区切って調べ、細い手足でもすり抜けないようにする。
export function sweptFigure(figure, facing, size, p0, p1, b0, b1, radius) {
  const travel = Math.hypot(p1.x - p0.x - (b1.x - b0.x), p1.y - p0.y - (b1.y - b0.y));
  const steps = Math.max(1, Math.ceil(travel / (size * 0.03)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const center = { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t };
    const x = b0.x + (b1.x - b0.x) * t, y = b0.y + (b1.y - b0.y) * t;
    if (figureDistance(figure, center, facing, size, x, y) < radius) return true;
  }
  return false;
}

// ---- PC版の操作（マウス・キーボード）----

// マウスで動くときの最高速度（画面の短辺/秒）。素早く振っても、瞬間移動はできない
export const PC_MAX_SPEED = 1.8;
// キーボードで動くときの速さ。押すか離すかだけで加減できないので、マウスより遅くする
export const PC_KEY_SPEED = 0.8;
// PC版の人と球の大きさ（スマホ版を1とした割合）。大きい画面では、同じ割合だと大きすぎる
export const PC_SPRITE_SCALE = 0.65;

// PC版の遊ぶ範囲。16:9で固定して、ウィンドウに収まる最大の大きさにする（ウィンドウの形で難易度が変わらない）
export function fieldSize(winW, winH, margin = 16) {
  const w = Math.max(1, Math.min(winW - margin * 2, ((winH - margin * 2) * 16) / 9));
  return { w, h: (w * 9) / 16 };
}

// from から target へ、1回に maxStep まで近づく移動量（届くときは、ちょうどそこまで）
export function chase(from, target, maxStep) {
  const dx = target.x - from.x, dy = target.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxStep || dist === 0) return { x: dx, y: dy };
  return { x: (dx / dist) * maxStep, y: (dy / dist) * maxStep };
}

// 押されているキー（KeyboardEvent.code）の向き。斜めでも速さは同じ（長さ1）
const KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
};
export const MOVE_KEYS = new Set(Object.values(KEYS).flat());

export function keyVector(pressed) {
  const on = (names) => names.some((n) => pressed.has(n));
  const x = (on(KEYS.right) ? 1 : 0) - (on(KEYS.left) ? 1 : 0);
  const y = (on(KEYS.down) ? 1 : 0) - (on(KEYS.up) ? 1 : 0);
  const len = Math.hypot(x, y);
  return len ? { x: x / len, y: y / len } : { x: 0, y: 0 };
}
