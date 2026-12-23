// 版（PC版・スマホ版）の判定。主な入力が、マウスなどの細かいポインターならPC版、タッチならスマホ版。
// 画面の大きさではなく、入力の種類で決める（小さいウィンドウのPCも、大きいタブレットも、正しく分かれる）。
export const LABELS = { pc: 'PC版', mobile: 'スマホ版' };

const browserMatches = (query) => globalThis.matchMedia?.(query).matches ?? false;

export function detectPlatform(matches = browserMatches) {
  return matches('(pointer: fine)') ? 'pc' : 'mobile';
}
