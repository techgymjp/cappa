// カッパドキアの谷（動かない風景）。凝灰岩の奇岩群、岩窟の窓、ウチヒサール城、台地の地層、エルジェス山、朝の気球。
const Scenery = (() => {
  const { ground, profile, fbm, noise, seeded, statics, smooth } = Sim;
  const col = h => new THREE.Color(h);
  const SUN = new THREE.Vector3(.8, .42, .32).normalize();
  const FOG = '#efc3a2';

  // 高さで揃う地層の縞と風化のむらを、材質に焼き込む
  function rockMaterial({ terrain = false, lite = false } = {}) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vUp;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 wp_ = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
          #endif
          vW = (modelMatrix * wp_).xyz; vUp = normal.y;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vW; varying float vUp;
          float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
          float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
            return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float wob = n2(vW.xz * .06) * 5.;
          float band = smoothstep(.3, .7, n2(vec2((vW.y + wob) * .42, 3.)));
          vec3 tint = mix(vec3(1.05, 1., .94), vec3(.93, .72, .6), band);
          ${terrain ? 'float k_ = 1. - smoothstep(.72, .93, vUp);' : 'float k_ = .75;'}
          diffuseColor.rgb *= mix(vec3(1.), tint, k_);
          ${lite ? '' : `float fine = n2(vec2((vW.y + wob) * 2.4, 9.));
          diffuseColor.rgb *= .8 + .2 * mix(1., fine, k_) + .2 * n2(vW.xz * 1.9 + vW.y * .7);`}`);
    };
    return m;
  }

  // 回転体の岩。半径1・高さ1で作り、置くときに伸ばす
  function rockGeometry(kind, { seed = 1, segs = 18, rings = 20, windows = 0, rough = .1, prof, colorAt, slim = .24, front = false } = {}) {
    const r = seeded(seed), P = [], K = [], I = [], f = prof || ((t) => profile(kind, t));
    const off = r() * 90, c = new THREE.Color();
    const rad = (a, t) => Math.max(.002, f(t, a)) * (1 + (noise(Math.cos(a) * 2.4 + off, Math.sin(a) * 2.4 + t * 2.5) - .5) * 3 * rough + (noise(a * 5 + off, t * 1.3) - .5) * rough);
    for (let j = 0; j <= rings; j++) for (let i = 0; i < segs; i++) {
      const t = j / rings, a = i / segs * Math.PI * 2, q = rad(a === 0 ? 0 : a, t);
      P.push(Math.cos(a) * q, t, Math.sin(a) * q); colorAt(t, a, c); K.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) {
      const a = j * segs + i, b = j * segs + (i + 1) % segs;
      I.push(a, a + segs, b, b, a + segs, b + segs);
    }
    const dark = col('#2b1710'), lip = col('#b98d6c');
    for (let w = 0; w < windows; w++) {                       // 岩窟住居の窓と戸口（上が丸いアーチ）
      const door = w % 4 === 0 && !front, a = front ? Math.PI / 2 + (r() - .5) * 2.8 : r() * 6.283, t = door ? .07 : .14 + r() * (front ? .7 : .48);
      const size = (front ? .03 : .15) * (.8 + r() * .5), hh = size * slim * (door ? 2 : 1.25);
      for (const [s, color, o] of [[1.35, lip, .012], [1, dark, .03]]) {
        const base = P.length / 3;
        for (const [u, v] of [[-1, -1], [1, -1], [1, .35], [.6, .85], [0, 1.05], [-.6, .85], [-1, .35]]) {
          const y = t + v * hh * s, q = Math.max(rad(a, Math.min(1, t - hh)), rad(a, Math.min(1, t))) * (1 + o * .5) + (front ? .004 : .015) + o * .5, x = u * size * s;
          P.push(Math.cos(a) * q - Math.sin(a) * x, y, Math.sin(a) * q + Math.cos(a) * x); K.push(color.r, color.g, color.b);
        }
        for (let i = 1; i < 6; i++) I.push(base, base + i + 1, base + i);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    g.setIndex(I); g.computeVertexNormals();
    return g;
  }
  const tuff = [col('#ecd6b8'), col('#dcb48e'), col('#e6c3a4')], basalt = col('#7d6153');
  const tuffColor = (i, cap) => (t, a, c) => { c.copy(tuff[i]); if (cap && t > .745) c.copy(basalt); };

  function envelopeGeometry(segs, n) {
    const p = [];
    for (let i = 0; i <= n; i++) { const a = .02 + i / n * 2.13; p.push(new THREE.Vector2(4 * Math.sin(a), 4 * Math.cos(a) + .2)); }
    for (let i = 1; i <= 3; i++) p.push(new THREE.Vector2(3.35 - i * .82, -1.99 - i * 1.22));
    const g = new THREE.LatheGeometry(p.reverse(), segs); return g;
  }

  function sky() {
    return new THREE.Mesh(new THREE.SphereGeometry(1900, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sun;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec3 v = normalize(d); float y = max(v.y, 0.);
          vec3 c = mix(vec3(.985,.76,.6), vec3(.93,.66,.64), smoothstep(0.,.13,y));
          c = mix(c, vec3(.47,.6,.83), smoothstep(.08,.42,y)); c = mix(c, vec3(.2,.38,.7), smoothstep(.4,1.,y));
          vec2 q = v.xz / (v.y + .16); float cl = n(q*vec2(1.2,3.6)) * .6 + n(q*vec2(3.,9.)) * .4;
          c = mix(c, vec3(1.,.86,.76), smoothstep(.56,.85,cl) * smoothstep(.03,.2,y) * .6);
          float s = max(dot(v, sun), 0.); c += vec3(1.,.62,.3) * (pow(s, 7.) * .35 + pow(s, 700.) * 2.);
          gl_FragColor = vec4(c, 1.); #include <colorspace_fragment>
        }`.replace('; #include', ';\n#include'),
    }));
  }

  function terrain(lite) {
    const A = lite ? 140 : 250, B = lite ? 76 : 130, P = [], K = [], I = [], c = new THREE.Color();
    const sand = col('#dcbd92'), rose = col('#cf9674'), pale = col('#efdcc0'), scrub = col('#8d8d58');
    const near = statics.filter(s => Math.hypot(s.x, s.z) < 300);
    for (let j = 0; j <= B; j++) {
      const u = j / B, r = u < .72 ? u / .72 * 340 : 340 * Math.pow(4.2, (u - .72) / .28);
      for (let i = 0; i < A; i++) {
        const a = i / A * 6.28318, x = Math.cos(a) * r, z = Math.sin(a) * r, y = ground(x, z);
        P.push(x, y, z);
        const f = fbm(x / 45 + 70, z / 45);
        c.copy(sand).lerp(rose, smooth(.4, .7, f)).lerp(pale, smooth(5, 12, y) * .7);
        c.lerp(scrub, smooth(.52, .66, fbm(x / 26, z / 26 + 40)) * smooth(9, 3, y) * .75);
        if (lite && r < 300) {                                  // 影を描かない代わりに、岩の影を地面へ焼き込む
          let k = 0;
          for (const s of near) {
            const dx = x - s.x, dz = z - s.z, along = -(dx * SUN.x + dz * SUN.z) / .862, side = Math.abs(dx * SUN.z - dz * SUN.x) / .862, len = s.h * 1.8;
            if (along > -s.r && along < len && side < s.r) k = Math.max(k, (1 - along / len * .5) * (1 - side / s.r * .5));
          }
          c.multiplyScalar(1 - Math.min(.4, k * .45));
        }
        K.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * A + i, b = j * A + (i + 1) % A; I.push(a, b, a + A, b, b + A, a + A); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockMaterial({ terrain: true, lite })); m.receiveShadow = !lite; return m;
  }

  function build(scene, lite) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
    const r = seeded(77), rockMat = rockMaterial({ lite });
    const inst = (geo, mat, list, color) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => { m.setMatrixAt(i, M.compose(V(o.x, o.y, o.z), Q.setFromAxisAngle(Y, o.a || 0), V(o.sx, o.sy, o.sz ?? o.sx))); if (color) m.setColorAt(i, color(o, i)); });
      m.frustumCulled = false; m.castShadow = m.receiveShadow = !lite; scene.add(m); return m;
    };
    scene.fog = new THREE.Fog(FOG, 130, 1150);
    scene.add(sky(), terrain(lite));

    // 奇岩: 円錐ときのこ岩を数種類ずつ
    const segs = lite ? 11 : 20, rings = lite ? 14 : 24, n = lite ? 2 : 4;
    for (const kind of ['cone', 'rock']) for (let v = 0; v < n; v++) {
      const list = statics.filter((s, i) => s.kind === kind && i % n === v && (!lite || Math.hypot(s.x, s.z) < 330));
      inst(rockGeometry(kind, { seed: v * 7 + (kind === 'cone' ? 1 : 100), segs, rings, windows: v % 2 ? 9 : 3, colorAt: tuffColor(v % 3, kind === 'rock') }), rockMat,
        list.map(s => ({ x: s.x, y: s.y, z: s.z, sx: s.r, sy: s.h, a: s.seed * 6.28 })));
    }

    // ウチヒサール城: 谷を見下ろす、窓だらけの岩山
    const cx = -40, cz = -330, cy = ground(cx, cz) - 14;
    const crag = seed => (t, a) => {
      const q = noise(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7 + 5), step = t * 5 + q * 2, s = (Math.floor(step) + smooth(.3, 1, step % 1) - q * 2) / 5;
      return Math.pow(Math.max(0, 1 - s), .62) * (.72 + q * .55) * Math.sqrt(Math.min(1, (1 - t) / .05));
    };
    for (const [x, z, rad, h, s, w] of [[0, 0, 50, 104, 3, lite ? 70 : 150], [-46, 10, 30, 60, 8, 40], [40, 14, 32, 54, 14, 40], [74, 20, 18, 34, 21, 14], [-78, 18, 16, 38, 29, 14]]) {
      const g = rockGeometry('', { seed: s, segs: lite ? 30 : 60, rings: lite ? 24 : 46, windows: w, rough: .13, prof: crag(s), colorAt: tuffColor(s % 3), slim: rad / h, front: true });
      const m = new THREE.Mesh(g, rockMat); m.position.set(cx + x, cy, cz + z); m.scale.set(rad, h, rad); scene.add(m);
    }
    // ふもとの石造りの村
    const houses = [], hc = ['#e9d3b2', '#d9b893', '#f0dfc4', '#cfa581'].map(col);
    for (let i = 0; i < (lite ? 70 : 170); i++) {
      const x = cx + (r() - .5) * 230, z = cz + 34 + r() * 62, s = 4 + r() * 4, h = 5 + r() * 6;
      houses.push({ x, z, y: ground(x, z) + h / 2 - 2, sx: s * 1.3, sy: h, sz: s, a: (r() - .5) * .7 });
    }
    inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), houses, (_, i) => hc[i % 4]);
    inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), houses.map(o => ({ ...o, y: o.y - .3, x: o.x + Math.sin(o.a) * .2, z: o.z + .25, sx: o.sx * .2, sy: o.sy * .3, sz: o.sz })), () => col('#4a2c20'));

    // 谷底のポプラと低木
    const trees = [], bush = [];
    for (let i = 0; i < 4000 && trees.length + bush.length < (lite ? 130 : 520); i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 330, x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z);
      if (y > 7 || fbm(x / 26, z / 26 + 40) < .5) continue;
      if (r() < .22) { const h = 6 + r() * 5; trees.push({ x, z, y: y + h * .48, sx: 1 + r() * .5, sy: h }); }
      else { const s = .8 + r() * 1.3; bush.push({ x, z, y: y + s * .3, sx: s, sy: s * .8 }); }
    }
    const green = ['#6f7d3c', '#87894a', '#5c6b38'].map(col);
    inst(new THREE.SphereGeometry(.5, 6, 5).translate(0, 0, 0).scale(2, 1, 2), new THREE.MeshLambertMaterial(), trees, (_, i) => green[i % 3]);
    inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial(), bush, (_, i) => green[i % 3]);

    // 雪をかぶったエルジェス山
    const eg = rockGeometry('', { seed: 5, segs: 40, rings: 16, rough: .14, prof: t => Math.pow(1 - t, 1.25) + .01, colorAt: (t, a, c) => c.set('#a58a9c').lerp(col('#fbeee6'), smooth(.42, .62, t + (noise(a * 5, 3) - .5) * .3)) });
    const erc = new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); erc.position.set(520, 0, -1350); erc.scale.set(720, 330, 720); scene.add(erc);
    erc.material.color.set('#f0d6cf');

    // 遠くの空を埋める観光気球
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const x2 = cv.getContext('2d');
    for (let i = 0; i < 16; i++) { x2.fillStyle = i % 2 ? '#fff' : '#9c8f8f'; x2.fillRect(i * 8, 0, 8, 32); } x2.fillStyle = '#fff'; x2.fillRect(0, 13, 128, 5);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const far = [], fc = ['#e2503f', '#f0a030', '#3e7fc1', '#8a4fa0', '#f3e0b5', '#2f9c95', '#e87aa0'].map(col);
    for (let i = 0; i < (lite ? 46 : 130); i++) { const a = r() * 6.283, d = 330 + r() * 560, s = 1.1 + r() * .7; far.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, y: 62 + r() * 190, sx: s, sy: s }); }
    const eg2 = envelopeGeometry(16, 7), fm = inst(eg2, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, emissive: '#40201a' }), far, (_, i) => fc[i % 7]);
    const bk = inst(new THREE.BoxGeometry(1.6, 1.3, 1.6).translate(0, -7.1, 0), new THREE.MeshLambertMaterial({ color: '#7a4a2a' }), far);
    fm.castShadow = bk.castShadow = fm.receiveShadow = false;

    scene.add(new THREE.HemisphereLight('#cfdcff', '#d99a72', 1.55));
    const sun = new THREE.DirectionalLight('#ffd2a0', 3.1); sun.position.copy(SUN).multiplyScalar(160); scene.add(sun, sun.target);
    if (!lite) {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .6;
      Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 400 });
    }
    return { sun, tick(t, x, z) { fm.rotation.y = bk.rotation.y = t * .003; if (!lite) { const s = 220 / 2048 * 4; x = Math.round(x / s) * s; z = Math.round(z / s) * s; sun.target.position.set(x, 10, z); sun.position.set(x, 10, z).addScaledVector(SUN, 180); } } };
  }
  return { build, rockGeometry, rockMaterial, envelopeGeometry, SUN, tuffColor };
})();
