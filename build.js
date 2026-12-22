// 公開するファイルを dist/ に集める。home/ がトップ、各ゲームは /<フォルダ名>/ になる。
// ゲームを追加するときは GAMES にフォルダ名を足す。
import { cp, rm } from 'node:fs/promises';

const GAMES = ['dodge-maru', 'renda-wari'];

await rm('dist', { recursive: true, force: true });
await cp('home', 'dist', { recursive: true });
for (const name of GAMES) {
  await cp(`${name}/public`, `dist/${name}`, {
    recursive: true,
    filter: (src) => !src.endsWith('candidates'),
  });
}
