// ローカル確認用。サーバーを止めると消える。
export function memoryStore() {
  const rows = [];
  const hits = new Map(); // 開始の回数制限用
  const top = (list) =>
    [...list].sort((a, b) => b.score - a.score || a.at - b.at)
      .slice(0, 10)
      .map(({ name, score }) => ({ name, score }));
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
      const scored = rows.filter((r) => r.score > 0 && r.platform === platform);
      const best = new Map();
      for (const r of scored) {
        const b = best.get(r.playerId);
        if (!b || r.score > b.score) best.set(r.playerId, r);
      }
      // 同じ名前の人も同じ人とみなして、高い方を載せる
      const names = new Set();
      const merged = [...best.values()]
        .sort((a, b) => b.score - a.score || a.at - b.at)
        .filter((r) => !names.has(r.name) && names.add(r.name));
      return { best: top(merged), all: top(scored) };
    },
  };
}
