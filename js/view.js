// 試合の状態（Sim）を 3D に映す
const View = (() => {
  const { C, ground, clamp } = Sim, V = (x, y, z) => new THREE.Vector3(x, y, z);
  let R, scene, cam, world, lite, scale, W = 1, H = 1;
  let envGeo, bodyGeo, flameGeo, skins, mats, geo;
  const balloons = new Map(), rocks = new Map(), items = new Map(), wrecks = [], P = [];
  const fires = [], puffs = []; let hero = null, trail, puffI = 0, fireI = 0, punch = 0, shotMesh, bits, storm, camH = 0, shake = 0, bitI = 0, orbit = 0;
  const UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), CO = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const smokes = [], waves = []; let smokeI = 0, waveI = 0;

  // [地, 差し色, 帯, 柄]。実際の観光気球に多い、縦じま・らせん・ジグザグ・横帯
  const SKINS = [['#c21f2b', '#f3ece0', '#1b4796', 'me'], ['#e39a26', '#6d2b72', '#f3ece0', 'zig'], ['#235a9c', '#e9e4d6', '#e0b13a', 'spiral'], ['#1d8076', '#f0e4c8', '#d2603a', 'stripe'], ['#7a3682', '#e6b7c8', '#f0e9dc', 'spiral'], ['#ecd05e', '#d06a28', '#7b2e3a', 'band'], ['#2c3954', '#dca93f', '#ece6da', 'zig'], ['#4f8a42', '#efe8ca', '#b8402c', 'stripe']];
  function skinTexture([a, b, c, kind]) {
    const S = lite ? 512 : 1024, cv = document.createElement('canvas'); cv.width = S; cv.height = S / 2; const x = cv.getContext('2d'); x.scale(S / 768, S / 768);
    const G = 24, w = 32, rows = 32, h = 12, r = Sim.seeded(a.length + c.charCodeAt(2));
    for (let i = 0; i < G; i++) for (let j = 0; j < rows; j++) {             // 1枚ずつ縫い合わせた布
      let k = a;
      if (kind === 'stripe') k = i % 4 < 2 ? a : i % 4 === 2 ? b : c;
      if (kind === 'spiral') k = [a, a, b, c][(i + Math.floor(j / 2)) % 4];
      if (kind === 'zig') { const z = Math.abs((i % 6) - 2.5) * 2 | 0; k = [a, a, b, b, c, a][Math.floor((j + z * 1.2) / 3.4) % 6]; }
      if (kind === 'band') k = j % 11 < 5 ? a : j % 11 < 8 ? b : c;
      if (kind === 'me') k = i % 4 < 2 ? a : b;
      if (j < 2) k = c; x.fillStyle = k; x.fillRect(i * w, j * h, w + .5, h + .5);
      x.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .055})`; x.fillRect(i * w, j * h, w, h);
    }
    if (kind === 'me') { x.fillStyle = c; x.fillRect(0, 122, 768, 74); x.fillStyle = b; x.fillRect(0, 118, 768, 4); x.fillRect(0, 196, 768, 4); for (let i = 0; i < 12; i++) { x.save(); x.translate((i + .5) * 64, 159); Icons.eye(x, 23); x.restore(); } }
    for (let j = 0; j < rows; j++) { x.fillStyle = 'rgba(0,0,0,.09)'; x.fillRect(0, j * h, 768, .8); }
    for (let i = 0; i < G; i++) { const g = x.createLinearGradient(i * w, 0, (i + 1) * w, 0); g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(.12, 'rgba(0,0,0,.04)'); g.addColorStop(.5, 'rgba(255,255,255,.07)'); g.addColorStop(.88, 'rgba(0,0,0,.04)'); g.addColorStop(1, 'rgba(0,0,0,.3)'); x.fillStyle = g; x.fillRect(i * w, 0, w, 384); }
    const s = x.createLinearGradient(0, 330, 0, 384); s.addColorStop(0, 'rgba(40,25,20,0)'); s.addColorStop(1, 'rgba(40,25,20,.55)'); x.fillStyle = s; x.fillRect(0, 330, 768, 54);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lite ? 1 : 8; return t;
  }
  function wickerTexture() {                                   // 左上の隅は無地（カゴ以外の部品用）
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#7d6248'; x.fillRect(0, 0, 64, 64);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) { x.fillStyle = (i + j) % 2 ? '#fff' : '#cbb79c'; x.fillRect(i * 8 + .5, j * 4 + .5, 7, 3); } x.fillStyle = '#fff'; x.fillRect(0, 0, 8, 8);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function merge(list) {
    const p = [], n = [], c = [], u = [];
    for (const [g0, color, tex] of list) { const g = g0.toNonIndexed(), q = g.attributes; p.push(...q.position.array); n.push(...q.normal.array); CO.set(color); for (let i = 0; i < q.position.count; i++) { c.push(CO.r, CO.g, CO.b); tex ? u.push(q.uv.getX(i), q.uv.getY(i)) : u.push(.06, .94); } }
    const g = new THREE.BufferGeometry(); for (const [k, a, m] of [['position', p, 3], ['normal', n, 3], ['color', c, 3], ['uv', u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, m)); return g;
  }
  function bodyGeometry() {
    const L = [[new THREE.BoxGeometry(2.1, 1.15, 1.35).translate(0, -7.42, 0), '#a0693c', 1]], bar = (w, h, d, x, y, z, c) => L.push([new THREE.BoxGeometry(w, h, d).translate(x, y, z), c]);
    for (const z of [-.68, .68]) bar(2.26, .16, .14, 0, -6.84, z, '#4b2c1a'); for (const x of [-1.05, 1.05]) bar(.14, .16, 1.4, x, -6.84, 0, '#4b2c1a');
    bar(.12, 1.1, 1.3, 0, -7.35, 0, '#7a4d2c'); bar(.9, .1, .5, 0, -5.72, 0, '#8d9299'); for (const x of [-.25, .25]) L.push([new THREE.CylinderGeometry(.13, .16, .42, lite ? 6 : 10).translate(x, -5.5, 0), '#c5c9ce']);
    for (const [x, z] of [[1, .62], [1, -.62], [-1, .62], [-1, -.62]]) {
      const rope = (a, b, t, c) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(t, t, d.length(), 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); const m = a.clone().add(b).multiplyScalar(.5); L.push([g.translate(m.x, m.y, m.z), c]); };
      rope(V(x, -6.8, z), V(x * .42, -5.72, z * .4), .035, '#6b6f75'); rope(V(x * .42, -5.72, z * .4), V(x * .7, -5.55 + .02, z * 1.05), .018, '#d8cfc0');
    }
    const who = [['#33261f', '#9c3b30'], ['#b99a5e', '#34597d'], ['#4a3527', '#c9a24a'], ['#1f1a1a', '#4d6b4a'], ['#7a5236', '#d8d0c2'], ['#2b2220', '#5a4470']];
    who.slice(0, lite ? 4 : 6).forEach(([h, s], i) => { const x = (i % 3 - 1) * .62 + (i > 2 ? .12 : 0), z = i > 2 ? -.32 : .3, k = lite ? [5, 4] : [8, 6]; L.push([new THREE.CapsuleGeometry(.15, .3, 2, k[0]).translate(x, -6.8, z), s], [new THREE.SphereGeometry(.13, ...k).translate(x, -6.42, z), '#d9a988'], [new THREE.SphereGeometry(.142, ...k, 0, 7, 0, 1.5).translate(x, -6.4, z - .015), h]); });
    return merge(L);
  }

  function init(canvas, isLite) {
    lite = isLite;
    R = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance' });
    R.toneMapping = lite ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.02;
    if (!lite) { R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; }
    scale = Math.min(devicePixelRatio || 1, lite ? 1.25 : 2);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(55, 1, 1, 2400);
    world = Scenery.build(scene, lite);

    envGeo = Scenery.envelopeGeometry(lite ? 24 : 96, lite ? 9 : 20, lite ? 0 : .035); bodyGeo = bodyGeometry(); flameGeo = new THREE.ConeGeometry(.42, 2.2, 7).translate(0, -3.9, 0);
    skins = SKINS.map((s, i) => skinTexture(s));
    mats = {
      body: new THREE.MeshLambertMaterial({ vertexColors: true, map: wickerTexture() }), man: new THREE.MeshLambertMaterial({ color: '#8c4034' }), ice: new THREE.MeshLambertMaterial({ color: '#bfeaff', emissive: '#2c6f96', transparent: true, opacity: .5, depthWrite: false }), soft: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#3a1a1c' }),
      gold: new THREE.MeshStandardMaterial({ color: '#ff9a12', metalness: 1, roughness: .24, emissive: '#6b3a00' }),
      flame: new THREE.MeshBasicMaterial({ color: '#ffc45a', transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }),
      chute: new THREE.MeshLambertMaterial({ color: '#fff3df', side: THREE.DoubleSide }),
      guard: new THREE.MeshBasicMaterial({ color: '#4fa6ff', transparent: true, opacity: .28, depthWrite: false }),
    };
    const segs = lite ? 12 : 22, cream = new THREE.Color('#fff1e6'), pink = new THREE.Color('#f59fb4');
    const swirl = (t, a) => Sim.profile('soft', t) * (1 + .1 * Math.sin(a + t * 24));
    // 奇岩の色と質感
    for (const [k, tint, glow] of [['rock', '#cdb7a2', '#000'], ['red', '#dd6a4c', '#2c0803'], ['blue', '#7fb0cf', '#041a2a'], ['purple', '#a487c2', '#150a22'], ['green', '#9bb977', '#0a1a06']]) mats[k] = Scenery.rockMaterial({ lite, tint, glow });
    const capGeo = Scenery.rockGeometry('rock', { seed: 12, segs: segs + 8, rings: lite ? 9 : 22, lo: Sim.CUT, rough: .2, colorAt: (t, a, c) => { const x = Math.cos(a), z = Math.sin(a); c.set('#c4b09a').lerp(CO.set('#8d7a6a'), Sim.smooth(.35, .7, Sim.noise(x * 2 + 5, z * 2 + t * 14))).multiplyScalar(.62 + .55 * Sim.smooth(.7, .8, t)); } });
    geo = {
      rock: capGeo, red: capGeo, blue: capGeo, purple: capGeo, green: capGeo,
      gold: Scenery.rockGeometry('rock', { seed: 12, segs: segs + 8, rings: lite ? 9 : 22, lo: Sim.CUT, rough: .1, colorAt: (t, a, c) => c.set('#fff') }),
      soft: Scenery.rockGeometry('soft', { seed: 3, segs: segs + 6, rings: 34, rough: .01, lean: 0, prof: swirl, colorAt: (t, a, c) => c.copy(cream).lerp(pink, .5 + .5 * Math.sin(a + t * 24)) }),
      disc: new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), ring: new THREE.RingGeometry(.72, 1, 40).rotateX(-Math.PI / 2), cube: new THREE.BoxGeometry(9.5, 14, 9.5).translate(0, -2, 0),
      exhaust: new THREE.ConeGeometry(.55, 1, 9).rotateX(Math.PI).translate(0, -.5, 0),
      coin: new THREE.CylinderGeometry(1.9, 1.9, .42, lite ? 16 : 32).rotateX(Math.PI / 2), chute: new THREE.SphereGeometry(1.1, 8, 4, 0, 7, 0, 1.35), man: new THREE.CapsuleGeometry(.22, .5, 2, 5), guard: new THREE.SphereGeometry(5.4, 16, 12),
    };
    // 黄金の映り込みは、この空そのものから作る
    const pm = new THREE.PMREMGenerator(R); mats.gold.envMap = pm.fromScene(scene, 0, 1, 2400).texture; mats.gold.envMapIntensity = 1.15; pm.dispose();

    const mq = lite ? 7 : 12;                                    // ミサイル本体と、煙の尾
    shotMesh = new THREE.InstancedMesh(merge([[new THREE.CylinderGeometry(.36, .36, 2.1, mq), '#ffffff'], [new THREE.ConeGeometry(.36, .9, mq).translate(0, 1.5, 0), '#ff3020'], [new THREE.BoxGeometry(1.5, .6, .1).translate(0, -.85, 0), '#ff3020'], [new THREE.BoxGeometry(.1, .6, 1.5).translate(0, -.85, 0), '#ff3020'], [new THREE.ConeGeometry(.42, 2.2, mq).rotateX(Math.PI).translate(0, -2.1, 0), '#ffc93a']]), new THREE.MeshBasicMaterial({ vertexColors: true }), 90);
    trail = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, lite ? 1 : 2), new THREE.MeshBasicMaterial({ color: '#f6f0e8', transparent: true, opacity: .34, depthWrite: false }), lite ? 260 : 640); trail.frustumCulled = false; trail.setColorAt(0, CO.set('#fff')); scene.add(trail);
    for (let i = 0; i < trail.count; i++) { puffs.push({ life: 0 }); trail.setMatrixAt(i, ZERO); } shotMesh.setColorAt(0, CO.set('#fff'));
    bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshLambertMaterial({ emissive: '#443028' }), lite ? 200 : 520); bits.setColorAt(0, CO.set('#fff'));
    for (let i = 0; i < bits.count; i++) { P.push({ life: 0 }); bits.setMatrixAt(i, ZERO); }
    shotMesh.frustumCulled = bits.frustumCulled = false; scene.add(shotMesh, bits);

    const soft = (stops, n = 64) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); stops.forEach(([a, k]) => g.addColorStop(a, k)); x.fillStyle = g; x.fillRect(0, 0, n, n); return new THREE.CanvasTexture(c); };
    const puff = soft([[0, 'rgba(255,255,255,.9)'], [.45, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);
    for (let i = 0; i < (lite ? 26 : 70); i++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, rotation: i })); p.visible = false; scene.add(p); smokes.push({ p, life: 0 }); }
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(geo.ring, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; scene.add(m); waves.push({ m, life: 0 }); }
    mats.shade = new THREE.MeshBasicMaterial({ map: soft([[0, 'rgba(40,20,14,1)'], [.55, 'rgba(40,20,14,.75)'], [1, 'rgba(40,20,14,0)']]), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
    // 炎と煙: もくもくした絵を1枚。色は明るい黄→橙→黒煙へ変わる
    const fc = document.createElement('canvas'), fx = fc.getContext('2d'); fc.width = fc.height = 128; const fi = fx.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const d = Math.hypot(x - 64, y - 64) / 64, n = Sim.fbm(x / 20 + 3, y / 20 + 7), l = 205 + 50 * Sim.smooth(.25, .75, n), i = (y * 128 + x) * 4; fi.data[i] = fi.data[i + 1] = fi.data[i + 2] = l; fi.data[i + 3] = 255 * Sim.smooth(1, .45, d + (n - .5) * .9); }
    fx.putImageData(fi, 0, 0); const fmap = new THREE.CanvasTexture(fc); fmap.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < (lite ? 34 : 80); i++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: fmap, toneMapped: false, transparent: true, depthWrite: false, rotation: i })); p.visible = false; scene.add(p); fires.push({ p, life: 0 }); }
    mats.wood = new THREE.MeshLambertMaterial({ color: '#7a4d2c' }); mats.metal = new THREE.MeshLambertMaterial({ color: '#8d949b' }); geo.plank = new THREE.BoxGeometry(1.5, .3, .7); geo.tank = new THREE.CylinderGeometry(.3, .3, 1.1, 8);
    mats.halo = puff; models();

    // 砂嵐: 渦巻く砂煙。左右は継ぎ目なし
    const sc = document.createElement('canvas'), sw = 256, sh = 128; sc.width = sw; sc.height = sh; const sx = sc.getContext('2d'), im = sx.createImageData(sw, sh);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const k = x / sw, f = u => Sim.fbm(u * 7, y / sh * 5 + Sim.noise(u * 5, y / sh * 4) * 1.6), n = f(k + 1) * (1 - k) + f(k) * k, v = y / sh, i = (y * sw + x) * 4;
      im.data[i] = 214 + n * 34; im.data[i + 1] = 164 + n * 46; im.data[i + 2] = 112 + n * 50; im.data[i + 3] = 255 * clamp(Sim.smooth(.05, .75, v + (n - .5) * .9) * (.45 + n * .6), 0, .9);
    }
    sx.putImageData(im, 0, 0);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.wrapS = THREE.RepeatWrapping; st.repeat.x = 6;
    storm = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 150, lite ? 32 : 64, 1, true), new THREE.MeshBasicMaterial({ map: st, transparent: true, side: THREE.DoubleSide, depthWrite: false })); storm.position.y = 62; storm.renderOrder = 3; scene.add(storm);
    resize();
  }
  // ---- アイテムは効き目がそのまま形になった物: ガトリング砲・盾・ロケット・氷漬けの気球・爆弾・ハート ----
  const model = {};
  function models() {
    const q = lite ? 10 : 24, cyl = (a, b, h, n = q) => new THREE.CylinderGeometry(a, b, h, n), box = (x, y, z) => new THREE.BoxGeometry(x, y, z), ball = (k, n = q) => new THREE.SphereGeometry(k, n, Math.ceil(n * .7));
    const extrude = (pts, d, bevel = .16) => new THREE.ExtrudeGeometry(pts, { depth: d, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: lite ? 1 : 3, curveSegments: lite ? 6 : 14 }).translate(0, 0, -d / 2);
    const std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .25, envMap: mats.gold.envMap, envMapIntensity: 1.1 });
    const add = (k, list) => { const g = new THREE.Group(); g.add(new THREE.Mesh(merge(list), std)); model[k] = g; return g; };

    // ミサイルポッド: 赤い弾頭が6本のぞく
    const gun = [[box(3.2, 3.1, 4.3).translate(-1, 0, 0), '#2d3f5e'], [box(.3, 3.4, 4.6).translate(.5, 0, 0), '#e0a62c'], [box(.3, 3.4, 4.6).translate(-2.5, 0, 0), '#e0a62c'], [box(1.2, .9, 1.2).translate(-1, -2, 0), '#59626d']];
    for (const y of [-.75, .75]) for (const z of [-1.35, 0, 1.35]) gun.push([cyl(.52, .52, 1.5).rotateZ(Math.PI / 2).translate(1.2, y, z), '#f4f1ea'], [new THREE.ConeGeometry(.52, 1.3, q).rotateZ(-Math.PI / 2).translate(2.6, y, z), '#e02a1c']);
    for (const g of gun) g[0].rotateZ(.32).rotateY(-.8); add('rapid', gun);

    const sh = k => { const s = new THREE.Shape(); s.moveTo(0, 3.1 * k); s.quadraticCurveTo(1.3 * k, 2.4 * k, 2.6 * k, 2.4 * k); s.quadraticCurveTo(2.8 * k, -1.4 * k, 0, -3.3 * k); s.quadraticCurveTo(-2.8 * k, -1.4 * k, -2.6 * k, 2.4 * k); s.quadraticCurveTo(-1.3 * k, 2.4 * k, 0, 3.1 * k); return s; };
    const disc = (k, z, c) => [cyl(k, k, .2).rotateX(Math.PI / 2).translate(0, .2, z), c];
    const shield = [[extrude(sh(1), .4), '#e6b030'], [extrude(sh(.84), .72), '#1c57b8']]; for (const s of [1, -1]) shield.push(disc(1.3, .5 * s, '#fff'), disc(.9, .58 * s, '#58bdea'), disc(.45, .66 * s, '#0d1a38')); add('shield', shield);

    const body = [[0, -2.4], [.85, -2.3], [1.15, -1], [1.15, .6], [.95, 1.7]].map(p => new THREE.Vector2(...p)), nose = [[.95, 1.7], [.6, 2.7], [0, 3.6]].map(p => new THREE.Vector2(...p)), fin = new THREE.Shape(); fin.moveTo(0, .3); fin.lineTo(1.5, -1.3); fin.lineTo(1.4, -2.3); fin.lineTo(0, -1.4);
    const rocket = [[new THREE.LatheGeometry(body, q), '#f3efe6'], [new THREE.LatheGeometry(nose, q), '#d3281f'], [cyl(.62, .85, .6).translate(0, -2.6, 0), '#444b54'], [cyl(.5, .5, .24).rotateX(Math.PI / 2).translate(0, .7, 1.08), '#2f9fd8'], [cyl(.5, .5, .24).rotateX(Math.PI / 2).translate(0, .7, -1.08), '#2f9fd8']];
    for (let i = 0; i < 3; i++) rocket.push([extrude(fin, .14, .05).translate(.9, -.5, 0).rotateY(i * 2.094), '#d3281f']);
    const rk = add('boost', rocket), fl = new THREE.Mesh(new THREE.ConeGeometry(.75, 2.6, 10).rotateX(Math.PI).translate(0, -4.1, 0), new THREE.MeshBasicMaterial({ color: '#ff9d2a' })), fl2 = new THREE.Mesh(new THREE.ConeGeometry(.42, 1.6, 10).rotateX(Math.PI).translate(0, -3.7, 0), new THREE.MeshBasicMaterial({ color: '#fff2a8' })); rk.add(fl, fl2); rk.rotation.z = -.5;

    const ice = new THREE.Group(), mini = new THREE.Mesh(envGeo, new THREE.MeshLambertMaterial({ map: skins[1], emissive: '#235' })); mini.scale.setScalar(.42); mini.position.y = .5;
    const basket = new THREE.Mesh(bodyGeo, mats.body); basket.scale.setScalar(.42); basket.position.y = .5;
    const block = new THREE.Mesh(box(4.7, 6.4, 4.7), new THREE.MeshStandardMaterial({ color: '#a9e2ff', roughness: .08, metalness: 0, transparent: true, opacity: .46, envMap: mats.gold.envMap, envMapIntensity: 1.6, emissive: '#1b5f88', depthWrite: false }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(block.geometry), new THREE.LineBasicMaterial({ color: '#f4fdff' })); ice.add(mini, basket, block, edge);
    const icicle = []; for (let i = 0; i < 9; i++) icicle.push([new THREE.ConeGeometry(.3, 1 + i % 3 * .5, 5).rotateX(Math.PI).translate(-2 + i * .5, -3.6 - (i % 3) * .2, i % 2 ? 2 : -2), '#d8f4ff']); ice.add(new THREE.Mesh(merge(icicle), std)); model.freeze = ice;

    const fuse = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(.9, 2.3, 0), V(1.3, 3.7, 0), V(2.5, 3.5, 0)), 8, .14, 6);
    const bomb = add('blast', [[ball(2.5), '#23262c'], [cyl(.7, .8, .8).rotateZ(-.36).translate(.86, 2.35, 0), '#5b626b'], [fuse, '#d9c08c']]), star = new THREE.Mesh(new THREE.IcosahedronGeometry(.62, 0), new THREE.MeshBasicMaterial({ color: '#ffb52a' })); star.position.set(2.6, 3.5, 0); bomb.add(star);

    // 炎・掃除機・雷
    const flameShape = (k, dx) => new THREE.LatheGeometry([[0, -2.6], [1.25, -2.3], [1.75, -1.2], [1.5, .1], [.85, 1.4], [.3, 2.6], [0, 3.4]].map(p => new THREE.Vector2(p[0] * k, (p[1] + 2.6) * k - 2.6)), q).translate(dx, 0, 0);
    const fg = new THREE.Group(); [[1.15, 0, '#ff3d0c', .62], [.8, 0, '#ff9a1e', .8], [.5, 0, '#fff0a0', 1]].forEach(([k, d, c, o], i) => { const m = new THREE.Mesh(flameShape(k, d), new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o === 1, fog: false })); m.renderOrder = 3 - i; fg.add(m); });
    for (const [x, y, k] of [[-1.35, .1, .5], [1.4, .5, .42]]) fg.add(new THREE.Mesh(flameShape(k, 0).translate(x, y + .4, 0), new THREE.MeshBasicMaterial({ color: '#ff5a10', fog: false }))); model.fire = fg;
    const hose = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.2, .9, 0), V(.6, 2.9, 0), V(2.3, 3.2, 0), V(2.9, 1.2, 0), V(2.7, -1.6, 0)]), lite ? 14 : 36, .3, lite ? 6 : 10);
    const vac = [[new THREE.SphereGeometry(1.75, q, q).scale(1.15, .85, 1).translate(-1.1, -.6, 0), '#7a3ff2'], [cyl(1.83, 1.83, .5).scale(1.15, 1, 1).translate(-1.1, -.9, 0), '#2b2440'], [cyl(.55, .7, .6).translate(.1, .7, 0), '#d8dbe2'], [hose, '#3a3f48'], [box(1, .75, 3.6).translate(3, -2.2, 0), '#ff4f7a'], [box(1.1, .25, 3.7).translate(3, -2.62, 0), '#2b2440'], [box(.9, .3, .3).translate(-1.5, .95, 0), '#ffd23e']];
    for (const z of [-1.55, 1.55]) vac.push([cyl(.75, .75, .3).rotateX(Math.PI / 2).translate(-1.6, -1.7, z), '#22252b'], [cyl(.35, .35, .36).rotateX(Math.PI / 2).translate(-1.6, -1.7, z), '#ffd23e']); add('vacuum', vac);
    const zig = new THREE.Shape(); [[.9, 3.6], [-1.9, -.3], [-.25, -.3], [-1, -3.6], [2, .8], [.35, .8], [1.9, 3.6]].forEach(([x, y], i) => i ? zig.lineTo(x, y) : zig.moveTo(x, y)); add('thunder', [[extrude(zig, .7, .14), '#ffd21a']]);
    const coin = new THREE.Group(), cg = new THREE.Mesh(geo.coin, mats.gold); coin.add(cg); for (const z of [.24, -.24]) { const m = new THREE.Mesh(geo.gold, mats.gold); m.scale.set(1.1, 5.4, .16); m.position.set(0, -4.6, z); coin.add(m); } model.coin = coin;
    for (const k of Sim.ROCKS.map(k => k[0])) { const g = new THREE.Group(), c = new THREE.Mesh(geo[k], mats[k]); if (k === 'soft') { c.scale.set(2.7, 5.9, 2.7); c.position.y = -2.9; } else { c.scale.set(3.5, 15, 3.5); c.position.y = -12.8; } g.add(c); model[k] = g; }
    icons();
  }
  // 遊び方や画面表示の絵も、同じ立体から焼く
  function icons() {
    const n = 256, rt = new THREE.WebGLRenderTarget(n, n), sc = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, 1, 1, 60), px = new Uint8Array(n * n * 4); c.position.set(3, 3, 14.5); c.lookAt(0, 0, 0);
    sc.add(new THREE.HemisphereLight('#fff', '#c9a88a', 2.2)); const d = new THREE.DirectionalLight('#fff', 2.6); d.position.set(-4, 7, 8); sc.add(d);
    const old = R.getClearColor(new THREE.Color()), oa = R.getClearAlpha(); R.setClearColor('#000', 0);
    for (const k in model) {
      const m = model[k].clone(); m.rotation.y = k === 'rapid' ? 0 : k === 'vacuum' ? -.45 : k === 'freeze' ? .5 : 0; m.scale.setScalar({ freeze: .72, vacuum: .74, blast: .84, rapid: .92, boost: .9 }[k] || (k === 'coin' ? 1.6 : k === 'soft' ? 1 : Sim.ROCKS.some(r => r[0] === k) ? 1.12 : 1)); sc.add(m);
      R.setRenderTarget(rt); R.clear(); R.render(sc, c); R.readRenderTargetPixels(rt, 0, 0, n, n, px); sc.remove(m);
      const big = document.createElement('canvas'); big.width = big.height = n; const x = big.getContext('2d'), im = x.createImageData(n, n);
      for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) { const a = ((n - 1 - y) * n + i) * 4, b = (y * n + i) * 4; for (let e = 0; e < 3; e++) im.data[b + e] = 255 * Math.pow(Math.min(1, px[a + e] / (px[a + 3] || 1)), 1 / 2.2); im.data[b + 3] = px[a + 3]; }
      x.putImageData(im, 0, 0); const s2 = document.createElement('canvas'); s2.width = s2.height = 128; const z = s2.getContext('2d'); z.imageSmoothingQuality = 'high'; z.drawImage(big, 0, 0, 128, 128); Icons.put(k, s2);
    }
    R.setRenderTarget(null); R.setClearColor(old, oa); rt.dispose();
  }

  function smoke(x, y, z, n, color, size, sp, up = 3, life = 1.6) {
    if (lite) n = Math.ceil(n * .5);
    for (let i = 0; i < n; i++) { const o = smokes[smokeI = (smokeI + 1) % smokes.length], a = i / n * 6.283 + Math.random(); Object.assign(o, { life, max: life, vx: Math.cos(a) * sp * (.6 + Math.random() * .6), vz: Math.sin(a) * sp * (.6 + Math.random() * .6), vy: up * (.4 + Math.random()), s: size * (.7 + Math.random() * .6) }); o.p.position.set(x, y, z); o.p.material.color.set(color); if (!/^#ff/.test(color)) o.p.material.color.multiplyScalar(sky.dim || 1); o.p.visible = true; }
  }
  // 天候を切り替える。夜は砂煙も暗く、気球はバーナーの火で内側から光る
  let sky = {};
  function weather(id) { sky = world.weather(id); storm.material.color.set(sky.wall || '#fff').multiplyScalar(sky.night ? .55 : 1); trail.material.color.set('#f6f0e8').multiplyScalar(Math.sqrt(sky.dim || 1)); }
  // 稲妻: 空から折れ曲がって落ちる光の帯
  const bolts = [];
  function bolt(x, y, z) {
    const p = [], n = 13, side = new THREE.Vector3().subVectors(cam.position, V(x, y, z)).setY(0).normalize(); side.set(side.z, 0, -side.x); let ox = 0;
    const line = (x0, y0, x1, y1, w) => { for (const [a, b, s] of [[x0, y0, -1], [x1, y1, -1], [x0, y0, 1], [x1, y1, -1], [x1, y1, 1], [x0, y0, 1]]) p.push(x + side.x * (a + s * w), b, z + side.z * (a + s * w)); };
    for (let i = 0; i < n; i++) { const nx = i === n - 1 ? 0 : (Math.random() - .5) * 15, y0 = y + 110 * (1 - i / n), y1 = y + 110 * (1 - (i + 1) / n); line(ox, y0, nx, y1, 1); if (i % 4 === 2) line(nx, y1, nx + (Math.random() - .5) * 34, y1 - 13, .45); ox = nx; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#fffbd0', side: THREE.DoubleSide, transparent: true, fog: false, toneMapped: false, depthWrite: false })); m.frustumCulled = false; scene.add(m); bolts.push({ m, life: .42 });
    wave(x, y, z, 20, '#fff6a8', .4); burst(x, y, z, 24, ['#fff6a8', '#ffe14a', '#fff'], 34, .5, 2);
  }
  function boom(x, y, z) { for (let i = 0; i < (lite ? 4 : 9); i++) flame(x, y, z, 4.2, .5 + Math.random() * .35, (Math.random() - .5) * 14, 5, (Math.random() - .5) * 14); wave(x, y, z, 9, '#ffe0a0', .3); burst(x, y, z, 10, ['#ffb52a', '#fff0a8', '#ff6a1a'], 20, .5, 4); }
  function wave(x, y, z, radius, color, life = .8) { const o = waves[waveI = (waveI + 1) % waves.length]; Object.assign(o, { life, max: life, r: radius }); o.m.position.set(x, y, z); o.m.material.color.set(color); o.m.visible = true; }
  // 着地: 破片を噴き上げ、砂煙を地面に走らせる
  function crash(s, x, y, z) {
    const k = s.shard ? .45 : 1, C1 = { soft: ['#fff1e6', '#f59fb4', '#ffd9de'], red: ['#ffb02e', '#ff5a1f', '#6b2a1c', '#fff0a0'], blue: ['#e6fbff', '#8fd6ff', '#4a93c4'], purple: ['#a673cf', '#6b4a86', '#d9c3a2'], green: ['#86c26a', '#d9c3a2', '#6d8f56'] }[s.kind] || ['#d9c3a2', '#a88a6c', '#7d6153', '#efe0c4'];
    burst(x, y + 1, z, 80 * k, C1, 17, 1.5 * (s.shard ? .6 : 1), 27 * (s.shard ? .6 : 1)); burst(x, y + 1, z, 44 * k, C1, 36, .8, 10);
    const dust = s.kind === 'soft' ? '#ffe3e2' : s.kind === 'blue' ? '#d9f2ff' : '#dcc5a4';
    smoke(x, y + 2, z, 16 * k, dust, 13, 24, 3, 2.1); smoke(x, y + 5, z, 10 * k, dust, 17, 5, 19, 2.6); wave(x, y + 1.5, z, 26 * k + 4, dust, .6);
    if (s.kind === 'red') { smoke(x, y + 5, z, 12, '#ff8a1e', 13, 13, 9, .7); smoke(x, y + 8, z, 9, '#4a3a36', 14, 8, 13, 2.4); wave(x, y + 3, z, C.RED_R, '#ff7a1e', .6); }
    if (s.kind === 'blue') wave(x, y + 3, z, C.BLUE_R, '#8fe0ff', 1);
  }

  function resize() {
    W = innerWidth; H = innerHeight; R.setPixelRatio(scale); R.setSize(W, H, false);
    cam.aspect = W / H; cam.fov = W < H ? 72 : 55; cam.updateProjectionMatrix();
  }
  const slower = () => { if (scale > .65) { scale *= .82; resize(); return true; } return false; };

  function makeBalloon(b) {
    const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ map: skins[b.skin], emissiveMap: skins[b.skin], side: THREE.DoubleSide, emissive: '#ffb27a', emissiveIntensity: .1 });
    const env = new THREE.Mesh(envGeo, mat), body = new THREE.Mesh(bodyGeo, mats.body), flame = new THREE.Mesh(flameGeo, mats.flame), guard = new THREE.Mesh(geo.guard, mats.guard), cube = new THREE.Mesh(geo.cube, mats.ice);
    env.castShadow = body.castShadow = !lite; guard.visible = cube.visible = false; g.add(env, body, flame, guard, cube); g.rotation.order = 'YXZ'; scene.add(g);
    return { g, env, mat, flame, guard, body, cube };
  }
  function drop(o) { scene.remove(o.g); if (o.mat) o.mat.dispose(); }
  function reset() { for (const m of [balloons, rocks, items]) { m.forEach(drop); m.clear(); } wrecks.splice(0).forEach(o => { drop(o); o.men.forEach(m => scene.remove(m)); }); P.forEach(p => p.life = Math.min(p.life, .01)); for (const o of smokes) { o.life = 0; o.p.visible = false; } for (const o of waves) { o.life = 0; o.m.visible = false; } for (const o of fires) { o.life = 0; o.p.visible = false; } if (hero) { drop(hero.o); hero.geo.dispose(); hero.men.forEach(m => scene.remove(m.g)); hero.junk.forEach(j => scene.remove(j.m)); hero = null; } shake = 0; camH = 0; orbit = 0; }

  function burst(x, y, z, n, color, sp = 10, size = .6, up = 4) {
    if (lite) n = Math.ceil(n * .6);
    const cs = [].concat(color);
    for (let i = 0; i < n; i++) {
      const k = bitI = (bitI + 1) % P.length, p = P[k], a = Math.random() * 6.283, u = Math.random() * 2 - 1, s = sp * (.3 + Math.random() * .7), q = Math.sqrt(1 - u * u);
      Object.assign(p, { x, y, z, vx: Math.cos(a) * q * s, vy: u * s + up, vz: Math.sin(a) * q * s, life: .7 + Math.random() * .7, s: size * (.5 + Math.random()), r: Math.random() * 6 });
      bits.setColorAt(k, CO.set(cs[i % cs.length]));
    }
    bits.instanceColor.needsUpdate = true;
  }
  // ---- 自機の墜落: 球皮が裂けて炎を噴き、しぼんではためきながら落ち、地面で大爆発する。専用のカメラで見せる ----
  const FIRE = ['#fff0b0', '#ffb426', '#ff7410', '#d93a0c', '#5a3024', '#2a2422'].map(c => new THREE.Color(c));
  function flame(x, y, z, size, life, vx = 0, vy = 5, vz = 0) {
    const o = fires[fireI = (fireI + 1) % fires.length], r = () => (Math.random() - .5) * size * .7;
    Object.assign(o, { life, max: life, s: size * (.7 + Math.random() * .6), vx: vx + r(), vy: vy * (.6 + Math.random() * .8), vz: vz + r() }); o.p.position.set(x + r() * .6, y + r() * .6, z + r() * .6); o.p.visible = true;
  }
  const blocked = (ax, ay, az, bx, by, bz) => {                 // 2点の間に奇岩や丘が入る度合い
    let n = 0; const dx = bx - ax, dz = bz - az, q = dx * dx + dz * dz;
    for (const s of Sim.statics) { const u = clamp(((s.x - ax) * dx + (s.z - az) * dz) / q, 0, 1), d = Math.hypot(ax + dx * u - s.x, az + dz * u - s.z); if (d < s.r + 4 && ay + (by - ay) * u < s.y + s.h + 3) n += 1; }
    for (let i = 1; i < 8; i++) { const u = i / 8; if (ground(ax + dx * u, az + dz * u) + 2 > ay + (by - ay) * u) n += .6; }
    return n;
  };
  function heroWreck(b) {
    const o = balloons.get(b.id); if (!o) return; balloons.delete(b.id); o.flame.visible = o.guard.visible = o.cube.visible = false; if (o.pod) o.pod.visible = false; if (o.vac) o.vac.visible = false;
    let best = 1e9, to, dir, eye;
    for (let i = 0; i < 12; i++) {                               // 開けた場所へ落とす
      const a = b.heading + i / 12 * 6.283, x = b.x + Math.sin(a) * 24, z = b.z - Math.cos(a) * 24; let c = Math.abs(Sim.wrap(a - b.heading)) * 3;
      for (const s of Sim.statics) c += Math.max(0, 13 + s.r - Math.hypot(s.x - x, s.z - z)) * 3 + Math.max(0, 5 + s.r - Math.hypot(s.x - (x + b.x) / 2, s.z - (z + b.z) / 2)) * 2;
      if (c < best) { best = c; dir = a; to = V(x, ground(x, z), z); }
    }
    best = 1e9; const D = W < H ? 40 : 33;
    for (let i = 0; i < 24; i++) {                               // さえぎる物がない側から撮る
      const a = i / 24 * 6.283, x = to.x + Math.sin(a) * D, z = to.z - Math.cos(a) * D, y = Math.max(ground(x, z) + 5, to.y + 7);
      const c = blocked(x, y, z, to.x, to.y + 4, to.z) * 10 + blocked(x, y, z, b.x, b.y, b.z) * 6 + Math.abs(Math.cos(a - dir)) * 3 + Math.cos(a) * 2 + Math.max(0, y - to.y - 12);
      if (c < best) { best = c; eye = V(x, y, z); }
    }
    const g2 = envGeo.clone(); o.env.geometry = g2; o.env.frustumCulled = false;
    hero = { o, geo: g2, base: Float32Array.from(envGeo.attributes.position.array), from: V(b.x, b.y, b.z), to, eye, near: V(eye.x - to.x, 0, eye.z - to.z).normalize(), t: 0, th: 0, hit: false, T: clamp(1.7 + (b.y - to.y) / 45, 2, 3), skin: SKINS[b.skin].slice(0, 3), puff: 0, men: [], junk: [], q: V(b.x, b.y, b.z), yaw: o.g.rotation.y, first: true };
    burst(b.x, b.y + 1, b.z, 90, hero.skin, 26, .7, 6); for (let i = 0; i < (lite ? 8 : 18); i++) flame(b.x, b.y + 1.5, b.z, 5, .9 + Math.random() * .5, (Math.random() - .5) * 14, 6, (Math.random() - .5) * 14);
    wave(b.x, b.y, b.z, 22, '#ffe2a8', .5);
  }
  function cloth(h, d, c, t) {                                   // d: しぼみ具合、c: 地面でつぶれた度合い
    const p = h.geo.attributes.position, B = h.base, rip = Math.min(1, h.t * 7);
    for (let i = 0; i < p.count; i++) {
      const x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2], u = clamp((y + 5.7) / 9.9, 0, 1), a = Math.atan2(z, x);
      const tear = rip * Math.max(0, 1 - Math.abs(Sim.wrap(a - h.tear)) / .75) * Sim.smooth(.3, .75, u), fold = Math.sin(a * 5 + u * 6 + t * 7) * .55 + Math.sin(a * 11 - u * 9 - t * 11) * .3;
      const k = (1 - d * .6 * Sim.smooth(0, .5, u)) * (1 + fold * d * .42 * u) * (1 - tear * (.55 + d * .25)) * (1 + c * 1.5);
      const w = d * u * u * (1 - c), wx = Math.sin(t * 8 - u * 5) * 1.9 * w, wz = Math.cos(t * 6.3 - u * 4) * 1.5 * w;
      const up = y + d * u * 3.4 - tear * 1.6, low = -7.6 + .5 + (1 + fold) * .75 * (1 - .4 * Math.hypot(x, z) / 4);
      p.setXYZ(i, x * k + wx + c * u * 5, up + (low - up) * c, z * k + wz);
    }
    p.needsUpdate = true; h.geo.computeVertexNormals();
  }
  function heroStep(dt, t) {
    const h = hero, q = h.q, o = h.o; if (h.tear === undefined) h.tear = Math.atan2(h.near.z, h.near.x) + h.yaw + .5; h.t += dt;
    if (!h.hit) {
      const s = Math.min(1, h.t / h.T), H = h.from.y - h.to.y - 4;
      q.set(h.from.x + (h.to.x - h.from.x) * s, h.from.y - H * s * s + 7 * s * (1 - s), h.from.z + (h.to.z - h.from.z) * s); q.y = Math.max(q.y, ground(q.x, q.z) + 4);
      o.g.position.copy(q); o.g.rotation.set(Math.sin(h.t * 5.1) * .3 * Math.min(1, h.t * 2), h.yaw + h.t * h.t * .5, Math.sin(h.t * 4.2 + 1) * .38 * Math.min(1, h.t * 2));
      cloth(h, Sim.smooth(.02, .75, s), 0, t); o.mat.emissive.set('#ff6a1e'); o.mat.emissiveIntensity = .25 + Math.random() * .3 + s * .25;
      if ((h.puff -= dt) < 0) { h.puff = lite ? .055 : .022; const a = h.tear - o.g.rotation.y, r = 2.6 * (1 - s * .5); flame(q.x + Math.cos(a) * r, q.y + 2 + s * 3, q.z + Math.sin(a) * r, 4.5, 1.5, 0, 6); if (Math.random() < .5) flame(q.x, q.y - 5, q.z, 2.4, .8, 0, 6); burst(q.x, q.y + 1, q.z, 2, ['#ffb52a', '#ff6a1a', ...h.skin], 9, .55, 5); }
      if (!h.men.length && s > .3) for (let i = 0; i < 4; i++) {   // 乗客は放り出され、パラシュートが開く
        const g = new THREE.Group(), c = new THREE.Mesh(geo.chute, mats.chute), m = new THREE.Mesh(geo.man, mats.man), a = i * 1.57 + .6; c.position.y = 1.6; c.scale.setScalar(.01); g.add(c, m); g.position.set(q.x, q.y - 6, q.z); g.scale.setScalar(1.35); scene.add(g); h.men.push({ g, c, t: 0, vx: Math.cos(a) * 7, vy: 11 + i * 1.6, vz: Math.sin(a) * 7 });
      }
      if (s >= 1) {
        h.hit = true; o.body.visible = false; const gy = ground(q.x, q.z); h.gy = gy; q.y = gy;
        burst(q.x, gy + 2, q.z, 110, ['#ffb02e', '#ff5a1f', '#fff0a0', '#6b2a1c', ...h.skin], 30, .8, 26); burst(q.x, gy + 1, q.z, 60, ['#d9c3a2', '#a88a6c', '#7d6153'], 38, .7, 10);
        for (let i = 0; i < (lite ? 24 : 52); i++) { const a = Math.random() * 6.283, v = 4 + Math.random() * 15; flame(q.x, gy + 4, q.z, 11 + Math.random() * 6, .9 + Math.random() * 1.4, Math.cos(a) * v, 13, Math.sin(a) * v); }
        smoke(q.x, gy + 2, q.z, 26, '#dcc5a4', 13, 30, 3, 2.2); wave(q.x, gy + 2, q.z, 42, '#ffd79a', .7); wave(q.x, gy + 3, q.z, 24, '#fff6d8', .4);
        for (let i = 0; i < 11; i++) { const m = new THREE.Mesh(i % 4 ? geo.plank : geo.tank, i % 4 ? mats.wood : mats.metal), a = i * 2.4, v = 7 + Math.random() * 10; m.castShadow = !lite; m.position.set(q.x, gy + 2, q.z); scene.add(m); h.junk.push({ m, vx: Math.cos(a) * v, vy: 12 + Math.random() * 14, vz: Math.sin(a) * v, r: 5 + Math.random() * 9 }); }
        const sh = new THREE.Mesh(geo.disc, mats.shade.clone()), gx = (ground(q.x + 3, q.z) - ground(q.x - 3, q.z)) / 6, gz = (ground(q.x, q.z + 3) - ground(q.x, q.z - 3)) / 6; sh.material.opacity = .8; sh.scale.setScalar(13); sh.position.set(q.x, gy + .4, q.z); sh.quaternion.setFromUnitVectors(V(0, 1, 0), V(-gx, 1, -gz).normalize()); scene.add(sh); h.junk.push({ m: sh, done: 1 });   // 焦げ跡
        if (View.onhero) View.onhero();
      }
    } else {
      h.th += dt; const c = Sim.smooth(0, 1.1, h.th); o.g.position.set(q.x, h.gy + 7.4 , q.z); o.g.rotation.x *= 1 - Math.min(1, dt * 6); o.g.rotation.z *= 1 - Math.min(1, dt * 6);
      cloth(h, 1, c, t * (1 - c * .75)); o.mat.color.setScalar(1 - .72 * c); o.mat.emissiveIntensity = (.5 + Math.random() * .25) * (1 - c * .75);
      if ((h.puff -= dt) < 0) { h.puff = lite ? .1 : .04; const a = Math.random() * 6.3, r = Math.random() * 4.5; flame(q.x + Math.cos(a) * r, h.gy + 1.5, q.z + Math.sin(a) * r, 4.4, 2.1, 1.5, 8); }
    }
    for (const j of h.junk) { const p = j.m.position; if (j.done) continue; j.vy -= 30 * dt; p.x += j.vx * dt; p.y += j.vy * dt; p.z += j.vz * dt; j.m.rotation.x += j.r * dt; j.m.rotation.y += j.r * .7 * dt; const gy = ground(p.x, p.z) + .3; if (p.y < gy) { p.y = gy; if (Math.abs(j.vy) < 5) j.done = 1; j.vy = Math.abs(j.vy) * .38; j.vx *= .55; j.vz *= .55; j.r *= .5; burst(p.x, gy, p.z, 2, '#d9c3a2', 5, .5, 4); } }
    h.men.forEach((m, i) => { m.t += dt; const p = m.g.position, k = Sim.smooth(.45, .8, m.t); m.vy += ((k > .3 ? -3.4 : m.vy - 20 * dt) - m.vy) * (k > .3 ? Math.min(1, dt * 5) : 1); m.vx *= 1 - .5 * dt; m.vz *= 1 - .5 * dt; const gy = ground(p.x, p.z) + .8; if (p.y > gy) { p.x += m.vx * dt; p.z += m.vz * dt; p.y = Math.max(gy, p.y + m.vy * dt); m.g.rotation.z = k ? Math.sin(t * 2.4 + i) * .25 : m.t * 9; } m.c.scale.setScalar(Math.max(.01, k)); });
  }
  function heroCam(dt) {
    const h = hero, s = Math.min(1, h.t / h.T), e = Sim.smooth(0, .8, s), q = h.q; let at, p;
    if (!h.hit) { const n = 17 + s * 8; p = V(q.x + h.near.x * n, h.from.y + 1 - s * 3, q.z + h.near.z * n).lerp(h.eye, e); at = V(q.x, q.y - .5 + s * 2, q.z); }
    else { const k = Math.min(h.th, 9); p = h.eye.clone().add(V(h.near.x * k * 1.6, k * 1.1, h.near.z * k * 1.6)); at = V(q.x, h.gy + 5 + Math.min(3, k * 1.4), q.z); }
    p.y = Math.max(p.y, ground(p.x, p.z) + 3.5); if (h.first) { h.at = at.clone(); h.first = false; cam.position.copy(p); } cam.position.copy(p); h.at.lerp(at, Math.min(1, dt * 12));
    if (shake > 0) { cam.position.x += (Math.random() - .5) * shake * 1.5; cam.position.y += (Math.random() - .5) * shake * 1.5; }
    cam.lookAt(h.at); if (!h.hit) cam.rotateZ(Math.sin(h.t * 2.6) * .1);
    cam.fov = (W < H ? 66 : 44) + (h.hit ? Math.min(6, h.th * 3) : 8 * e); cam.updateProjectionMatrix();
  }
  function wreck(b, live) {
    if (b.me && live) return heroWreck(b);
    const o = balloons.get(b.id); if (!o) return; balloons.delete(b.id); o.flame.visible = o.guard.visible = o.cube.visible = false; if (o.pod) o.pod.visible = false; if (o.vac) o.vac.visible = false; o.t = 0; o.vx = b.vx * .4; o.vz = b.vz * .4; o.vy = 4; o.skin = b.skin; o.puff = 0;
    wrecks.push(o); burst(b.x, b.y, b.z, 46, SKINS[b.skin].slice(0, 3), 20, 1.1); smoke(b.x, b.y, b.z, 8, '#ff9a2e', 10, 12, 4, .6); wave(b.x, b.y, b.z, 18, '#ffd08a', .5);
    o.men = [0, 1].map(i => { const g = new THREE.Group(), c = new THREE.Mesh(geo.chute, mats.chute), m = new THREE.Mesh(geo.man, mats.man); c.position.y = 1.6; g.add(c, m); g.position.set(b.x + (i ? 3 : -3), b.y - 5, b.z); g.scale.setScalar(1.3); scene.add(g); return g; });
  }

  function sync(g, dt, t) {
    for (const b of g.balloons) {
      if (!b.alive) continue;
      let o = balloons.get(b.id); if (!o) balloons.set(b.id, o = makeBalloon(b));
      const ice = b.ice > 0 || b.slow > 0; o.cube.visible = ice && !b.me;
      o.g.position.set(b.x, b.y + (ice ? 0 : Math.sin(t * 1.7 + b.id) * .25), b.z); o.g.rotation.set(-b.vy * .008, -b.heading, -b.bank * .2);
      o.g.scale.setScalar(b.age < 0 ? .08 + .92 * Sim.smooth(-1.4, 0, b.age) : 1);                    // 谷底でふくらんで飛び立つ
      o.flame.visible = b.input.climb > .2 && !ice; o.flame.scale.set(1, .8 + Math.random() * .5, 1);
      o.mat.emissive.set(ice ? '#3ab8e8' : b.hurt > 0 ? '#ffffff' : '#ffb27a'); o.mat.emissiveIntensity = ice ? .45 : b.hurt > .35 ? 1.1 : sky.night ? (o.flame.visible ? 1 : .5) + Math.sin(t * 9 + b.id) * .05 : o.flame.visible ? .42 : .1;
      const arm = b.rapid > 0 || b.triple > 0; if (arm && !o.pod) { o.pod = model.rapid.clone(); o.pod.scale.setScalar(.42); o.pod.position.y = -9.1; o.g.add(o.pod); }
      if (o.pod) { o.pod.visible = arm; o.pod.rotation.y = Math.PI / 2 + .8; o.pod.position.z = b.cd > 0 ? b.cd * 1.6 : 0; }        // 発射のたびに反動で下がる
      if (b.fire > 0 && !ice) {                                 // 炎をまとう
        o.mat.emissive.set('#ff5a10'); o.mat.emissiveIntensity = .75 + Math.random() * .45;
        if ((o.burn = (o.burn || 0) - dt) < 0) { o.burn = b.me ? (lite ? .07 : .03) : .14; const a = Math.random() * 6.283, u = Math.random() * 2 - .8; flame(b.x + Math.cos(a) * 4, b.y + u * 3, b.z + Math.sin(a) * 4, b.me ? 3 : 4, .55, b.vx * .8, 7, b.vz * .8); }
      }
      if (b.vacuum > 0 && !o.vac) { o.vac = model.vacuum.clone(); o.vac.scale.setScalar(.75); o.vac.position.set(0, -10.4, 0); o.vac.rotation.y = Math.PI / 2; o.g.add(o.vac); }
      if (o.vac) { o.vac.visible = b.vacuum > 0; o.vac.rotation.z = Math.sin(t * 40) * .05; if (o.vac.visible && (o.suck = (o.suck || 0) - dt) < 0) { o.suck = lite ? .05 : .02; const a = Math.random() * 6.283, d = 14 + Math.random() * 14, p = puffI = (puffI + 1) % puffs.length; Object.assign(puffs[p], { x: b.x + Math.cos(a) * d, y: b.y - 9 + (Math.random() - .5) * 16, z: b.z + Math.sin(a) * d, life: .6, vx: b.vx - Math.cos(a - .5) * d * 1.7, vz: b.vz - Math.sin(a - .5) * d * 1.7 }); trail.setColorAt(p, CO.set('#d9c8ff')); } }
      o.guard.visible = b.shield > 0 && (b.shield > 1.5 || Math.sin(t * 24) > 0);
    }
    // 撃墜: 火と黒煙を引き、きりもみしながら落ちて、地面で爆発する
    for (let i = wrecks.length; i--;) {
      const o = wrecks[i], q = o.g.position; o.t += dt;
      if (!o.hit) {
        o.vy -= 13 * dt; q.x += o.vx * dt; q.y += o.vy * dt; q.z += o.vz * dt; o.g.rotation.y += dt * (3 + o.t * 3); o.g.rotation.z = Math.min(1.1, o.t * .9);
        const k = Math.max(.35, 1 - o.t * .5); o.env.scale.set(k, Math.max(.5, 1 - o.t * .25), k * .8); o.mat.emissive.set('#ff5a14'); o.mat.emissiveIntensity = .5 + Math.random() * .7;
        if ((o.puff -= dt) < 0) { o.puff = lite ? .13 : .045; smoke(q.x, q.y, q.z, 1, '#2b2422', 7, 1.5, 5, 1.7); burst(q.x, q.y, q.z, 3, ['#ffb52a', '#ff6a1a', '#fff0a0'], 6, .9, 4); }
        const gy = ground(q.x, q.z); if (q.y - 3 < gy) { o.hit = 1; o.g.visible = false; crash({ kind: 'red' }, q.x, gy, q.z); burst(q.x, gy + 2, q.z, 40, SKINS[o.skin].slice(0, 3), 20, 1.3, 16); if (View.onwreck) View.onwreck(q); }
      }
      o.men.forEach((m, j) => { m.position.y -= dt * 3.2; m.position.x += Math.sin(t * 2 + j) * dt * 1.5; m.rotation.z = Math.sin(t * 2.4 + j) * .25; });
      if (o.t > 9) { wrecks.splice(i, 1); drop(o); o.men.forEach(m => scene.remove(m)); }
    }

    if (hero) heroStep(dt, t);
    for (let i = bolts.length; i--;) { const o = bolts[i]; o.life -= dt; o.m.material.opacity = o.life > .3 ? 1 : Math.random() * o.life * 3.3; if (o.life <= 0) { scene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); bolts.splice(i, 1); } }
    for (const o of fires) if (o.life > 0) { o.life -= dt; const k = 1 - o.life / o.max, p = o.p, f = k ** .65 * (FIRE.length - 1), i = Math.min(FIRE.length - 2, Math.floor(f)); p.position.x += o.vx * dt; p.position.y += o.vy * dt; p.position.z += o.vz * dt; o.vx *= 1 - 1.4 * dt; o.vz *= 1 - 1.4 * dt; p.material.color.copy(FIRE[i]).lerp(FIRE[i + 1], f - i); p.material.rotation += dt * .8; p.scale.setScalar(o.s * (.55 + 1.15 * Math.sqrt(k))); p.material.opacity = Math.min(1, k * 14) * (1 - Sim.smooth(.6, 1, k)); if (o.life <= 0) p.visible = false; }

    const seen = new Set();
    for (const s of g.rocks) {
      seen.add(s.id); let o = rocks.get(s.id); const mid = (s.t0 + s.t1) / 2;
      if (!o) {
        const gr = new THREE.Group(), pivot = new THREE.Group(), m = new THREE.Mesh(geo[s.kind], mats[s.kind]), shade = new THREE.Mesh(geo.disc, mats.shade.clone()), ex = new THREE.Mesh(geo.exhaust, mats.flame);
        m.castShadow = !lite; m.receiveShadow = !lite && s.kind !== 'soft' && s.kind !== 'gold'; m.scale.set(s.r, s.h, s.r); m.position.y = -s.h * mid; m.rotation.y = s.seed * 6; pivot.add(m); gr.add(pivot, shade, ex); scene.add(gr);
        rocks.set(s.id, o = { g: gr, pivot, m, shade, ex, puff: 0, ax: Math.random() - .5, az: Math.random() - .5 });
      }
      const fl = s.state === 'fly', rum = s.state === 'rumble', p = o.pivot; p.position.set(s.x, s.y + s.h * mid, s.z);
      if (rum) {                                                // ゴロゴロ。だんだん激しく揺れる
        const k = Math.min(1, s.t / C.RUMBLE), a = .05 + k * .13; p.rotation.set(Math.sin(t * 27 + s.id) * a, Math.sin(t * 9) * a, Math.cos(t * 31) * a); p.position.x += Math.sin(t * 43) * k * .55; p.position.y += Math.abs(Math.sin(t * 24)) * k * .8;
      } else if (fl) { p.rotation.x += o.ax * dt * 4; p.rotation.z += o.az * dt * 4; }
      else if (s.state === 'float') { p.rotation.set(0, p.rotation.y + dt * .9, 0); } else p.rotation.set(0, 0, 0);
      o.shade.visible = fl; if (fl) { const k = clamp(s.t / s.T, 0, 1); o.shade.position.set(s.tx, s.ty + 1, s.tz); o.shade.scale.setScalar(s.r * (2.1 - k * .9)); o.shade.material.opacity = .1 + .45 * k * k; }
      o.ex.visible = fl && s.v > 14 && !s.shard; if (o.ex.visible) { o.ex.position.set(s.x, s.y + s.h * s.t0 + .8, s.z); o.ex.scale.set(s.r * .7, 5 + s.v * .2 + Math.random() * 4, s.r * .7); }
      if ((rum || s.state === 'grow' || (fl && s.t < .8)) && (o.puff -= dt) < 0) { o.puff = lite ? .2 : .07; const a = Math.random() * 6.3; burst(s.x + Math.cos(a) * s.r * .5, s.gy, s.z + Math.sin(a) * s.r * .5, 2, ['#d9c3a2', '#b79877'], 6, .8, 3); if (fl && s.t < .25) smoke(s.x, s.gy, s.z, 6, '#e2cdae', 8, 9, 2, 1.4); }
    }
    rocks.forEach((o, id) => { if (!seen.has(id)) { drop(o); o.shade.material.dispose(); rocks.delete(id); } });

    seen.clear();
    for (const it of g.items) {
      seen.add(it.id); let o = items.get(it.id);
      if (!o) {
        const gr = new THREE.Group(), m = model[it.kind].clone(), mat = mats['h' + it.kind] || (mats['h' + it.kind] = new THREE.SpriteMaterial({ map: mats.halo, color: Icons.COLOR[it.kind], opacity: .55, depthWrite: false, fog: false })), halo = new THREE.Sprite(mat);
        halo.scale.setScalar(it.kind === 'coin' ? 7 : 15); const turn = new THREE.Group(); turn.add(m); gr.add(halo, turn); scene.add(gr); items.set(it.id, o = { g: gr, turn });
      }
      o.g.position.set(it.x, it.y + Math.sin(t * 2 + it.id) * .8, it.z); o.turn.rotation.y = it.kind === 'coin' ? t * 2.6 + it.id : Math.sin(t * 1.3 + it.id) * .9 + Math.atan2(cam.position.x - it.x, cam.position.z - it.z); o.g.scale.setScalar(Math.min(1, it.t * 3) * (it.suck ? .6 : 1) * (it.kind === 'coin' ? 1 : 1.15));
    }
    items.forEach((o, id) => { if (!seen.has(id)) { scene.remove(o.g); items.delete(id); } });

    const n = Math.min(g.shots.length, shotMesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      const s = g.shots[i], v = v3.set(s.vx, s.vy, s.vz).normalize(), k = Math.min(1.35, .5 + s.t * 4); Q.setFromUnitVectors(UP, v); shotMesh.setMatrixAt(i, M.compose(V(s.x, s.y, s.z), Q, V(k, k, k))); shotMesh.setColorAt(i, CO.set(s.by.me ? '#fff' : '#ff9a6a'));
      if (s.puff === undefined) { s.puff = 0; smoke(s.x, s.y, s.z, 2, '#fff', 4, 4, 1, .5); }
      const gap = lite ? 1.8 : 1.15, moved = Math.hypot(s.vx, s.vy, s.vz) * dt; s.puff += moved;       // 煙は等間隔に置き、つながった帯に見せる
      for (; s.puff > gap; s.puff -= gap) { const p = puffI = (puffI + 1) % puffs.length, d = 2.6 + s.puff; Object.assign(puffs[p], { x: s.x - v.x * d, y: s.y - v.y * d, z: s.z - v.z * d, life: .7, vx: 0, vz: 0 }); trail.setColorAt(p, CO.set(s.by.me ? '#fff' : '#7a655b')); }
    }
    shotMesh.count = n; shotMesh.instanceMatrix.needsUpdate = true; shotMesh.instanceColor.needsUpdate = true;
    puffs.forEach((p, i) => { if (p.life <= 0) return; p.life -= dt; p.x += p.vx * dt; p.z += p.vz * dt; const k = 1 - p.life / .7, z = (.6 + 1.1 * Math.sqrt(k)) * (1 - k ** 2.5); trail.setMatrixAt(i, p.life > 0 ? M.makeScale(z, z, z).setPosition(p.x, p.y + k * 1.2, p.z) : ZERO); }); trail.instanceMatrix.needsUpdate = trail.instanceColor.needsUpdate = true;

    P.forEach((p, i) => {
      if (p.life <= 0) return; p.life -= dt; p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 6;
      bits.setMatrixAt(i, p.life > 0 ? M.compose(V(p.x, p.y, p.z), Q.setFromEuler(E.set(p.r, p.r * 1.3, 0)), V(1, 1, 1).multiplyScalar(p.s * Math.min(1, p.life * 2) * clamp((cam.position.distanceTo(v3.set(p.x, p.y, p.z)) - 7) / 16, 0, 1))) : ZERO);
    });
    bits.instanceMatrix.needsUpdate = true;
    for (const o of smokes) if (o.life > 0) { o.life -= dt; const k = 1 - o.life / o.max, p = o.p; p.position.x += o.vx * dt; p.position.y += o.vy * dt; p.position.z += o.vz * dt; o.vx *= 1 - 1.7 * dt; o.vz *= 1 - 1.7 * dt; o.vy *= 1 - 1.2 * dt; p.scale.setScalar(o.s * (.35 + 1.25 * Math.sqrt(k))); p.material.opacity = .85 * (1 - k) * Math.min(1, k * 12); if (o.life <= 0) p.visible = false; }
    for (const o of waves) if (o.life > 0) { o.life -= dt; const k = 1 - o.life / o.max; o.m.scale.setScalar(Math.max(.1, o.r * (1 - (1 - k) ** 2))); o.m.material.opacity = .6 * (1 - k); if (o.life <= 0) o.m.visible = false; }
    storm.scale.set(g.zone, 1, g.zone); storm.material.map.offset.x = t * .05;
  }

  function camera(g, dt, t, mode) {
    const b = Sim.me(g); shake = Math.max(0, shake - dt * 2.2);
    if (mode === 'title') {
      const a = Math.sin(t * .05) * .3 + .1; cam.position.set(Math.sin(a) * 125, 47, 60 + Math.cos(a) * 60); cam.lookAt(0, W < H ? 44 : 38, -150);
      world.tick(t, 0, 30, H * scale); return;
    }
    // カメラのすぐ前に来た気球やアイテムは、視界をふさがないよう消す
    balloons.forEach(o => { const d = cam.position.distanceTo(o.g.position); o.mat.transparent = d < 24; o.mat.opacity = clamp((d - 12) / 12, 0, 1); o.g.visible = d > 12; if (d < 24) o.cube.visible = false; o.body.visible = d > 17; });
    items.forEach(o => { o.g.visible = cam.position.distanceTo(o.g.position) > 20; });
    if (hero) { heroCam(dt); world.tick(t, hero.to.x, hero.to.z, H * scale); return; }
    if (mode === 'end') {
      orbit += dt * .25; const a = b.heading + Math.PI + orbit, d = 34;
      cam.position.lerp(V(b.x + Math.sin(a) * d, Math.max(b.y + 9, ground(b.x, b.z) + 24), b.z - Math.cos(a) * d), Math.min(1, dt * 1.5)); cam.lookAt(b.x, b.y - 1, b.z);
      world.tick(t, b.x, b.z, H * scale); return;
    }
    camH += Sim.wrap(b.heading - camH) * Math.min(1, dt * 5);
    const fx = Math.sin(camH), fz = -Math.cos(camH), back = W < H ? 33 : 31;
    let x = b.x - fx * back, y = b.y + 14.5, z = b.z - fz * back;
    y = Math.max(y, ground(x, z) + 4);
    for (const s of Sim.statics) if (Math.hypot(s.x - x, s.z - z) < s.r + 3) y = Math.max(y, s.y + s.h + 3);
    const k = Math.min(1, dt * 9); cam.position.set(x, cam.position.y + (y - cam.position.y) * (camera.on ? k : 1), z); camera.on = true;
    cam.lookAt(b.x + fx * 45, b.y + 2, b.z + fz * 45);
    if (shake > 0) { cam.position.x += (Math.random() - .5) * shake * 1.6; cam.position.y += (Math.random() - .5) * shake * 1.6; }
    const f = (W < H ? 72 : 55) + (b.boost > 0 ? 10 : 0) - punch; punch = Math.max(0, punch - dt * 26); if (Math.abs(cam.fov - f) > .1) { cam.fov += (f - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
    world.tick(t, b.x + fx * 45, b.z + fz * 45, H * scale);
  }
  const cut = () => { camera.on = false; camH = 0; };
  const v3 = new THREE.Vector3();
return { init, weather, resize, slower, sync, camera, cut, reset, burst, boom, bolt, smoke, wave, crash, wreck, SKINS, render: () => R.render(scene, cam), punch: v => { punch = v; }, shake: v => { shake = Math.max(shake, v); }, info: () => ({ ...R.info.render, scale }) };
})();
