// 試合の状態（Sim）を 3D に映す
const View = (() => {
  const { C, ground, clamp } = Sim, V = (x, y, z) => new THREE.Vector3(x, y, z);
  let R, scene, cam, world, lite, scale, W = 1, H = 1;
  let envGeo, bodyGeo, flameGeo, skins, mats, geo;
  const balloons = new Map(), rocks = new Map(), items = new Map(), wrecks = [], P = [];
  let shotMesh, bits, storm, camH = 0, shake = 0, bitI = 0, orbit = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), CO = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const KC = { rock: '#ff3b1f', soft: '#ff9ec0', gold: '#ffc928' };

  const SKINS = [['#d6202c', '#fff6ea', '#1b4fb5'], ['#f2a51e', '#7a2f86', '#fff'], ['#2766b8', '#8fd0ee', '#fbe08a'], ['#1f9484', '#f6ead0', '#e0653a'], ['#8d3f97', '#f0a8c4', '#fff'], ['#f3dd6a', '#e2762c', '#5b2c6f'], ['#33415f', '#e9b949', '#fff'], ['#5fa04a', '#f7f0d2', '#c4452f']];
  function skinTexture([a, b, c], me) {                         // 縦じまとキリム模様
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d'), n = 16, w = 512 / n;
    for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? a : b; x.fillRect(i * w, 0, w + 1, 256); }
    x.fillStyle = a; x.fillRect(0, 0, 512, 26); x.fillStyle = c; x.fillRect(0, 26, 512, 7);
    x.fillStyle = c; x.fillRect(0, 84, 512, 58); x.fillStyle = b; x.fillRect(0, 80, 512, 5); x.fillRect(0, 141, 512, 5);
    for (let i = 0; i < n; i++) {
      x.save(); x.translate((i + .5) * w, 113);
      if (me) { x.scale(.8, 1); Icons.eye(x, 17); } else { x.fillStyle = i % 2 ? a : b; x.beginPath(); for (const p of [[0, -25], [14, 0], [0, 25], [-14, 0]]) x.lineTo(...p); x.fill(); x.fillStyle = c; x.fillRect(-4, -5, 8, 10); }
      x.restore();
    }
    x.fillStyle = c; for (let i = 0; i < 32; i++) { x.beginPath(); x.moveTo(i * 16, 200); x.lineTo(i * 16 + 8, 178); x.lineTo(i * 16 + 16, 200); x.fill(); }
    x.fillStyle = a; x.fillRect(0, 226, 512, 30);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lite ? 1 : 4; return t;
  }
  function merge(list) {
    const p = [], n = [], c = [];
    for (const [g0, color] of list) { const g = g0.toNonIndexed(); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); CO.set(color); for (let i = 0; i < g.attributes.position.count; i++) c.push(CO.r, CO.g, CO.b); }
    const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); return g;
  }
  function bodyGeometry() {
    const L = [[new THREE.CylinderGeometry(1.15, .95, 1.5, 4, 1).rotateY(Math.PI / 4).translate(0, -7.2, 0), '#a5673a'], [new THREE.TorusGeometry(1.1, .13, 5, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4).translate(0, -6.45, 0), '#5d3018'], [new THREE.BoxGeometry(.5, .35, .5).translate(0, -5.2, 0), '#c9ced6']];
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const g = new THREE.CylinderGeometry(.035, .035, 1.25, 3); g.rotateZ(x * .06); g.translate(x * .75, -5.9, z * .75); L.push([g, '#4a3428']);
    }
    for (const [x, z, h, s] of [[.42, .3, '#3a2418', '#e0503a'], [-.4, .25, '#e8c35a', '#2f7fc0'], [0, -.45, '#221a1a', '#f0b429']])
      L.push([new THREE.CapsuleGeometry(.24, .35, 2, 6).translate(x, -6.45, z), s], [new THREE.SphereGeometry(.24, 7, 5).translate(x, -5.92, z), '#f0c39c'], [new THREE.SphereGeometry(.25, 7, 4, 0, 7, 0, 1.4).translate(x, -5.88, z), h]);
    return merge(L);
  }

  function init(canvas, isLite) {
    lite = isLite;
    R = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance' });
    R.toneMapping = lite ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.12;
    if (!lite) { R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; }
    scale = Math.min(devicePixelRatio || 1, lite ? 1.25 : 2);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(55, 1, 1, 2400);
    world = Scenery.build(scene, lite);
    if (lite) scene.traverse(o => { if (o.isHemisphereLight) o.intensity = 1.25; if (o.isDirectionalLight) o.intensity = 2.3; });

    envGeo = Scenery.envelopeGeometry(lite ? 16 : 32, lite ? 9 : 16); bodyGeo = bodyGeometry(); flameGeo = new THREE.ConeGeometry(.42, 2.2, 7).translate(0, -3.9, 0);
    skins = SKINS.map((s, i) => skinTexture(s, i === 0));
    mats = {
      body: new THREE.MeshLambertMaterial({ vertexColors: true }), rock: Scenery.rockMaterial({ lite }), soft: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#3a1a1c' }),
      gold: new THREE.MeshPhongMaterial({ color: '#ffb81c', specular: '#fff0b0', shininess: 60, emissive: '#7a4600' }),
      flame: new THREE.MeshBasicMaterial({ color: '#ffc45a', transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }),
      chute: new THREE.MeshLambertMaterial({ color: '#fff3df', side: THREE.DoubleSide }),
      guard: new THREE.MeshBasicMaterial({ color: '#4fa6ff', transparent: true, opacity: .28, depthWrite: false }),
    };
    const segs = lite ? 12 : 22, cream = new THREE.Color('#fff1e6'), pink = new THREE.Color('#f59fb4'), wafer = new THREE.Color('#d9984a'), wafer2 = new THREE.Color('#b97530');
    const swirl = (t, a) => t < .38 ? Sim.profile('soft', t) : Sim.profile('soft', t) * (1 + .1 * Math.sin(a + t * 38));
    geo = {
      rock: Scenery.rockGeometry('rock', { seed: 12, segs, rings: 20, windows: 6, colorAt: Scenery.tuffColor(1, true) }),
      gold: Scenery.rockGeometry('gold', { seed: 31, segs, rings: 20, windows: 0, colorAt: (t, a, c) => c.set('#fff') }),
      soft: Scenery.rockGeometry('soft', { seed: 3, segs: segs + 6, rings: 34, rough: .01, prof: swirl, colorAt: (t, a, c) => t < .38 ? c.copy(Math.floor(t * 26) % 2 ? wafer : wafer2) : c.copy(cream).lerp(pink, .5 + .5 * Math.sin(a + t * 38)) }),
      beam: new THREE.CylinderGeometry(1, 1, 1, lite ? 12 : 24, 1, true).translate(0, .5, 0), ring: new THREE.RingGeometry(.86, 1.12, 28).rotateX(-Math.PI / 2),
      exhaust: new THREE.ConeGeometry(.55, 1, 9).rotateX(Math.PI).translate(0, -.5, 0),
      chute: new THREE.SphereGeometry(1.1, 8, 4, 0, 7, 0, 1.35), man: new THREE.CapsuleGeometry(.22, .5, 2, 5), guard: new THREE.SphereGeometry(5.4, 16, 12),
    };
    shotMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(.62, 7, 5), new THREE.MeshBasicMaterial({ fog: false }), 140); shotMesh.setColorAt(0, CO.set('#fff'));
    bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshLambertMaterial({ emissive: '#443028' }), lite ? 90 : 260); bits.setColorAt(0, CO.set('#fff'));
    for (let i = 0; i < bits.count; i++) { P.push({ life: 0 }); bits.setMatrixAt(i, ZERO); }
    shotMesh.frustumCulled = bits.frustumCulled = false; scene.add(shotMesh, bits);

    const sc = document.createElement('canvas'); sc.width = 128; sc.height = 64; const sx = sc.getContext('2d'), rr = Sim.seeded(4), gr = sx.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(206,140,84,0)'); gr.addColorStop(.5, 'rgba(206,140,84,.4)'); gr.addColorStop(1, 'rgba(190,120,70,.85)'); sx.fillStyle = gr; sx.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 70; i++) { sx.fillStyle = `rgba(255,222,176,${rr() * .22})`; const a = rr() * 128, y = 10 + rr() * 54, w = 14 + rr() * 34; sx.fillRect(a, y, w, 1.6); sx.fillRect(a - 128, y, w, 1.6); }
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.wrapS = THREE.RepeatWrapping; st.repeat.x = 10;
    storm = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 150, lite ? 32 : 64, 1, true), new THREE.MeshBasicMaterial({ map: st, transparent: true, side: THREE.DoubleSide, depthWrite: false })); storm.position.y = 62; storm.renderOrder = 3; scene.add(storm);
    resize();
  }
  function resize() {
    W = innerWidth; H = innerHeight; R.setPixelRatio(scale); R.setSize(W, H, false);
    cam.aspect = W / H; cam.fov = W < H ? 72 : 55; cam.updateProjectionMatrix();
  }
  const slower = () => { if (scale > .65) { scale *= .82; resize(); return true; } return false; };

  function makeBalloon(b) {
    const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ map: skins[b.skin], side: THREE.DoubleSide, emissive: '#ff7a30', emissiveIntensity: .06 });
    const env = new THREE.Mesh(envGeo, mat), body = new THREE.Mesh(bodyGeo, mats.body), flame = new THREE.Mesh(flameGeo, mats.flame), guard = new THREE.Mesh(geo.guard, mats.guard);
    env.castShadow = body.castShadow = !lite; guard.visible = false; g.add(env, body, flame, guard); g.rotation.order = 'YXZ'; scene.add(g);
    return { g, env, mat, flame, guard, body };
  }
  function drop(o) { scene.remove(o.g); if (o.mat) o.mat.dispose(); }
  function reset() { for (const m of [balloons, rocks, items]) { m.forEach(drop); m.clear(); } wrecks.splice(0).forEach(drop); P.forEach(p => p.life = 0); shake = 0; camH = 0; orbit = 0; }

  function burst(x, y, z, n, color, sp = 10, size = .6, up = 4) {
    if (lite) n = Math.ceil(n * .45);
    const cs = [].concat(color);
    for (let i = 0; i < n; i++) {
      const k = bitI = (bitI + 1) % P.length, p = P[k], a = Math.random() * 6.283, u = Math.random() * 2 - 1, s = sp * (.3 + Math.random() * .7), q = Math.sqrt(1 - u * u);
      Object.assign(p, { x, y, z, vx: Math.cos(a) * q * s, vy: u * s + up, vz: Math.sin(a) * q * s, life: .7 + Math.random() * .7, s: size * (.5 + Math.random()), r: Math.random() * 6 });
      bits.setColorAt(k, CO.set(cs[i % cs.length]));
    }
    bits.instanceColor.needsUpdate = true;
  }
  function wreck(b) {
    const o = balloons.get(b.id); if (!o) return; balloons.delete(b.id); o.flame.visible = o.guard.visible = false; o.t = 0; o.vx = b.vx * .4; o.vz = b.vz * .4; o.vy = 2;
    wrecks.push(o); burst(b.x, b.y, b.z, 26, SKINS[b.skin], 15, .9);
    o.men = [0, 1].map(i => { const g = new THREE.Group(), c = new THREE.Mesh(geo.chute, mats.chute), m = new THREE.Mesh(geo.man, mats.gold); c.position.y = 1.6; g.add(c, m); g.position.set(b.x + (i ? 3 : -3), b.y - 5, b.z); g.scale.setScalar(1.3); scene.add(g); return g; });
  }

  function sync(g, dt, t) {
    for (const b of g.balloons) {
      if (!b.alive) continue;
      let o = balloons.get(b.id); if (!o) balloons.set(b.id, o = makeBalloon(b));
      const ice = g.freeze > 0 && !b.me;
      o.g.position.set(b.x, b.y + (ice ? 0 : Math.sin(t * 1.7 + b.id) * .25), b.z); o.g.rotation.set(-b.vy * .008, -b.heading, -b.bank * .2);
      o.flame.visible = b.input.climb > .2 && !ice; o.flame.scale.set(1, .8 + Math.random() * .5, 1);
      o.mat.emissive.set(ice ? '#3ab8e8' : b.hurt > 0 ? '#ffffff' : '#ff7a30'); o.mat.emissiveIntensity = ice ? .45 : b.hurt > .35 ? .7 : o.flame.visible ? .2 : .06;
      o.guard.visible = b.shield > 0 && (b.shield > 1.5 || Math.sin(t * 24) > 0);
    }
    for (let i = wrecks.length; i--;) {
      const o = wrecks[i]; o.t += dt; o.vy -= 9 * dt; o.g.position.x += o.vx * dt; o.g.position.y += o.vy * dt; o.g.position.z += o.vz * dt;
      o.g.rotation.z += dt * .5; const k = Math.max(.12, 1 - o.t * 1.1); o.env.scale.set(k + .1, Math.max(.3, 1 - o.t * .4), k);
      o.men.forEach((m, j) => { m.position.y -= dt * 3.2; m.position.x += Math.sin(t * 2 + j) * dt * 1.5; m.rotation.z = Math.sin(t * 2.4 + j) * .25; });
      if (o.t > 5) { wrecks.splice(i, 1); drop(o); o.men.forEach(m => scene.remove(m)); }
      else if (o.g.position.y < ground(o.g.position.x, o.g.position.z)) o.g.visible = false;
    }

    const seen = new Set();
    for (const s of g.rocks) {
      seen.add(s.id); let o = rocks.get(s.id);
      if (!o) {
        const gr = new THREE.Group(), mesh = new THREE.Mesh(geo[s.kind], mats[s.kind]), glow = o2 => new THREE.MeshBasicMaterial({ color: KC[s.kind], transparent: true, opacity: o2, depthWrite: false, side: THREE.DoubleSide, fog: false });
        const mat = glow(.2), beam = new THREE.Mesh(geo.beam, mat), ring = new THREE.Mesh(geo.ring, mat), ex = new THREE.Mesh(geo.exhaust, mats.flame);
        mesh.scale.set(s.r, s.h, s.r); mesh.rotation.y = s.seed * 6; mesh.castShadow = !lite; mesh.receiveShadow = !lite && s.kind === 'rock';
        beam.scale.set(s.r * .8, 90, s.r * .8); beam.position.set(s.x, s.gy, s.z); ring.scale.setScalar(s.r); ring.position.set(s.x, s.gy + 1.4, s.z); ex.scale.set(s.r * 1.1, 12, s.r * 1.1); gr.add(mesh, beam, ring, ex); scene.add(gr);
        rocks.set(s.id, o = { g: gr, mesh, beam, ring, ex, mat, puff: 0 });
      }
      const fl = s.state === 'fly', warn = s.state === 'warn'; o.mesh.visible = !warn;
      o.mesh.position.set(s.x + (s.state === 'grow' ? Math.sin(t * 60) * .25 : 0), s.y, s.z); if (s.kind !== 'rock' || fl) o.mesh.rotation.y += dt * (fl ? 1.6 : .5);
      o.beam.visible = o.ring.visible = s.y < s.gy + 20; o.mat.opacity = (warn ? .2 + .12 * Math.sin(t * 16) : .13) * (s.kind === 'rock' ? 1.25 : 1);
      o.ex.visible = fl; o.ex.position.set(s.x, s.y + 1, s.z); o.ex.scale.y = 11 + Math.random() * 6;
      if ((s.state === 'grow' || (fl && s.t < 1.2)) && (o.puff -= dt) < 0) { o.puff = lite ? .22 : .08; const a = Math.random() * 6.3; burst(s.x + Math.cos(a) * s.r, s.gy + 1, s.z + Math.sin(a) * s.r, 2, ['#e6c79f', '#cfa27c'], 6, 1.2, 5); }
    }
    rocks.forEach((o, id) => { if (!seen.has(id)) { drop(o); rocks.delete(id); } });

    seen.clear();
    for (const it of g.items) {
      seen.add(it.id); let o = items.get(it.id);
      if (!o) {
        const tex = mats['i' + it.kind] || (() => { const c = new THREE.CanvasTexture(Icons.draw(it.kind)); c.colorSpace = THREE.SRGBColorSpace; return mats['i' + it.kind] = new THREE.SpriteMaterial({ map: c, fog: false, alphaTest: .4, depthWrite: false }); })();
        const s = new THREE.Sprite(tex); scene.add(s); items.set(it.id, o = { g: s });
      }
      o.g.position.set(it.x, it.y + Math.sin(t * 2.4 + it.id) * .8, it.z); o.g.scale.setScalar(Math.min(1, it.t * 3) * (7 + Math.sin(t * 5) * .4));
    }
    items.forEach((o, id) => { if (!seen.has(id)) { scene.remove(o.g); items.delete(id); } });

    const n = Math.min(g.shots.length, 140);
    for (let i = 0; i < n; i++) { const s = g.shots[i]; shotMesh.setMatrixAt(i, M.makeTranslation(s.x, s.y, s.z)); shotMesh.setColorAt(i, CO.set(s.by.me ? '#1f8bff' : '#ff5a1f')); }
    shotMesh.count = n; shotMesh.instanceMatrix.needsUpdate = true; shotMesh.instanceColor.needsUpdate = true;

    P.forEach((p, i) => {
      if (p.life <= 0) return; p.life -= dt; p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 6;
      bits.setMatrixAt(i, p.life > 0 ? M.compose(V(p.x, p.y, p.z), Q.setFromEuler(E.set(p.r, p.r * 1.3, 0)), V(1, 1, 1).multiplyScalar(p.s * Math.min(1, p.life * 2))) : ZERO);
    });
    bits.instanceMatrix.needsUpdate = true;
    storm.scale.set(g.zone, 1, g.zone); storm.material.map.offset.x = t * .05;
  }

  function camera(g, dt, t, mode) {
    const b = Sim.me(g); shake = Math.max(0, shake - dt * 2.2);
    if (mode === 'title') {
      const a = Math.sin(t * .05) * .3 + .1; cam.position.set(Math.sin(a) * 125, 47, 60 + Math.cos(a) * 60); cam.lookAt(-10, W < H ? 40 : 33, -150);
      world.tick(t, 0, 30); return;
    }
    if (mode === 'end') {
      orbit += dt * .25; const a = b.heading + Math.PI + orbit, d = 34;
      cam.position.lerp(V(b.x + Math.sin(a) * d, Math.max(b.y + 9, ground(b.x, b.z) + 24), b.z - Math.cos(a) * d), Math.min(1, dt * 1.5)); cam.lookAt(b.x, b.y - 1, b.z);
      world.tick(t, b.x, b.z); return;
    }
    camH += Sim.wrap(b.heading - camH) * Math.min(1, dt * 5);
    const fx = Math.sin(camH), fz = -Math.cos(camH), back = W < H ? 33 : 31;
    let x = b.x - fx * back, y = b.y + 14.5, z = b.z - fz * back;
    y = Math.max(y, ground(x, z) + 4);
    for (const s of Sim.statics) if (Math.hypot(s.x - x, s.z - z) < s.r + 3) y = Math.max(y, s.y + s.h + 3);
    const k = Math.min(1, dt * 9); cam.position.set(x, cam.position.y + (y - cam.position.y) * (camera.on ? k : 1), z); camera.on = true;
    cam.lookAt(b.x + fx * 45, b.y + 2, b.z + fz * 45);
    if (shake > 0) { cam.position.x += (Math.random() - .5) * shake * 1.6; cam.position.y += (Math.random() - .5) * shake * 1.6; }
    const f = (W < H ? 72 : 55) + (b.boost > 0 ? 10 : 0); if (Math.abs(cam.fov - f) > .1) { cam.fov += (f - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
    world.tick(t, b.x + fx * 45, b.z + fz * 45);
  }
  const cut = () => { camera.on = false; camH = 0; };
  const v3 = new THREE.Vector3();
  function project(o) { v3.set(o.x, o.y, o.z).project(cam); return v3.z > 1 ? null : { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, d: cam.position.distanceTo(o) }; }
  return { init, resize, slower, sync, camera, cut, reset, burst, wreck, project, SKINS, KC, render: () => R.render(scene, cam), shake: v => { shake = Math.max(shake, v); }, info: () => ({ ...R.info.render, scale }) };
})();
