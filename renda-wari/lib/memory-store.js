// ローカル確認用。サーバーを止めると消える。
export function memoryStore() {
  const rows = [];
  const hits = new Map(); // 開始の回数制限用
  // スコアの高い順。割り切った人どうしは秒数の短い順
  const order = (a, b) => b.score - a.score || (a.seconds ?? 0) - (b.seconds ?? 0) || a.at - b.at;
  const top = (list) => [...list].sort(order).slice(0, 10)
    .map(({ name, score, seconds }) => ({ name, score, seconds }));
  return {
    async add(entry) {
      if (rows.some((r) => r.nonce === entry.nonce)) return;
      rows.push({ platform: 'mobile', ...entry, at: rows.length });
    },
    async hit(keys, windowSec) {
      const now = Date.now();
      return keys.map((key) => {
        const list = (hits.get(key) ?? []).filter((t) => now - t < windowSec * 1000);
        list.push(now);
        hits.set(key, list);
        return list.length;
      });
    },
    async taken(playerId, name, platform = 'mobile') {
      const same = rows.filter((r) => r.name === name && r.score > 0 && r.platform === platform);
      return same.length > 0 && !same.some((r) => r.playerId === playerId);
    },
    async rankings(platform = 'mobile') {
      const scoped = rows.filter((r) => r.platform === platform);
      const best = new Map();
      for (const r of scoped) {
        const b = best.get(r.playerId);
        if (!b || order(r, b) < 0) best.set(r.playerId, r);
      }
      // 同じ名前の人も同じ人とみなして、高い方を載せる
      const names = new Set();
      const merged = [...best.values()].sort(order)
        .filter((r) => !names.has(r.name) && names.add(r.name));
      return { best: top(merged), all: top(scoped) };
    },
  };
}
