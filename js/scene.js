// カッパドキアの谷（動かない風景）。実際の標高データの上に、凝灰岩の奇岩群、岩窟の窓、ウチヒサール城、
// ふもとの村、ポプラ、朝日と朝もや、エルジェス山を、実際の方角どおりに置く（-z がウチヒサール城＝南西）。
const Scenery = (() => {
  const { ground, profile, fbm, noise, seeded, statics, smooth, clamp } = Sim;
  const col = h => new THREE.Color(h), mix = (a, b, k) => a + (b - a) * k;
  const SUN = new THREE.Vector3(-.88, .36, .42).normalize();           // 東南東から昇る朝日

  // 空気の色。朝日の側は金色、反対側は青みのある薄紅。霧と空の地平線で共用する（表示色）
  const HAZE = `vec3 haze(vec3 d){ float s = dot(normalize(d), vec3(${SUN.toArray().map(v => v.toFixed(4))}));
    vec3 c = mix(vec3(.71,.68,.74), vec3(.93,.80,.68), smoothstep(-.7,.6,s)); return mix(c, vec3(1.,.86,.62), pow(max(s,0.),5.) * .8); }`;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vFogDir;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDepth = -mvPosition.z; vFogDir = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nuniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogDir; uniform float fogNear; uniform float fogFar;\n${HAZE}\n#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float fd = length(vFogDir), fy = cameraPosition.y + vFogDir.y;
    float ff = 1. - exp(-pow(max(fd - fogNear, 0.) / fogFar, 1.15) * (1. + 1.3 * smoothstep(26., -8., fy)));   // 谷底ほど朝もやが濃い
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze(vFogDir), clamp(ff, 0., .93));\n#endif`;

  // ---- 岩肌のテクスチャ（継ぎ目なし）: R 凹凸 / GB その傾き / A 割れ目と穴 ----
  let tex;
  function rockTexture(lite) {
    if (tex) return tex;
    const n = lite ? 256 : 512, d = new Uint8Array(n * n * 4), r = seeded(8);
    const layer = f => { const g = Float32Array.from({ length: f * f }, r); return (x, y) => { x *= f; y *= f; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = (j % f) * f, b = ((j + 1) % f) * f, p = i % f, q = (i + 1) % f; return mix(mix(g[a + p], g[a + q], u), mix(g[b + p], g[b + q], u), v); }; };
    const L = [4, 8, 16, 32, 64, 128].map(layer), K = [7, 19].map(layer);
    const H = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, l = L.map(f => f(u, v)), i = y * n + x;
      const cr = Math.min(Math.abs(K[0](u, v) + l[3] * .16 - .58), Math.abs(K[1](u, v) + l[4] * .2 - .6) * 1.4), k = clamp(smooth(0, .055, cr) * (1 - smooth(.72, .84, l[4])), 0, 1);
      H[i] = clamp((l[0] * .18 + l[1] * .2 + l[2] * .22 + l[3] * .18 + l[4] * .13 + l[5] * .09 - .5) * 1.5 + .5, 0, 1); d[i * 4] = 255 * H[i]; d[i * 4 + 3] = 255 * k; H[i] += k * .09;
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const g = (a, b) => H[((b + n) % n) * n + (a + n) % n], i = (y * n + x) * 4, e = n / 512 * 5; d[i + 1] = clamp(127.5 + (g(x + 1, y) - g(x - 1, y)) * 127 * e, 0, 255); d[i + 2] = clamp(127.5 + (g(x, y + 1) - g(x, y - 1)) * 127 * e, 0, 255); }
    tex = new THREE.DataTexture(d, n, n); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = lite ? 1 : 4; tex.needsUpdate = true;
    return tex;
  }

  // 地層の縞、雨だれの黒ずみ、割れ目、細かな凹凸（PC は法線にも反映）
  function rockMaterial({ terrain = false, lite = false, tint = '#fff', glow = '#000' } = {}) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, color: tint, emissive: glow });
    m.onBeforeCompile = s => {
      s.uniforms.rt = { value: rockTexture(lite) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 mm_ = modelMatrix;
          #ifdef USE_INSTANCING
          mm_ = modelMatrix * instanceMatrix;
          #endif
          vW = (mm_ * vec4(transformed, 1.)).xyz;
          vWN = mat3(mm_) * (normal / vec3(dot(mm_[0].xyz, mm_[0].xyz), dot(mm_[1].xyz, mm_[1].xyz), dot(mm_[2].xyz, mm_[2].xyz)));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vW; varying vec3 vWN; uniform sampler2D rt;
          vec3 bump_;                                            // 三方向から貼り、傾きは世界座標で足し合わせる
          vec2 tri(vec3 w, float k, float s){ vec4 a = texture2D(rt, vW.zy*k), b = texture2D(rt, vW.xz*k), c = texture2D(rt, vW.xy*k);
            bump_ += s * (vec3(0., a.b - .5, a.g - .5) * w.x + vec3(b.g - .5, 0., b.b - .5) * w.y + vec3(c.g - .5, c.b - .5, 0.) * w.z);
            return a.ra*w.x + b.ra*w.y + c.ra*w.z; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          bump_ = vec3(0.); float far_ = 1. / (1. + length(vViewPosition) * .009);
          vec3 wn = normalize(vWN), w3 = pow(abs(wn), vec3(4.)); w3 /= w3.x + w3.y + w3.z;
          float steep = 1. - smoothstep(.62, .93, wn.y);
          vec2 a_ = tri(w3, .021, 1.), b_ = tri(w3, ${terrain ? '.085' : '.13'}, 1.1);
          float yy = vW.y + texture2D(rt, vW.xz*.004).r * 9.;
          float band = smoothstep(.38, .62, texture2D(rt, vec2(.37, yy*.024)).r), gold_ = smoothstep(.56, .74, texture2D(rt, vec2(.11, yy*.031)).r);
          vec3 tint = mix(vec3(1.08,1.04,.97), vec3(.9,.70,.58), band); tint = mix(tint, vec3(1.05,.9,.66), gold_ * .55);
          diffuseColor.rgb *= mix(vec3(1.), tint, steep * ${terrain ? '.85' : '.65'});
          float run = texture2D(rt, vec2((vW.x + vW.z)*.05, vW.y*.006)).r;
          diffuseColor.rgb *= 1. - steep * .3 * smoothstep(.5, .72, run);
          diffuseColor.rgb *= (.74 + .52 * b_.x) * (.78 + .44 * a_.x) * mix(${terrain ? '.9' : '.74'}, 1., b_.y);
          ${lite ? (terrain ? 'diffuseColor.rgb *= .8 + .4 * texture2D(rt, vW.xz*.42).r;' : '') : 'vec2 c_ = tri(w3, .55, .9 * far_); diffuseColor.rgb *= mix(1., (.78 + .44 * c_.x) * mix(.86, 1., c_.y), far_);'}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal - (viewMatrix * vec4(bump_, 0.)).xyz * ${lite ? '1.1' : '1.5'});`);
    };
    return m;
  }

  // 岩。半径1・高さ1で作り、置くときに伸ばす。lo〜hi だけを切り出せる（飛び出す上部と、残る根元）
  function rockGeometry(kind, { seed = 1, segs = 18, rings = 20, windows = 0, rough = .13, prof, colorAt, slim = .24, front = false, lo = 0, hi = 1, lean = .1 } = {}) {
    const r = seeded(seed), P = [], K = [], I = [], f = prof || (t => profile(kind, t)), off = r() * 90, la = r() * 6.283, c = new THREE.Color();
    const cap = kind === 'rock';
    const rad = (a, t) => {
      const x = Math.cos(a), z = Math.sin(a), big = noise(x * 1.5 + off, z * 1.5 + t * 2) - .5;
      let q = 1 + big * 2.6 * rough + (noise(x * 4 + off, z * 4 + t * 5) - .5) * 1.3 * rough;
      if (!cap || t < .72) q -= rough * 1.1 * Math.pow(1 - Math.abs(noise(a * 2.6 * (t > .999 ? 1 : 1) + off, t * .8) * 2 - 1), 4) * (a < 6.0 ? smooth(0, .3, a) : smooth(6.283, 6, a));  // 雨で刻まれた縦みぞ
      else q += (noise(x * 2.6 + off, z * 2.6) - .5) * .5 * rough * 4;                    // 帽子岩は角ばった割れ口
      if (!prof) q *= 1 + .3 * Math.pow(Math.max(0, 1 - t / .13), 2);                        // 裾は崩れた砂で広がる
      return Math.max(.002, f(t, a)) * q;
    };
    const px = t => Math.cos(la) * lean * t * t, pz = t => Math.sin(la) * lean * t * t;
    const ring = (t, k) => { for (let i = 0; i < segs; i++) { const a = i / segs * Math.PI * 2, q = rad(a, t) * k; P.push(Math.cos(a) * q + px(t), t, Math.sin(a) * q + pz(t)); colorAt(t, a, c); if (k < 1) c.multiplyScalar(.6); K.push(c.r, c.g, c.b); } };
    let n = 0; const add = (t, k = 1) => { ring(t, k); n++; };
    if (lo > 0) add(lo, .01);
    for (let j = 0; j <= rings; j++) add(lo + (hi - lo) * j / rings);
    if (hi < 1) add(hi, .01);
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < segs; i++) { const a = j * segs + i, b = j * segs + (i + 1) % segs; I.push(a, a + segs, b, b, a + segs, b + segs); }
    const dark = col('#1d120d'), lip = col('#a88368');
    for (let w = 0; w < windows; w++) {                         // 岩窟住居の窓と戸口
      const door = w % 4 === 0 && !front, a = front ? Math.PI / 2 + (r() - .5) * 3 : r() * 6.283, t = door ? .06 : front ? .1 + Math.floor(r() * 13) / 13 * .72 + r() * .015 : .16 + r() * .46;
      const size = (front ? .017 : .1) * (.7 + r() * .7), hh = size * slim * (door ? 2.2 : 1.35);
      if (t + hh > hi || t - hh < lo) continue;
      for (const [s, color, o] of [[1.4, lip, .004], [1, dark, .016]]) {
        const base = P.length / 3;
        for (const [u, v] of [[-1, -1], [1, -1], [1, .35], [.6, .85], [0, 1.05], [-.6, .85], [-1, .35]]) {
          const y = t + v * hh * s, q = Math.max(rad(a, Math.max(0, t - hh)), rad(a, t)) + (front ? .002 : .006) + o * (front ? .4 : 1), x = u * size * s;
          P.push(Math.cos(a) * q - Math.sin(a) * x + px(y), y, Math.sin(a) * q + Math.cos(a) * x + pz(y)); K.push(color.r, color.g, color.b);
        }
        for (let i = 1; i < 6; i++) I.push(base, base + i + 1, base + i);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    g.setIndex(I); g.computeVertexNormals(); return g;
  }
  const tuff = ['#dcc7a6', '#cfae8c', '#d8bd98', '#e2d3b8'].map(col), basalt = col('#6f5a4e');
  // 根元と帽子の下は光が届きにくい
  const tuffColor = (i, cap) => (t, a, c) => { c.copy(tuff[i % 4]); if (cap && t > .735) c.copy(basalt).lerp(tuff[i % 4], .12 + .3 * noise(a * 2, t * 9)); c.multiplyScalar(mix(.68, 1, smooth(0, .16, t)) * (cap ? 1 - .38 * smooth(.6, .7, t) * smooth(.77, .73, t) : 1)); };

  function envelopeGeometry(segs, n, bulge = 0) {
    const p = [];
    for (let i = 0; i <= n; i++) { const a = .02 + i / n * 2.13; p.push(new THREE.Vector2(4 * Math.sin(a), 4 * Math.cos(a) + .2)); }
    for (let i = 1; i <= 4; i++) p.push(new THREE.Vector2(3.35 - i * .6, -1.99 - i * .92));
    const g = new THREE.LatheGeometry(p.reverse(), segs);
    if (bulge) { const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i), k = 1 + bulge * (Math.abs(Math.sin(g.attributes.uv.getX(i) * Math.PI * 24)) - .5); q.setX(i, x * k); q.setZ(i, z * k); } const seam = g.attributes.normal; g.computeVertexNormals(); const N = g.attributes.normal, m = q.count / (segs + 1); for (let j = 0; j < m; j++) for (const k of ['X', 'Y', 'Z']) { const v = (N['get' + k](j) + N['get' + k](segs * m + j)) / 2; N['set' + k](j, v); N['set' + k](segs * m + j, v); } }
    return g;
  }

  function sky(lite) {
    return new THREE.Mesh(new THREE.SphereGeometry(1900, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { rt: { value: rockTexture(lite) } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; ${HAZE}
        uniform sampler2D rt; float fb(vec2 p){ return texture2D(rt, p * .11).r * .55 + texture2D(rt, p * .27 + .3).r * .3${lite ? ' + .075' : ' + texture2D(rt, p * .7 + .7).r * .15'}; }
        void main(){ vec3 v = normalize(d), sun = vec3(${SUN.toArray().map(x => x.toFixed(4))}); float y = max(v.y, 0.), s = max(dot(v, sun), 0.);
          vec3 c = mix(haze(vec3(v.x, .02, v.z)), vec3(.80,.72,.76), smoothstep(0.,.16,y) * (1. - s * .7));
          c = mix(c, vec3(.55,.68,.84), smoothstep(.06,.38,y)); c = mix(c, vec3(.27,.45,.71), smoothstep(.3,1.,y));
          vec2 q = v.xz / (v.y + .22); q += (fb(q * .7) - .5) * 1.1; float cl = smoothstep(.5,.78, fb(q * vec2(.55,1.25) + 4.)) * smoothstep(.05,.24,y) * (1. - smoothstep(.5,.95,y) * .6);
          c = mix(c, mix(vec3(.93,.86,.87), vec3(1.,.9,.74), pow(s, 2.)), cl * .75);
          c += vec3(1.,.72,.38) * (pow(s, 9.) * .2 + pow(s, 90.) * .35) + vec3(1.,.95,.8) * smoothstep(.9988,.9994,s);
          gl_FragColor = vec4(c, 1.); }`,
    }));
  }

  function terrain(lite) {
    const A = lite ? 170 : 380, B = lite ? 92 : 200, P = [], K = [], I = [], c = new THREE.Color();
    const sand = col('#c9ae88'), rose = col('#b98a6f'), pale = col('#e3d5bd'), scrub = col('#83794f'), dry = col('#b7a06c');
    const near = statics.filter(s => Math.hypot(s.x, s.z) < 330), tan = SUN.y / Math.hypot(SUN.x, SUN.z), hl = Math.hypot(SUN.x, SUN.z), grid = new Map(), cell = 40;
    for (const s of near) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = (Math.floor(s.x / cell) + i) + ',' + (Math.floor(s.z / cell) + j); (grid.get(k) || grid.set(k, []).get(k)).push(s); }
    for (let j = 0; j <= B; j++) {
      const u = j / B, r = u < .78 ? u / .78 * 420 : 420 * Math.pow(3.5, (u - .78) / .22);
      for (let i = 0; i < A; i++) {
        const a = i / A * 6.28318, x = Math.cos(a) * r, z = Math.sin(a) * r, y = ground(x, z); P.push(x, y, z);
        c.copy(sand).lerp(rose, smooth(.42, .7, fbm(x / 60 + 70, z / 60)) * .8).lerp(pale, smooth(5, 13, y) * .75);
        c.lerp(dry, smooth(.42, .6, fbm(x / 18 + 9, z / 18)) * smooth(12, 5, y) * .6).lerp(scrub, smooth(.5, .64, fbm(x / 26, z / 26 + 40)) * smooth(10, 3, y) * .75);
        let k = 1;
        for (const s of grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) || []) {
          const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); k = Math.min(k, mix(.62, 1, smooth(s.r * .8, s.r * 1.9, d)));
          if (lite) { const along = -(dx * SUN.x + dz * SUN.z) / hl, side = Math.abs(dx * SUN.z - dz * SUN.x) / hl, len = s.h / tan; if (along > 0 && along < len && side < s.r) k = Math.min(k, .62 + .3 * along / len); }
        }
        K.push(c.r * k, c.g * k, c.b * k);
      }
    }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * A + i, b = j * A + (i + 1) % A; I.push(a, b, a + A, b, b + A, a + A); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals();
    // くぼみを暗く、稜線を明るく
    const N = g.attributes.position, C2 = g.attributes.color;
    for (let j = 1; j < B; j++) for (let i = 0; i < A; i++) { const o = j * A + i, m = (N.getY(o - A) + N.getY(o + A) + N.getY(j * A + (i + 1) % A) + N.getY(j * A + (i + A - 1) % A)) / 4 - N.getY(o), k = clamp(1 - m * .22, .68, 1.15); C2.setXYZ(o, C2.getX(o) * k, C2.getY(o) * k, C2.getZ(o) * k); }
    const m = new THREE.Mesh(g, rockMaterial({ terrain: true, lite })); m.receiveShadow = !lite; return m;
  }

  // 草木は葉むらを描いた板を交差させる
  function leafTexture(kind) {
    const c = document.createElement('canvas'), n = 128; c.width = c.height = n; const x = c.getContext('2d'), r = seeded(kind.length * 31);
    if (kind === 'grass') for (let i = 0; i < 90; i++) {
      const l = .6 + r() * .6, px = 64 + (r() - .5) * 60; x.strokeStyle = `rgb(${[190, 165, 105].map(v => v * l)})`; x.lineWidth = 1.8; x.beginPath(); x.moveTo(px, 128); x.quadraticCurveTo(px + (r() - .5) * 20, 80, px + (r() - .5) * 90, 30 + r() * 60); x.stroke();
    } else {                                                   // 葉のかたまりを、奥の暗いものから順に重ねる
      const tufts = Array.from({ length: kind === 'poplar' ? 34 : 26 }, () => { const t = r(); return kind === 'poplar' ? [64 + (r() - .5) * 26 * Math.sin(Math.min(1, t * 1.12 + .06) * Math.PI) ** .5, 116 - t * 104, 8 + r() * 5] : [64 + (r() - .5) * 88, 112 - t * 62 * (.5 + r() * .5), 12 + r() * 8]; });
      for (let pass = 0; pass < 3; pass++) for (const [cx, cy, R] of tufts) for (let i = 0; i < 26; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * R * (1 - pass * .22), l = (.5 + pass * .2) * (.8 + r() * .35) * (.82 + .3 * (1 - cy / 128)); x.fillStyle = `rgb(${[176, 176, 108].map(v => v * l)})`;
        x.beginPath(); x.ellipse(cx + Math.cos(a) * d - pass * 1.5, cy + Math.sin(a) * d - pass * 1.5, 2.6, 1.7, r() * 3, 0, 7); x.fill();
      }
    }
    if (kind === 'poplar') { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#5d4a38'; x.fillRect(62, 60, 4, 68); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function cross(n) {
    const P = [], U = [], N = [], I = [];
    for (let i = 0; i < n; i++) { const a = i * Math.PI / n, b = i * 4, cx = Math.cos(a) / 2, cz = Math.sin(a) / 2; for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(cx * s, y, cz * s); U.push((s + 1) / 2, y); N.push(cx * s * .8 + SUN.x * .4, .9, cz * s * .8 + SUN.z * .4); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
  }

  function build(scene, lite) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
    const r = seeded(77), rockMat = rockMaterial({ lite });
    const inst = (geo, mat, list, color, shadow = true, shaded = true) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => { m.setMatrixAt(i, M.compose(V(o.x, o.y, o.z), Q.setFromAxisAngle(Y, o.a || 0), V(o.sx, o.sy, o.sz ?? o.sx))); if (color) m.setColorAt(i, color(o, i)); });
      m.frustumCulled = false; m.castShadow = !lite && shadow; m.receiveShadow = !lite && shaded; scene.add(m); return m;
    };
    scene.fog = new THREE.Fog('#e8c9a8', 60, lite ? 620 : 700);
    scene.add(sky(lite), terrain(lite));

    // 奇岩群。近くは細かく、遠くは粗く
    const dist = s => Math.hypot(s.x, s.z), n = lite ? 2 : 4;
    for (const [test, segs, rings] of [[s => dist(s) < 215, lite ? 14 : 34, lite ? 16 : 40], [s => dist(s) >= 215 && (!lite || dist(s) < 340), lite ? 8 : 16, lite ? 9 : 18]])
      for (const [kind, hi] of [['cone', 1], ['rock', 1], ['rock', Sim.CUT]]) for (let v = 0; v < n; v++) {
        const list = statics.filter((s, i) => s.kind === kind && s.t1 === hi && i % n === v && test(s)); if (!list.length) continue;
        inst(rockGeometry(kind, { seed: v * 7 + (kind === 'cone' ? 1 : 100), segs, rings, windows: v % 2 ? 10 : 3, hi, colorAt: tuffColor(v, kind === 'rock') }), rockMat, list.map(s => ({ x: s.x, y: s.y, z: s.z, sx: s.r, sy: s.h, a: s.seed * 6.28 })));
      }
    // 崩れ落ちた岩くず
    const stones = [];
    for (let i = 0; i < (lite ? 110 : 700); i++) { const s = statics[Math.floor(r() * 62)], a = r() * 6.283, d = s.r * (1 + r() * r() * 3), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, k = .25 + r() * r() * 1.5; stones.push({ x, z, y: ground(x, z) - k * .3, sx: k * (1 + r() * .6), sy: k * 1.1, sz: k, a: r() * 6 }); }
    inst(rockGeometry('', { seed: 4, segs: 7, rings: 5, rough: .35, lean: 0, prof: t => Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2)) * .8 + .02, colorAt: tuffColor(1) }), rockMat, stones);

    // ウチヒサール城: 谷を見下ろす、穴だらけの岩山
    const cx = 0, cz = -352, cy = ground(cx, cz) - 16;
    const crag = seed => (t, a) => {
      const X = Math.cos(a), Z = Math.sin(a), q = noise(X * 1.7 + seed, Z * 1.7 + 5), q2 = noise(X * 5 + seed, Z * 5 + t * 6), st = t * 6 + q * 2.5, s = clamp((Math.floor(st) + smooth(.25, 1, st % 1) - q * 2.5) / 6 * .55 + t * .45, 0, 1);
      return Math.pow(1 - s, .58) * (.66 + q * .5 + (q2 - .5) * .22) * Math.sqrt(Math.min(1, (1 - t) / .05));
    };
    for (const [x, z, rad, h, s, w] of [[0, 0, 40, 88, 3, lite ? 90 : 230], [-36, 8, 24, 58, 8, lite ? 30 : 80], [31, 10, 26, 50, 14, lite ? 30 : 80], [60, 16, 15, 34, 21, 20], [-64, 14, 14, 38, 29, 20], [16, 18, 16, 40, 40, 24]]) {
      const m = new THREE.Mesh(rockGeometry('', { seed: s, segs: lite ? 34 : 90, rings: lite ? 28 : 72, windows: w, rough: .16, prof: crag(s), colorAt: tuffColor(s), slim: rad / h, front: true, lean: .05 }), rockMat);
      m.position.set(cx + x, cy, cz + z); m.scale.set(rad, h, rad); scene.add(m);
    }
    // ふもとの石造りの村（壁に窓、平らな屋根）
    const wc = document.createElement('canvas'); wc.width = wc.height = 128; const wx = wc.getContext('2d'); wx.fillStyle = '#e6dccb'; wx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 260; i++) { wx.fillStyle = `rgba(110,80,55,${r() * .13})`; wx.fillRect(Math.floor(r() * 12) * 11, Math.floor(r() * 16) * 8, 10, 7); }
    for (const [x, y] of [[20, 30], [56, 30], [92, 30], [20, 78], [92, 78]]) { wx.fillStyle = '#b79f84'; wx.fillRect(x - 3, y - 3, 22, 28); wx.fillStyle = '#33241c'; wx.fillRect(x, y, 16, 22); } wx.fillStyle = '#4c3222'; wx.fillRect(54, 76, 20, 52);
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
    const hg = new THREE.BoxGeometry(1, 1, 1); for (let i = 8; i < 16; i++) hg.attributes.uv.setXY(i, .02, .98);
    const houses = [], hc = ['#d8c3a2', '#c9ab88', '#e0d2ba', '#bd9a7c'].map(col);
    for (let i = 0; i < (lite ? 90 : 260); i++) {
      const a = (r() - .5) * 2.6, d = 44 + r() * 62, x = cx + Math.sin(a) * d * 1.3, z = cz + Math.cos(a) * d, s = 2.4 + r() * 2.6, h = 3 + r() * 3.4;
      houses.push({ x, z, y: ground(x, z) + h / 2 - .8, sx: s * (1 + r() * .8), sy: h, sz: s, a: a + (r() - .5) * .5 });
    }
    inst(hg, new THREE.MeshLambertMaterial({ map: wt }), houses, (_, i) => hc[i % 4]);

    // 谷底のポプラ、低木、枯れ草
    const trees = [], bush = [], grass = [];
    for (let i = 0; i < 9000 && trees.length + bush.length + grass.length < (lite ? 260 : 2400); i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 330, x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z), wet = fbm(x / 26, z / 26 + 40);
      if (y > 9) continue;
      if (wet > .56 && y < 6 && r() < .2) { const h = 6 + r() * 6; trees.push({ x, z, y: y - .4, sx: h * .62, sy: h, a: r() * 3 }); }
      else if (wet > .47 && r() < .55) { const s = 1.3 + r() * 2.2; bush.push({ x, z, y: y - .25, sx: s * 1.2, sy: s * .85, a: r() * 3 }); }
      else if (!lite && d < 230) grass.push({ x, z, y: y - .1, sx: .9 + r(), sy: .5 + r() * .7, a: r() * 3 });
    }
    const leaf = k => new THREE.MeshLambertMaterial({ map: leafTexture(k), alphaTest: .35, side: THREE.DoubleSide }), hue = ['#ffffff', '#e8dcae', '#cfe0b4', '#f4d9a0'].map(col), hues = (_, i) => hue[i % 4];
    inst(cross(3), leaf('poplar'), trees, hues, true, false); inst(cross(3), leaf('bush'), bush, hues, true, false); if (grass.length) inst(cross(2), leaf('grass'), grass, hues, false, false);

    // 雪をかぶったエルジェス山（実際の方角、朝日のすぐ隣）
    const e = 229.24 * Math.PI / 180, eg = rockGeometry('', { seed: 5, segs: lite ? 40 : 80, rings: 30, rough: .16, lean: 0, prof: t => Math.pow(1 - t, 1.5) + .012, colorAt: (t, a, c) => c.set('#8d8fa6').lerp(col('#f4ece8'), smooth(.32, .62, t + (noise(a * 9, t * 5) - .5) * .5)) });
    const erc = new THREE.Mesh(eg, new THREE.ShaderMaterial({ vertexColors: true, vertexShader: 'varying vec3 c, d; varying float y; void main(){ c = color; y = position.y; vec4 w = modelMatrix * vec4(position, 1.); d = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `varying vec3 c, d; varying float y; ${HAZE} void main(){ gl_FragColor = vec4(mix(sqrt(c), haze(d), mix(.96, .42, smoothstep(.0, .55, y))), 1.); }` }));
    erc.position.set(Math.sin(e) * 1420, -20, -Math.cos(e) * 1420); erc.scale.set(720, 215, 720); scene.add(erc);

    // 遠くの空を埋める観光気球
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 64; const x2 = cv.getContext('2d');
    for (let i = 0; i < 24; i++) { x2.fillStyle = i % 3 ? '#fff' : '#a39a96'; x2.fillRect(i * 8, 0, 8, 64); x2.fillStyle = '#0002'; x2.fillRect(i * 8, 0, 1, 64); } x2.fillStyle = '#fffc'; x2.fillRect(0, 26, 192, 9);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    const far = [], fc = ['#c8402f', '#e0962c', '#2f6aa8', '#6f4386', '#e8d8ae', '#2a8078', '#d6d2cc', '#b33148'].map(col);
    for (let i = 0; i < (lite ? 46 : 130); i++) { const a = r() * 6.283, d = 330 + r() * 560, s = 1 + r() * .5; far.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, y: 70 + Math.pow(r(), 1.4) * 190, sx: s, sy: s }); }
    const fm = inst(envelopeGeometry(lite ? 14 : 24, lite ? 7 : 10), new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide, emissive: '#2c1c12' }), far, (_, i) => fc[i % 8], false);
    const bk = inst(new THREE.BoxGeometry(1.6, 1.1, 1.1).translate(0, -7.2, 0), new THREE.MeshLambertMaterial({ color: '#5f3d24' }), far, null, false);

    scene.add(new THREE.HemisphereLight('#c3d2ee', '#b98f6c', lite ? 1.35 : 1.25));
    const sun = new THREE.DirectionalLight('#ffd0a0', lite ? 2.5 : 4.2); sun.position.copy(SUN).multiplyScalar(160); scene.add(sun, sun.target);
    if (!lite) {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .5; sun.shadow.radius = 2.5;
      Object.assign(sun.shadow.camera, { left: -115, right: 115, top: 115, bottom: -115, near: 1, far: 460 });
    }
    return { sun, tick(t, x, z) { fm.rotation.y = bk.rotation.y = t * .003; if (!lite) { const s = 230 / 2048 * 4; x = Math.round(x / s) * s; z = Math.round(z / s) * s; sun.target.position.set(x, 10, z); sun.position.set(x, 10, z).addScaledVector(SUN, 210); } } };
  }
  return { build, rockGeometry, rockMaterial, envelopeGeometry, SUN, tuffColor };
})();
