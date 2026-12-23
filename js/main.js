(() => {
  const $ = id => document.getElementById(id), { C } = Sim, t = I18N.t;
  const params = new URLSearchParams(location.search);
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()), plugin = n => NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins[n] : null;   // Android アプリの中か
  const touch = NATIVE || params.has('touch') || (matchMedia('(hover: none) and (pointer: coarse)').matches);
  const lite = params.has('lite') || touch, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = { get(k) { try { return localStorage.getItem('cappa.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('cappa.' + k, v); } catch { } } };
  document.documentElement.classList.toggle('touch', touch);

  let g, mode = 'title', time = 0, paused = false, ready = false, endT = 0, toastT = 0;
  const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }; 

  // ---- 言語 ----
  function setLang(l) {
    I18N.lang = l; const L = I18N.LANGS[I18N.lang], h = document.documentElement;
    h.lang = I18N.lang; h.dir = L.rtl ? 'rtl' : 'ltr'; document.title = t('title');
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-tl]').forEach(e => e.setAttribute('aria-label', t(e.dataset.tl)));
    $('lang').value = I18N.lang; $('start').textContent = t(ready ? 'start' : 'loading');
    howto(); if (mode === 'end') result();
    $('privacy').href = `https://techgym.jp/privacy-policy${I18N.lang === 'ja' ? '' : '-en'}/`;
  }
  function howto() {
    const row = k => `<li><i data-icon="${k}"></i><div><b>${t(k)}</b><span>${t(k + 'D')}</span></div></li>`;
    const s = touch ? 'T' : 'P';
    $('howbody').innerHTML = `<p class="goal">${t('goal')}</p><p>${t('move' + s)}</p>
      <h3>${t('fall')}</h3><p>${t('fallD')}</p><ul>${Sim.ROCKS.map(k => row(k[0])).join('')}</ul><h3>${t('items')}</h3><p>${t('itemsD')}</p><ul>${[...Sim.ITEM_KINDS, 'coin'].map(row).join('')}</ul>
      <h3>${t('storm')}</h3><p>${t('stormD')}</p>`;
    $('howbody').querySelectorAll('[data-icon]').forEach(e => { const c = Icons.draw(e.dataset.icon, 112), i = document.createElement('canvas'); i.width = i.height = 112; i.getContext('2d').drawImage(c, 0, 0); e.append(i); });
  }
  $('lang').innerHTML = Object.entries(I18N.LANGS).map(([k, l]) => `<option value="${k}">${l.n}</option>`).join('');
  $('lang').onchange = e => { setLang(e.target.value); store.set('lang', I18N.lang); };

  // ---- 画面の切り替え ----
  const ui = () => Ads.banner(mode === 'title' || mode === 'end' || paused);                       // バナーはプレイ中には出さない
  function show(m) { mode = m; document.body.dataset.mode = m; ui(); }
  // 画面を移るときの全画面広告（アプリだけ）。見終わってから先へ進む
  let busy = false;
  async function viaAd(go) {
    if (!NATIVE) return go(); if (busy) return;
    busy = true; try { await Ads.interstitial(); } finally { busy = false; } go();
  }
  // 墜落のあと、広告を見るとその場で復活できる（アプリだけ、1ゲーム5回まで）
  const CONTINUES = 5; let contT = 0;
  function gameover() { if (Ads.rewardReady && g.continues < CONTINUES) { contT = 8; $('cLeft').textContent = `${t('stage')} ${g.stage}  ${t('left')} ${Sim.left(g)}`; show('cont'); } else ending(); }
  function ending() { show('end'); result(); }
  async function watch() {
    if (busy || mode !== 'cont') return; busy = true; let ok = false; try { ok = await Ads.reward(); } finally { busy = false; }
    if (!ok) { Sound.unlock(); return ending(); }
    Sim.revive(g); g.continues++; enter(t('cont'));
  }
  function toTitle() { document.body.classList.remove('crash', 'boom'); Sound.stopMusic(); setPause(false); View.reset(); g = Sim.create({ demo: true }); View.weather(g.weather.id); show('title'); }
  // 残った体力に2つ足して次のステージへ。スコアと撃墜数は持ち越す
  function next() { viaAd(() => start({ stage: g.stage + 1, score: g.score, kills: g.kills, hp: Math.min(C.PLAYER_HP, Sim.me(g).hp + 1), continues: g.continues })); }
  function banner(html) { const k = $('kill'); k.style.setProperty('--n', 1); k.innerHTML = html; fitTo(k.firstChild, place() * .94); k.classList.remove('go'); void k.offsetWidth; k.classList.add('go'); }
  // 「撃墜！」とアイテム名は、体力・レーダー・効果のアイコンにかからない場所に出す。縦画面は表示の下、横画面は左右の表示の間
  function place() {
    const box = e => e.getBoundingClientRect(), a = box(document.querySelector('#play .top')), c = box(document.querySelector('#play .corner')), e = $('play').style, wide = innerWidth > innerHeight;
    const side = wide ? Math.max(a.right, innerWidth - c.left) + 14 : box($('fx')).left + 54, room = innerWidth - side * 2, big = Math.min(72, Math.max(30, Math.min(innerWidth, innerHeight) * .08));
    e.setProperty('--side', side + 'px'); e.setProperty('--msg', (wide ? 14 : Math.max(a.bottom, c.bottom) + 10) + 'px'); e.setProperty('--big', big + 'px'); return room;
  }
  const fitTo = (e, room) => { e.style.fontSize = ''; const w = e.offsetWidth; if (w > room) e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * room / w + 'px'; };   // 長い言葉は幅に収める
  function start(carry) {
    if (!ready) return;
    g = Sim.create(carry && carry.stage ? carry : {}); g.continues = (carry && carry.continues) || 0; enter(`${t('stage')} ${g.stage}`);
  }
  function enter(label) {
    streak = 0; slowT = 0; dead = 0; hitAt2 = -1; quick = false; document.body.classList.remove('crash', 'boom'); killAt = hitAt = -99; document.body.classList.remove('storm', 'cold'); $('kill').classList.remove('go'); Sound.unlock(); Sound.startMusic(); View.reset(); View.cut(); setPause(false); keys.clear(); dropStick();
    show('play'); View.weather(g.weather.id); hud(true); banner(`<b>${label}</b>`); const f = $('fade'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    endT = 0; $('start').blur(); $('again').blur();
  }
  function setPause(p) { paused = p; $('pausebox').hidden = !p; document.body.classList.toggle('paused', p); if (p) Sound.suspend(); else if (mode === 'play') Sound.unlock(); ui(); }
  const redo = () => g.continues ? `  ${t('cont')} ×${g.continues}` : '';
  function result() {
    $('endtitle').textContent = t('lose'); $('rStage').textContent = `${t('stage')} ${g.stage}${redo()}`; $('why').textContent = t({ shot: 'wShot', rock: 'wRock', storm: 'wStorm' }[g.why]);
    $('rLeft').textContent = Sim.left(g); $('rScore').textContent = g.score; $('rKills').textContent = g.kills;
  }

  // ---- シェア ----
  async function share() {
    const url = 'https://techgym.jp/column/claude-code-game-cappa/';      // ゲームの紹介ページ
    const text = `${t('title')}\n${t('stage')} ${g.stage}  ${t('score')} ${g.score}  ${t('kills')} ${g.kills}${redo()}`;
    if (NATIVE) { try { await plugin('Share').share({ title: t('title'), text, url, dialogTitle: t('share') }); } catch { } return; }
    if (navigator.share) { try { await navigator.share({ title: t('title'), text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); }
    catch { const a = document.createElement('textarea'); a.value = `${text}\n${url}`; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) return; }
    const b = $('share'); b.textContent = t('copied'); setTimeout(() => { b.textContent = t('share'); }, 1800);
  }

  // ---- 操作 ----
  const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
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
  addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
  addEventListener('blur', () => { keys.clear(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play') setPause(true); else Sound.suspend(); } else if (mode === 'end') Sound.unlock(); });

  $('start').onclick = () => { if (ready) viaAd(() => start()); }; $('again').onclick = () => viaAd(() => start({ stage: g.stage })); $('home').onclick = $('quit').onclick = () => viaAd(toTitle); $('watch').onclick = watch; $('giveup').onclick = () => { if (!busy) ending(); }; $('share').onclick = share;
  $('how').onclick = () => $('howbox').showModal(); $('howclose').onclick = () => $('howbox').close(); $('howbox').addEventListener('close', () => viaAd(() => { }));
  $('pause').onclick = () => setPause(true); $('resume').onclick = () => viaAd(() => setPause(false));
  if (NATIVE) {
    $('foot').hidden = false; $('ver').textContent = window.APP_VERSION; $('adset').onclick = () => Ads.openPrivacy(); Ads.initDone.then(() => { $('adset').hidden = !Ads.privacy; });
    plugin('App').addListener('backButton', () => {              // 戻るボタン: 説明を閉じる、プレイ中は一時停止、それ以外の画面ではアプリを終える
      if (busy || Ads.showing) return;
      if ($('howbox').open) $('howbox').close(); else if (mode === 'cont') ending(); else if (mode !== 'play') plugin('App').exitApp(); else if (paused) $('resume').click(); else if (!g.over) setPause(true);
    });
  }
  const muteUI = () => document.body.classList.toggle('muted', Sound.muted);
  $('mute').onclick = () => { Sound.muted = !Sound.muted; muteUI(); $('mute').blur(); }; muteUI();

  // ---- 画面表示 ----
  const last = {};
  const set = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } };
  $('hp').innerHTML = '<i></i>'.repeat(C.PLAYER_HP);
  function toast(text, kind) { text = text.replace(/\+\d+/, '\u2066$&\u2069');   /* 右から書く言語でも +300 の向きを保つ */ const e = $('toast'), w = document.createElement('span'); w.textContent = text; e.dataset.kind = kind; e.replaceChildren(w); const room = place(); if (w.offsetWidth > room) w.textContent = text.replace(' \u2066', '\n\u2066'); fitTo(w, room); e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); toastT = 1.4; }
  const rc = $('radar').getContext('2d'); let radarT = 0;
  function radar(b) {
    const S = 132, k = S / 2 / 125; rc.setTransform(1, 0, 0, 1, 0, 0); rc.clearRect(0, 0, S, S); rc.save(); rc.beginPath(); rc.arc(66, 66, 65, 0, 7); rc.fillStyle = 'rgba(74,34,40,.62)'; rc.fill(); rc.clip();
    rc.translate(66, 66); rc.rotate(-b.heading); rc.translate(-b.x * k, -b.z * k);
    rc.beginPath(); rc.arc(0, 0, g.zone * k, 0, 7); rc.rect(400, -400, -800, 800); rc.fillStyle = 'rgba(232,160,90,.65)'; rc.fill('evenodd');
    const dot = (o, r, c) => { rc.fillStyle = c; rc.beginPath(); rc.arc(o.x * k, o.z * k, r, 0, 7); rc.fill(); };
    for (const s of g.rocks) { if (s.state === 'fly') dot({ x: s.tx, z: s.tz }, s.r * k + 2, '#ff3b1f'); else if (!Sim.hard(s)) dot(s, s.r * k + 1.5, Icons.COLOR[s.kind]); }
    for (const i of g.items) dot(i, i.kind === 'coin' ? 2.5 : 4, i.kind === 'coin' ? '#ffc928' : '#7fe0ff');
    for (const o of g.balloons) if (o.alive && o !== b) dot(o, 5, '#fff');
    rc.restore(); rc.fillStyle = '#ffd23e'; rc.beginPath(); rc.moveTo(66, 57); rc.lineTo(73, 74); rc.lineTo(59, 74); rc.fill();
  }
  function hud(force) {
    const b = Sim.me(g); if (force) for (const k in last) delete last[k];
    set('left', Sim.left(g)); set('score', g.score); set('stage', `${t('stage')} ${g.stage}`);
    if (last.hp !== b.hp) { last.hp = b.hp; [...$('hp').children].forEach((e, i) => e.classList.toggle('off', i >= b.hp)); $('hp').setAttribute('aria-label', b.hp + '/' + C.PLAYER_HP); }
    for (const e of $('fx').children) { const k = e.dataset.k, v = b[k], q = Math.ceil(v * 5); if (last[k] !== q) { last[k] = q; e.hidden = !q; e.lastElementChild.style.width = v / C[k.toUpperCase()] * 100 + '%'; } }
    const out = Math.hypot(b.x, b.z) > g.zone; if (last.cold !== b.slow > 0) { last.cold = b.slow > 0; document.body.classList.toggle('cold', last.cold); } if (last.out !== out) { last.out = out; document.body.classList.toggle('storm', out); }
    const now = performance.now(); if (now - radarT > (lite ? 100 : 40)) { radarT = now; radar(b); }
  }

  // 仕留めた瞬間: 一拍止まってからスロー、閃光、寄り、上昇音。続けて落とすほど派手になる
  let combo = 0, hitAt = -9, streak = 0, killAt = -99, slowT = 0;
  function killed() {
    const gap = time - killAt; streak = gap < 9 ? streak + 1 : 1; killAt = time; const n = Math.min(streak, 5);
    slowT = reduced ? 0 : gap > 6 ? .5 : 0;                 // 立て続けに落とすときは、流れを止めない
    if (!reduced) { View.punch(9 + n * 1.5); View.shake(.8 + n * .15); }
    Sound.play('kill', .95, 1 + (n - 1) * .122); if (navigator.vibrate) try { navigator.vibrate([30, 30, 70]); } catch { }
    const k = $('kill'); k.style.setProperty('--n', 1 + (n - 1) * .08); k.innerHTML = `<b>${t('down')}${streak > 1 ? ` <i>×${streak}</i>` : ''}</b><span>+${C.PTS.kill}</span>`;
    fitTo(k.firstChild, place() * .94);
    k.classList.remove('go'); void k.offsetWidth; k.classList.add('go');
  }
  View.onwreck = p => { if (mode === 'title') return; const b = Sim.me(g), v = Math.max(0, 1 - Math.hypot(p.x - b.x, p.z - b.z) / 150); Sound.play('explode', v); if (!reduced && v > .3) View.shake(v); };
  // 自機の墜落: 被弾の一瞬を止めて見せ、落下を追い、激突でもう一度ゆっくりにする
  let dead = 0, hitAt2 = -1, quick = false;
  const pace = () => { if (reduced || !g.over || g.won || mode === 'title') return 1; if (hitAt2 >= 0) { const h = dead - hitAt2; return h < .5 ? .16 : Math.min(1, .16 + (h - .5) * 1.4); } return dead < .45 ? .07 : Math.min(1, .3 + (dead - .45) * 1.5); };
  View.onhero = () => { hitAt2 = dead; Sound.play('wreck', 1); if (!reduced) { View.shake(2.6); if (navigator.vibrate) try { navigator.vibrate([200, 60, 120]); } catch { } } document.body.classList.add('boom'); };
  const hurry = e => { if (mode === 'play' && !paused && g.over && !e.repeat && (g.won ? endT > 1.8 : dead > 2)) quick = true; };
  addEventListener('pointerdown', hurry); addEventListener('keydown', hurry);
  let coinRun = 0, coinAt = -9;
  const pop = (e, v) => { View.boom(e.x, e.y, e.z); if (mode !== 'title') Sound.play('boom', v, .85 + Math.random() * .3); };
  function events() {
    const b = Sim.me(g), live = mode !== 'title', vol = e => live ? Math.max(0, 1 - Math.hypot(e.x - b.x, e.z - b.z) / 130) : 0;
    for (const e of g.events) {
      if (e.type === 'shot') { if (live) Sound.play('shot', e.me ? .5 : vol(e) * .4, .9 + Math.random() * .25); }
      if (e.type === 'hit') { View.burst(e.x, e.y, e.z, 7, ['#fff', '#ffcf6a'], 9, .45); if (e.why === 'shot') pop(e, e.b.me || e.mine ? .8 : vol(e) * .5); if (e.b.me && live) { Sound.play('hurt', .8); if (!reduced) View.shake(.7); document.body.classList.remove('ouch'); void document.body.offsetWidth; document.body.classList.add('ouch'); } else if (e.mine && live) { combo = time - hitAt < 1.5 ? combo + 1 : 0; hitAt = time; Sound.play('tick', .75, 1 + Math.min(combo, 5) * .12); } }
      if (e.type === 'spark') { View.burst(e.x, e.y, e.z, 8, ['#e8caa4', '#ffb52a'], 12, .5); pop(e, vol(e) * .4); }
      if (e.type === 'guard') { View.burst(e.x, e.y, e.z, 5, '#6fc4ff', 12, .4); if (live) Sound.play('guard', vol(e) * .6); }
      if (e.type === 'down') { View.wreck(e.b, live); if (live) Sound.play('pop', e.b.me ? 1 : e.mine ? .9 : vol(e) * .5); if (e.mine && live) killed(); }
      if (e.type === 'rumble') Sound.play('rumble', vol(e));
      if (e.type === 'fly') Sound.play('launch', vol(e) * .7);
      if (e.type === 'smash') { View.burst(e.x, e.y, e.z, 26, ['#e6c79f', '#b98a68', '#7d6153'], 18, 1.6); Sound.play('smash', vol(e)); }
      if (e.type === 'take') { View.burst(e.x, e.y, e.z, 26, e.kind === 'gold' ? ['#ffd23e', '#fff0a8'] : e.kind === 'green' ? ['#86c26a', '#e6ffd6'] : ['#fff1e6', '#f59fb4'], 14, 1); if (e.me && live) { Sound.play(e.kind === 'green' ? 'soft' : e.kind, .8); toast(`${t(e.kind)}${C.PTS[e.kind] ? ' +' + C.PTS[e.kind] : ''}`, e.kind); } }
      if (e.type === 'crash') {                                // 近いほど大きく、画面も揺れる
        const v = vol(e), k = e.s.shard ? .5 : 1; View.crash(e.s, e.x, e.y, e.z); Sound.play({ soft: 'splat', red: 'explode' }[e.s.kind] || 'crash', Math.pow(v, .7) * 1.3 * k, .92 + Math.random() * .16); if (e.s.kind === 'blue') Sound.play('ice', v);
        if (live && !reduced && v > .3) View.shake(v * 1.5 * k);
      }
      if (e.type === 'bolt') { View.bolt(e.x, e.y, e.z); pop(e, 0); if (live) { Sound.play('thunder', Math.max(.25, vol(e))); if (!reduced) View.shake(1); } }
      if (e.type === 'near' && live) { Sound.play('near', .8); toast(`${t('near')} +${C.PTS.near}`, 'near'); if (!reduced) View.shake(.5); }
      if (e.type === 'rush' && live) { Sound.play('rumble', 1, .7); if (!reduced) View.shake(1.1); }
      if (e.type === 'split') { View.burst(e.x, e.y, e.z, 26, ['#a673cf', '#6b4a86', '#d9c3a2'], 20, 1.2); View.smoke(e.x, e.y, e.z, 8, '#c9b2dd', 9, 9, 2, 1.2); Sound.play('smash', vol(e)); }
      if (e.type === 'item') {
        View.burst(e.x, e.y, e.z, e.kind === 'coin' ? 8 : 20, [Icons.COLOR[e.kind], '#fff'], 14, .6);
        if (e.me && live) { Sound.play({ coin: 'coin', fire: 'fire', vacuum: 'vacuum' }[e.kind] || 'item', .7); if (e.kind === 'coin') coinRun = time - coinAt < 1.2 ? coinRun + 1 : 0, coinAt = time; if (t(e.kind)) toast(t(e.kind), e.kind); }
        else if (live && ((e.kind === 'freeze' && b.slow > 0) || (e.kind === 'blast' && vol(e) > .5))) toast(t(e.kind), e.kind);
        if (e.kind === 'freeze') { View.wave(e.b.x, e.b.y, e.b.z, 120, '#8fe0ff', 1); Sound.play('ice', e.me ? 1 : vol(e)); }
        if (e.kind === 'blast') { View.wave(e.b.x, e.b.y, e.b.z, C.BLAST_R * .55, '#ff9a3a', .7); View.smoke(e.b.x, e.b.y, e.b.z, 14, '#ffb060', 13, 34, 2, .8); View.burst(e.b.x, e.b.y, e.b.z, 40, ['#ffb52a', '#fff0a8', '#4a3a36'], 46, 1, 0); Sound.play('explode', e.me ? 1 : vol(e)); if (live && !reduced) View.shake(e.me ? 1 : vol(e)); }
      }
      if (e.type === 'over') { Sound.stopMusic(); Sound.play('doom', 1); dead = 0; hitAt2 = -1; slowT = 0; dropStick(); $('toast').classList.remove('go'); document.body.classList.remove('storm', 'cold'); document.body.classList.add('crash'); if (!reduced) { View.shake(1); if (navigator.vibrate) try { navigator.vibrate(120); } catch { } } }
      if (e.type === 'win') { Sound.stopMusic(); endT = 0; quick = false; }
    }
    g.events.length = 0;
  }

  // ---- メインループ ----
  let prev = 0, slow = 0, frames = 0, skip = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (lite && mode === 'title' && (skip ^= 1)) return;         // タイトルの背景は半分の頻度で十分
    const raw = Math.min(.25, (now - prev) / 1000), dt = Math.min(.1, raw) * (slowT > 0 ? (slowT > .5 ? .06 : .4) : 1) * pace(); prev = now; slowT -= raw;
    if (paused || busy || document.hidden) return;
    if (mode === 'cont' && (contT -= raw) <= 0) ending();
    if (ready && mode === 'play' && raw < .2) { frames++; if (raw > .024) slow++; if (frames >= 60) { if (slow > 30) View.slower(); frames = slow = 0; } }
    time += dt;
    const b = Sim.me(g);
    if (mode === 'play' && !g.over) {
      const h = keys.has('r') - keys.has('l'), v = keys.has('u') - keys.has('d');
      b.input = { turn: h || stick.x, climb: v || stick.y };
    }
    for (let left = dt; left > .0005;) { const s = Math.min(left, 1 / 30); Sim.step(g, s); left -= s; }
    events(); View.sync(g, dt, time);
    if (mode === 'title' && g.over && (endT += dt) > 3) { endT = 0; View.reset(); g = Sim.create({ demo: true }); }
    if (mode === 'play') {
      let done = false;
      if (g.over && !g.won) {
        const was = dead; dead += raw; if (was < .4 && dead >= .4 && hitAt2 < 0) Sound.play('fall', .75);
        if (hitAt2 >= 0 && was - hitAt2 < 1.1 && dead - hitAt2 >= 1.1) Sound.play('over', .8);
        done = quick || dead > 9 || (hitAt2 >= 0 && dead - hitAt2 > 2.4);
      }
      if (g.won) {                                          // 最後の1機: 祝って、次のステージへ
        const was = endT; endT += raw; if (was < .9 && endT >= .9) { slowT = 0; Sound.play('win', .9); banner(`<b>${t('clear')}</b><span>+${C.PTS.win * g.stage}</span>`); }
        if (endT > 3.6 || quick) { endT = 0; next(); }
      } else if (g.over) { if (done) { quick = false; endT = 0; const best = Math.max(g.score, +store.get('best') || 0); store.set('best', best); gameover(); } }
    }
    if (g.won && Math.random() < dt * 14) { const p = View.SKINS[Math.floor(Math.random() * 8)].slice(0, 3); View.burst(b.x + (Math.random() - .5) * 24, b.y + 9, b.z + (Math.random() - .5) * 24, 6, p, 6, .5, 2); }
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('go');
    View.camera(g, dt, time, mode === 'play' && g.over ? 'end' : mode); if (mode === 'play' && (!g.over || g.won)) hud(); View.render();
  }

  // ---- 起動: 音と風景をすべて用意してからスタートできる ----
  addEventListener('resize', () => { if (g) View.resize(); });
  setLang(I18N.detect([params.get('lang'), store.get('lang'), ...(navigator.languages || [navigator.language])].filter(Boolean)));
  show('title');
  (async () => {
    const bar = p => $('start').style.setProperty('--p', p * 100 + '%');
    await new Promise(r => setTimeout(r, 30));
    const t0 = performance.now(); try { View.init($('view'), lite); window.__build = Math.round(performance.now() - t0); } catch (e) { console.error(e); $('start').textContent = 'WebGL ✕'; return; }
    howto(); document.querySelectorAll('#fx [data-k]').forEach(e => e.prepend(Icons.draw({ triple: 'gold', slow: 'freeze' }[e.dataset.k] || e.dataset.k, 96)));
    g = Sim.create({ demo: true }); View.weather(g.weather.id); bar(.3); requestAnimationFrame(frame);
    await Sound.load(p => bar(.3 + p * .7));
    ready = true; $('start').disabled = false; $('start').textContent = t('start');
  })();
  if (params.has('debug')) window.__game = { killed, toast, start, get g() { return g; }, View, Sound, get mode() { return mode; } };   // @web-only
})();
