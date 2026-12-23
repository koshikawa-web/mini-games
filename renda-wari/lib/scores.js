// ランキングAPIの本体。保存先（store）は呼び出し側が渡す。
import { LIMIT, SAME_TAP_MS } from '../public/js/logic.js';
import { issue, verify, normalizePlatform } from '../../shared/token.js';
import { withinLimit } from '../../shared/rate-limit.js';
export const CLEAR_SCORE = 500; // 瓦50枚 × 10タップ
const NAME_MAX = 20;
const COUNTDOWN = 3; // 秒
const MIN_CLEAR = ((CLEAR_SCORE - 1) * SAME_TAP_MS) / 1000;

function plausible({ score, seconds }, elapsed) {
  const slack = 3; // 通信の遅れの分
  if (score === CLEAR_SCORE) return seconds >= MIN_CLEAR && elapsed >= COUNTDOWN + seconds - slack;
  return elapsed >= COUNTDOWN + LIMIT - slack;
}

export function validate(body) {
  const { playerId, name, score, seconds = null } = body ?? {};
  if (typeof playerId !== 'string' || !/^[0-9a-f]{32}$/.test(playerId)) return null;
  if (typeof name !== 'string') return null;
  const trimmed = [...name.trim()].slice(0, NAME_MAX).join('');
  if (!trimmed) return null;
  if (!Number.isInteger(score) || score < 1 || score > CLEAR_SCORE) return null;
  // 秒数は、割り切った（殿堂入り）ときだけ持つ
  if (score === CLEAR_SCORE) {
    if (typeof seconds !== 'number' || !(seconds > 0 && seconds <= 30)) return null;
  } else if (seconds !== null) return null;
  return { playerId, name: trimmed, score, seconds };
}

// その名前が、別の人の記録としてランキングにあるかを調べる問い合わせ
function validateCheck(body) {
  const { playerId, name } = body;
  if (typeof playerId !== 'string' || !/^[0-9a-f]{32}$/.test(playerId) || typeof name !== 'string') return null;
  return { playerId, name: [...name.trim()].slice(0, NAME_MAX).join(''), platform: normalizePlatform(body.platform) };
}

// secret は本番ではサーバーだけが知る値。省略時の値はローカル確認用
export async function handle(method, body, store, { secret = 'local-dev', now = Date.now(), ipKey, platform } = {}) {
  const game = 'renda-wari';
  if (method === 'POST' && body?.start) {
    const { playerId } = body;
    if (typeof playerId !== 'string' || !/^[0-9a-f]{32}$/.test(playerId)) return { status: 400, json: { error: 'invalid' } };
    // 短時間に開始しすぎる人には、合図を出さない
    if (!(await withinLimit(store, game, playerId, ipKey))) return { status: 429, json: { error: 'rate limited' } };
    return { status: 200, json: { token: issue({ game, playerId, platform: body.platform, secret, now }) } };
  }
  // ランキングは版ごと。版の指定がなければスマホ版
  if (method === 'GET') return { status: 200, json: await store.rankings(normalizePlatform(platform)) };
  if (method === 'POST' && body?.check) {
    const query = validateCheck(body);
    if (!query) return { status: 400, json: { error: 'invalid' } };
    return { status: 200, json: { taken: await store.taken(query.playerId, query.name, query.platform) } };
  }
  if (method === 'POST') {
    const entry = validate(body);
    if (!entry) return { status: 400, json: { error: 'invalid' } };
    // 開始の合図がないもの、遊んだ時間と釣り合わない点数は登録しない
    const play = verify(body.token, { game, playerId: entry.playerId, secret, now });
    if (!play || !plausible(entry, play.elapsed)) return { status: 400, json: { error: 'rejected' } };
    // 版は、合図に入っているものを使う（登録のときに、あとから変えられない）
    await store.add({ ...entry, nonce: play.nonce, platform: play.platform }); // 同じ合図の2回目は増えない
    return { status: 201, json: { ok: true } };
  }
  return { status: 405, json: { error: 'method not allowed' } };
}
