// ゲームの開始（合図の発行）の回数制限。登録口を大量に叩かれて、ランキングを埋められないようにする。
export const LIMITS = { player: 40, ip: 120, windowSec: 600 };

// 今回の開始を数えて、制限の中なら true。ipKey は接続元を変換した値（なければ接続元の制限は行わない）
export async function withinLimit(store, game, playerId, ipKey) {
  const keys = [`${game}:p:${playerId}`];
  const limits = [LIMITS.player];
  if (ipKey) {
    keys.push(`${game}:i:${ipKey}`);
    limits.push(LIMITS.ip);
  }
  const counts = await store.hit(keys, LIMITS.windowSec);
  return counts.every((n, i) => n <= limits[i]);
}
