// 多数の試合を自動操縦で回し、決着することと勝率を確かめる（CPU の数だけ並列）
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const Sim = require('../js/sim.js'), dt = 1 / 60;

function match(seed) {
  const g = Sim.create({ rng: Sim.seeded(seed), demo: true }), p = g.balloons[0]; p.ai.skill = 1;
  let t = 0; while (!g.over && p.alive && t < 400) { Sim.step(g, dt); g.events.length = 0; t += dt; }
  return { win: p.alive && g.over, t };
}
function idle(seed) {
  const g = Sim.create({ rng: Sim.seeded(seed) }); let t = 0;
  while (!g.over && t < 400) { Sim.step(g, dt); g.events.length = 0; t += dt; }
  return { idle: g.won, t };
}
if (!isMainThread) parentPort.postMessage(workerData.map(([k, s]) => k === 'm' ? match(s) : idle(s)));
else {
  const test = require('node:test'), assert = require('node:assert');
  test('試合は必ず決着し、勝率は妥当な範囲', async () => {
    const jobs = [...Array.from({ length: 60 }, (_, i) => ['m', i + 1]), ...Array.from({ length: 12 }, (_, i) => ['i', i + 1])];
    const n = Math.max(1, require('node:os').availableParallelism() - 1);
    const out = (await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, ng) => {
      new Worker(__filename, { workerData: jobs.filter((_, i) => i % n === k) }).on('message', ok).on('error', ng);
    })))).flat();
    const m = out.filter(r => 'win' in r), wins = m.filter(r => r.win).length / m.length;
    console.log(`自動操縦の勝率 ${(wins * 100).toFixed(0)}% 平均 ${(m.reduce((a, r) => a + r.t, 0) / m.length).toFixed(0)}秒`);
    assert.ok(out.every(r => r.t < 400)); assert.ok(wins > .1 && wins < .85);
    assert.ok(out.filter(r => r.idle).length <= 1);
  });
}
