// 画面に依存しないルール。
export const TILES = 50;
export const TAPS_PER_TILE = 10;
export const LIMIT = 30; // 秒
// この時間（ミリ秒）より近いタップは、複数の指の同時押しとみなして1回にする
export const SAME_TAP_MS = 35;
export const isNewTap = (at, last) => at - last >= SAME_TAP_MS;

// タップ数から、割った枚数と、一番上の瓦のヒビの段階（0〜4）を求める
export function progress(taps) {
  const broken = Math.min(TILES, Math.floor(taps / TAPS_PER_TILE));
  return { broken, stage: broken === TILES ? 0 : Math.floor((taps % TAPS_PER_TILE) / 2) };
}

// このタップで鳴らす音
export function tapSound(taps) {
  if (taps % TAPS_PER_TILE === 0) return 'break';
  return taps % 2 === 0 ? 'hit' : null;
}

export const cleared = (taps) => taps >= TILES * TAPS_PER_TILE;

// タップとして数えるか。マウスは左クリックだけ（右・中クリックは数えない）。タッチなどは、そのまま数える
export const countsAsTap = ({ pointerType, button }) => pointerType !== 'mouse' || button === 0;
