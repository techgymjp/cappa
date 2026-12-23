// ストアの掲載文を組み立てる: docs/store/listings/src/<言語コード>.txt → listings.json、<言語コード>.txt、release-notes.json
// {items} と {rocks} には、ゲーム内の名前と説明をそのまま差し込む。文字数もここで確かめる
const fs = require('fs'), path = require('path'), I18N = require('../js/i18n.js'), dir = path.join(__dirname, '../docs/store/listings');
const GAME = { 'zh-TW': 'zh-Hant' }, out = {}, notes = {}; let bad = 0;
const lines = (t, keys) => keys.map(k => `・${t(k)}: ${t(k + 'D')}`).join('\n');
exports.read = code => {
  const [head, ...rest] = fs.readFileSync(`${dir}/src/${code}.txt`, 'utf8').split(/\n(?!\w: )/), h = Object.fromEntries(head.split('\n').map(l => [l[0], l.slice(3)])); I18N.lang = GAME[code] || code.split('-')[0];
  const full = rest.join('\n').trim().replace('{items}', lines(I18N.t, ['rapid', 'fire', 'vacuum', 'thunder', 'shield', 'boost', 'freeze', 'blast'])).replace('{rocks}', lines(I18N.t, ['rock', 'red', 'blue', 'purple', 'green', 'soft', 'gold']));
  return { title: h.T, short: h.S, name: h.N, heads: h.C.split('|'), note: h.R, full, lang: I18N.lang, game: I18N.t('title') };
};
exports.codes = fs.readdirSync(dir + '/src').map(f => f.replace('.txt', '')).sort();
if (require.main === module) {
  for (const c of exports.codes) {
    const r = exports.read(c), n = s => s.length, ng = [n(r.title) > 30 && 'アプリ名', n(r.short) > 80 && '簡単な説明', (n(r.full) < 3000 || n(r.full) > 4000) && '詳しい説明', r.heads.length !== 5 && '見出し', n(r.note) > 500 && 'ノート', /[{}]/.test(r.full) && '差し込み', /無料|No\.?1|\bfree\b|gratis|gratuit|kostenlos|무료|免費|бесплатн|miễn phí|ücretsiz|ฟรี|مجاني|मुफ़्त|bure\b|இலவச/i.test(r.full + r.title + r.short) && '使えない言葉'].filter(Boolean);
    console.log(c.padEnd(6), n(r.title), n(r.short), n(r.full), ng.length ? '★ ' + ng.join('、') : 'OK'); bad += ng.length;
    out[c] = { title: r.title, short: r.short, full: r.full }; notes[c] = r.note; fs.writeFileSync(`${dir}/${c}.txt`, `${r.title}\n\n${r.short}\n\n${r.full}\n`);
  }
  fs.writeFileSync(dir + '/listings.json', JSON.stringify(out, null, 1) + '\n'); fs.writeFileSync(dir + '/../release-notes.json', JSON.stringify(notes, null, 1) + '\n'); process.exitCode = bad ? 1 : 0;
}
