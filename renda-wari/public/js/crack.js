// 瓦のひび。段階（1〜4）が進むほど、中心から端まで伸びて、枝分かれと欠けが増える。

// 再現できる乱数（同じ瓦は、段階が進んでも同じひびが伸びる）
function random(seed) {
  let s = (seed % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

const POINTS = 16;
const REACH = [0, 0.2, 0.45, 0.76, 1]; // 段階ごとに、端までの何割まで伸びるか
const GIRTH = [0, 0.012, 0.018, 0.027, 0.036]; // 中心の太さ（画像の幅に対する割合）
// [向き（度）, 現れる段階]。最初の2本（上と下）は、割れるときの境目になる
const MAINS = [[-86, 1], [94, 1], [-6, 1], [176, 1], [32, 2], [148, 2], [-38, 3], [-142, 3], [62, 4]];

function walk(rand, x, y, angle, length, sway) {
  const points = [[x, y]];
  const [nx, ny] = [-Math.sin(angle), Math.cos(angle)];
  let drift = 0;
  for (let i = 1; i <= POINTS; i++) {
    drift = drift * 0.45 + (rand() - 0.5) * sway;
    const d = (length * i) / POINTS;
    points.push([x + Math.cos(angle) * d + nx * drift, y + Math.sin(angle) * d + ny * drift]);
  }
  return points;
}

export function crackPaths(number, width, height) {
  const rand = random(number * 977 + 131);
  const cx = width * (0.48 + (rand() - 0.5) * 0.08);
  const cy = height * (0.44 + (rand() - 0.5) * 0.06);
  const mains = MAINS.map(([degrees, from]) => {
    const angle = ((degrees + (rand() - 0.5) * 16) * Math.PI) / 180;
    // 中心から画像の端までの距離（少し先まで伸ばして、手前の面も割る）
    const length = Math.min(
      (width * 0.52) / Math.abs(Math.cos(angle)),
      (height * 0.62) / Math.abs(Math.sin(angle)),
    );
    const points = walk(rand, cx, cy, angle, length, width * 0.075);
    const branches = [4, 7, 10].map((at, i) => {
      const side = (i + (rand() < 0.5 ? 1 : 0)) % 2 ? 1 : -1;
      const turn = angle + side * (0.55 + rand() * 0.6);
      return { at, points: walk(rand, ...points[at], turn, width * (0.09 + rand() * 0.12), width * 0.04) };
    });
    return { from, points, branches };
  });
  return { cx, cy, mains, rand };
}

// 根元が太く、先が細い線を、塗りつぶしの形で描く
function taper(c, points, girth, dx, dy, color) {
  if (points.length < 2) return;
  const left = [], right = [];
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)];
    const [bx, by] = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const half = (girth * (1 - i / (points.length - 1)) + 0.8) / 2;
    const nx = (-(by - ay) / len) * half, ny = ((bx - ax) / len) * half;
    left.push([x + nx + dx, y + ny + dy]);
    right.push([x - nx + dx, y - ny + dy]);
  });
  c.beginPath();
  [...left, ...right.reverse()].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

export function drawCracks(c, number, stage, width, height) {
  if (!stage) return;
  const { cx, cy, mains, rand } = crackPaths(number, width, height);
  const lines = [];
  for (const { from, points, branches } of mains) {
    if (stage < from) continue;
    const count = Math.max(2, Math.round(POINTS * REACH[stage]) + 1);
    lines.push([points.slice(0, count), GIRTH[stage] * width]);
    for (const branch of branches) {
      if (stage < 2 || branch.at >= count - 1) continue;
      const length = Math.min(branch.points.length, (count - branch.at) * 2);
      lines.push([branch.points.slice(0, length), GIRTH[stage] * width * 0.45]);
    }
  }

  c.save();
  c.globalCompositeOperation = 'source-atop'; // 瓦からはみ出さない
  // ひびの間の面がずれて沈んだように、陰をつける
  const open = mains.filter((m) => stage >= 3 && stage >= m.from).sort((a, b) =>
    Math.atan2(a.points[5][1] - cy, a.points[5][0] - cx) - Math.atan2(b.points[5][1] - cy, b.points[5][0] - cx));
  open.forEach((main, i) => {
    const next = open[(i + 1) % open.length];
    const reach = stage === 4 ? 9 : 6;
    c.beginPath();
    c.moveTo(cx, cy);
    for (const [x, y] of main.points.slice(1, reach)) c.lineTo(x, y);
    for (const [x, y] of next.points.slice(1, reach).reverse()) c.lineTo(x, y);
    c.closePath();
    const shade = rand();
    c.fillStyle = shade < 0.5 ? `rgb(0 0 0 / ${0.1 + shade * 0.4})` : `rgb(255 255 255 / ${(shade - 0.5) * 0.25})`;
    c.fill();
  });

  const edge = width * 0.006;
  for (const [points, girth] of lines) taper(c, points, girth * 1.5, edge, edge, 'rgb(230 238 246 / .7)'); // 欠けた縁の光
  for (const [points, girth] of lines) taper(c, points, girth * 1.5, -edge * 0.6, -edge * 0.6, 'rgb(0 0 0 / .45)');
  for (const [points, girth] of lines) taper(c, points, girth, 0, 0, '#07080a');

  // 叩いた場所の砕け
  const radius = width * (0.012 + stage * 0.012);
  c.beginPath();
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const r = radius * (0.4 + rand() * 0.9);
    c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7);
  }
  c.closePath();
  c.fillStyle = '#0b0d10';
  c.fill();
  c.strokeStyle = 'rgb(235 242 250 / .6)';
  c.lineWidth = width * 0.004;
  c.stroke();
  c.restore();
}

// 割れるときの境目（上から下へ）。side が -1 なら左側、1 なら右側の形
export function halfShape(number, side, width, height) {
  const { mains } = crackPaths(number, width, height);
  const seam = [...mains[0].points].reverse().concat(mains[1].points.slice(1));
  const [top] = seam, bottom = seam[seam.length - 1];
  const outer = side < 0 ? 0 : width;
  return [[outer, 0], [top[0], 0], ...seam, [bottom[0], height], [outer, height]];
}
