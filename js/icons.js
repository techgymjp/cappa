// アイテムと岩の絵（3D のアイテム、画面表示、遊び方ページで共用）
const Icons = (() => {
  const COLOR = { fire: '#ff7a1a', vacuum: '#8b5cf0', thunder: '#ffd52e', rapid: '#e8432e', shield: '#1f5fd0', boost: '#f08a12', freeze: '#23a5c9', blast: '#f0781e', coin: '#f2b418', soft: '#f3a7b5', gold: '#e9b020', rock: '#b98a64', red: '#c8402c', blue: '#4a93c4', purple: '#8257a8', green: '#5f9c4c' };
  const cache = {};
  function eye(x, r) { for (const [c, k] of [['#1746ad', 1], ['#fff', .68], ['#5cc3ee', .46], ['#111c3a', .23]]) { x.fillStyle = c; x.beginPath(); x.arc(0, 0, r * k, 0, 7); x.fill(); } }
  function draw(kind, size = 128) {
    const key = kind + size; if (cache[key]) return cache[key];
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    x.scale(size / 100, size / 100); x.translate(50, 50); x.lineCap = x.lineJoin = 'round';
    if (kind in { rock: 1, soft: 1, gold: 1 }) {
      const w = kind === 'soft' ? 32 : 30, P = [];
      for (let i = 0; i <= 40; i++) P.push([Sim.profile(kind, i / 40) * w, 46 - i / 40 * 92]);
      const g = x.createLinearGradient(-w, 0, w, 0);
      (kind === 'soft' ? ['#f7b9c4', '#fff3ec', '#ffe0dc'] : kind === 'gold' ? ['#b87308', '#ffe27a', '#e9a81c'] : ['#9c7154', '#ecd2b2', '#d9b48f']).forEach((k, i) => g.addColorStop(i / 2, k));
      x.fillStyle = g; x.beginPath(); P.forEach(p => x.lineTo(-p[0], p[1])); P.reverse().forEach(p => x.lineTo(p[0], p[1])); x.fill();
      if (kind === 'soft') {
        x.save(); x.clip(); x.fillStyle = '#d99a4e'; x.fillRect(-50, 11, 100, 40); x.strokeStyle = '#a86a28'; x.lineWidth = 2.5;
        for (let i = -90; i < 90; i += 13) { x.beginPath(); x.moveTo(i, 11); x.lineTo(i + 40, 51); x.moveTo(i + 40, 11); x.lineTo(i, 51); x.stroke(); }
        x.strokeStyle = '#e99aa8'; x.lineWidth = 3; for (const y of [2, -12, -26]) { x.beginPath(); x.moveTo(-34, y + 5); x.quadraticCurveTo(0, y + 8, 34, y - 6); x.stroke(); } x.restore();
      } else { x.fillStyle = kind === 'gold' ? '#8a5205' : '#4a2a1c'; for (const [a, b] of [[-7, 6], [6, -2], [0, 24]]) { x.beginPath(); x.arc(a, b, 3.6, Math.PI, 0); x.rect(a - 3.6, b, 7.2, 5); x.fill(); } }
      return cache[key] = c;
    }
    x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 48, 0, 7); x.fill();
    x.fillStyle = COLOR[kind]; x.beginPath(); x.arc(0, 0, 42, 0, 7); x.fill();
    x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 7;
    if (kind === 'shield') eye(x, 40);
    if (kind === 'rapid') for (const d of [-18, 0, 18]) { x.beginPath(); x.moveTo(d - 7, -17); x.lineTo(d + 8, 0); x.lineTo(d - 7, 17); x.stroke(); }
    if (kind === 'boost') { x.beginPath(); for (const p of [[8, -31], [-19, 5], [-2, 5], [-8, 31], [19, -6], [2, -6]]) x.lineTo(...p); x.fill(); }
    if (kind === 'freeze') for (let i = 0; i < 6; i++) { x.save(); x.rotate(i * Math.PI / 3); x.lineWidth = 5; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -29); x.moveTo(-8, -26); x.lineTo(0, -17); x.lineTo(8, -26); x.stroke(); x.restore(); }
    if (kind === 'coin') { x.strokeStyle = '#a86c00'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, 31, 0, 7); x.stroke(); x.fillStyle = '#a86c00'; x.beginPath(); for (let i = 0; i <= 12; i++) x.lineTo(-Sim.profile('rock', i / 12) * 14, 21 - i / 12 * 42); for (let i = 12; i >= 0; i--) x.lineTo(Sim.profile('rock', i / 12) * 14, 21 - i / 12 * 42); x.fill(); }
    if (kind === 'blast') { x.beginPath(); for (let i = 0; i < 20; i++) { const r = i % 2 ? 15 : 32, a = i * Math.PI / 10; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); }
    return cache[key] = c;
  }
  return { draw, eye, COLOR, put(k, c) { cache[k + 128] = cache[k + 112] = cache[k + 96] = c; } };
})();
