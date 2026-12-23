// Google Play 用の画像を、実際のゲーム画面から撮る（docs/store/play/<言語コード>/）
// 使い方: NODE_PATH=$(npm root -g) node scripts/store.js port 言語コード…（例: 8130 ja-JP en-US。省略すると全言語）
// 書体は Noto（apt install fonts-noto-core fonts-noto-cjk）を使う
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), src = require('./listings.js');
const root = path.join(__dirname, '..'), port = process.argv[2] || 8130, codes = process.argv.length > 3 ? process.argv.slice(3) : src.codes, icon = root + '/docs/store/play/icon-512.png';
const srv = spawn('python3', ['-m', 'http.server', port, '-d', root], { stdio: 'ignore' }), uri = f => `data:image/${f.endsWith('jpg') ? 'jpeg' : 'png'};base64,` + fs.readFileSync(f).toString('base64');
const NOTO = { ko: 'Noto Sans CJK KR', 'zh-Hant': 'Noto Sans CJK TC', th: 'Noto Sans Thai', ar: 'Noto Sans Arabic', ur: 'Noto Sans Arabic', hi: 'Noto Sans Devanagari', bn: 'Noto Sans Bengali', ta: 'Noto Sans Tamil', vi: 'Noto Sans' };
const BREAK = { ko: '카파도키아\n열기구 대소동', 'zh-Hant': '卡帕多奇亞\n熱氣球大恐慌', vi: 'Khinh khí cầu\nnáo loạn\nCappadocia' };   // 単語の途中で折り返さないように決めておく
const NAMES = ['missile', 'vacuum', 'thunder', 'rocks', 'weather'], FACE = `<style>@font-face{font-family:D;src:url(data:font/woff2;base64,${fs.readFileSync(root + '/css/dela-gothic-one.woff2').toString('base64')})}*{box-sizing:border-box}body{margin:0;overflow:hidden}</style>`;
(async () => {
  await new Promise(r => setTimeout(r, 500)); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = async (w, h, s) => (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s })).newPage();
  const c = await page(1920, 1080, 1), f = await page(1024, 500, 1);
  // 長い言葉は、1行の幅に収まるまで小さくする
  const fit = (p, max) => p.evaluate(async max => { await document.fonts.ready; const e = document.querySelector('#t'); let n = parseFloat(getComputedStyle(e).fontSize); while (e.scrollWidth > max && n > 20) e.style.fontSize = --n + 'px'; }, max);
  for (const code of codes) try {
    const L = src.read(code), lang = L.lang, rtl = /^(ar|ur)$/.test(lang), out = `${root}/docs/store/play/${code}`, face = NOTO[lang] ? `900 72px/1.3 '${NOTO[lang]}'` : `400 80px/1.2 D`; fs.mkdirSync(out + '/screenshots', { recursive: true });
    const p = await page(960, 455, 2); p.on('pageerror', e => console.log(code, 'ERR', e.message));
    // 時間を手で進め、同じ言語の撮影をいつも同じ場面にする
    await p.addInitScript(() => { const R = requestAnimationFrame.bind(window); let cb = null; window.requestAnimationFrame = f => { if (!window.__manual) return R(f); cb = f; }; window.__draw = n => { for (let i = 0; i < n; i++) { window.__now = (window.__now || performance.now() + 100) + 40; const f = cb; cb = null; if (f) f(window.__now); } }; });
    await p.goto(`http://127.0.0.1:${port}/?debug&lite&touch&lang=${lang}`); if (NOTO[lang]) await p.addStyleTag({ content: `:root{--body:'${NOTO[lang]}',sans-serif!important;--display:'${NOTO[lang]}',sans-serif!important}` });
    await p.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 90000 }); await p.evaluate(() => { window.__manual = true; }); await p.waitForTimeout(300);
    const scene = async (i, stage, score, frames, fn) => {
      await p.evaluate(([stage, score, frames, fn]) => {
        __game.start({ stage, score, kills: 0, hp: 3 }); const g = __game.g, b = g.balloons[0]; g.rng = Sim.seeded(stage + 3);
        const keep = () => { b.hp = 3; b.alive = true; b.zoneT = 0; };
        for (let i = 0; i < 100; i++) { keep(); b.shield = 1; Sim.step(g, 1 / 30); g.events.length = 0; }
        Object.assign(b, { x: 0, z: 128, y: 46, heading: 0, vx: 0, vy: 0, vz: 0, bank: 0, shield: 0, rapid: 0, fire: 0, boost: 0 }); g.time = 20; g.rocks = g.rocks.filter(s => s.state !== 'fly');
        const front = g.balloons.slice(1).filter(o => o.alive); front.forEach(o => { o.shield = 0; }); front.slice(0, 9).forEach((o, i) => Object.assign(o, { x: [-20, 19, -38, 36, 4, -12, 26, -52, 54][i], z: 128 - [34, 38, 50, 54, 62, 78, 84, 70, 74][i], y: 46 + [5, 9, -4, 1, 15, 10, -3, 12, 16][i], ice: 0, slow: 0, age: 1, shield: 0 }));
        g.items = g.items.filter(o => Math.hypot(o.x, o.z - 97) > 40);
        new Function('g', 'b', 'front', fn)(g, b, front); for (const q of ['kill', 'toast']) document.getElementById(q).classList.remove('go'); document.getElementById('fade').style.display = 'none'; g.events.length = 0;
        for (let i = 0; i < frames; i++) { keep(); __draw(1); }
      }, [stage, score, frames, fn]);
      await p.evaluate(() => document.getAnimations().forEach(a => { if (a.animationName !== 'flash') a.currentTime = 500; a.pause(); })); await p.waitForTimeout(100);
      const raw = `${os.tmpdir()}/store-${code}-${i}.png`; await p.screenshot({ path: raw, timeout: 60000 });
      await c.setContent(`${FACE}<body style="background:#cf2431"><div style="height:170px;display:grid;place-items:center" dir="${rtl ? 'rtl' : 'ltr'}"><div id="t" style="font:${face},sans-serif;color:#fff;white-space:nowrap;max-width:1920px"></div></div><img src="${uri(raw)}" style="display:block;width:1920px;height:910px">`);
      await c.evaluate(t => { document.getElementById('t').textContent = t; }, L.heads[i - 1]); await fit(c, 1800); await c.screenshot({ path: `${out}/screenshots/${i}-${NAMES[i - 1]}.jpg`, type: 'jpeg', quality: 88 }); if (i > 1) fs.rmSync(raw);
    };
    await scene(1, 1, 4200, 16, 'b.rapid = 8; b.triple = 6; b.cd = 0; g.kills = 6;');
    await scene(2, 2, 13800, 14, `b.vacuum = 6; g.kills = 74; ['coin','fire','thunder','coin','shield','coin','blast','rapid','coin','boost','coin'].forEach((k, i) => g.items.push({ id: 9000 + i, kind: k, x: Math.cos(i * .6 + 3.2) * (17 + i % 3 * 5), z: 118 + Math.sin(i * .6 + 3.2) * 14, y: 40 + (i * 7) % 17, t: 2 }));`);
    await scene(3, 3, 31500, 4, `g.kills = 168; g.items.push({ id: 9001, kind: 'thunder', x: b.x, y: b.y, z: b.z, t: 1 });`);
    await scene(4, 5, 58200, 8, `g.kills = 330; [['rock',-22,40,62],['red',20,48,70],['purple',2,70,82],['blue',-44,64,78],['rock',44,78,66]].forEach(([k, x, d, y], i) => g.rocks.push({ id: 9100 + i, site: -1, kind: k, x, z: 128 - d, r: 6.5, h: 28, gy: 0, y: y - 20, t0: .7, t1: 1, state: 'fly', t: 2, T: 5, v: -9, vx: 1, vz: 0, tx: x + 2, tz: 128 - d, ty: Sim.ground(x + 2, 128 - d), seed: .3 * i, stand: 0 }));`);
    await scene(5, 6, 90400, 10, 'g.kills = 512; b.fire = 6;');
    const raw = `${os.tmpdir()}/store-${code}-1.png`;
    await f.setContent(`${FACE}<body style="width:1024px;height:500px;background:url(${uri(raw)}) 50% 70%/1300px auto"><div dir="${rtl ? 'rtl' : 'ltr'}" style="height:500px;display:flex;align-items:center;justify-content:center;gap:34px;backdrop-filter:blur(7px) brightness(.92)"><img src="${uri(icon)}" style="width:240px;border-radius:54px;box-shadow:0 14px 34px #3a0714aa"><div id="t" style="font:${face.replace(/\d+px\/[\d.]+/, '76px/1.3')},sans-serif;color:#fff;-webkit-text-stroke:14px #cf2431;paint-order:stroke fill;stroke-linejoin:round;filter:drop-shadow(0 6px 0 #6d1020);max-width:600px;white-space:pre-line;text-wrap:balance"></div></div>`);
    await f.evaluate(async t => { await document.fonts.ready; const e = document.getElementById('t'); e.textContent = t; let n = 76; while ((e.offsetHeight > n * 1.3 * (t.length > 24 ? 3.2 : 2.2) || e.scrollWidth > 602) && n > 30) e.style.fontSize = --n + 'px'; }, BREAK[lang] || L.game); await f.screenshot({ path: `${out}/feature-graphic.png` }); fs.rmSync(raw); await p.context().close(); console.log(code, 'OK');
  } catch (e) { console.log(code, 'FAIL', e.message.slice(0, 300)); process.exitCode = 1; }
  await b.close(); srv.kill();
})();
