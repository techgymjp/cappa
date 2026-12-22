// 効果音と音楽。音声ファイルは使わず、開始前に全部を合成して AudioBuffer に焼いておく。
const Sound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext, OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const SR = 44100, buf = {}; let ctx, master, music, muted = false;
  try { muted = localStorage.getItem('cappa.muted') === '1'; } catch { }

  const render = (sec, fn) => new Promise((ok, ng) => {
    const o = new OC(1, Math.ceil(sec * SR), SR); fn(o); o.oncomplete = e => ok(e.renderedBuffer);
    const p = o.startRendering(); if (p && p.catch) p.catch(ng);
  });
  function tone(o, { t = 0, f, to, d, v = .3, type = 'sine', a = .004 }) {
    const s = o.createOscillator(), g = o.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (to) s.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + d);
    s.connect(g).connect(o.destination); s.start(t); s.stop(t + d);
  }
  function hiss(o, { t = 0, d, v = .3, f = 800, to, q = .8, type = 'lowpass', a = .004 }) {
    const n = Math.ceil(d * SR), b = o.createBuffer(1, n, SR), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = Math.random() * 2 - 1;
    const s = o.createBufferSource(), l = o.createBiquadFilter(), g = o.createGain(); s.buffer = b; l.type = type; l.Q.value = q;
    l.frequency.setValueAtTime(f, t); if (to) l.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + d);
    s.connect(l).connect(g).connect(o.destination); s.start(t);
  }
  const chord = (o, fs, gap, d, v, type) => fs.forEach((f, i) => tone(o, { t: i * gap, f, d, v, type }));

  const DEF = {
    shot: [.7, o => { tone(o, { f: 190, to: 60, d: .14, v: .7 }); hiss(o, { d: .65, v: .75, f: 700, to: 4200, type: 'bandpass', q: 1.1, a: .03 }); hiss(o, { d: .08, v: .6, f: 5000 }); }],
    thunder: [2, o => { hiss(o, { d: .12, v: 1, f: 9500, type: 'highpass' }); hiss(o, { t: .03, d: .5, v: 1, f: 6500, to: 500 }); tone(o, { f: 110, to: 24, d: 1.7, v: .9 }); hiss(o, { t: .1, d: 1.8, v: .8, f: 700, to: 60 }); }],
    fire: [1.3, o => { hiss(o, { d: 1.2, v: 1, f: 300, to: 2600, a: .12 }); tone(o, { f: 80, to: 240, d: .5, v: .7, type: 'sawtooth' }); hiss(o, { d: .2, v: .8, f: 5000 }); }],
    vacuum: [2.2, o => { tone(o, { f: 90, to: 420, d: 2.1, v: .3, type: 'sawtooth', a: .3 }); hiss(o, { d: 2.1, v: .8, f: 500, to: 2600, type: 'bandpass', q: 1.5, a: .3 }); }],
    near: [.6, o => { hiss(o, { d: .3, v: .6, f: 900, to: 5000, type: 'bandpass', q: 2, a: .08 }); [988, 1319, 1760].forEach((f, i) => tone(o, { t: .08 + i * .05, f, d: .35, v: .28, type: 'triangle' })); }],
    boom: [.9, o => { tone(o, { f: 180, to: 36, d: .5, v: 1 }); hiss(o, { d: .75, v: .9, f: 3600, to: 110 }); hiss(o, { d: .06, v: .8, f: 9000 }); }],
    hit: [.2, o => { hiss(o, { d: .12, v: .4, f: 1800, to: 400 }); tone(o, { f: 240, to: 120, d: .16, v: .4 }); }],
    hurt: [.4, o => { tone(o, { f: 190, to: 60, d: .36, v: .7, type: 'sawtooth' }); hiss(o, { d: .2, v: .5, f: 900, to: 200 }); }],
    doom: [1.6, o => { hiss(o, { d: .09, v: 1, f: 9000 }); tone(o, { f: 150, to: 24, d: 1.3, v: 1 }); tone(o, { f: 880, to: 70, d: .5, v: .35, type: 'sawtooth' }); hiss(o, { t: .04, d: .7, v: .8, f: 5200, to: 700, type: 'bandpass', q: 1.5 }); hiss(o, { t: .1, d: 1.4, v: .6, f: 900, to: 120 }); }],
    fall: [3, o => { tone(o, { f: 1250, to: 210, d: 2.95, v: .3, a: .3 }); tone(o, { f: 1262, to: 204, d: 2.95, v: .2, a: .3, type: 'triangle' }); for (let i = 0; i < 6; i++) hiss(o, { t: i * .48, d: .62, v: .22 + i * .1, f: 500 + i * 260, to: 900 + i * 420, type: 'bandpass', q: 1.2, a: .2 }); for (let i = 0; i < 46; i++) hiss(o, { t: Math.random() * 2.9, d: .03 + Math.random() * .03, v: .2 + Math.random() * .25, f: 2600 + Math.random() * 3000 }); }],
    wreck: [3.4, o => { hiss(o, { d: .25, v: 1, f: 9000 }); tone(o, { f: 160, to: 20, d: 2.2, v: 1 }); tone(o, { f: 74, to: 22, d: 2.8, v: .8, type: 'sawtooth' }); hiss(o, { d: 3.2, v: 1, f: 4200, to: 50 }); hiss(o, { t: .16, d: 1.4, v: .8, f: 1600, to: 90 }); for (let i = 0; i < 20; i++) { const t = .45 + Math.random() * 2; hiss(o, { t, d: .07, v: .3, f: 1500 + Math.random() * 2500, type: 'bandpass', q: 3 }); if (i < 7) tone(o, { t, f: 900 + Math.random() * 1500, to: 500, d: .22, v: .1, type: 'triangle' }); } }],
    tick: [.12, o => { tone(o, { f: 1500, to: 900, d: .06, v: .5, type: 'square' }); hiss(o, { d: .05, v: .7, f: 5000 }); tone(o, { f: 260, to: 90, d: .11, v: .7 }); }],
    kill: [1.5, o => { hiss(o, { d: .1, v: 1, f: 9000 }); tone(o, { f: 190, to: 34, d: .7, v: 1 }); tone(o, { f: 95, to: 30, d: .9, v: .6, type: 'sawtooth' }); [587, 740, 880, 1175, 1480, 1760].forEach((f, i) => { tone(o, { t: .07 + i * .055, f, d: .7, v: .26, type: 'triangle' }); tone(o, { t: .07 + i * .055, f: f * 2, d: .3, v: .09, type: 'square' }); }); }],
    pop: [.9, o => { hiss(o, { d: .3, v: .9, f: 2600, to: 200 }); tone(o, { f: 900, to: 140, d: .85, v: .3, type: 'triangle' }); }],
    rumble: [1.9, o => { hiss(o, { d: 1.85, v: 1, f: 90, to: 240, a: .5 }); for (let i = 0; i < 22; i++) { const t = .05 + i * .08 + Math.random() * .04; tone(o, { t, f: 70 + Math.random() * 60, to: 38, d: .1, v: .2 + i * .018 }); hiss(o, { t, d: .05, v: .1 + i * .012, f: 900 }); } }],
    crash: [2.2, o => { tone(o, { f: 120, to: 26, d: 1.1, v: 1 }); tone(o, { f: 62, to: 30, d: 1.5, v: .6, type: 'triangle' }); hiss(o, { d: .16, v: 1, f: 5200, to: 900 }); hiss(o, { d: 1.5, v: .9, f: 1100, to: 70 }); for (let i = 0; i < 26; i++) { const t = .12 + Math.random() ** 1.6 * 1.7; hiss(o, { t, d: .05 + Math.random() * .06, v: .34 * (1 - t / 2.1), f: 700 + Math.random() * 2600, type: 'bandpass', q: 2 }); } }],
    splat: [1.1, o => { tone(o, { f: 210, to: 45, d: .35, v: .9 }); hiss(o, { d: .5, v: .9, f: 2600, to: 200, q: 5 }); for (let i = 0; i < 9; i++) { const t = .12 + Math.random() * .75; tone(o, { t, f: 300 + Math.random() * 500, to: 900 + Math.random() * 500, d: .07, v: .2 }); } }],
    explode: [2.4, o => { tone(o, { f: 170, to: 22, d: 1.5, v: 1 }); tone(o, { f: 90, to: 24, d: 2, v: .8, type: 'sawtooth' }); hiss(o, { d: 2.2, v: 1, f: 3800, to: 60 }); hiss(o, { d: .2, v: 1, f: 8000 }); }],
    ice: [1.1, o => { chord(o, [2093, 2637, 3136, 3951, 2794], .05, .7, .2, 'sine'); hiss(o, { d: .5, v: .4, f: 7000, to: 2400, type: 'highpass' }); }],
    launch: [1.3, o => { hiss(o, { d: 1.2, v: .6, f: 300, to: 1500, a: .1 }); tone(o, { f: 70, to: 260, d: 1.2, v: .35, type: 'triangle' }); }],
    smash: [.6, o => { hiss(o, { d: .5, v: 1, f: 1400, to: 90 }); tone(o, { f: 120, to: 40, d: .4, v: .7 }); }],
    soft: [.5, o => chord(o, [660, 880, 1175], .07, .3, .3, 'sine')],
    gold: [.8, o => chord(o, [784, 988, 1175, 1568, 1976], .06, .45, .26, 'triangle')],
    coin: [.35, o => chord(o, [1319, 1760], .06, .25, .28, 'square')],
    item: [.6, o => { chord(o, [523, 784, 1047], .05, .4, .3, 'square'); hiss(o, { d: .4, v: .2, f: 900, to: 6000, type: 'bandpass' }); }],
    guard: [.3, o => chord(o, [1760, 2637], .02, .25, .25, 'sine')],
    win: [2.2, o => chord(o, [587, 740, 880, 1175, 880, 1175, 1480], .14, 1, .3, 'triangle')],
    over: [1.8, o => chord(o, [587, 554, 466, 392, 294], .2, .8, .34, 'triangle')],
    // サズ風の撥弦とダルブッカ。ヒジャーズ音階、9拍子（2+2+2+3）
    music: [2 * 9 * 4 * .15, o => {
      const S = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], hz = i => 220 * 2 ** (S[i] / 12), T = .15, R = Sim.seeded(9);
      const bars = [[4, -1, 5, 4, 3, -1, 2, 1, 0], [2, 3, 4, -1, 5, 4, 3, 2, 1], [7, -1, 6, 5, 4, 5, 4, 3, 2], [3, 2, 1, -1, 2, 1, 0, -1, 0]];
      for (let b = 0; b < 8; b++) bars[b % 4].forEach((n, i) => {
        const t = (b * 9 + i) * T;
        if (n >= 0) { const f = hz(n) * (b > 3 && b % 4 === 2 ? 1.0 : 1); tone(o, { t, f, d: Math.min(.5, 8 * 9 * T - t), v: .2, type: 'sawtooth' }); tone(o, { t, f: f * 2.003, d: .12, v: .1, type: 'triangle' }); }
        if (i === 0 || i === 4) tone(o, { t, f: 150, to: 62, d: .15, v: .6 });
        if (i === 2 || i === 6 || (i === 8 && R() < .6)) hiss(o, { t, d: .06, v: .25, f: 3400, type: 'bandpass' });
        if (i % 9 === 0) tone(o, { t, f: 110, d: Math.min(1.2, 72 * T - t), v: .16, type: 'triangle' });
      });
    }],
  };
  async function load(progress) {
    const names = Object.keys(DEF); let n = 0;
    if (!AC || !OC) return progress(1);
    for (const k of names) {
      try { buf[k] = await render(...DEF[k]); } catch (e) { console.warn('音を用意できませんでした', k, e); }
      progress(++n / names.length);
    }
  }
  function unlock() {                                          // 必ずタップやキー操作の中から呼ぶ
    if (!AC) return;
    if (!ctx) { try { ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : .7; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; master.connect(lim).connect(ctx.destination); } catch { return; } }
    if (ctx.state !== 'running') ctx.resume().catch(() => { });
  }
  function play(k, v = 1, rate = 1) {
    if (!ctx || !buf[k] || muted || v < .03) return;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[k]; s.playbackRate.value = rate; g.gain.value = v; s.connect(g).connect(master); s.start(); return s;
  }
  function startMusic() { stopMusic(); if (!ctx || !buf.music) return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf.music; s.loop = true; g.gain.value = .32; s.connect(g).connect(master); s.start(); music = s; }
  function stopMusic() { if (music) { try { music.stop(); } catch { } music = null; } }
  return {
    load, unlock, play, startMusic, stopMusic,
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => { }); },
    get muted() { return muted; }, set muted(m) { muted = m; if (master) master.gain.value = m ? 0 : .7; try { localStorage.setItem('cappa.muted', m ? '1' : '0'); } catch { } },
    ready: () => Object.keys(buf).length, total: Object.keys(DEF).length,
  };
})();
