// 紹介用の画像（public/thumbnail.jpg）を作る。ひびはゲームと同じ public/js/crack.js で描く。
// 使い方: node thumbnail.cjs <sharpの場所>
const sharp = require(process.argv[2]);
const path = require('path');
const { pathToFileURL } = require('url');
const pub = path.join(__dirname, '../public');

// crack.js が使う描画命令だけを、SVGに置き換える
function svgContext() {
  const shapes = [];
  let d = '';
  const at = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const c = {
    shapes,
    save() {}, restore() {},
    beginPath() { d = ''; },
    moveTo(x, y) { d += `M${at(x, y)}`; },
    lineTo(x, y) { d += `${d ? 'L' : 'M'}${at(x, y)}`; },
    closePath() { d += 'Z'; },
    // 'rgb(r g b / a)' の書き方は librsvg が読めないので、色と透明度に分ける
    paint(color) {
      const m = color.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/);
      return m ? [`rgb(${m[1]},${m[2]},${m[3]})`, m[4]] : [color, 1];
    },
    fill() { const [col, a] = this.paint(this.fillStyle); shapes.push(`<path d="${d}" fill="${col}" fill-opacity="${a}"/>`); },
    stroke() { const [col, a] = this.paint(this.strokeStyle); shapes.push(`<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="${this.lineWidth}"/>`); },
  };
  return c;
}

(async () => {
  const { drawCracks } = await import(pathToFileURL(path.join(pub, 'js/crack.js')));
  const tile = path.join(pub, 'assets/tile.png');
  const { width, height } = await sharp(tile).metadata();
  const c = svgContext();
  drawCracks(c, 0, 4, width, height);
  const cracks = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${c.shapes.join('')}</svg>`;
  const cracked = await sharp(tile).composite([{ input: Buffer.from(cracks), blend: 'atop' }]).png().toBuffer();

  const small = (input) => sharp(input).resize({ width: 440 }).png().toBuffer();
  const [plain, top] = await Promise.all([small(tile), small(cracked)]);
  const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">${body}</svg>`);
  const text = (y, size, fill, body, stroke) =>
    `<text x="600" y="${y}" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="${size}" fill="${fill}" stroke="#1b1b1f" stroke-width="${stroke}" stroke-linejoin="round" paint-order="stroke">${body}</text>`;
  await sharp(path.join(pub, 'assets/bg.jpg')).resize(1200, 630, { position: 'bottom' }).composite([
    { input: svg('<rect width="1200" height="630" fill="#000" opacity="0.25"/>') },
    { input: plain, left: 380, top: 300 },
    { input: plain, left: 380, top: 250 },
    { input: top, left: 380, top: 200 },
    { input: svg(text(175, 150, '#fff', '連打割り', 24) + text(600, 46, '#ffd84a', '30秒で何回叩ける？', 12)) },
  ]).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(pub, 'thumbnail.jpg'));
})();
