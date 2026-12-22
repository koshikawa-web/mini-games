import { neon } from '@neondatabase/serverless';

export function neonStore(url) {
  const sql = neon(url);
  let ready;
  const create = async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS scores (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        player_id TEXT NOT NULL,
        name TEXT NOT NULL,
        score INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    // 同じ開始の合図で2回登録できないようにする
    await sql`ALTER TABLE scores ADD COLUMN IF NOT EXISTS nonce TEXT`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS scores_nonce ON scores (nonce)`;
  };
  const init = () =>
    (ready ??= create().catch((e) => {
      ready = undefined;
      throw e;
    }));
  return {
    async add({ playerId, name, score, nonce }) {
      await init();
      await sql`INSERT INTO scores (player_id, name, score, nonce)
                VALUES (${playerId}, ${name}, ${score}, ${nonce}) ON CONFLICT (nonce) DO NOTHING`;
    },
    async taken(playerId, name) {
      await init();
      const [row] = await sql`
        SELECT count(*) > 0 AND NOT bool_or(player_id = ${playerId}) AS taken
        FROM scores WHERE name = ${name} AND score > 0`;
      return row.taken === true;
    },
    async rankings() {
      await init();
      const [best, all] = await Promise.all([
        // 自己ベストは1人1件。同じ名前の人も同じ人とみなして、高い方を載せる
        sql`SELECT name, score FROM (
              SELECT DISTINCT ON (name) name, score, id FROM (
                SELECT DISTINCT ON (player_id) name, score, id
                FROM scores WHERE score > 0 ORDER BY player_id, score DESC, id
              ) p ORDER BY name, score DESC, id
            ) b ORDER BY score DESC, id LIMIT 10`,
        sql`SELECT name, score FROM scores WHERE score > 0 ORDER BY score DESC, id LIMIT 10`,
      ]);
      return { best, all };
    },
  };
}
