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
