// ゲームのファイルを www/ にまとめる。アプリ（Android）に入れるときは --app を付ける
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www'), app = process.argv.includes('--app');
fs.rmSync(out, { recursive: true, force: true });
for (const item of ['index.html', 'css', 'js', 'icon.svg', ...(app ? [] : ['ogp.jpg'])]) fs.cpSync(path.join(root, item), path.join(out, item), { recursive: true });

// Google Play 用のビルドだけ本番の広告を使う
const mode = process.env.ADMOB_MODE === 'production' ? 'production' : 'test';
fs.writeFileSync(path.join(out, 'js/ads-config.js'), `// ビルド時に生成\nwindow.AD_MODE = '${mode}';\n`);
// タイトル画面に出すバージョン（CI では VERSION_NAME / VERSION_CODE を使う）
const version = process.env.VERSION_CODE ? `v${process.env.VERSION_NAME || require('../package.json').version} (build ${process.env.VERSION_CODE})` : 'dev';
fs.writeFileSync(path.join(out, 'js/build-info.js'), `// ビルド時に生成\nwindow.APP_VERSION = '${version}';\n`);

// アプリには、Web 版だけの行（撮影・テスト用の入り口や SNS 用の情報）を入れない。@web-only の印がある行を取り除く
if (app) for (const file of ['index.html', 'js/main.js']) {
  const f = path.join(out, file), lines = fs.readFileSync(f, 'utf8').split('\n'), kept = lines.filter(l => !l.includes('@web-only'));
  if (kept.length === lines.length) throw new Error(`@web-only が ${file} に見つからない`);
  fs.writeFileSync(f, kept.join('\n'));
}
console.log(`www/ を作成（${app ? 'アプリ' : 'Web'}、広告: ${mode}、バージョン: ${version}）`);
