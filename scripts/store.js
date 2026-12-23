// Google Play 用の画像を撮る: NODE_PATH=$(npm root -g) node scripts/store.js ja [port]
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), lang = process.argv[2] || 'ja', port = process.argv[3] || 8130, out = path.join(root, 'docs/store');
const HEAD = {
  ja: ['ミサイル連射で、全部落とせ！', '掃除機で、まるごと吸い込め！', '夜空に雷、3機まとめて撃墜！', '奇岩が飛んで、降ってくる！', 'ステージごとに変わる景色と天気'],
  en: ['Missile barrage! Clear the sky!', 'Vacuum up every item!', 'Lightning strikes three at once!', 'Flying rocks come crashing down!', 'New scenery and weather every stage'],
}[lang];
const srv = spawn('python3', ['-m', 'http.server', port, '-d', root], { stdio: 'ignore' }), uri = f => `data:image/${f.endsWith('jpg') ? 'jpeg' : 'png'};base64,` + fs.readFileSync(f).toString('base64');
(async () => {
  await new Promise(r => setTimeout(r, 500)); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = async (w, h, s) => (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s })).newPage();
  const p = await page(960, 455, 2), c = await page(1920, 1080, 1);
  // 時間を手で進め、描くのは最後の数コマだけにする
  await p.addInitScript(() => { const R = requestAnimationFrame.bind(window); let cb = null; window.requestAnimationFrame = f => { if (!window.__manual) return R(f); cb = f; }; window.__draw = n => { for (let i = 0; i < n; i++) { window.__now = (window.__now || performance.now() + 100) + 40; const f = cb; cb = null; if (f) f(window.__now); } }; });
  await p.goto(`http://127.0.0.1:${port}/?debug&lite&touch&lang=${lang}`); await p.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 60000 });
  await p.evaluate(() => { window.__manual = true; }); await p.waitForTimeout(300);
  const scene = async (i, stage, score, frames, f) => {
    await p.evaluate(([stage, score, frames, f]) => {
      __game.start({ stage, score, kills: 0, hp: 3 }); const g = __game.g, b = g.balloons[0]; g.rng = Sim.seeded(stage + 3);
      const keep = () => { b.hp = 3; b.alive = true; b.zoneT = 0; };
      for (let i = 0; i < 100; i++) { keep(); b.shield = 1; Sim.step(g, 1 / 30); g.events.length = 0; }
      Object.assign(b, { x: 0, z: 128, y: 46, heading: 0, vx: 0, vy: 0, vz: 0, bank: 0, shield: 0, rapid: 0, fire: 0, boost: 0 }); g.time = 20; g.rocks = g.rocks.filter(s => s.state !== 'fly');
      const front = g.balloons.slice(1).filter(o => o.alive); front.slice(0, 9).forEach((o, i) => Object.assign(o, { x: [-20, 19, -38, 36, 4, -12, 26, -52, 54][i], z: 128 - [34, 38, 50, 54, 62, 78, 84, 70, 74][i], y: 46 + [5, 9, -4, 1, 15, 10, -3, 12, 16][i], ice: 0, slow: 0, age: 1, shield: 0 }));
      g.items = g.items.filter(o => Math.hypot(o.x, o.z - 97) > 40);
      new Function('g', 'b', 'front', f)(g, b, front); document.getElementById('kill').classList.remove('go'); document.getElementById('toast').classList.remove('go'); document.getElementById('fade').style.display = 'none'; g.events.length = 0;
      for (let i = 0; i < frames; i++) { keep(); __draw(1); }
    }, [stage, score, frames, f]);
    await p.evaluate(() => document.getAnimations().forEach(a => { if (a.animationName !== 'flash') a.currentTime = 260; a.pause(); })); await p.waitForTimeout(150);
    const raw = `/tmp/store-${lang}-${i}.png`; await p.screenshot({ path: raw, timeout: 60000 });
    await c.setContent(`<style>@font-face{font-family:D;src:url(${`data:font/woff2;base64,` + fs.readFileSync(root + '/css/dela-gothic-one.woff2').toString('base64')})}</style><body style="margin:0;background:#cf2431"><div style="height:170px;display:grid;place-items:center;font:400 84px/1 D,'Noto Sans CJK JP',sans-serif;color:#fff;white-space:nowrap">${HEAD[i - 1]}</div><img src="${uri(raw)}" style="display:block;width:1920px;height:910px">`);
    await c.evaluate(() => document.fonts.ready); await c.screenshot({ path: `${out}/${lang}-${i}.png` }); fs.rmSync(raw); console.log(lang, i);
  };
  try {
    await scene(1, 1, 4200, 16, 'b.rapid = 8; b.triple = 6; b.cd = 0; g.kills = 6;');
    await scene(2, 2, 13800, 14, `b.vacuum = 6; g.kills = 74; ['coin','fire','thunder','coin','shield','coin','blast','rapid','coin','boost','coin'].forEach((k, i) => g.items.push({ id: 9000 + i, kind: k, x: Math.cos(i * .6 + 3.2) * (17 + i % 3 * 5), z: 118 + Math.sin(i * .6 + 3.2) * 14, y: 40 + (i * 7) % 17, t: 2 }));`);
    await scene(3, 3, 31500, 4, `g.kills = 168; g.items.push({ id: 9001, kind: 'thunder', x: b.x, y: b.y, z: b.z, t: 1 });`);
    await scene(4, 5, 58200, 8, `g.kills = 330; [['rock',-22,40,62],['red',20,48,70],['purple',2,70,82],['blue',-44,64,78],['rock',44,78,66]].forEach(([k, x, d, y], i) => g.rocks.push({ id: 9100 + i, site: -1, kind: k, x, z: 128 - d, r: 6.5, h: 28, gy: 0, y: y - 20, t0: .7, t1: 1, state: 'fly', t: 2, T: 5, v: -9, vx: 1, vz: 0, tx: x + 2, tz: 128 - d, ty: Sim.ground(x + 2, 128 - d), seed: .3 * i, stand: 0 }));`);
    await scene(5, 6, 90400, 10, 'g.kills = 512; b.fire = 6;');
    const f = await page(1024, 500, 1), font = 'data:font/woff2;base64,' + fs.readFileSync(root + '/css/dela-gothic-one.woff2').toString('base64');
    await f.setContent(`<style>@font-face{font-family:D;src:url(${font})}</style><body style="margin:0;width:1024px;height:500px;overflow:hidden;background:url(${uri(out + `/${lang}-1.png`)}) 50% 78%/1500px auto"><div style="height:500px;background:linear-gradient(${'#fff0'},#fff0);display:flex;align-items:center;justify-content:center;gap:34px;backdrop-filter:blur(7px) brightness(.92)"><img src="${uri(out + '/icon-512.png')}" style="width:250px;border-radius:56px;box-shadow:0 14px 34px #3a0714aa"><div style="font:400 ${lang === 'ja' ? 78 : 72}px/1.24 D;color:#fff;-webkit-text-stroke:14px #cf2431;paint-order:stroke fill;filter:drop-shadow(0 6px 0 #6d1020);white-space:pre">${lang === 'ja' ? 'カッパドキア\n気球パニック' : 'Cappadocia\nBalloon Panic'}</div></div>`);
    await f.evaluate(() => document.fonts.ready); await f.screenshot({ path: `${out}/feature-graphic-${lang}.png` });
  } catch (e) { console.log('FAIL', e.message.slice(0, 500)); } await b.close(); srv.kill();
})();
