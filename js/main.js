(() => {
  const $ = id => document.getElementById(id), { C } = Sim, t = I18N.t;
  const params = new URLSearchParams(location.search);
  const touch = params.has('touch') || (matchMedia('(hover: none) and (pointer: coarse)').matches);
  const lite = params.has('lite') || touch, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = { get(k) { try { return localStorage.getItem('cappa.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('cappa.' + k, v); } catch { } } };
  document.documentElement.classList.toggle('touch', touch);

  let g, mode = 'title', time = 0, paused = false, ready = false, endT = 0, toastT = 0;
  const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }; let fireHeld = false;

  // ---- 言語 ----
  function setLang(l) {
    I18N.lang = l; const L = I18N.LANGS[I18N.lang], h = document.documentElement;
    h.lang = I18N.lang; h.dir = L.rtl ? 'rtl' : 'ltr'; document.title = t('title');
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-tl]').forEach(e => e.setAttribute('aria-label', t(e.dataset.tl)));
    $('lang').value = I18N.lang; $('start').textContent = t(ready ? 'start' : 'loading');
    howto(); if (mode === 'end') result();
  }
  function howto() {
    const row = k => `<li><i data-icon="${k}"></i><div><b>${t(k)}</b><span>${t(k + 'D')}</span></div></li>`;
    const s = touch ? 'T' : 'P';
    $('howbody').innerHTML = `<p class="goal">${t('goal')}</p><p>${t('move' + s)}</p><p>${t('fire' + s)}</p>
      <ul>${['rock', 'soft', 'gold'].map(row).join('')}</ul><h3>${t('items')}</h3><ul>${Sim.ITEM_KINDS.map(row).join('')}</ul>
      <h3>${t('storm')}</h3><p>${t('stormD')}</p>`;
    $('howbody').querySelectorAll('[data-icon]').forEach(e => { const c = Icons.draw(e.dataset.icon, 112), i = document.createElement('canvas'); i.width = i.height = 112; i.getContext('2d').drawImage(c, 0, 0); e.append(i); });
  }
  $('lang').innerHTML = Object.entries(I18N.LANGS).map(([k, l]) => `<option value="${k}">${l.n}</option>`).join('');
  $('lang').onchange = e => { setLang(e.target.value); store.set('lang', I18N.lang); };

  // ---- 画面の切り替え ----
  function show(m) { mode = m; document.body.dataset.mode = m; }
  function toTitle() { Sound.stopMusic(); setPause(false); View.reset(); g = Sim.create({ demo: true }); show('title'); }
  function start() {
    if (!ready) return;
    Sound.unlock(); Sound.startMusic(); View.reset(); View.cut(); setPause(false); keys.clear(); fireHeld = false; dropStick();
    g = Sim.create(); g.balloons[0].heading = 0; show('play'); hud(true);
    $('start').blur(); $('again').blur();
  }
  function setPause(p) { paused = p; $('pausebox').hidden = !p; if (p) Sound.suspend(); else if (mode === 'play') Sound.unlock(); }
  function result() {
    $('endtitle').textContent = t(g.won ? 'win' : 'lose'); $('why').textContent = g.won ? '' : t({ shot: 'wShot', rock: 'wRock', storm: 'wStorm' }[g.why]);
    $('rRank').textContent = `${g.rank}/${C.COUNT}`; $('rScore').textContent = g.score; $('rKills').textContent = g.kills;
    document.body.classList.toggle('won', g.won);
  }

  // ---- シェア ----
  async function share() {
    const url = /^https?:/.test(location.href) ? location.href.split(/[?#]/)[0] : '';
    const text = `${t('title')}\n${t('rank')} ${g.rank}/${C.COUNT}  ${t('score')} ${g.score}  ${t('kills')} ${g.kills}`;
    if (navigator.share) { try { await navigator.share({ title: t('title'), text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); }
    catch { const a = document.createElement('textarea'); a.value = `${text}\n${url}`; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) return; }
    const b = $('share'); b.textContent = t('copied'); setTimeout(() => { b.textContent = t('share'); }, 1800);
  }

  // ---- 操作 ----
  const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'f' };
  addEventListener('keydown', e => {
    if (mode !== 'play' || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyP' || e.code === 'Escape') { setPause(!paused); return; }
    if (KEY[e.code] && !paused) { keys.add(KEY[e.code]); e.preventDefault(); }
  });
  addEventListener('keyup', e => keys.delete(KEY[e.code]));
  const pad = $('pad'), nub = $('nub');
  function dropStick() { stick.id = null; stick.x = stick.y = 0; pad.hidden = true; }
  $('view').addEventListener('pointerdown', e => {
    if (mode !== 'play' || paused || stick.id !== null) return;
    Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    pad.hidden = false; pad.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; nub.style.transform = ''; try { $('view').setPointerCapture(e.pointerId); } catch { }
  });
  $('view').addEventListener('pointermove', e => {
    if (e.pointerId !== stick.id) return;
    let x = e.clientX - stick.ox, y = e.clientY - stick.oy; const d = Math.hypot(x, y), m = 46;
    if (d > m) { stick.ox += x * (1 - m / d); stick.oy += y * (1 - m / d); x *= m / d; y *= m / d; pad.style.transform = `translate(${stick.ox}px,${stick.oy}px)`; }
    nub.style.transform = `translate(${x}px,${y}px)`; const z = v => Math.abs(v) < .16 ? 0 : v; stick.x = z(x / m); stick.y = z(-y / m);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $('view').addEventListener(ev, e => { if (e.pointerId === stick.id) dropStick(); });
  const fb = $('fire');
  fb.addEventListener('pointerdown', e => { e.preventDefault(); fireHeld = true; try { fb.setPointerCapture(e.pointerId); } catch { } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) fb.addEventListener(ev, () => { fireHeld = false; });
  addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
  addEventListener('blur', () => { keys.clear(); fireHeld = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play') setPause(true); else Sound.suspend(); } else if (mode === 'end') Sound.unlock(); });

  $('start').onclick = start; $('again').onclick = start; $('home').onclick = $('quit').onclick = toTitle; $('share').onclick = share;
  $('how').onclick = () => $('howbox').showModal(); $('howclose').onclick = () => $('howbox').close();
  $('pause').onclick = () => setPause(true); $('resume').onclick = () => setPause(false);
  const muteUI = () => document.body.classList.toggle('muted', Sound.muted);
  $('mute').onclick = () => { Sound.muted = !Sound.muted; muteUI(); $('mute').blur(); }; muteUI();

  // ---- 画面表示 ----
  const last = {};
  const set = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } };
  $('hp').innerHTML = '<i></i>'.repeat(C.PLAYER_HP);
  document.querySelectorAll('#fx [data-k]').forEach(e => e.prepend(Icons.draw(e.dataset.k === 'triple' ? 'gold' : e.dataset.k, 96)));
  function toast(text, kind) { const e = $('toast'); e.textContent = text; e.dataset.kind = kind; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); toastT = 1.4; }
  const rc = $('radar').getContext('2d'); let radarT = 0;
  function radar(b) {
    const S = 132, k = S / 2 / 125; rc.setTransform(1, 0, 0, 1, 0, 0); rc.clearRect(0, 0, S, S); rc.save(); rc.beginPath(); rc.arc(66, 66, 65, 0, 7); rc.fillStyle = 'rgba(74,34,40,.62)'; rc.fill(); rc.clip();
    rc.translate(66, 66); rc.rotate(-b.heading); rc.translate(-b.x * k, -b.z * k);
    rc.beginPath(); rc.arc(0, 0, g.zone * k, 0, 7); rc.rect(400, -400, -800, 800); rc.fillStyle = 'rgba(232,160,90,.65)'; rc.fill('evenodd');
    const dot = (o, r, c) => { rc.fillStyle = c; rc.beginPath(); rc.arc(o.x * k, o.z * k, r, 0, 7); rc.fill(); };
    for (const s of g.rocks) dot(s, s.r * k + 1.5, View.KC[s.kind]);
    for (const i of g.items) dot(i, 4, '#7fe0ff');
    for (const o of g.balloons) if (o.alive && o !== b) dot(o, 5, '#fff');
    rc.restore(); rc.fillStyle = '#ffd23e'; rc.beginPath(); rc.moveTo(66, 57); rc.lineTo(73, 74); rc.lineTo(59, 74); rc.fill();
  }
  function hud(force) {
    const b = Sim.me(g); if (force) for (const k in last) delete last[k];
    set('left', Sim.alive(g)); set('score', g.score);
    if (last.hp !== b.hp) { last.hp = b.hp; [...$('hp').children].forEach((e, i) => e.classList.toggle('off', i >= b.hp)); $('hp').setAttribute('aria-label', b.hp + '/' + C.PLAYER_HP); }
    for (const e of $('fx').children) { const k = e.dataset.k, v = k === 'freeze' ? g.freeze : b[k], q = Math.ceil(v * 5); if (last[k] !== q) { last[k] = q; e.hidden = !q; e.lastElementChild.style.width = v / C[k.toUpperCase()] * 100 + '%'; } }
    const out = Math.hypot(b.x, b.z) > g.zone; if (last.out !== out) { last.out = out; document.body.classList.toggle('storm', out); }
    const tg = Sim.findTarget(g, b), p = tg && View.project(tg), lk = $('lock');
    if (p) { const s = Math.max(34, Math.min(110, 6200 / p.d * (innerHeight / 900))); lk.hidden = false; lk.style.width = lk.style.height = s + 'px'; lk.style.transform = `translate(${p.x - s / 2}px,${p.y - s / 2}px)`; } else lk.hidden = true;
    const now = performance.now(); if (now - radarT > (lite ? 100 : 40)) { radarT = now; radar(b); }
  }

  function events() {
    const b = Sim.me(g), live = mode !== 'title', vol = e => live ? Math.max(0, 1 - Math.hypot(e.x - b.x, e.z - b.z) / 130) : 0;
    for (const e of g.events) {
      if (e.type === 'shot') { if (live) e.me ? Sound.play('shot', .5, .95 + Math.random() * .1) : Sound.play('enemy', vol(e) * .35); }
      if (e.type === 'hit') { View.burst(e.x, e.y, e.z, 7, ['#fff', '#ffcf6a'], 9, .45); if (e.b.me && live) { Sound.play('hurt', .8); if (!reduced) View.shake(.7); document.body.classList.remove('ouch'); void document.body.offsetWidth; document.body.classList.add('ouch'); } else if (e.mine) Sound.play('hit', .7); }
      if (e.type === 'spark') View.burst(e.x, e.y, e.z, 3, '#e8caa4', 5, .4);
      if (e.type === 'guard') { View.burst(e.x, e.y, e.z, 5, '#6fc4ff', 12, .4); if (live) Sound.play('guard', vol(e) * .6); }
      if (e.type === 'down') { View.wreck(e.b); if (live) Sound.play('pop', e.b.me ? 1 : e.mine ? .9 : vol(e) * .5); if (e.mine && live) toast(`${t('kills')} ${g.kills}`, 'kill'); }
      if (e.type === 'grow') Sound.play('rumble', vol(e) * .8);
      if (e.type === 'fly') Sound.play('launch', vol(e) * .7);
      if (e.type === 'smash') { View.burst(e.x, e.y, e.z, 26, ['#e6c79f', '#b98a68', '#7d6153'], 18, 1.6); Sound.play('smash', vol(e)); }
      if (e.type === 'take') { View.burst(e.x, e.y, e.z, 26, e.kind === 'gold' ? ['#ffd23e', '#fff0a8'] : ['#fff1e6', '#f59fb4'], 14, 1); if (e.me && live) { Sound.play(e.kind, .8); toast(`${t(e.kind)} +${C.PTS[e.kind]}`, e.kind); } }
      if (e.type === 'item') { View.burst(e.x, e.y, e.z, 20, [Icons.COLOR[e.kind], '#fff'], 16, .7); Sound.play('item', .7); toast(t(e.kind), e.kind); if (e.kind === 'blast') { Sound.play('smash', .9); if (!reduced) View.shake(1); View.burst(b.x, b.y, b.z, 40, ['#c98cf0', '#fff'], 46, 1, 0); } }
      if (e.type === 'over') { Sound.stopMusic(); Sound.play('over', .8); if (!reduced) View.shake(1.2); }
      if (e.type === 'win') { Sound.stopMusic(); Sound.play('win', .9); }
    }
    g.events.length = 0;
  }

  // ---- メインループ ----
  let prev = 0, slow = 0, frames = 0, skip = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (lite && mode === 'title' && (skip ^= 1)) return;         // タイトルの背景は半分の頻度で十分
    const raw = Math.min(.25, (now - prev) / 1000), dt = Math.min(.1, raw); prev = now;
    if (paused || document.hidden) return;
    if (ready && mode === 'play' && raw < .2) { frames++; if (raw > .024) slow++; if (frames >= 60) { if (slow > 30) View.slower(); frames = slow = 0; } }
    time += dt;
    const b = Sim.me(g);
    if (mode === 'play' && !g.over) {
      const h = keys.has('r') - keys.has('l'), v = keys.has('u') - keys.has('d');
      b.input = { turn: h || stick.x, climb: v || stick.y, fire: fireHeld || keys.has('f') };
    }
    for (let left = dt; left > .0005;) { const s = Math.min(left, 1 / 30); Sim.step(g, s); left -= s; }
    events(); View.sync(g, dt, time);
    if (mode === 'title' && g.over && (endT += dt) > 3) { endT = 0; View.reset(); g = Sim.create({ demo: true }); }
    if (mode === 'play') {
      if (g.over) { if ((endT += dt) > 1.3) { endT = 0; const best = Math.max(g.score, +store.get('best') || 0); store.set('best', best); show('end'); result(); } }
      else hud();
    }
    if (g.won && Math.random() < dt * 14) { const p = View.SKINS[Math.floor(Math.random() * 8)]; View.burst(b.x + (Math.random() - .5) * 24, b.y + 9, b.z + (Math.random() - .5) * 24, 6, p, 6, .5, 2); }
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('go');
    View.camera(g, dt, time, mode === 'play' && g.over ? 'end' : mode); View.render();
  }

  // ---- 起動: 音と風景をすべて用意してからスタートできる ----
  addEventListener('resize', () => { if (g) View.resize(); });
  setLang(I18N.detect([params.get('lang'), store.get('lang'), ...(navigator.languages || [navigator.language])].filter(Boolean)));
  show('title');
  (async () => {
    const bar = p => $('start').style.setProperty('--p', p * 100 + '%');
    await new Promise(r => setTimeout(r, 30));
    try { View.init($('view'), lite); } catch (e) { console.error(e); $('start').textContent = 'WebGL ✕'; return; }
    g = Sim.create({ demo: true }); bar(.3); requestAnimationFrame(frame);
    await Sound.load(p => bar(.3 + p * .7));
    ready = true; $('start').disabled = false; $('start').textContent = t('start');
  })();
  if (params.has('debug')) window.__game = { get g() { return g; }, View, Sound, get mode() { return mode; } };
})();
