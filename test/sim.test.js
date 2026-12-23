// 実行: node --test
const test = require('node:test'), assert = require('node:assert');
const Sim = require('../js/sim.js'), { C } = Sim, dt = 1 / 60;
const run = (g, sec, input) => { for (let i = 0; i < sec * 60 && !g.over; i++) { if (input) input(g); Sim.step(g, dt); } return g; };
const lone = () => { const g = Sim.create({ rng: Sim.seeded(5) }); g.rocks = []; g.items = []; g.wait = g.wait.map(() => 1e9); g.itemT = 1e9; g.reserve = 0; g.boltT = 1e9; g.balloons.slice(2).forEach(b => b.alive = false); return g; };
const rockAt = (b, kind) => ({ id: 999, kind, x: b.x, z: b.z, r: 6, h: 26, gy: 0, y: b.y - 18, t0: 0, t1: 1, state: 'stand', stand: 99, t: 0, v: 0, seed: 0 });

test('ただの岩は即ゲームオーバー、ソフトクリームと黄金はボーナス', () => {
  for (const kind of ['rock', 'soft', 'gold']) {
    const g = lone(), b = Sim.me(g); b.hp = 3; g.rocks.push(rockAt(b, kind)); Sim.step(g, dt);
    assert.equal(g.over, kind === 'rock');
    if (kind !== 'rock') assert.equal(g.score, C.PTS[kind]);
    if (kind === 'soft') assert.equal(b.hp, 4);
    if (kind === 'gold') assert.ok(b.triple > 0);
  }
});
test('奇岩は生える→立つ→揺れる→発射→落ちる、を同じ根元のてっぺんで繰り返す', () => {
  const g = Sim.create({ rng: Sim.seeded(2) }), n = {}, first = {};
  for (let i = 0; i < 60 * 70; i++) {
    g.balloons.forEach(b => { b.alive = true; b.hp = 5; b.shield = 9; b.zoneT = 0; }); Sim.step(g, dt);
    for (const e of g.events) { n[e.type] = (n[e.type] || 0) + 1; if (e.type === 'grow') { first[e.s.site] = (first[e.s.site] || 0) + 1; assert.ok(Math.abs(e.y - (Sim.sites[e.s.site].y + Sim.sites[e.s.site].h * Sim.CUT)) < .01); } }
    g.events.length = 0;
  }
  for (const k of ['grow', 'stand', 'rumble', 'fly', 'crash', 'float']) assert.ok(n[k] > 0, k);
  assert.ok(Object.values(first).some(v => v >= 2), '生え直す');
});
// 指定した種類の奇岩を発射台0に生やして飛ばす
const launch = kind => {
  const g = lone(); g.balloons[1].alive = true; let s; for (let k = 0; !s || s.kind !== kind; k++) { g.rng = Sim.seeded(k); g.rocks = []; s = Sim.sprout(g, 0); }
  s.stand = 0; g.keep = () => { Object.assign(g.balloons[0], { x: 0, z: 190, y: 77, zoneT: 0 }); Object.assign(g.balloons[1], { x: -190, z: 0, y: 77, hp: 3, zoneT: 0 }); }; return [g, s];
};
test('奇岩の色ごとの役割', () => {
  for (const kind of ['rock', 'soft', 'red', 'blue']) {
    const [g, s] = launch(kind); run(g, C.GROW + C.RUMBLE + 1, g.keep); assert.equal(s.state, 'fly'); run(g, 8, g.keep);
    assert.ok(s.dead); assert.ok(Math.hypot(s.x - s.tx, s.z - s.tz) < 4, '予定の場所に落ちる');
  }
  const near = kind => { const [g, s] = launch(kind), b = g.balloons[0]; while (!s.dead && !g.over) { g.keep(); if (s.state === 'fly') Object.assign(b, { x: s.tx + 20, z: s.tz, y: s.ty + 14 }); Sim.step(g, dt); } return b; };
  assert.equal(near('rock').hp, C.PLAYER_HP); assert.equal(near('red').hp, C.PLAYER_HP - 1); assert.ok(near('blue').slow > 0);
  const [p, ps] = launch('purple'); run(p, C.GROW + C.RUMBLE + 3.2, p.keep); assert.ok(ps.dead); assert.equal(p.rocks.filter(r => r.shard).length, 5);
  const [o, os] = launch('gold'); run(o, C.GROW + C.RUMBLE + 6, o.keep); assert.equal(os.state, 'float'); assert.equal(o.items.filter(i => i.kind === 'coin').length, 6);
  const h = lone(), hb = Sim.me(h); hb.hp = 1; h.rocks.push(rockAt(hb, 'green')); Sim.step(h, dt); assert.equal(hb.hp, C.PLAYER_HP, '緑は触れると満タン');
});
test('だれも素手では撃たず、自機を押しもしない。ミサイルは取った数秒だけ自動で飛び、追いかけて当たる', () => {
  const g = lone(), [b, r] = g.balloons; r.alive = true;
  const pin = () => { Object.assign(b, { x: 0, z: 100, y: 60, zoneT: 0 }); Object.assign(r, { x: 45, z: 60, y: 55, zoneT: 0 }); };
  for (let i = 0; i < 180; i++) { pin(); Sim.step(g, dt); } assert.equal(g.shots.length, 0); assert.equal(b.hp, C.PLAYER_HP);
  r.hp = 99; b.rapid = C.RAPID; let n = 0; for (let i = 0; i < 60 * (C.RAPID + 1); i++) { pin(); Sim.step(g, dt); n += g.events.filter(e => e.type === 'shot').length; g.events.length = 0; }
  assert.ok(n > 20 && n < 40, '連射 ' + n); assert.ok(r.hp < 99 - n, '半分以上は当たる'); assert.equal(b.rapid, 0); const m = n; for (let i = 0; i < 60; i++) { pin(); Sim.step(g, dt); n += g.events.filter(e => e.type === 'shot').length; } assert.equal(n, m, '時間が過ぎたら止まる');
  r.rapid = 5; r.cd = 0; g.shots = []; pin(); Sim.step(g, dt); assert.ok(g.shots.length > 0);
  const h = lone(), [p, q] = h.balloons; q.alive = true; Object.assign(q, { x: p.x + 1, y: p.y, z: p.z + 6 }); const x = p.x; Sim.step(h, dt); assert.ok(Math.abs(p.x - x) < .01);
});
test('落下物に当たるとソフトクリームでもゲームオーバー', () => {
  for (const kind of ['rock', 'soft']) {
    const g = lone(), b = Sim.me(g), s = { ...rockAt(b, kind), state: 'fly', t0: .7, vx: 0, vz: 0, v: -10, tx: b.x, tz: b.z };
    s.y = b.y + 12 - s.h * s.t0; g.rocks.push(s); run(g, 2, () => { b.vx = b.vz = 0; s.x = b.x; s.z = b.z; }); assert.ok(g.over); assert.equal(g.why, 'rock');
  }
});
test('残りの1機をミサイルで落とすとゲームクリア', () => {
  const g = lone(), [b, r] = g.balloons;
  run(g, 20, () => { Object.assign(b, { zoneT: 0, x: 0, z: 40, y: 60, heading: 0 }); Object.assign(r, { x: 0, z: 0, y: 60, cd: 9 }); b.rapid = 5; });
  assert.ok(g.won); assert.equal(g.kills, 1); assert.equal(g.score, C.PTS.kill + C.PTS.win * g.stage);
});
test('炎: 触れたライバルは爆発。ライバルの炎は前からだけ当たり、後ろからは当たらない', () => {
  const put = (mine, dz) => { const g = lone(), [b, r] = g.balloons; r.alive = true; g.balloons[2].alive = true; Object.assign(b, { x: 0, z: 60, y: 60, heading: 0 }); Object.assign(r, { x: 0, z: 60 + dz, y: 60 }); (mine ? b : r).fire = 5; Sim.step(g, dt); return [g, b, r]; };
  const [g, , r] = put(true, -9); assert.ok(!r.alive); assert.equal(g.kills, 1);
  assert.equal(put(false, -8)[1].hp, C.PLAYER_HP - 2); assert.equal(put(false, 8)[1].hp, C.PLAYER_HP);
});
test('掃除機はまわりのアイテムを吸い込み、雷は近くの3機に落ちる', () => {
  const g = lone(), b = Sim.me(g); Object.assign(b, { x: 0, z: 0, y: 60 }); g.items = [0, 1, 2, 3].map(i => ({ id: 900 + i, kind: 'coin', x: 40 * Math.cos(i * 1.57), z: 40 * Math.sin(i * 1.57), y: 60, t: 1 })); b.vacuum = C.VACUUM; run(g, 3, () => { b.x = b.z = 0; b.y = 60; }); assert.equal(g.score, 4 * C.PTS.coin);
  const h = lone(), p = Sim.me(h); h.balloons.slice(1, 7).forEach((o, i) => Object.assign(o, { alive: true, x: p.x + 20 + i * 9, z: p.z, y: p.y })); h.items.push({ id: 1, kind: 'thunder', x: p.x, y: p.y, z: p.z, t: 1 }); Sim.step(h, dt); assert.equal(h.kills, 3);
});
test('落下物をぎりぎりでよけるとボーナス', () => {
  const g = lone(), b = Sim.me(g); Object.assign(b, { x: 0, z: 0, y: 60 }); g.rocks.push({ ...rockAt(b, 'rock'), state: 'fly', x: 15, z: 0, vx: 0, vz: 0, v: -10, y: 80, tx: 15, tz: 0 }); run(g, 3, () => { b.x = b.z = 0; b.y = 60; }); assert.ok(!g.over); assert.equal(g.score, C.PTS.near);
});
test('次のステージはスコアと体力を引き継ぎ、だんだん難しくなる', () => {
  const g = Sim.create({ stage: 4, score: 1200, kills: 7, hp: 3 }); assert.deepEqual([g.stage, g.score, g.kills, Sim.me(g).hp, Sim.left(g)], [4, 1200, 7, 3, g.lv.total]);
  for (let s = 1; s < 12; s++) { const a = Sim.level(s), b = Sim.level(s + 1); assert.ok(b.wait < a.wait && b.aim > a.aim && b.rush < a.rush && b.turn > a.turn && b.cd < a.cd && b.items <= a.items && b.hp >= a.hp && b.total >= a.total); } assert.equal(Sim.level(20).total, 200);
});
test('落とすそばから控えが離陸し、全機を落とすまで終わらない', () => {
  const g = Sim.create({ rng: Sim.seeded(3) }), total = g.lv.total; let n = 0;
  for (let i = 0; i < 60 * 200 && !g.over; i++) { Object.assign(Sim.me(g), { hp: 5, shield: 9, zoneT: 0 }); if (i % 20 === 0) { const b = g.balloons.find(b => b.alive && !b.me); if (b) { b.shield = 0; b.hp = .1; g.shots.push({ id: 1e6 + i, by: Sim.me(g), target: b, t: 0, life: 1, x: b.x, y: b.y, z: b.z, vx: 0, vy: 0, vz: 0 }); } } Sim.step(g, dt); n += g.events.filter(e => e.type === 'down').length; g.events.length = 0; assert.ok(Sim.alive(g) <= C.FIELD + 1); }
  assert.ok(g.won); assert.equal(n, total); assert.equal(Sim.left(g), 0);
});
test('復活: 残りとスコアはそのまま、体力は満タンで、すぐには落ちない', () => {
  for (let s = 1; s < 25; s++) {
    const g = Sim.create({ rng: Sim.seeded(s), stage: 1 + s % 6 }), b = Sim.me(g), rock = Sim.statics.filter(o => Math.hypot(o.x, o.z) < 200)[s]; run(g, 2); g.score = 700; Object.assign(b, { x: rock.x, z: rock.z, y: rock.y + 5, shield: 0 }); run(g, 1);
    assert.ok(g.over, '岩で墜落'); const left = Sim.left(g); Sim.revive(g); assert.deepEqual([g.over, b.alive, b.hp, g.score, Sim.left(g)], [false, true, C.PLAYER_HP, 700, left]); run(g, 3); assert.ok(!g.over);
  }
});
test('自機の出発直後は安全', () => {
  for (let s = 1; s < 30; s++) assert.ok(!run(Sim.create({ rng: Sim.seeded(s) }), 3).over);
});
test('出発して数秒でミサイルを拾える', () => {
  const g = run(Sim.create({ rng: Sim.seeded(1) }), 5); assert.ok(Sim.me(g).rapid > 0);
});
test('アイテムは触れた瞬間に発動する', () => {
  const use = (kind, prep = () => {}) => { const g = lone(), b = Sim.me(g); prep(g, b); g.items.push({ kind, x: b.x, y: b.y, z: b.z, t: 1 }); Sim.step(g, dt); return [g, b]; };
  for (const k of ['rapid', 'shield', 'boost']) assert.ok(use(k)[1][k] > 0, k);
  const [f] = use('freeze', g => { g.balloons[1].alive = true; }), r = f.balloons[1], x = r.x; run(f, 1); assert.equal(r.x, x);
  const [bl] = use('blast', (g, b) => g.rocks.push({ ...rockAt(b, 'rock'), x: b.x + 40 })); assert.equal(bl.rocks.filter(s => !s.dead).length, 0);
  const [sh] = use('shield', (g, b) => g.rocks.push(rockAt(b, 'rock'))); assert.ok(!sh.over);
});
test('右入力で右へ、左入力で左へ、上下もそのまま動く', () => {
  for (const [turn, climb] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const g = lone(), b = Sim.me(g), x = b.x, y = b.y; b.input = { turn, climb }; run(g, .8);
    if (turn) assert.ok((b.x - x) * turn > 4); else assert.ok((b.y - y) * climb > 4);
  }
});
test('20言語すべてに全項目の訳がある', () => {
  const { LANGS, KEYS } = require('../js/i18n.js');
  assert.equal(Object.keys(LANGS).length, 20);
  for (const [k, l] of Object.entries(LANGS)) { assert.equal(l.t.length, KEYS.length, k); assert.ok(l.t.every(s => s.trim()), k); }
});
