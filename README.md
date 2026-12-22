# カッパドキア 気球パニック / Cappadocia Balloon Panic

カッパドキアの谷で気球20機が争う、3Dのバトルロワイヤル。ライバルを撃ち落とし、最後の1機になればゲームクリア。

公開先: https://techgymjp.github.io/cappa/ （GitHub Pages、`main` ブランチのルート）

## 動かし方

ビルドは不要。`index.html` をブラウザで開くか、簡易サーバーで配信する。

```bash
python3 -m http.server 8000
```

URL に `?lang=en` で言語、`?touch` でスマホ表示、`?lite` で軽量描画を試せる。

## テスト

```bash
node --test
```

## 構成

| ファイル | 役割 |
| --- | --- |
| `js/sim.js` | ルールと物理（数値の調整は先頭の `C`） |
| `js/scene.js` | カッパドキアの風景 |
| `js/view.js` | 気球・奇岩・アイテムの描画とカメラ |
| `js/audio.js` | 効果音と音楽の合成（開始前にすべて用意する） |
| `js/i18n.js` | 20言語の文言 |
| `js/main.js` | 操作、画面の切り替え、シェア |

3D描画に [three.js](https://threejs.org/) r159（MIT）を `js/vendor/` に同梱。
