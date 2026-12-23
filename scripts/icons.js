// アプリのアイコンと起動画面を描き、Android 用の各サイズを書き出す: NODE_PATH=$(npm root -g) node scripts/icons.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), res = path.join(root, 'android/app/src/main/res');
const defs = `<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f93d6"/><stop offset=".5" stop-color="#ffc58f"/><stop offset="1" stop-color="#ff9a5c"/></linearGradient>
  <radialGradient id="glow" cx=".5" cy=".46" r=".5"><stop offset="0" stop-color="#fff3c4"/><stop offset="1" stop-color="#ffe2a0" stop-opacity="0"/></radialGradient>
  <linearGradient id="shade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#3a0714" stop-opacity=".42"/></linearGradient>
  <linearGradient id="rock" x1="0" x2="1"><stop offset="0" stop-color="#f3d9b1"/><stop offset="1" stop-color="#a86f4d"/></linearGradient>
  <linearGradient id="cap" x1="0" x2="1"><stop offset="0" stop-color="#b9745a"/><stop offset="1" stop-color="#6a3a33"/></linearGradient>
  <clipPath id="env"><path d="M512 96c212 0 330 146 330 312 0 154-128 250-222 372H404C310 658 182 562 182 408 182 242 300 96 512 96z"/></clipPath></defs>`;
const eye = (x, y, r) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#fff"/><circle r="${r * .7}" fill="#4cb8ee"/><circle r="${r * .38}" fill="#0f1a38"/></g>`;
const balloon = `<g><g clip-path="url(#env)"><rect width="1024" height="1024" fill="#d3222f"/>
  <path d="M512 90C380 110 330 260 330 408c0 160 70 260 124 380h116c54-120 124-220 124-380 0-148-50-298-182-318z" fill="#fff6e6"/><path d="M512 90c-62 20-84 170-84 318 0 160 40 260 62 380h44c22-120 62-220 62-380 0-148-22-298-84-318z" fill="#d3222f"/>
  <path d="M160 330q352 96 704 0v150q-352 96-704 0z" fill="#17439f"/><path d="M160 318q352 96 704 0v16q-352 96-704 0zM160 476q352 96 704 0v16q-352 96-704 0z" fill="#fff6e6"/>${eye(512, 452, 66)}${eye(318, 433, 48)}${eye(706, 433, 48)}
  <rect width="1024" height="1024" fill="url(#shade)"/></g>
  <path d="M424 780l20 66M600 780l-20 66M512 780v66" stroke="#5a2c1c" stroke-width="10"/><path d="M432 842h160l-14 92q-2 14-16 14H462q-14 0-16-14z" fill="#8a5430"/><path d="M424 834h176v26H424z" fill="#5a3019"/></g>`;
const chimney = (x, y, s, tilt = 0) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-70 420C-60 200-46 90-40 0h80c6 90 20 200 44 420z" fill="url(#rock)"/><g transform="rotate(${tilt}) translate(0 ${tilt ? -70 : 0})"><path d="M-92 6C-80-70-40-128 6-132c44 4 84 66 90 138q-94 34-188 0z" fill="url(#cap)"/></g></g>`;
const back = `<rect width="1024" height="1024" fill="url(#sky)"/><rect width="1024" height="1024" fill="url(#glow)"/><path d="M0 800q260-110 520-40t504-50v314H0z" fill="#e0b088"/>${chimney(150, 660, 1.05, -14)}${chimney(880, 690, 1.1)}<path d="M0 930q300-70 560-20t464-40v154H0z" fill="#c98d63"/>`;
const svg = (body, w = 1024, h = 1024, view = '0 0 1024 1024') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${view}">${defs}${body}</svg>`;
const place = (k, y) => `<g transform="translate(${512 - 512 * k} ${y}) scale(${k})">${balloon}</g>`;
const full = back + place(.9, 40), fore = place(.6, 205);
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const png = async (file, body, w, h = w, o = {}) => { fs.mkdirSync(path.dirname(file), { recursive: true }); await p.setViewportSize({ width: w, height: h }); await p.setContent(`<body style="margin:0;background:${o.bg || 'transparent'}"><div style="width:${w}px;height:${h}px;overflow:hidden;${o.css || ''}">${o.center ? `<div style="display:grid;place-items:center;height:100%">${svg(body, o.center, o.center)}</div>` : svg(body, w, h)}</div>`); await p.screenshot({ path: file, omitBackground: !o.bg }); };
  await png(root + '/assets/icon-only.png', full, 1024); await png(root + '/assets/icon-foreground.png', fore, 1024); await png(root + '/assets/icon-background.png', back, 1024); await png(root + '/docs/store/play/icon-512.png', full, 512, 512, { bg: '#ffc58f' });
  for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const m = `${res}/mipmap-${d}/`; await png(m + 'ic_launcher.png', full, 48 * k, 48 * k, { css: `border-radius:${10 * k}px` }); await png(m + 'ic_launcher_round.png', full, 48 * k, 48 * k, { css: 'border-radius:50%' });
    await png(m + 'ic_launcher_foreground.png', fore, 108 * k); await png(m + 'ic_launcher_background.png', back, 108 * k);
    for (const [o, w, h] of [['land', 480, 320], ['port', 320, 480]]) await png(`${res}/drawable-${o}-${d}/splash.png`, balloon, w * k, h * k, { bg: '#efc3a2', center: 170 * k });
  }
  await png(res + '/drawable/splash.png', balloon, 480, 320, { bg: '#efc3a2', center: 170 });
  for (const n of ['ic_launcher', 'ic_launcher_round']) fs.writeFileSync(`${res}/mipmap-anydpi-v26/${n}.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/ic_launcher_background" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n</adaptive-icon>\n');
  await b.close();
})();
