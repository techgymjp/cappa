// ゲームのルールと物理（描画・音・DOM に依存しない。Node からもテストできる）
// 単位はメートルと秒。y が上。heading=0 で -z 方向を向く。
const Sim = (() => {
  const C = {
    COUNT: 20,              // 自分を含む気球の数
    SPEED: 14, STRAFE: 12, TURN: .8, CLIMB: 13,
    R: 4, FOOT: 8,          // 球皮の半径 / 中心からカゴ底まで
    CEIL: 78, ARENA: 215,
    PLAYER_HP: 5, RIVAL_HP: 3,
    SHOT_SPEED: 75, SHOT_LIFE: 1.7, SHOT_CD: 0.34,
    AIM_RANGE: 115, AIM_CONE: 0.52,
    ZONE_WAIT: 20, ZONE_TIME: 130, ZONE_MIN: 34, ZONE_TICK: 2.5,
    WARN: 1.5, GROW: 1.5,
    TRIPLE: 9, RAPID: 8, SHIELD: 7, BOOST: 5, FREEZE: 4, BLAST_R: 95, ITEMS: 7,
    PTS: { kill: 500, soft: 300, gold: 1000, win: 3000 },
  };
  const ITEM_KINDS = ['rapid', 'shield', 'boost', 'freeze', 'blast'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // ---- 地形（毎回同じ谷） ----
  function hash(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  }
  const fbm = (x, y) => noise(x, y) * .53 + noise(x * 2.1 + 9, y * 2.1) * .27 + noise(x * 4.3, y * 4.3 + 7) * .13 + noise(x * 9, y * 9) * .07;

  function ground(x, z) {
    const d = Math.hypot(x, z);
    const gully = 1 - Math.abs(fbm(x / 70 + 4, z / 70) * 2 - 1);             // 浸食でできた稜線
    let h = 5 * fbm(x / 55, z / 55) + 9 * Math.pow(gully, 5);
    const rim = smooth(225, 330, d + (fbm(x / 90, z / 90 + 20) - .5) * 130);  // 谷を囲む台地
    if (rim > 0) {
      const q = rim * (30 + 34 * fbm(x / 120 + 30, z / 120)) / 8, f = q - Math.floor(q);
      h += 8 * (Math.floor(q) + smooth(.55, 1, f)) + rim * 3 * gully;          // 地層ごとの段々
    }
    return h;
  }

  // ---- 岩の形。t=0 が根元、1 が頂上。戻り値は根元半径に対する比 ----
  function profile(kind, t) {
    if (t < 0 || t > 1) return 0;
    if (kind === 'cone') return Math.max(0, 1 - Math.pow(t, .72) * .86) * Math.sqrt(clamp((1 - t) / .06, 0, 1));
    if (kind === 'soft') {
      if (t < .38) return .42 + t / .38 * .43;
      const u = (t - .38) / .62;
      return (1.02 * Math.pow(1 - u, .75)) * (.9 + .12 * Math.abs(Math.sin(u * Math.PI * 4)));
    }
    if (t < .7) return 1 - Math.pow(t / .7, .7) * .56;                         // きのこ岩（ただの岩・黄金）
    if (t < .78) return .44 + (t - .7) / .08 * .3;
    return .74 * Math.sqrt(clamp(1 - Math.pow((t - .78) / .22, 2), 0, 1));
  }

  const statics = (() => {
    const r = seeded(20), out = [];
    for (let i = 0; i < 900 && out.length < 230; i++) {
      const inner = out.length < 62, a = r() * 6.283, d = inner ? 24 + Math.sqrt(r()) * 185 : 215 + r() * 190;
      let x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (fbm(x / 60 + 50, z / 60) < .47) continue;                             // 群れて立つ
      if (Math.hypot(x, z - 170) < 45) continue;                                // 自機の出発地点
      const h = 11 + r() * r() * 19, rad = h * (.2 + r() * .09);
      if (out.some(o => Math.hypot(o.x - x, o.z - z) < (o.r + rad) * 1.02)) continue;
      out.push({ kind: r() < .5 ? 'cone' : 'rock', x, z, r: rad, h, y: ground(x, z) - 1.2, seed: r() });
    }
    return out;
  })();
  const innerStatics = statics.filter(s => Math.hypot(s.x, s.z) < 260);

  // ---- 生成 ----
  function create({ rng = Math.random, demo = false } = {}) {
    const g = { rng, demo, time: 0, balloons: [], rocks: [], shots: [], items: [], itemT: 0, freeze: 0, events: [], nextId: 1, zone: C.ARENA, rockT: 3, over: false, won: false, rank: 0, score: 0, kills: 0, soft: 0, gold: 0 };
    for (let i = 0; i < C.COUNT; i++) {
      const a = Math.PI / 2 + i / C.COUNT * Math.PI * 2, d = i ? 95 + rng() * 85 : 170;
      let x = Math.cos(a) * d, z = Math.sin(a) * d;
      for (let k = 0; k < 30 && innerStatics.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 12); k++) { x *= .96; z *= .96; }
      g.balloons.push({
        id: g.nextId++, me: i === 0, x, z, y: i ? 24 + rng() * 34 : 36, vx: 0, vz: 0, vy: 0,
        heading: i ? rng() * 6.283 : 0, bank: 0, hp: i ? C.RIVAL_HP : C.PLAYER_HP, alive: true, skin: i ? 1 + i % 7 : 0,
        cd: i ? 1 + rng() * 2 : 0, triple: 0, rapid: 0, shield: 0, boost: 0, zoneT: 0, hurt: 0, input: { turn: 0, climb: 0, fire: false },
        ai: { t: rng(), target: null, cruise: 24 + rng() * 30, skill: .55 + rng() * .45, wander: rng() * 6.283 },
      });
    }
    return g;
  }
  const me = g => g.balloons[0];
  const emit = (g, type, d = {}) => g.events.push({ type, ...d });
  const alive = g => g.balloons.reduce((n, b) => n + b.alive, 0);
  const forward = b => [Math.sin(b.heading), -Math.cos(b.heading)];

  // 気球が岩に触れているか
  function touches(b, s, slack = 0) {
    const d = Math.hypot(s.x - b.x, s.z - b.z), top = s.y + s.h;
    if (d > s.r + C.R + 2 + slack || b.y - C.FOOT > top || b.y + C.R < s.y) return false;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, y = s.y + s.h * t, gap = Math.max(0, d - s.r * profile(s.kind, t));
      if (Math.hypot(gap, y - b.y) < C.R - .5 + slack || Math.hypot(gap, y - b.y + 6.7) < 1 + slack) return true;
    }
    return false;
  }
  function insideRock(p, s) {
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    return d < s.r * 1.05 && d < s.r * profile(s.kind, (p.y - s.y) / s.h) + .4;
  }

  // 正面の円錐内で最も狙いやすい相手
  function findTarget(g, b, range = C.AIM_RANGE, cone = C.AIM_CONE) {
    const [fx, fz] = forward(b); let best = null, score = Infinity;
    for (const o of g.balloons) {
      if (o === b || !o.alive) continue;
      const dx = o.x - b.x, dy = o.y - b.y, dz = o.z - b.z, d = Math.hypot(dx, dy, dz);
      if (d > range) continue;
      const ang = Math.acos(clamp((dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1), -1, 1));
      if (ang > cone || Math.abs(dy) > d * .8) continue;
      const s = d * (1 + ang * 2);
      if (s < score) { score = s; best = o; }
    }
    return best;
  }

  function shoot(g, b) {
    const t = findTarget(g, b), [fx, fz] = forward(b);
    let dx = fx, dy = 0, dz = fz;
    const oy = b.y - 5.5;
    if (t) {
      const lead = Math.hypot(t.x - b.x, t.y - b.y, t.z - b.z) / C.SHOT_SPEED;
      dx = t.x + t.vx * lead - b.x; dy = t.y - 1 + t.vy * lead - oy; dz = t.z + t.vz * lead - b.z;
    }
    const n = Math.hypot(dx, dy, dz) || 1, err = b.me ? .006 : .03 + (1 - b.ai.skill) * .08;
    const fan = b.triple > 0 ? [-.1, 0, .1] : [0];
    for (const f of fan) {
      const a = Math.atan2(dx, -dz) + f + (g.rng() - .5) * 2 * err, h = Math.hypot(dx, dz) / n;
      g.shots.push({
        id: g.nextId++, by: b, x: b.x + fx * 4, y: oy, z: b.z + fz * 4, life: C.SHOT_LIFE,
        vx: Math.sin(a) * h * C.SHOT_SPEED, vy: (dy / n + (g.rng() - .5) * 2 * err) * C.SHOT_SPEED, vz: -Math.cos(a) * h * C.SHOT_SPEED,
      });
    }
    b.cd = b.me ? C.SHOT_CD * (b.rapid > 0 ? .4 : 1) : 2 + g.rng() * 2.2;
    emit(g, 'shot', { me: b.me, x: b.x, y: b.y, z: b.z });
  }

  function kill(g, b, why, by) {
    if (!b.alive || g.over) return;
    const rank = alive(g);
    b.alive = false; b.hp = 0;
    const mine = !!(by && by.me && !b.me);
    if (mine) { g.kills++; g.score += C.PTS.kill; }
    emit(g, 'down', { b, why, mine, x: b.x, y: b.y, z: b.z });
    if (b.me && !g.demo) { g.over = true; g.rank = rank; g.why = why; emit(g, 'over'); }
    else if (alive(g) <= 1) {
      g.over = true; g.rank = 1; g.won = me(g).alive;
      if (g.won) { g.score += C.PTS.win; emit(g, 'win'); }
    }
  }
  function hurt(g, b, why, by) {
    if (!b.alive || g.over) return;
    if (b.shield > 0) { emit(g, 'guard', { x: b.x, y: b.y, z: b.z }); return; }
    b.hp--; b.hurt = .5;
    emit(g, 'hit', { b, why, x: b.x, y: b.y, z: b.z, mine: !!(by && by.me) });
    if (b.hp <= 0) kill(g, b, why, by);
  }

  // ---- ライバルの操縦 ----
  function think(g, b, dt) {
    const a = b.ai, inp = b.input;
    a.t -= dt;
    if (a.t <= 0) {
      a.t = .35 + g.rng() * .4;
      let best = null, bd = 130;
      for (const o of g.balloons) if (o !== b && o.alive) {
        const d = Math.hypot(o.x - b.x, o.z - b.z) * (o === a.target ? .8 : 1);
        if (d < bd) { bd = d; best = o; }
      }
      a.target = best; a.wander += (g.rng() - .5) * 1.2;
      if (g.rng() < .12) a.cruise = 22 + g.rng() * 38;
    }
    let want = a.wander, wy = a.cruise;
    const t = a.target;
    if (t && t.alive) {
      const d = Math.hypot(t.x - b.x, t.z - b.z);
      want = Math.atan2(t.x - b.x, -(t.z - b.z));
      if (d < 26) want += 1.5;                                  // 近すぎたら横へ抜ける
      wy = clamp(t.y, 20, 62);
    }
    if (Math.hypot(b.x, b.z) > g.zone - 18) want = Math.atan2(-b.x, b.z);
    let turn = clamp(wrap(want - b.heading) * 2, -1, 1);
    const [fx, fz] = forward(b);
    let near = 16 + 26 * a.skill, dodge = 0;
    const look = s => {
      const dx = s.x - b.x, dz = s.z - b.z, along = dx * fx + dz * fz, side = -dx * fz + dz * fx;
      if (along < -2 || along > near || Math.abs(side) > s.r + 7.5) return;
      if (s.state === undefined && s.y + s.h < b.y - C.FOOT - 2) return;
      near = along; dodge = side > 0 ? -1 : 1;
    };
    for (const s of innerStatics) look(s);
    for (const s of g.rocks) if (s.kind === 'rock' && s.y < b.y + 8) look(s);
    if (dodge) turn = dodge;
    inp.turn = turn;
    inp.climb = clamp((wy - b.y) / 5, -1, 1);
    inp.fire = !!(b.cd <= 0 && findTarget(g, b, 85, .4));
  }

  function fly(g, b, dt) {
    const inp = b.input;
    b.bank += (inp.turn - b.bank) * Math.min(1, 6 * dt);
    b.heading = wrap(b.heading + b.bank * C.TURN * dt);
    const [fx, fz] = forward(b), k = Math.min(1, 4 * dt);
    // 前へは自動で進み、左右はそのまま横へ動きながら少しずつ向きも変わる
    const sp = C.SPEED * (b.boost > 0 ? 1.8 : 1), st = b.bank * C.STRAFE * (b.boost > 0 ? 1.3 : 1);
    b.vx += (fx * sp - fz * st - b.vx) * k; b.vz += (fz * sp + fx * st - b.vz) * k;
    b.vy += (inp.climb * C.CLIMB - b.vy) * Math.min(1, 4.5 * dt);
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const lo = ground(b.x, b.z) + C.FOOT + 2;                  // 地面はふわりと受け止める
    if (b.y < lo) { b.y += (lo - b.y) * Math.min(1, 10 * dt); b.vy = Math.max(b.vy, 0); }
    if (b.y > C.CEIL) { b.y = C.CEIL; b.vy = Math.min(b.vy, 0); }
  }

  // ---- 生えて飛ぶ奇岩 ----
  function sprout(g) {
    const r = g.rng, p = me(g), roll = r();
    const kind = roll < .6 ? 'rock' : roll < .85 ? 'soft' : 'gold';
    for (let i = 0; i < 12; i++) {
      let x, z;
      if (p.alive && r() < .6) {
        const [fx, fz] = forward(p), a = 40 + r() * 45, s = (r() - .5) * (kind === 'rock' ? 60 : 36);
        x = p.x + fx * a - fz * s; z = p.z + fz * a + fx * s;
      } else { const a = r() * 6.283, d = Math.sqrt(r()) * g.zone; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      const h = kind === 'soft' ? 17 + r() * 4 : 22 + r() * 11, rad = h * (kind === 'soft' ? .3 : .23);
      if (Math.hypot(x, z) > g.zone) continue;
      if (innerStatics.some(s => Math.hypot(s.x - x, s.z - z) < s.r + rad)) continue;
      if (g.rocks.some(s => Math.hypot(s.x - x, s.z - z) < s.r + rad + 6)) continue;
      const gy = ground(x, z);
      const s = { id: g.nextId++, kind, x, z, r: rad, h, gy, y: gy - h - 1, state: 'warn', t: 0, v: 0, stand: .5 + r() * 1.6, seed: r() };
      g.rocks.push(s); emit(g, 'warn', { s });
      return;
    }
  }
  function moveRock(g, s, dt) {
    s.t += dt;
    const next = st => { s.state = st; s.t = 0; emit(g, st, { s, x: s.x, y: s.gy, z: s.z }); };
    if (s.state === 'warn') { if (s.t >= C.WARN) next('grow'); }
    else if (s.state === 'grow') {
      const p = Math.min(1, s.t / C.GROW);
      s.y = s.gy - 1 - s.h * (1 - p * p * (3 - 2 * p));
      if (p >= 1) next('stand');
    } else if (s.state === 'stand') { if (s.t >= s.stand) next('fly'); }
    else { s.v = Math.min(34, s.v + 13 * dt); s.y += s.v * dt; }
  }

  // ---- 取った瞬間に発動するアイテム（自機だけが取れる） ----
  function dropItem(g) {
    const r = g.rng, p = me(g);
    for (let i = 0; i < 10; i++) {
      let x, z;
      if (r() < .5) { const a = p.heading + (r() - .5) * 1.6, d = 55 + r() * 70; x = p.x + Math.sin(a) * d; z = p.z - Math.cos(a) * d; }
      else { const a = r() * 6.283, d = Math.sqrt(r()) * g.zone * .9; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      if (Math.hypot(x, z) > g.zone * .92 || innerStatics.some(s => Math.hypot(s.x - x, s.z - z) < s.r + 7)) continue;
      if (g.items.some(o => Math.hypot(o.x - x, o.z - z) < 24)) continue;
      g.items.push({ id: g.nextId++, kind: ITEM_KINDS[Math.floor(r() * ITEM_KINDS.length)], x, z, y: ground(x, z) + 16 + r() * 28, t: 0 });
      return;
    }
  }
  function useItem(g, b, it) {
    if (it.kind === 'rapid') b.rapid = C.RAPID;
    if (it.kind === 'shield') b.shield = C.SHIELD;
    if (it.kind === 'boost') b.boost = C.BOOST;
    if (it.kind === 'freeze') g.freeze = C.FREEZE;
    emit(g, 'item', { kind: it.kind, x: it.x, y: it.y, z: it.z });
    if (it.kind === 'blast') {
      for (const s of g.rocks) if (s.kind === 'rock' && Math.hypot(s.x - b.x, s.z - b.z) < C.BLAST_R) smash(g, s);
      for (const o of g.balloons) if (o !== b && o.alive && Math.hypot(o.x - b.x, o.y - b.y, o.z - b.z) < C.BLAST_R * .6) hurt(g, o, 'shot', b);
    }
  }
  function smash(g, s) { s.dead = true; emit(g, 'smash', { s, x: s.x, y: Math.max(s.gy, s.y + s.h * .6), z: s.z }); }

  function step(g, dt) {
    g.time += dt;
    for (const s of g.rocks) moveRock(g, s, dt);
    g.rocks = g.rocks.filter(s => !s.dead && s.y < 190);
    if (g.over) return;

    g.zone = C.ARENA - (C.ARENA - C.ZONE_MIN) * clamp((g.time - C.ZONE_WAIT) / C.ZONE_TIME, 0, 1);
    if ((g.rockT -= dt) <= 0) { sprout(g); g.rockT = Math.max(.75, 2 - g.time * .009) * (.7 + g.rng() * .6); }

    g.freeze = Math.max(0, g.freeze - dt);
    if (!g.demo) {
      const p = me(g);
      if (g.items.length < C.ITEMS && (g.itemT -= dt) <= 0) { dropItem(g); g.itemT = g.time < 2 ? 0 : 1.6; }
      for (const it of g.items) {
        it.t += dt;
        if (Math.hypot(it.x - p.x, it.z - p.z) < 6.5 && it.y - p.y < 7.5 && p.y - it.y < 11) { it.dead = true; useItem(g, p, it); }
        else if (it.t > 28 || Math.hypot(it.x, it.z) > g.zone) it.dead = true;
      }
      g.items = g.items.filter(i => !i.dead);
      if (g.over) return;
    }

    for (const b of g.balloons) {
      if (!b.alive) continue;
      if (g.freeze > 0 && !b.me) { b.vx = b.vy = b.vz = 0; b.hurt = Math.max(0, b.hurt - dt); continue; }
      for (const k of ['triple', 'rapid', 'shield', 'boost']) b[k] = Math.max(0, b[k] - dt);
      b.cd -= dt; b.hurt = Math.max(0, b.hurt - dt);
      if (!b.me || g.demo) think(g, b, dt);
      fly(g, b, dt);
      if (b.input.fire && b.cd <= 0) shoot(g, b);

      if (Math.hypot(b.x, b.z) > g.zone) {
        if ((b.zoneT += dt) >= C.ZONE_TICK) { b.zoneT = 0; hurt(g, b, 'storm'); }
      } else b.zoneT = Math.max(0, b.zoneT - dt);

      // 立っている岩: お守りの間は弾かれるだけ、それ以外は即墜落
      const wall = b.alive && innerStatics.find(s => touches(b, s));
      if (wall) {
        if (b.shield > 0) {
          const d = Math.hypot(b.x - wall.x, b.z - wall.z) || 1;
          b.x += (b.x - wall.x) / d * 30 * dt; b.z += (b.z - wall.z) / d * 30 * dt; b.y += 24 * dt; b.shield = Math.max(b.shield, .3);
        } else kill(g, b, 'rock');
      }
      for (const s of g.rocks) {
        if (!b.alive || s.dead || s.state === 'warn') continue;
        if (s.kind === 'rock') { if (touches(b, s)) b.shield > 0 ? smash(g, s) : kill(g, b, 'rock'); }
        else if (touches(b, s, 1.6)) {
          s.dead = true;
          if (s.kind === 'soft') b.hp = Math.min(b.hp + 1, b.me ? C.PLAYER_HP : C.RIVAL_HP); else b.triple = C.TRIPLE;
          if (b.me) { g[s.kind]++; g.score += C.PTS[s.kind]; }
          emit(g, 'take', { s, me: b.me, kind: s.kind, x: s.x, y: Math.max(s.gy, s.y + s.h * .6), z: s.z });
        }
      }
      if (g.over) return;
    }

    // 気球どうしは弾み合う
    const L = g.balloons;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1, o = C.R * 2 - d;
      if (o <= 0) continue;
      const k = o / d / 2, v = 9 / d;
      a.x -= dx * k; a.y -= dy * k; a.z -= dz * k; b.x += dx * k; b.y += dy * k; b.z += dz * k;
      a.vx -= dx * v; a.vz -= dz * v; b.vx += dx * v; b.vz += dz * v;
      if (a.me || b.me) emit(g, 'bump');
    }

    for (const s of g.shots) {
      s.life -= dt;
      for (let i = 0; i < 2 && s.life > 0; i++) {
        s.x += s.vx * dt / 2; s.y += s.vy * dt / 2; s.z += s.vz * dt / 2;
        const t = L.find(b => b.alive && b !== s.by && (Math.hypot(b.x - s.x, b.y - s.y, b.z - s.z) < C.R + .4 || Math.hypot(b.x - s.x, b.y - 6.7 - s.y, b.z - s.z) < 1.6));
        if (t) { s.life = 0; hurt(g, t, 'shot', s.by); }
        else if (innerStatics.some(r => insideRock(s, r)) || g.rocks.some(r => r.state !== 'warn' && insideRock(s, r)) || s.y < ground(s.x, s.z)) { s.life = 0; emit(g, 'spark', { x: s.x, y: s.y, z: s.z }); }
      }
      if (g.over) break;
    }
    g.shots = g.shots.filter(s => s.life > 0);
  }

  return { C, ITEM_KINDS, clamp, smooth, wrap, seeded, noise, fbm, ground, profile, statics, create, me, alive, forward, touches, findTarget, step };
})();
if (typeof module !== 'undefined') module.exports = Sim;
