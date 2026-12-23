# カッパドキア 気球パニック / Cappadocia Balloon Panic

カッパドキアの谷で気球どうしが争う、3Dのステージ制ゲーム。アイテムでライバルを落とし、残りが0になればステージクリア。

## ルール

- 奇岩は上の部分だけがゴロゴロ揺れてから飛び出し、どこかに落ちる。根元のてっぺんからまた新しい奇岩が生える。落下物に当たるとゲームオーバー
- 砂色はただ落ちる、赤は着地で爆発、青は周りを凍らせる、紫は空中で割れて破片が降る、緑は飛び出す前に触れると体力が満タン
- ソフトクリームは飛び出す前に触れると300点と体力回復。黄金は宙に漂い、1000点と3方向ミサイル、まわりにコイン
- 操作は上下左右の移動だけ。攻撃は、アイテムを取った瞬間に自動で発動する
- アイテム: ミサイル連射、炎（触れたライバルが爆発）、掃除機（まわりのアイテムを吸い込む）、雷、お守り、急加速、足止め、爆風。ライバルも使う。ただしライバルが後ろからぶつかってくることはない
- ステージ制。ライバルを全機落とすとステージクリア（岩や砂嵐で落ちた分も数える）。ステージ1は60機、1つ進むごとに20機増え、最大200機。同時に飛ぶのは26機までで、落ちるそばから次が離陸する
- 景色と天候はステージごとに、朝、雪、夜、砂嵐（風に流され、視界が悪い）、夕焼け、雷雨（奇岩に雷が落ちて転がり出す）の順に回る
- クリアするとスコアと撃墜数を持ち越し、体力が1つ戻る。負けたら同じステージからスコア0でやり直せる
- 落下物をぎりぎりでよけると200点。ときどき、近くの奇岩がまとめて降ってくる

公開先: https://techgymjp.github.io/cappa/ （GitHub Pages、`main` ブランチのルート）

## 動かし方

ビルドは不要。`index.html` をブラウザで開くか、簡易サーバーで配信する。

```bash
python3 -m http.server 8000
```

URL に `?lang=en` で言語、`?touch` でスマホ表示、`?lite` で軽量描画を試せる。

公開前に、`index.html` の `?v=` の数字を1つ上げる（古いファイルとの混在を防ぐ）。

## テスト

```bash
node --test
```

## 構成

| ファイル | 役割 |
| --- | --- |
| `js/sim.js` | ルールと物理（数値の調整は先頭の `C`） |
| `js/dem.js` | ギョレメ周辺の標高データ |
| `js/scene.js` | カッパドキアの風景 |
| `js/view.js` | 気球・奇岩・アイテムの描画とカメラ |
| `js/audio.js` | 効果音と音楽の合成（開始前にすべて用意する） |
| `js/i18n.js` | 20言語の文言 |
| `js/main.js` | 操作、画面の切り替え、シェア |

3D描画に [three.js](https://threejs.org/) r159（MIT）を `js/vendor/` に同梱。

地形はギョレメ周辺の実際の標高をもとにしている（高さは調整）。標高データ: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)（Mapzen / AWS Open Data。SRTM ほか）。

見出しの書体（Dela Gothic One）は、使う文字だけを抜き出して同梱している。文言を変えたら `sh scripts/font.sh` を実行し直す。

## Android アプリ

[Capacitor](https://capacitorjs.com/) でゲームのファイルを同梱する。ネットにつながっていなくても遊べる。パッケージ名は `jp.techgym.cappa`（Google Play に一度出すと変更できない）。

- 動作確認用 APK のページ: https://github.com/techgymjp/cappa/releases/tag/android-latest
- APK を直接ダウンロード: https://github.com/techgymjp/cappa/releases/latest/download/balloon-panic.apk

<img src="docs/apk-qr.png" alt="APK のページを開く QR コード" width="180">

- 横画面で固定。全画面で、プレイ中は画面が暗くならない
- 戻るボタン: プレイ中は一時停止、一時停止中は再開、タイトルや結果の画面ではアプリを終える
- 別のアプリに切り替えると一時停止し、音も止まる
- タイトル画面の下に、プライバシーポリシーへのリンクとバージョンを出す。同意が必要な地域では「広告の設定」も出す

### 広告（アプリだけ。Web 版には出ない）

| 種類 | 出す場面 |
| --- | --- |
| バナー | タイトル・遊び方・一時停止・結果の画面の下。プレイ中は出さない |
| 全画面 | プレイを始める、次のステージへ進む、一時停止から再開する、もう一度遊ぶ、遊び方を閉じる、タイトルへ戻る、のたび |
| リワード | 墜落したあと「広告を見て復活する」を選んだとき。その場で体力満タンで復活する。1ゲーム5回まで、8秒で自動的に結果画面へ進む。使った回数は結果とシェアの文に出る |

- 広告ユニットの ID は `js/ads.js` の `production`（空の種類は出さない）、AdMob のアプリ ID は `android/app/src/main/res/values/strings.xml` の `admob_app_id`。**どちらも本番の ID はまだ入っていない**
- Release の APK はいつもテスト広告。本番の広告を自分でタップしないこと

### ビルド

`main` に push すると、`.github/workflows/android.yml` が APK を作って上のページに載せる。GitHub Secrets に `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` があれば、本番広告の署名付き AAB も作り、Artifacts の `balloon-panic-release-aab` に置く。バージョン番号は `package.json` の `version` と、実行回数。

手元で作るとき:

```bash
npm ci
npm run android:sync
npm run android:open
```

アイコンと起動画面は `scripts/icons.js` が描く。ストアの掲載文と画像は `docs/store/` にあり、画像は `scripts/store.js` で撮り直せる。難しさは `node scripts/pilot.js 24 1 2 3`（回数、ステージ…）で測れる。

## ライセンス

All rights reserved. 著作権はテックジム株式会社に帰属する。無断での複製・改変・再配布、Web サイトやアプリとしての公開を禁止する。テックジムの受講生が学習目的で複製・改変することは許可する（商用利用は不可。詳しくは `LICENSE`）。同梱の Three.js は MIT License、Dela Gothic One は SIL Open Font License。
