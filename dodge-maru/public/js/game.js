import { sweptFigure, difficulty, FIGURES, PC_MAX_SPEED, PC_KEY_SPEED, PC_SPRITE_SCALE, fieldSize, chase, keyVector, MOVE_KEYS } from './logic.js';

export function createGame(canvas, { onScore, onOver, onNear, onStep, platform = 'mobile' }) {
  const pc = platform === 'pc';
  const scale = pc ? PC_SPRITE_SCALE : 1;
  const ctx = canvas.getContext('2d');
  let w, h, unit, player, balls, bonuses, elapsed, wait, score, frame, last, running = false;
  let pointer = null, move = { x: 0, y: 0 };
  let walked = 0, stepped = 0;
  // PC版: マウスの位置（追いかける先）と、押されているキー
  let mouseTarget = null;
  const keys = new Set();
  const image = (src) => Object.assign(new Image(), { src });
  const art = {
    stand: image('assets/player-stand.png'),
    run1: image('assets/player-run1.png'),
    run2: image('assets/player-run2.png'),
    ball: image('assets/ball.png'),
  };
  // 人の向きと、走る2コマの切り替え
  let facing = 1, movingUntil = 0, distance = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    if (pc) {
      // PC版は、16:9の遊ぶ範囲を、ウィンドウの中央に置く
      const field = fieldSize(w, h);
      Object.assign(canvas.style, {
        inset: 'auto', width: `${field.w}px`, height: `${field.h}px`,
        left: `${(w - field.w) / 2}px`, top: `${(h - field.h) / 2}px`,
      });
      w = field.w;
      h = field.h;
    }
    unit = Math.min(w, h);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (player) clamp();
  }

  const figureSize = () => unit * 0.15 * scale;
  const ballRadius = () => unit * 0.05 * scale;

  function clamp() {
    const r = figureSize() / 2;
    player.x = Math.max(r, Math.min(w - r, player.x));
    player.y = Math.max(r, Math.min(h - r, player.y));
  }

  // 四辺のどこかの外側から、自分の付近を狙って投げる。
  function spawn(speed) {
    const r = ballRadius();
    let side = Math.random() * 2 * (w + h);
    let x, y;
    if (side < w) { x = side; y = -r; }
    else if ((side -= w) < w) { x = side; y = h + r; }
    else if ((side -= w) < h) { x = -r; y = side; }
    else { x = w + r; y = side - h; }
    const tx = player.x + (Math.random() - 0.5) * unit * 0.6;
    const ty = player.y + (Math.random() - 0.5) * unit * 0.6;
    const d = Math.hypot(tx - x, ty - y) || 1;
    const v = speed * unit * (0.85 + Math.random() * 0.3);
    balls.push({ x, y, vx: ((tx - x) / d) * v, vy: ((ty - y) / d) * v });
  }

  // 今の姿勢と向き。描画と当たり判定で同じものを使う
  function pose() {
    if (elapsed >= movingUntil) return { name: 'stand', flip: 1 };
    return { name: Math.floor(distance / (unit * 0.08)) % 2 ? 'run2' : 'run1', flip: facing };
  }

  function step(dt) {
    elapsed += dt;
    const { interval, speed } = difficulty(elapsed);
    wait -= dt;
    if (wait <= 0) {
      spawn(speed);
      wait = interval;
    }

    // PC版: キーが押されていればキーの向きへ、なければマウスの位置へ、最高速度までの速さで動く
    if (pc) {
      const dir = keyVector(keys);
      if (dir.x || dir.y) {
        move.x += dir.x * PC_KEY_SPEED * unit * dt;
        move.y += dir.y * PC_KEY_SPEED * unit * dt;
        mouseTarget = null;
      } else if (mouseTarget) {
        const m = chase(player, mouseTarget, PC_MAX_SPEED * unit * dt);
        move.x += m.x;
        move.y += m.y;
      }
    }

    const p0 = { ...player };
    player.x += move.x;
    player.y += move.y;
    move = { x: 0, y: 0 };
    clamp();

    // 一定の距離を動くごとに足音。鳴りすぎないように間隔も空ける
    const moved = Math.hypot(player.x - p0.x, player.y - p0.y);
    if (moved > 0.5) {
      movingUntil = elapsed + 0.12;
      distance += moved;
      // 上下だけの動きや指の細かい揺れでは、向きを変えない
      if (Math.abs(player.x - p0.x) > 1) facing = Math.sign(player.x - p0.x);
    }
    walked += moved;
    if (walked > unit * 0.12 && elapsed - stepped > 0.14) {
      walked = 0;
      stepped = elapsed;
      onStep();
    }

    const r = ballRadius();
    const { name, flip } = pose();
    const touches = (b0, b1, radius) =>
      sweptFigure(FIGURES[name], flip, figureSize(), p0, player, b0, b1, radius);
    const rest = [];
    for (const b of balls) {
      const b0 = { x: b.x, y: b.y };
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (touches(b0, b, r)) return false;
      const near = touches(b0, b, r + unit * 0.035 * scale);
      const gone = (b.x < -r && b.vx <= 0) || (b.x > w + r && b.vx >= 0) ||
                   (b.y < -r && b.vy <= 0) || (b.y > h + r && b.vy >= 0);
      // ギリギリを通った球が離れたら、1球につき1回だけ追加の1点
      if (b.near && (!near || gone) && !b.grazed) {
        b.grazed = true;
        onScore(++score);
        onNear();
        bonuses.push({ x: player.x, y: player.y - figureSize() / 2, at: elapsed });
      }
      b.near = near;
      if (gone) onScore(++score);
      else rest.push(b);
    }
    balls = rest;
    return true;
  }

  // 画像が読み込めていないときは丸で描く
  function sprite(img, x, y, size, fill, angle = 0, flip = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(flip, 1);
    if (img.complete && img.naturalWidth) {
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    const { name, flip } = pose();
    sprite(art[name], player.x, player.y, figureSize(), '#2f8fe5', 0, flip);
    // 球は当たり判定を見落とさないように、人より手前に描く
    for (const b of balls) {
      sprite(art.ball, b.x, b.y, ballRadius() * 2, '#e5482f', elapsed * (b.vx > 0 ? 6 : -6));
    }
    // 追加点の「+1」を、少し上へ流して消す
    bonuses = bonuses.filter((p) => elapsed - p.at < 0.6);
    ctx.font = `800 ${Math.round(unit * 0.065)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd84a';
    for (const p of bonuses) ctx.fillText('+1', p.x, p.y - (elapsed - p.at) * unit * 0.12);
  }

  function loop(now) {
    if (!running) return;
    // 画面を離れて戻った直後に球が飛ばないように、1フレームの時間を制限する
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const alive = step(Math.max(dt, 0));
    draw();
    if (alive) {
      frame = requestAnimationFrame(loop);
    } else {
      running = false;
      onOver(score);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (pointer || (pc && e.pointerType === 'mouse')) return; // PC版のマウスは、押さずに動かして操作する
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    move.x += e.clientX - pointer.x;
    move.y += e.clientY - pointer.y;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  });
  const release = (e) => {
    if (pointer && e.pointerId === pointer.id) pointer = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  window.addEventListener('resize', resize);
  if (pc) {
    // マウスは、遊ぶ範囲の外に出ても追いかけ続ける
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const rect = canvas.getBoundingClientRect();
      mouseTarget = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    });
    window.addEventListener('keydown', (e) => {
      if (!MOVE_KEYS.has(e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return; // 名前の入力中は、操作にしない
      keys.add(e.code);
      if (running) e.preventDefault(); // 矢印キーでページが動かないように
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => keys.clear());
  }

  return {
    start() {
      cancelAnimationFrame(frame);
      player = null;
      resize();
      player = { x: w / 2, y: h / 2 };
      balls = [];
      bonuses = [];
      elapsed = 0;
      wait = 1;
      score = 0;
      pointer = null;
      mouseTarget = null; // 始めたあと、マウスを動かすまでは、真ん中で待つ
      move = { x: 0, y: 0 };
      walked = 0;
      stepped = 0;
      facing = 1;
      movingUntil = 0;
      distance = 0;
      onScore(0);
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    },
  };
}
