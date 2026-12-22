// 背景（bg-<seed>.png）に、ゲームの人と球とタイトルを重ねて紹介用の画像を作る。
// 使い方: node compose.cjs <sharpの場所> <seed> <出力先>
const [sharpPath, seed, out] = process.argv.slice(2);
const sharp = require(sharpPath);
const path = require('path');
const assets = path.join(__dirname, '../public/assets');
(async () => {
  const text = (y, size, fill, body, stroke) =>
    `<text x="600" y="${y}" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="${size}" fill="${fill}" stroke="#1b1b1f" stroke-width="${stroke}" stroke-linejoin="round" paint-order="stroke">${body}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="#000" opacity="0.2"/>
    ${text(190, 150, '#fff', 'ドッジ丸', 24)}
    ${text(585, 46, '#ffd84a', 'ギリギリでかわして、スコアを競え！', 12)}
  </svg>`;
  const piece = async (file, size, left, top) =>
    ({ input: await sharp(path.join(assets, file)).resize(size, size).png().toBuffer(), left, top });
  await sharp(path.join(__dirname, `bg-${seed}.png`)).resize(1200, 630).composite([
    { input: Buffer.from(svg) },
    await piece('player-run2.png', 300, 450, 220),
    await piece('ball.png', 120, 250, 280),
    await piece('ball.png', 90, 850, 230),
    await piece('ball.png', 70, 800, 420),
  ]).jpeg({ quality: 85, mozjpeg: true }).toFile(out);
})();
