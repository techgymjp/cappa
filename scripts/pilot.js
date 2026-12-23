// 難しさの調整用: node scripts/pilot.js 回数 ステージ…（例: node scripts/pilot.js 24 1 2 3）
// 数秒先を読んでよけ、攻撃アイテムを拾いに行く自動操縦。人の遅れとして 0.2 秒ごとにしか判断しない
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'); const file = process.env.SIM || require('path').join(__dirname, '../js/sim.js'), Sim = require(file), { C } = Sim;
const T = [.5, 1, 1.5, 2, 2.6], opts = []; for (const u of [-1, 0, 1]) for (const c of [-1, 0, 1]) opts.push([u, c]);
function decide(g, r) {
  const b = Sim.me(g), [fx, fz] = Sim.forward(b); let best = -1e9, pick = [0, 0];
  const st = Sim.statics.filter(s => Math.hypot(s.x - b.x, s.z - b.z) < s.r + 75), rk = g.rocks.filter(s => (s.state === 'fly' || Sim.hard(s)) && Math.hypot(s.x - b.x, s.z - b.z) < 110), want = { rapid: 1.6, fire: 1.1, thunder: 1.5, blast: .9, vacuum: 1.3, shield: 1.1, boost: .1, freeze: .6, coin: .2 };
  const L = g.items.map(i => { const dx = i.x - b.x, dz = i.z - b.z, d = Math.hypot(dx, dz), al = (dx * fx + dz * fz) / (d || 1); return { x: i.x, y: i.y, z: i.z, v: (want[i.kind] || 0) * (al > -.2 ? 1 : .3) / (d + 25) }; }); for (const s of g.rocks) if (!Sim.hard(s) && s.state !== 'fly' && s.kind !== 'soft') { const d = Math.hypot(s.x - b.x, s.z - b.z); L.push({ x: s.x, y: s.y + s.h * .8, z: s.z, v: ((s.kind === 'gold') ? 1.6 : s.kind === 'green' ? 2 * (1 - b.hp / C.PLAYER_HP) : 0) / (d + 25) }); }
  L.sort((m, n) => n.v - m.v); const goal = L[0];
  for (const [u, c] of opts) {
    let v = r() * .3, h = b.heading, x = b.x, z = b.z, y = b.y, t0 = 0;
    for (const t of T) {
      const dt = t - t0; t0 = t; h += u * C.TURN * dt; const sx = Math.sin(h), sz = -Math.cos(h); x += (sx * C.SPEED - sz * u * C.STRAFE) * dt; z += (sz * C.SPEED + sx * u * C.STRAFE) * dt; y = Math.min(C.CEIL, Math.max(Sim.ground(x, z) + 10, y + c * C.CLIMB * dt)); const w = 3 - t * .7;
      if (Math.hypot(x, z) > g.zone - 8) v -= 6;
      const near = (px, pz, r, lo, hi) => { const d = Math.hypot(px - x, pz - z) - r - 5.5; if (d < 4 && lo < y + 6 && hi > y - 10) v -= (d < 0 ? 40 : 6) * w; };
      for (const s of st) near(s.x, s.z, s.r, s.y, s.y + s.h * s.t1);
      for (const s of rk) { if (s.state === 'fly') { const yy = s.y + s.v * t - C.GRAV * t * t / 2; near(s.x + s.vx * t, s.z + s.vz * t, s.r, yy + s.h * s.t0 - 4, yy + s.h * s.t1 + 4); } else near(s.x, s.z, s.r, s.y + s.h * s.t0, s.y + s.h); }
      for (const m of g.shots) if (!m.by.me && m.target === b) { const d = Math.hypot(m.x + m.vx * t - x, m.y + m.vy * t - y, m.z + m.vz * t - z); if (d < 14) v -= (14 - d) * w * .4; }
      if (!(b.fire > 0)) for (const o of g.balloons) if (o !== b && o.alive && o.fire > 0 && Math.hypot(o.x - x, o.z - z) < 14 && Math.abs(o.y - y) < 12) v -= 8 * w;
    }
    if (goal) v -= Math.hypot(goal.x - x, (goal.y - y) * 1.2, goal.z - z) * .18;
    if (v > best) { best = v; pick = [u, c]; }
  }
  b.input = { turn: pick[0], climb: pick[1] };
}
function match(stage, seed) {
  const g = Sim.create({ rng: Sim.seeded(seed), stage, hp: C.PLAYER_HP }), r = Sim.seeded(seed + 999), why = []; let t = 0, k = 0, hits = 0;
  while (!g.over && t < 400) { if (k-- <= 0) { decide(g, r); k = 12; } Sim.step(g, 1 / 60); t += 1 / 60; for (const e of g.events) if (e.type === 'hit' && e.b.me) hits++; g.events.length = 0; }
  return { stage, win: g.won, t, left: Sim.left(g), why: g.won ? '' : g.why || 'time', hits };
}
if (!isMainThread) parentPort.postMessage(workerData.map(([a, b]) => match(a, b)));
else (async () => { const N = +process.argv[2], jobs = process.argv.slice(3).flatMap(s => Array.from({ length: N }, (_, i) => [+s, i + 1])), n = Math.max(1, require('os').availableParallelism() - 1); const out = (await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, ng) => new Worker(__filename, { workerData: jobs.filter((_, i) => i % n === k) }).on('message', ok).on('error', ng))))).flat();
  for (const s of process.argv.slice(3)) { const m = out.filter(o => o.stage === +s), a = f => (m.reduce((q, o) => q + f(o), 0) / m.length).toFixed(1), w = {}; m.forEach(o => { if (o.why) w[o.why] = (w[o.why] || 0) + 1; }); console.log('ステージ', s, '勝率', Math.round(m.filter(o => o.win).length / m.length * 100) + '%', '平均', a(o => o.t) + '秒', '残り', a(o => o.left), '被弾', a(o => o.hits), JSON.stringify(w)); } })();
