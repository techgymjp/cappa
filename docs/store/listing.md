# Google Play のストア掲載情報

Google Play への登録は [play-publisher](https://github.com/techgymjp/play-publisher) から行う。このフォルダの中身を直して `main` に push し、play-publisher の「Upload store listing」（文言と画像）、「Release to Google Play」（アプリ本体）を実行する。

| 物 | 場所 | 作り直し方 |
| --- | --- | --- |
| 掲載文（20言語） | `listings/listings.json`、読みやすい形は `listings/<言語コード>.txt` | `listings/src/` を直して `node scripts/listings.js`（文字数も確かめる。詳しい説明は3000〜4000字） |
| スクリーンショット（各5枚、1920×1080）とフィーチャーグラフィック（1024×500） | `play/<言語コード>/` | `NODE_PATH=$(npm root -g) node scripts/store.js` |
| アイコン | `play/icon-512.png` | `scripts/icons.js` |
| リリースノート | `release-notes.json` | `listings/src/` の `R:` の行を直して `node scripts/listings.js` |

アイテムと岩の名前・説明は、ゲーム内の文言（`js/i18n.js`）を差し込んでいる。

## Play Console の質問への答え

| 項目 | 答え |
| --- | --- |
| プライバシーポリシー | https://techgym.jp/privacy-policy/ （英語: https://techgym.jp/privacy-policy-en/ ） |
| アプリのアクセス権 | 制限なし |
| 広告 | 含む |
| 広告 ID | 使用する（広告またはマーケティング、アナリティクス） |
| ターゲットユーザー | 13歳以上 |
| データセーフティ | アプリ自体は個人情報を集めない。AdMob が広告 ID とアプリの操作を、広告・アナリティクスのために収集・共有する。通信は暗号化される |
| レーティング | 気球どうしの撃ち合いと爆発がある（血や人の負傷はなく、乗客はパラシュートで脱出する）。課金、チャット、位置情報はない |
