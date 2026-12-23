import { neon } from '@neondatabase/serverless';

export function neonStore(url) {
  const sql = neon(url);
  let ready;
  const create = async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS renda_scores (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        player_id TEXT NOT NULL,
        name TEXT NOT NULL,
        score INTEGER NOT NULL,
        seconds DOUBLE PRECISION,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    // 同じ開始の合図で2回登録できないようにする
    await sql`ALTER TABLE renda_scores ADD COLUMN IF NOT EXISTS nonce TEXT`;
    // 版（pc / mobile）。今ある記録は、すべてスマホ版になる
    await sql`ALTER TABLE renda_scores ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'mobile'`;
    // 開始の回数制限用。1日より古い記録は、ときどき消す
    await sql`CREATE TABLE IF NOT EXISTS rate_hits (key TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    await sql`CREATE INDEX IF NOT EXISTS rate_hits_key_at ON rate_hits (key, at)`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS renda_scores_nonce ON renda_scores (nonce)`;
  };
  const init = () =>
    (ready ??= create().catch((e) => {
      ready = undefined;
      throw e;
    }));
  return {
    async add({ playerId, name, score, seconds, nonce, platform = 'mobile' }) {
      await init();
      await sql`INSERT INTO renda_scores (player_id, name, score, seconds, nonce, platform)
                VALUES (${playerId}, ${name}, ${score}, ${seconds}, ${nonce}, ${platform}) ON CONFLICT (nonce) DO NOTHING`;
    },
    async hit(keys, windowSec) {
      await init();
      await sql`INSERT INTO rate_hits (key) SELECT unnest(${keys}::text[])`;
      const rows = await sql`
        SELECT key, count(*)::int AS n FROM rate_hits
        WHERE key = ANY(${keys}::text[]) AND at > now() - make_interval(secs => ${windowSec})
        GROUP BY key`;
      if (Math.random() < 0.02) await sql`DELETE FROM rate_hits WHERE at < now() - interval '1 day'`;
      return keys.map((key) => rows.find((r) => r.key === key)?.n ?? 0);
    },
    async taken(playerId, name, platform = 'mobile') {
      await init();
      const [row] = await sql`
        SELECT count(*) > 0 AND NOT bool_or(player_id = ${playerId}) AS taken
        FROM renda_scores WHERE name = ${name} AND score > 0 AND platform = ${platform}`;
      return row.taken === true;
    },
    async rankings(platform = 'mobile') {
      await init();
      const [best, all] = await Promise.all([
        // 自己ベストは1人1件。同じ名前の人も同じ人とみなして、高い方を載せる
        sql`SELECT name, score, seconds FROM (
              SELECT DISTINCT ON (name) name, score, seconds, id FROM (
                SELECT DISTINCT ON (player_id) name, score, seconds, id
                FROM renda_scores WHERE platform = ${platform} ORDER BY player_id, score DESC, seconds, id
              ) p ORDER BY name, score DESC, seconds, id
            ) b ORDER BY score DESC, seconds, id LIMIT 10`,
        sql`SELECT name, score, seconds FROM renda_scores WHERE platform = ${platform} ORDER BY score DESC, seconds, id LIMIT 10`,
      ]);
      return { best, all };
    },
  };
}
