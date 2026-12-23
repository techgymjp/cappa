// ゲームのルールと物理（描画・音・DOM に依存しない。Node からもテストできる）
// 単位はメートルと秒。y が上。heading=0 で -z 方向を向く。
const Sim = (() => {
  const C = {
    FIELD: 26,              // 同時に飛ぶライバルの数。落ちるそばから次が離陸する
    SPEED: 14, STRAFE: 12, TURN: .8, CLIMB: 13,
    R: 4, FOOT: 8,          // 球皮の半径 / 中心からカゴ底まで
    CEIL: 78, ARENA: 215,
    PLAYER_HP: 3,
    MISSILE: 78, MISSILE_LIFE: 3.2, SEEK: 125,     // ミサイルの最高速 / 寿命 / 狙える距離
    ZONE_WAIT: 60, ZONE_MIN: 60, ZONE_TICK: 2.5,
    GROW: 2.2, RUMBLE: 1.8, LAUNCH: 40, GRAV: 15, FLOAT: 22, SLOW: 2.5, RED_R: 30, BLUE_R: 36,
    TRIPLE: 9, RAPID: 8, SHIELD: 7, BOOST: 5, FREEZE: 4, BLAST_R: 95, FIRE: 7, VACUUM: 6, SUCK: 80,
    PTS: { kill: 500, soft: 300, gold: 1000, green: 0, near: 200, coin: 100, win: 1000 },
  };
  const ITEM_KINDS = ['rapid', 'fire', 'vacuum', 'thunder', 'shield', 'boost', 'freeze', 'blast'], ITEM_POOL = [...ITEM_KINDS, 'rapid', 'fire'];   // ミサイルと炎は多めに出る
  const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);           // Math.hypot は遅い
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

  // 実際の標高（周囲の台地とウチヒサールの丘）。高さは見栄えのため約1.7倍に強調
  const dem = (() => {
    const D = typeof DEM !== 'undefined' ? DEM : require('./dem.js'), raw = atob(D.data), n = D.n;
    const at = (i, j) => raw.charCodeAt(j * n + i);
    return (x, z) => {
      const u = clamp((x / D.r + 1) / 2 * (n - 1), 0, n - 1.001), v = clamp((z / D.r + 1) / 2 * (n - 1), 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      const q = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
      return (D.lo + q / 255 * (D.hi - D.lo) - D.base) / 4.2;
    };
  })();
  const ridge = (x, y) => 1 - Math.abs(noise(x, y) * 2 - 1);

  function ground(x, z) {
    const d = hyp(x, z);
    const wx = x + (noise(x / 38, z / 38) - .5) * 26, wz = z + (noise(x / 38 + 40, z / 38) - .5) * 26;
    const gully = 1 - Math.abs(fbm(wx / 70 + 4, wz / 70) * 2 - 1);            // 浸食でできた稜線
    const fold = ridge(wx / 21, wz / 21) * .65 + ridge(wx / 9.5 + 7, wz / 9.5) * .35;  // 白い谷の、ひだ状の斜面
    let h = 5 * fbm(x / 55, z / 55) + 8 * Math.pow(gully, 5) + 1.5 * fold * smooth(.45, .8, gully);
    const rim = smooth(215, 310, d + (fbm(x / 90, z / 90 + 20) - .5) * 110);
    if (rim > 0) {
      let t = Math.max(-6, dem(x, z)) + 5 * gully * gully;
      const q = t / 9, f = q - Math.floor(q); t = t * .45 + 9 * (Math.floor(q) + smooth(.5, 1, f)) * .55;   // 地層ごとの段
      h = h * (1 - rim) + (t + 7 * fold * smooth(2, 16, t)) * rim + Math.sin(rim * Math.PI) * 7 * fold;
    }
    return h;
  }

  // ---- 岩の形。t=0 が根元、1 が頂上。戻り値は根元半径に対する比 ----
  function profile(kind, t) {
    if (t < 0 || t > 1) return 0;
    if (kind === 'cone') return Math.max(0, 1 - Math.pow(t, .72) * .86) * Math.sqrt(clamp((1 - t) / .06, 0, 1));
    if (kind === 'soft') {
      return Math.sqrt(Math.min(1, t / .07)) * 1.02 * Math.pow(1 - t, .75) * (.9 + .12 * Math.abs(Math.sin(t * Math.PI * 4)));   // クリームの渦だけ
    }
    if (t < .7) return 1 - Math.pow(t / .7, .7) * .56;                         // きのこ岩（ただの岩・黄金）
    if (t < .78) return .44 + (t - .7) / .08 * .32;
    return .76 * Math.pow(clamp(1 - (t - .78) / .22, 0, 1), .62);        // 玄武岩の帽子は、角の立った傘の形
  }

  // きのこ岩は CUT より上だけが生えて飛び出す。下の根元はずっと地面に残る
  const CUT = .7;

  const statics = (() => {
    const r = seeded(20), out = [];
    for (let i = 0; i < 900 && out.length < 230; i++) {
      const inner = out.length < 62, a = r() * 6.283, d = inner ? 24 + Math.sqrt(r()) * 185 : 215 + r() * 190;
      let x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (fbm(x / 60 + 50, z / 60) < .47) continue;                             // 群れて立つ
      if (hyp(x, z - 170) < 45) continue;                                // 自機の出発地点
      const site = inner && r() < .55, h = site ? 19 + r() * 11 : 11 + r() * r() * 19, rad = h * (site ? .23 + r() * .04 : .2 + r() * .09);
      if (out.some(o => hyp(o.x - x, o.z - z) < (o.r + rad) * 1.02)) continue;
      out.push({ kind: site || (!inner && r() < .5) ? 'rock' : 'cone', site, t0: 0, t1: site ? CUT : 1, x, z, r: rad, h, y: ground(x, z) - 1.2, seed: r() });
    }
    return out;
  })();
  const innerStatics = statics.filter(s => hyp(s.x, s.z) < 260);

  // 色ごとの役割。soft・gold・green は飛び出す前に触れると得。それ以外は、触れれば即墜落する岩
  const ROCKS = [['rock', .3], ['red', .13], ['blue', .12], ['purple', .12], ['green', .11], ['soft', .13], ['gold', .09]];
  const hard = s => s.kind !== 'soft' && s.kind !== 'gold' && s.kind !== 'green';

  const sites = statics.filter(s => s.site);

  // ステージが進むほど、落とす気球も落下物も増え、ライバルは手ごわくなる。アイテムは、数が増えるぶん少しだけ増やす
  function level(stage) {
    const k = 1 - Math.exp(-(stage - 1) / 4), mix = (a, b) => a + (b - a) * k;
    return { total: Math.min(200, 60 + (stage - 1) * 20), wait: mix(.75, .5), stand: mix(.75, .45), aim: mix(.5, .65), rush: mix(16, 11), rushN: Math.round(mix(8, 12)), items: Math.round(mix(12, 15)), hp: 2 + Math.floor(1.6 * k), cd: mix(1.5, 1.2), turn: mix(1.8, 2.3), speed: mix(50, 56), zone: mix(200, 200) };
  }
  // 景色と天候。ステージごとに順に回る。wind は流される速さ、bolt は落雷の間隔、rocks は出やすくなる奇岩
  const WEATHER = [{ id: 'morning' }, { id: 'snow', rocks: { blue: .16 } }, { id: 'night', rocks: { gold: .06 } }, { id: 'sand', wind: 5, rocks: { purple: .08 } }, { id: 'sunset', rocks: { red: .12 } }, { id: 'rain', wind: 2, bolt: 5 }];

  // ---- 生成 ----
  function create({ rng = Math.random, demo = false, stage = 1, score = 0, kills = 0, hp = C.PLAYER_HP } = {}) {
    const lv = level(stage), g = { rng, demo, weather: WEATHER[(stage - 1) % WEATHER.length], boltT: 6, time: 0, balloons: [], rocks: [], shots: [], items: [], itemT: 0, events: [], nextId: 1, rushT: lv.rush - 4, zone: C.ARENA, over: false, won: false, stage, score, kills, lv, reserve: lv.total - C.FIELD };
    g.wait = sites.map(() => 0);                               // 発射台ごとの、次に生えるまでの秒数
    sites.forEach((_, i) => { const s = sprout(g, i); s.state = 'stand'; s.y = s.y1; s.stand = 3 + rng() * 22; }); g.events.length = 0;
    for (let i = 0; i <= C.FIELD; i++) {
      const a = Math.PI / 2 + i / (C.FIELD + 1) * Math.PI * 2, d = i ? 60 + rng() * 125 : 170;
      let x = Math.cos(a) * d, z = Math.sin(a) * d;
      for (let k = 0; k < 30 && innerStatics.some(s => hyp(s.x - x, s.z - z) < s.r + 12); k++) { x *= .96; z *= .96; }
      join(g, x, i ? 24 + rng() * 34 : 36, z, i ? 9 : hp);
    }
    if (!demo) g.items.push({ id: g.nextId++, kind: 'rapid', x: 0, y: 36, z: 118, t: 0 });      // 出発してすぐ、正面でミサイルを拾える
    return g;
  }
  function join(g, x, y, z, hp) {
    const { rng } = g, i = g.balloons.length, b = {
      id: g.nextId++, me: i === 0, x, z, y, vx: 0, vz: 0, vy: 0, age: 0,
      heading: i ? rng() * 6.283 : 0, bank: 0, hp: i ? g.lv.hp : hp, alive: true, skin: i ? 1 + Math.floor(rng() * 7) : 0,
      cd: 0, salvo: 0, triple: 0, rapid: 0, fire: 0, vacuum: 0, shield: 0, boost: 0, slow: 0, zoneT: 0, hurt: 0, ice: 0, near: null, nx: 0, nz: 0, input: { turn: 0, climb: 0 },
      ai: { t: rng(), target: null, cruise: 24 + rng() * 30, skill: .55 + rng() * .45, wander: rng() * 6.283 },
    };
    g.balloons.push(b); return b;
  }
  // 1機落ちるたび、控えの1機が谷底から離陸してくる。多くは自機の進む先に現れる
  function takeoff(g) {
    const r = g.rng, p = me(g), front = r() < .7;
    for (let i = 0; i < 12; i++) {
      const a = front ? p.heading + (r() - .5) * 1.8 : r() * 6.283, d = front ? 75 + r() * 70 : Math.sqrt(r()) * g.zone * .85, x = front ? p.x + Math.sin(a) * d : Math.cos(a) * d, z = front ? p.z - Math.cos(a) * d : Math.sin(a) * d;
      if (hyp(x, z) > g.zone * .88 || hyp(x - p.x, z - p.z) < 60 || innerStatics.some(s => hyp(s.x - x, s.z - z) < s.r + 9) || g.balloons.some(b => b.alive && hyp(b.x - x, b.z - z) < 12)) continue;
      g.balloons = g.balloons.filter(b => b.me || b.alive); const b = join(g, x, ground(x, z) + C.FOOT + 2, z); b.age = -1.4; b.heading = Math.atan2(-x, z) + (r() - .5) * 2; g.reserve--; return;
    }
  }
  const me = g => g.balloons[0];
  // 気球の近くにある動かない岩だけを覚えておき、毎回すべてを調べずに済ませる
  function around(b) {
    if (!b.near || hyp(b.x - b.nx, b.z - b.nz) > 12) { b.nx = b.x; b.nz = b.z; b.near = innerStatics.filter(s => hyp(s.x - b.x, s.z - b.z) < s.r + 62); }
    return b.near;
  }
  const emit = (g, type, d = {}) => g.events.push({ type, ...d });
  const alive = g => g.balloons.reduce((n, b) => n + b.alive, 0);
  const left = g => g.reserve + g.balloons.reduce((n, b) => n + (b.alive && !b.me), 0);           // 残りのライバル（これから離陸する分も含む）
  const forward = b => [Math.sin(b.heading), -Math.cos(b.heading)];

  // 気球が岩に触れているか
  function touches(b, s, slack = 0) {
    const t0 = s.t0 || 0, t1 = s.t1 || 1, d = hyp(s.x - b.x, s.z - b.z), top = s.y + s.h * t1;
    if (d > s.r + C.R + 2 + slack || b.y - C.FOOT > top || b.y + C.R + slack < s.y + s.h * t0) return false;
    for (let i = 0; i <= 14; i++) {
      const t = t0 + (t1 - t0) * i / 14, y = s.y + s.h * t, gap = Math.max(0, d - s.r * profile(s.kind, t));
      if (hyp(gap, y - b.y) < C.R - .5 + slack || hyp(gap, y - b.y + 6.7) < 1 + slack) return true;
    }
    return false;
  }
  function insideRock(p, s) {
    const d = hyp(s.x - p.x, s.z - p.z), t = (p.y - s.y) / s.h;
    return d < s.r * 1.05 && t >= (s.t0 || 0) && t <= (s.t1 || 1) && d < s.r * profile(s.kind, (p.y - s.y) / s.h) + .4;
  }

  // ミサイル: 取ってから数秒だけ、近い相手へ自動で次々に飛び出し、追いかける
  const nearest = (g, b, p, range) => g.balloons.filter(o => o !== b && o.alive && hyp(o.x - p.x, o.y - p.y, o.z - p.z) < range).sort((m, n) => hyp(m.x - p.x, m.y - p.y, m.z - p.z) - hyp(n.x - p.x, n.y - p.y, n.z - p.z));
  function shoot(g, b) {
    const T = nearest(g, b, b, b.me ? C.SEEK : 80).slice(0, b.me ? 3 : 1); if (!T.length) { b.cd = .15; return; }
    for (const f of b.triple > 0 ? [-1, 0, 1] : [b.salvo % 2 ? .75 : -.75]) {
      const a = b.heading + f, v = 30; g.shots.push({ id: g.nextId++, by: b, target: T[b.salvo++ % T.length], x: b.x + Math.sin(a) * 3, y: b.y - 5, z: b.z - Math.cos(a) * 3, vx: Math.sin(a) * v + b.vx, vy: 13, vz: -Math.cos(a) * v + b.vz, t: 0, life: b.me ? C.MISSILE_LIFE : 2.4 });
    }
    b.cd = b.me ? (b.rapid > 0 ? (b.triple > 0 ? .4 : .27) : .85) : g.lv.cd;
    emit(g, 'shot', { me: b.me, x: b.x, y: b.y, z: b.z });
  }
  function steer(g, s, dt) {
    s.t += dt; if (!s.target.alive) s.target = nearest(g, s.by, s, 90)[0] || s.target;
    const sp0 = hyp(s.vx, s.vy, s.vz) || 1, sp = Math.min(s.by.me ? C.MISSILE : g.lv.speed, sp0 + 85 * dt); let x = s.vx / sp0, y = s.vy / sp0, z = s.vz / sp0;
    if (s.target.alive) { const o = s.target, dx = o.x - s.x, dy = o.y - 1 - s.y, dz = o.z - s.z, d = hyp(dx, dy, dz) || 1, k = (s.by.me ? 3.5 + s.t * 9 : g.lv.turn) * dt; x += dx / d * k; y += dy / d * k; z += dz / d * k; }   // ライバルのミサイルは曲がりが甘く、よけられる
    if (s.y < ground(s.x, s.z) + 5) y += 5 * dt;
    const n = hyp(x, y, z) || 1; s.vx = x / n * sp; s.vy = y / n * sp; s.vz = z / n * sp;
  }

  function kill(g, b, why, by) {
    if (!b.alive || g.over) return;
    b.alive = false; b.hp = 0;
    const mine = !!(by && by.me && !b.me);
    if (mine) { g.kills++; g.score += C.PTS.kill; }
    emit(g, 'down', { b, why, mine, x: b.x, y: b.y, z: b.z });
    if (b.me && !g.demo) { g.over = true; g.why = why; emit(g, 'over'); }
    else if (left(g) === 0) {
      g.over = true; g.won = me(g).alive;
      if (g.won) { g.score += C.PTS.win * g.stage; emit(g, 'win'); }
    }
  }
  function hurt(g, b, why, by, dmg = 1) {
    if (!b.alive || g.over) return;
    if (b.shield > 0) { emit(g, 'guard', { x: b.x, y: b.y, z: b.z }); return; }
    if (by && !by.me && !b.me) { if (b.hurt > 0) return; dmg *= .2; }   // ライバルどうしの落とし合いは控えめ
    b.hp -= dmg; b.hurt = .5;
    emit(g, 'hit', { b, why, x: b.x, y: b.y, z: b.z, mine: !!(by && by.me) });
    if (b.hp <= 0) kill(g, b, why, by);
  }

  // ---- ライバルの操縦 ----
  // ふだんは撃たず、体当たりもしない。アイテムを拾いに行き、ミサイルを取ったときだけ撃つ
  // o から見て b が前にいるか。ライバルが自機の後ろからぶつかってくることはない
  const ahead = (o, b) => { const [fx, fz] = forward(o), dx = b.x - o.x, dz = b.z - o.z; return dx * fx + dz * fz > .4 * hyp(dx, dz); };
  function burn(g, a, b) {
    if (!(a.fire > 0) || !b.alive || g.over) return;
    if (!b.me) return a.me ? kill(g, b, 'shot', a) : hurt(g, b, 'shot', a);
    if (ahead(b, a)) { a.fire = 0; hurt(g, b, 'shot', a, 2); }
  }
  function think(g, b, dt) {
    const a = b.ai, inp = b.input, armed = b.rapid > 0 || b.triple > 0 || b.fire > 0;
    a.t -= dt;
    if (a.t <= 0) {
      a.t = .35 + g.rng() * .4; a.target = null; a.goal = null;
      let bd = armed ? 130 : 0;
      if (armed) for (const o of g.balloons) if (o !== b && o.alive && !(b.fire > 0 && o.me && !ahead(o, b))) { const d = hyp(o.x - b.x, o.z - b.z); if (d < bd) { bd = d; a.target = o; } }
      if (!a.target) { bd = 60; for (const it of g.items) { const d = hyp(it.x - b.x, it.z - b.z); if (d < bd && Math.abs(wrap(Math.atan2(it.x - b.x, -(it.z - b.z)) - b.heading)) < 1.3) { bd = d; a.goal = it; } } }
      a.wander += (g.rng() - .5) * 1.2;
      if (g.rng() < .12) a.cruise = 22 + g.rng() * 34;
    }
    let want = a.wander, wy = a.cruise;
    const t = a.target, p = me(g);
    if (t && t.alive) {
      want = Math.atan2(t.x - b.x, -(t.z - b.z)); if (!(b.fire > 0) && hyp(t.x - b.x, t.z - b.z) < 26) want += 1.5;
      wy = clamp(t.y, 20, 62);
    } else if (a.goal && !a.goal.dead) { want = Math.atan2(a.goal.x - b.x, -(a.goal.z - b.z)); wy = a.goal.y + 1.5; }
    if (!b.me && p.alive && !(p.fire > 0) && !(b.fire > 0 && ahead(p, b)) && hyp(p.x - b.x, p.z - b.z) < 24) want = Math.atan2(b.x - p.x, -(b.z - p.z));   // 自機には寄らない
    if (hyp(b.x, b.z) > g.zone - 18) want = Math.atan2(-b.x, b.z);
    let turn = clamp(wrap(want - b.heading) * 2, -1, 1);
    const [fx, fz] = forward(b);
    let near = 12 + 26 * a.skill, dodge = 0;
    const look = (x, z, r, lo, hi) => {
      if (hi < b.y - C.FOOT - 2 || lo > b.y + 8) return;
      const dx = x - b.x, dz = z - b.z, along = dx * fx + dz * fz, side = -dx * fz + dz * fx;
      if (along < -2 || along > near || Math.abs(side) > r + 7.5) return;
      near = along; dodge = side > 0 ? -1 : 1;
    };
    for (const s of around(b)) look(s.x, s.z, s.r, s.y, s.y + s.h * s.t1);
    for (const s of g.rocks) {
      if (s.state === 'fly') { if (s.v < 4) look(s.tx, s.tz, s.r + 1, s.ty, 99); }
      else if (hard(s)) look(s.x, s.z, s.r, s.y + s.h * s.t0, s.y + s.h);
    }
    if (dodge) turn = dodge;
    inp.turn = turn;
    inp.climb = clamp((wy - b.y) / 5, -1, 1);
  }

  function fly(g, b, dt) {
    const inp = b.input;
    b.bank += (inp.turn - b.bank) * Math.min(1, 6 * dt);
    b.heading = wrap(b.heading + b.bank * C.TURN * dt);
    const [fx, fz] = forward(b), k = Math.min(1, 4 * dt);
    // 前へは自動で進み、左右はそのまま横へ動きながら少しずつ向きも変わる
    const sp = C.SPEED * (b.slow > 0 ? .35 : b.boost > 0 ? 1.8 : b.fire > 0 ? 1.4 : 1), st = b.bank * C.STRAFE * (b.slow > 0 ? .5 : b.boost > 0 ? 1.3 : 1);
    b.vx += (fx * sp - fz * st - b.vx) * k; b.vz += (fz * sp + fx * st - b.vz) * k;
    b.vy += (inp.climb * C.CLIMB - b.vy) * Math.min(1, 4.5 * dt);
    b.age += dt; b.x += (b.vx + (g.wx || 0)) * dt; b.y += b.vy * dt; b.z += (b.vz + (g.wz || 0)) * dt;
    const lo = ground(b.x, b.z) + C.FOOT + 2;                  // 地面はふわりと受け止める
    if (b.y < lo) { b.y += (lo - b.y) * Math.min(1, 10 * dt); b.vy = Math.max(b.vy, 0); }
    if (b.y > C.CEIL) { b.y = C.CEIL; b.vy = Math.min(b.vy, 0); }
  }

  // ---- 奇岩: 根元のてっぺんに生える → ゴロゴロ揺れる → 発射 → どこかに落ちる → また生える ----
  // 位置は岩全体の根元 y と高さ h で持ち、t0〜t1 の範囲だけが実体
  function sprout(g, i) {
    const o = sites[i], more = g.weather.rocks || {}, odds = ROCKS.map(k => k[1] + (more[k[0]] || 0)); let roll = g.rng() * odds.reduce((a, b) => a + b); const kind = (ROCKS.find((k, n) => (roll -= odds[n]) < 0) || ROCKS[0])[0], gy = o.y + o.h * CUT;
    const s = { id: g.nextId++, site: i, kind, x: o.x, z: o.z, gy, state: 'grow', t: 0, v: 0, stand: (3 + g.rng() * 6) * g.lv.stand, seed: o.seed };
    if (kind === 'soft') Object.assign(s, { r: o.r * .86, h: o.r * 1.9, t0: 0, t1: 1, y1: gy - .8 });
    else Object.assign(s, { r: o.r, h: o.h, t0: CUT, t1: 1, y1: o.y });
    s.y = s.y1 - s.h * (1 - s.t0); g.rocks.push(s); emit(g, 'grow', { s, x: s.x, y: gy, z: s.z }); return s;
  }
  // 落下地点を決め、そこへ届く初速を与える
  function aim(g, s) {
    const r = g.rng, y0 = s.y + s.h * s.t0, L = g.balloons.filter(b => b.alive), p = r() < g.lv.aim && me(g).alive ? me(g) : L[Math.floor(r() * L.length)];
    for (let i = 0; i < 16; i++) {
      let x, z;
      if (p && i < 8 && r() < .7) {                            // だれかの数秒先に落ちる
        const [fx, fz] = forward(p), a = 45 + r() * 40, k = (r() - .5) * 36; x = p.x + fx * a - fz * k; z = p.z + fz * a + fx * k;
      } else { const a = r() * 6.283, d = 30 + r() * 80; x = s.x + Math.cos(a) * d; z = s.z + Math.sin(a) * d; }
      const d = hyp(x - s.x, z - s.z);
      if (i < 15 && (d > 150 || d < 24 || hyp(x, z) > g.zone || innerStatics.some(o => hyp(o.x - x, o.z - z) < o.r + s.r))) continue;
      if (d > 150) { x = s.x + (x - s.x) / d * 60; z = s.z + (z - s.z) / d * 60; }
      const drop = y0 - ground(x, z), T = (C.LAUNCH + Math.sqrt(C.LAUNCH ** 2 + 2 * C.GRAV * drop)) / C.GRAV;
      Object.assign(s, { v: C.LAUNCH, vx: (x - s.x) / T, vz: (z - s.z) / T, tx: x, tz: z, ty: ground(x, z), T }); return;
    }
  }
  function coins(g, s) {
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; g.items.push({ id: g.nextId++, kind: 'coin', x: s.x + Math.cos(a) * 15, z: s.z + Math.sin(a) * 15, y: s.fy + s.h * .85 + (i % 2 ? 3 : -3), t: 0 }); }
  }
  // 紫: いちばん高いところで割れ、5つの破片になって降る
  function split(g, s) {
    s.dead = true; emit(g, 'split', { s, x: s.x, y: s.y + s.h * .85, z: s.z });
    const top = s.y + s.h * s.t0, a0 = g.rng() * 6.283;
    for (let i = 0; i < 5; i++) {
      const a = a0 + i * 1.2566, d = 16 + g.rng() * 16, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, k = .5, v = 8, h = s.h * k;
      const T = (v + Math.sqrt(v * v + 2 * C.GRAV * (top - ground(x, z)))) / C.GRAV;
      g.rocks.push({ ...s, id: g.nextId++, dead: false, shard: true, r: s.r * k, h, y: top - h * s.t0, v, vx: (x - s.x) / T, vz: (z - s.z) / T, tx: x, tz: z, ty: ground(x, z), T, t: 0, site: -1 });
    }
  }
  // 着地。赤は爆発、青は周りを凍らせる
  function impact(g, s) {
    const y = ground(s.x, s.z); s.dead = true; emit(g, 'crash', { s, x: s.x, y, z: s.z });
    const hit = R => g.balloons.filter(b => b.alive && hyp(b.x - s.x, b.y - y - 8, b.z - s.z) < R);
    if (s.kind === 'red') hit(C.RED_R).forEach(b => hurt(g, b, 'rock'));
    if (s.kind === 'blue') hit(C.BLUE_R).forEach(b => chill(b));
  }
  function chill(b) { if (b.shield > 0) return; if (b.me) b.slow = C.SLOW; else b.ice = C.FREEZE; }
  function moveRock(g, s, dt) {
    s.t += dt;
    const next = st => { s.state = st; s.t = 0; emit(g, st, { s, x: s.x, y: s.gy, z: s.z }); };
    if (s.state === 'grow') {
      const p = Math.min(1, s.t / C.GROW); s.y = s.y1 - s.h * (1 - s.t0) * (1 - p * p * (3 - 2 * p));
      if (p >= 1) next('stand');
    } else if (s.state === 'stand') { if (s.t >= s.stand) next('rumble'); }
    else if (s.state === 'rumble') {
      if (s.t < C.RUMBLE) return;
      if (s.kind === 'gold') { s.fy = s.y + 20; next('float'); coins(g, s); } else { aim(g, s); next('fly'); }
    } else if (s.state === 'float') {                           // 黄金は落ちずに宙へ漂う
      s.y += (s.fy + Math.sin(s.t * 1.6) * 1.2 - s.y) * Math.min(1, 1.6 * dt); if (s.t > C.FLOAT) s.dead = true;
    } else {                                                    // ただの岩とソフトクリームは弧を描いて落ちる
      s.v -= C.GRAV * dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.v * dt;
      if (s.kind === 'purple' && !s.shard && s.v < 6) return split(g, s);
      const land = s.v < 0 && s.y + s.h * s.t0 <= ground(s.x, s.z), p = me(g);
      if (land) impact(g, s);
      if (p.alive && !g.over && s.v < 0) {                      // ぎりぎりでよけたらボーナス
        const top = s.y + s.h * s.t1; if (!s.near && s.y + s.h * s.t0 < p.y + C.R && top > p.y - C.FOOT && hyp(s.x - p.x, s.z - p.z) < s.r + C.R + 9) s.near = 1;
        if (s.near === 1 && (land || top < p.y - C.FOOT)) { s.near = 2; g.score += C.PTS.near; emit(g, 'near', { x: s.x, y: p.y, z: s.z }); }
      }
    }
  }

  // ---- 取った瞬間に発動するアイテム（ライバルも拾って使う） ----
  function dropItem(g) {
    const r = g.rng, p = me(g);
    for (let i = 0; i < 10; i++) {
      let x, z;
      if (r() < .5) { const a = p.heading + (r() - .5) * 1.6, d = 55 + r() * 70; x = p.x + Math.sin(a) * d; z = p.z - Math.cos(a) * d; }
      else { const a = r() * 6.283, d = Math.sqrt(r()) * g.zone * .9; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      if (hyp(x, z) > g.zone * .92 || innerStatics.some(s => hyp(s.x - x, s.z - z) < s.r + 7)) continue;
      if (g.items.some(o => hyp(o.x - x, o.z - z) < 24)) continue;
      g.items.push({ id: g.nextId++, kind: ITEM_POOL[Math.floor(r() * ITEM_POOL.length)], x, z, y: ground(x, z) + 16 + r() * 28, t: 0 });
      return;
    }
  }
  // コイン・お守りなど。空中に漂い、触れた瞬間に効く
  function useItem(g, b, it) {
    if (it.kind === 'coin') { if (b.me) g.score += C.PTS.coin; }
    if (it.kind === 'rapid') { b.rapid = C.RAPID; b.cd = 0; }
    if (it.kind === 'shield') b.shield = C.SHIELD;
    if (it.kind === 'boost') b.boost = C.BOOST;
    if (it.kind === 'freeze') for (const o of g.balloons) if (o !== b && o.alive && !(o.me && hyp(o.x - b.x, o.z - b.z) > 70)) chill(o);
    if (it.kind === 'fire') b.fire = C.FIRE;
    if (it.kind === 'vacuum') {                                 // まわりにも吸い込む物をばらまく
      b.vacuum = C.VACUUM;
      for (let i = 0; i < 6; i++) { const a = b.heading + (g.rng() - .5) * 4, d = 34 + g.rng() * 34, x = b.x + Math.sin(a) * d, z = b.z - Math.cos(a) * d; g.items.push({ id: g.nextId++, kind: i % 3 ? 'coin' : ['rapid', 'fire', 'thunder', 'shield', 'blast'][Math.floor(g.rng() * 5)], x, z, y: Math.max(ground(x, z) + 12, b.y + (g.rng() - .5) * 24), t: 0 }); }
    }
    emit(g, 'item', { kind: it.kind, b, me: b.me, x: it.x, y: it.y, z: it.z });
    if (it.kind === 'thunder') for (const o of nearest(g, b, b, 130).filter(o => !o.me).slice(0, 3)) { emit(g, 'bolt', { x: o.x, y: o.y, z: o.z }); hurt(g, o, 'shot', b, 9); if (g.over) return; }
    if (it.kind === 'blast') {
      for (const s of g.rocks) if ((hard(s) || s.state === 'fly') && hyp(s.x - b.x, s.z - b.z) < C.BLAST_R) smash(g, s);
      for (const o of g.balloons) if (o !== b && o.alive && hyp(o.x - b.x, o.y - b.y, o.z - b.z) < C.BLAST_R * .55) hurt(g, o, 'shot', b, 2);
    }
  }
  function smash(g, s) { s.dead = true; emit(g, 'smash', { s, x: s.x, y: Math.max(s.gy, s.y + s.h * ((s.t0 || 0) + (s.t1 || 1)) / 2), z: s.z }); }

  // 墜落したその場の近くで復活する。残りの数やスコアはそのまま、体力は満タンで、しばらくお守りが効く
  function revive(g) {
    const b = me(g); let x = b.x, z = b.z; const far = hyp(x, z), max = g.zone * .7; if (far > max) { x *= max / far; z *= max / far; }
    for (let i = 0; i < 60 && innerStatics.some(s => hyp(s.x - x, s.z - z) < s.r + 14); i++) { const a = i * 2.4, d = 4 + i * 1.6; x = b.x * Math.min(1, max / (far || 1)) + Math.cos(a) * d; z = b.z * Math.min(1, max / (far || 1)) + Math.sin(a) * d; }
    Object.assign(b, { x, z, y: Math.max(42, ground(x, z) + 22), vx: 0, vy: 0, vz: 0, bank: 0, heading: Math.atan2(-x, z), alive: true, hp: C.PLAYER_HP, shield: C.SHIELD, slow: 0, zoneT: 0, hurt: 0, cd: 0, age: 0, input: { turn: 0, climb: 0 } });
    g.over = false; g.why = ''; g.shots = []; g.events.length = 0;
  }

  function step(g, dt) {
    g.time += dt;
    for (const s of [...g.rocks]) moveRock(g, s, dt);
    g.rocks = g.rocks.filter(s => !s.dead);
    if (g.over) { if (g.won) { const b = me(g); b.input = { turn: 0, climb: .7 }; b.slow = 0; fly(g, b, dt); } else for (const b of g.balloons) if (b.alive && !(b.ice > 0)) { b.x += b.vx * dt; b.z += b.vz * dt; } return; }   // 自機の墜落中も、まわりは飛び続ける

    if (g.reserve > 0 && g.balloons.length - 1 - g.balloons.filter(b => !b.alive).length < C.FIELD && (g.joinT = (g.joinT || 0) - dt) <= 0) { g.joinT = .25; takeoff(g); }
    // 砂嵐は、残りの気球が減るか時間がたつと迫ってくる。最後の数機を探し回らずに済む
    const close = Math.max(clamp((g.time - C.ZONE_WAIT) / g.lv.zone, 0, 1), clamp(1 - left(g) / C.FIELD, 0, 1) * .8), z1 = C.ARENA - (C.ARENA - C.ZONE_MIN) * close; g.zone += clamp(z1 - g.zone, -5 * dt, 0);
    const W = g.weather; if (W.wind) { g.wx = Math.cos(g.time * .07 + 1) * W.wind; g.wz = Math.sin(g.time * .07 + 1) * W.wind; }
    if (W.bolt && (g.boltT -= dt) <= 0) {                       // 雷雨: 立っている奇岩に雷が落ち、すぐに転がり出す
      g.boltT = W.bolt * (.7 + g.rng() * .6); const L = g.rocks.filter(s => s.state === 'stand' && hyp(s.x - me(g).x, s.z - me(g).z) < 140), s = L[Math.floor(g.rng() * L.length)];
      if (s) { s.stand = s.t; emit(g, 'bolt', { x: s.x, y: s.y + s.h, z: s.z }); }
    }
    const busy = new Set(g.rocks.filter(s => s.state !== 'fly' && s.state !== 'float').map(s => s.site));
    for (let i = 0; i < sites.length; i++) {
      if (busy.has(i)) { g.wait[i] = 0; continue; }
      if (!g.wait[i]) g.wait[i] = Math.max(1.5, 5 - g.time * .03) * (.6 + g.rng() * .8) * g.lv.wait * (.55 + .45 * left(g) / g.lv.total);     // 残りが減るほど激しくなる
      if ((g.wait[i] -= dt) <= 0) { g.wait[i] = 0; if (hyp(sites[i].x, sites[i].z) < g.zone + 45) sprout(g, i); }
    }

    if (g.items.filter(i => i.kind !== 'coin').length < g.lv.items && (g.itemT -= dt) <= 0) { dropItem(g); g.itemT = g.time < 2 ? 0 : .7; }
    if ((g.rushT -= dt) <= 0) {                                 // ときどき、近くの奇岩がいっせいにゴロゴロして次々降ってくる
      g.rushT = g.lv.rush; const p = me(g), L = g.rocks.filter(s => s.state === 'stand' && s.kind !== 'gold').sort((a, b) => hyp(a.x - p.x, a.z - p.z) - hyp(b.x - p.x, b.z - p.z)).slice(0, g.lv.rushN);
      L.forEach((s, i) => { s.stand = s.t + i * .3; }); if (L.length) emit(g, 'rush');
    }
    for (const it of g.items) {
      it.t += dt;
      const v = g.balloons.find(b => b.alive && b.vacuum > 0 && hyp(it.x - b.x, it.y - b.y, it.z - b.z) < C.SUCK);
      if (v) { const dx = v.x - it.x, dy = v.y - 4 - it.y, dz = v.z - it.z, d = hyp(dx, dy, dz) || 1, k = Math.min(1, (28 + 900 / (d + 6)) * dt / d); it.x += dx * k - dz * k * .45; it.y += dy * k; it.z += dz * k + dx * k * .45; it.suck = true; } else it.suck = false;
      const p = it.t > .4 && g.balloons.find(b => b.alive && hyp(it.x - b.x, it.z - b.z) < (b.me ? 6.5 : 5) && it.y - b.y < 7.5 && b.y - it.y < 11);
      if (p) { it.dead = true; useItem(g, p, it); if (g.over) return; }
      else if (it.t > 28 || hyp(it.x, it.z) > g.zone) it.dead = true;
    }
    g.items = g.items.filter(i => !i.dead);

    for (const b of g.balloons) {
      if (!b.alive) continue;
      if (b.ice > 0) { b.ice -= dt; b.vx = b.vy = b.vz = 0; b.hurt = Math.max(0, b.hurt - dt); continue; }
      for (const k of ['triple', 'rapid', 'fire', 'vacuum', 'shield', 'boost', 'slow']) b[k] = Math.max(0, b[k] - dt);
      b.cd -= dt; b.hurt = Math.max(0, b.hurt - dt);
      if (!b.me || g.demo) think(g, b, dt);
      fly(g, b, dt);
      if ((b.rapid > 0 || b.triple > 0) && b.cd <= 0) shoot(g, b);

      if (hyp(b.x, b.z) > g.zone) {
        if ((b.zoneT += dt) >= C.ZONE_TICK) { b.zoneT = 0; hurt(g, b, 'storm'); }
      } else b.zoneT = Math.max(0, b.zoneT - dt);

      // 立っている岩: お守りの間は弾かれるだけ、それ以外は即墜落
      const wall = b.alive && around(b).find(s => touches(b, s));
      if (wall) {
        if (b.shield > 0) {
          const d = hyp(b.x - wall.x, b.z - wall.z) || 1;
          b.x += (b.x - wall.x) / d * 30 * dt; b.z += (b.z - wall.z) / d * 30 * dt; b.y += 24 * dt; b.shield = Math.max(b.shield, .3);
        } else kill(g, b, 'rock');
      }
      for (const s of g.rocks) {
        if (!b.alive || s.dead) continue;
        if (hard(s) || s.state === 'fly') { if (touches(b, s)) b.shield > 0 ? smash(g, s) : kill(g, b, 'rock'); }
        else if (touches(b, s, 1.6)) {
          s.dead = true;
          const full = b.me ? C.PLAYER_HP : g.lv.hp;
          if (s.kind === 'gold') { b.triple = C.TRIPLE; b.cd = 0; } else b.hp = s.kind === 'green' ? full : Math.min(b.hp + 1, full);
          if (b.me) g.score += C.PTS[s.kind];
          emit(g, 'take', { s, me: b.me, kind: s.kind, x: s.x, y: Math.max(s.gy, s.y + s.h * .6), z: s.z });
        }
      }
      if (g.over) return;
    }

    // ライバルどうしは弾み合う。自機は押されず、相手だけがよける
    const L = g.balloons;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = hyp(dx, dy, dz) || 1, o = C.R * 2 - d;
      if (d < C.R * 2 + (a.me && a.fire > 0 ? 4 : 1)) { burn(g, a, b); burn(g, b, a); if (g.over) return; if (!a.alive || !b.alive) continue; }
      if (o <= 0) continue;
      const k = o / d * (a.me ? 1 : .5), v = 9 / d;               // 自機は必ず a 側（先頭）にいる
      b.x += dx * k; b.y += dy * k; b.z += dz * k; b.vx += dx * v; b.vz += dz * v;
      if (!a.me) { a.x -= dx * k; a.y -= dy * k; a.z -= dz * k; a.vx -= dx * v; a.vz -= dz * v; }
    }

    for (const s of g.shots) {
      s.life -= dt; steer(g, s, dt);
      for (let i = 0; i < 2 && s.life > 0; i++) {
        s.x += s.vx * dt / 2; s.y += s.vy * dt / 2; s.z += s.vz * dt / 2;
        const t = L.find(b => b.alive && b !== s.by && (hyp(b.x - s.x, b.y - s.y, b.z - s.z) < C.R + .4 || hyp(b.x - s.x, b.y - 6.7 - s.y, b.z - s.z) < 1.6));
        if (t) { s.life = 0; hurt(g, t, 'shot', s.by, s.by.me ? 2 : 1); }
        const rock = !t && g.rocks.find(r => !r.dead && insideRock(s, r));
        if (rock && hard(rock)) { s.life = 0; smash(g, rock); }        // 奇岩に当たれば砕く
        else if (!t && (innerStatics.some(r => insideRock(s, r)) || s.y < ground(s.x, s.z))) { s.life = 0; emit(g, 'spark', { x: s.x, y: s.y, z: s.z }); }
      }
      if (g.over) break;
    }
    g.shots = g.shots.filter(s => s.life > 0);
  }

  return { C, CUT, ITEM_KINDS, ROCKS, level, WEATHER, left, hard, clamp, smooth, wrap, seeded, noise, fbm, ground, profile, statics, sites, create, me, alive, forward, touches, sprout, step, revive };
})();
if (typeof module !== 'undefined') module.exports = Sim;
