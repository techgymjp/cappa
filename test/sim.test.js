// 実行: node --test
const test = require('node:test'), assert = require('node:assert');
const Sim = require('../js/sim.js'), { C } = Sim, dt = 1 / 60;
const run = (g, sec, input) => { for (let i = 0; i < sec * 60 && !g.over; i++) { if (input) input(g); Sim.step(g, dt); } return g; };
const lone = () => { const g = Sim.create({ rng: Sim.seeded(5) }); g.rockT = 1e9; g.balloons.slice(2).forEach(b => b.alive = false); return g; };
const rockAt = (b, kind) => ({ id: 999, kind, x: b.x, z: b.z, r: 6, h: 26, gy: 0, y: b.y - 18, state: 'stand', stand: 99, t: 0, v: 0, seed: 0 });

test('ただの岩は即ゲームオーバー、ソフトクリームと黄金はボーナス', () => {
  for (const kind of ['rock', 'soft', 'gold']) {
    const g = lone(), b = Sim.me(g); b.hp = 3; g.rocks.push(rockAt(b, kind)); Sim.step(g, dt);
    assert.equal(g.over, kind === 'rock');
    if (kind !== 'rock') assert.equal(g.score, C.PTS[kind]);
    if (kind === 'soft') assert.equal(b.hp, 4);
    if (kind === 'gold') assert.ok(b.triple > 0);
  }
});
test('奇岩は予告→生える→立つ→空へ飛び去る', () => {
  const g = Sim.create({ rng: Sim.seeded(2), demo: true }), seen = new Set();
  for (let i = 0; i < 60 * 30; i++) { Sim.step(g, dt); g.events.forEach(e => seen.add(e.type)); g.events.length = 0; }
  for (const t of ['warn', 'grow', 'stand', 'fly']) assert.ok(seen.has(t), t);
});
test('最後の1機を撃ち落とすとゲームクリア', () => {
  const g = lone(), [b, r] = g.balloons;
  run(g, 20, () => { Object.assign(b, { x: 0, z: 40, y: 60, heading: 0 }); Object.assign(r, { x: 0, z: 0, y: 60, cd: 9 }); b.input.fire = true; });
  assert.ok(g.won); assert.equal(g.rank, 1); assert.equal(g.kills, 1); assert.equal(g.score, C.PTS.kill + C.PTS.win);
});
test('自機の出発直後は安全', () => {
  for (let s = 1; s < 30; s++) assert.ok(!run(Sim.create({ rng: Sim.seeded(s) }), 3).over);
});
test('開始直後から撃てる', () => {
  const g = Sim.create({ rng: Sim.seeded(1) }); Sim.me(g).input.fire = true; Sim.step(g, dt);
  assert.equal(g.shots.filter(s => s.by.me).length, 1);
});
test('アイテムは触れた瞬間に発動する', () => {
  const use = (kind, prep = () => {}) => { const g = lone(), b = Sim.me(g); prep(g, b); g.items.push({ kind, x: b.x, y: b.y, z: b.z, t: 0 }); g.itemT = 1e9; Sim.step(g, dt); return [g, b]; };
  for (const k of ['rapid', 'shield', 'boost']) assert.ok(use(k)[1][k] > 0, k);
  const [f] = use('freeze'), r = f.balloons[1], x = r.x; run(f, 1); assert.equal(r.x, x);
  const [bl] = use('blast', (g, b) => g.rocks.push({ ...rockAt(b, 'rock'), x: b.x + 40 })); assert.equal(bl.rocks.filter(s => !s.dead).length, 0);
  const [sh] = use('shield', (g, b) => g.rocks.push(rockAt(b, 'rock'))); assert.ok(!sh.over);
});
test('右入力で右へ、左入力で左へ、上下もそのまま動く', () => {
  for (const [turn, climb] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const g = lone(), b = Sim.me(g), x = b.x, y = b.y; b.input = { turn, climb, fire: false }; run(g, .8);
    if (turn) assert.ok((b.x - x) * turn > 4); else assert.ok((b.y - y) * climb > 4);
  }
});
test('20言語すべてに全項目の訳がある', () => {
  const { LANGS, KEYS } = require('../js/i18n.js');
  assert.equal(Object.keys(LANGS).length, 20);
  for (const [k, l] of Object.entries(LANGS)) { assert.equal(l.t.length, KEYS.length, k); assert.ok(l.t.every(s => s.trim()), k); }
});
