# ミニゲーム集

スマホとPCのブラウザで遊ぶ、小さなゲームを集めたサイト。公開先は https://koshikawa-mini-games.vercel.app 。ゲームは1つずつフォルダに分け、全体で1つのVercelプロジェクトとして公開する。

| ゲーム | フォルダ | 公開URL |
| --- | --- | --- |
| ドッジ丸（球をかわす） | `dodge-maru/` | `/dodge-maru/` |
| 連打割り（30秒タップ） | `renda-wari/` | `/renda-wari/` |

## ドキュメント（Vault）
原本はObsidianのVaultにある。プロジェクトごとにフォルダが分かれている。
- Vault: `/mnt/c/Users/koshi/OneDrive/ドキュメント/memo/pc-dev-memo/dev/personal/mini-games/`
- `dodge-maru/` と `renda-wari/` それぞれに `docs/`（`01-index.md`、`02-requirements.md`）と `plan/01-progress.md`
- リポジトリの `<ゲーム>/docs/` は、Vaultの同じ名前のフォルダと同じ構成にする（コミット時にコピーする）
- 実装前は、そのゲームの `docs/01-index.md` を見て、関係する文書だけ読む。進捗は `plan/01-progress.md` だけに書く

## 技術構成
- 画面: HTMLとJavaScript（フレームワークなし）。ゲームはキャンバス、音はWebAudio
- サーバー: Vercel Functions（`api/<ゲーム>/scores.js`）。リージョンは `sin1`
- 保存先: Neon（Postgres）。ドッジ丸は表 `scores`、連打割りは表 `renda_scores`。表は初回アクセス時に自動で作る（`<ゲーム>/lib/neon-store.js`）
- 画像: ComfyUIで生成（`~/tools/comfyui-gen/`）。瓦の見た目、ひび、人型はコードで描く

## よく使うコマンド
一番上のフォルダで実行する。
```bash
npm test                    # 全ゲームのテスト
npm run dev                 # build.js で dist/ を作り、ローカルで確認（ランキングはメモリ保存）
vercel deploy --prod --yes  # 公開（ビルドは vercel.json の npm run build）
```

## 決まり（コードから分かりにくいこと）
- **ゲームを足すとき:** `<名前>/public/` に画面、`<名前>/lib/` と `<名前>/server/` にランキング処理を作る。`build.js` の `GAMES` に名前を足し、`api/<名前>/scores.js` に `export { default } from '../../<名前>/server/scores.js';` の1行を置き、`home/index.html` に紹介を足す。画面の `index.html` には `<base href="/<名前>/">` を入れる
- **公開されないもの:** `.vercelignore` で `docs/`、`test/`、`originals/`、`thumbnail/`、`public/assets/candidates/` を除く。画像の候補は `candidates/` に置く
- **音源:** `<ゲーム>/public/assets/` の直下に置く（BGMは `bgm-play.mp3`、`bgm-menu.mp3`）。元のファイルは `<ゲーム>/originals/` に残し、公開用は音量をそろえて軽くする（ffmpegのloudnorm）
- **音源の出どころ:** BGMは BGMer（再配布OK。クレジットは任意だが載せている）。効果音は効果音ラボ（再配布禁止、AI学習利用も禁止）。効果音ラボの7ファイル（連打割りの `hit1`〜`hit4`、`break`、`countdown`、`finish`）は公開リポジトリに入れないので、`.gitignore` で外し、Vercel Blob のストア `renda-wari-se` に置く。`vercel.json` の `rewrites` が、同じURLでBlobから配信する。手元にはファイルを残す（ローカル確認用）
- **効果音を足す・変えるとき:** Blobへ `vercel blob put` でアップロードし直す（合言葉の扱いはユーザーに頼む）。足すときは `vercel.json` の `rewrites` の名前も足す
- **ランキング:** 0点は載せない。自己ベストは同じ名前を1件にまとめる。上位10件。名前と識別用の値は、同じサイトの全ゲームで共通のローカルストレージ（キーは `dodge.*`）
- **版（PC版・スマホ版）:** 各ゲームの `public/js/platform.js` が、入力の種類（`pointer: fine`）で決める。開始の合図に版を入れ、記録は合図の版で保存する（表の列 `platform`、指定なしは `mobile`）。ランキングの取得は `?platform=`。自己ベストと名前の警告は版ごと。ドッジ丸のPC版の速さと大きさは `dodge-maru/public/js/logic.js` の `PC_MAX_SPEED`、`PC_KEY_SPEED`、`PC_SPRITE_SCALE`
- **不正対策:** 開始時にサーバーが1回限りの合図を発行（`shared/token.js`）。登録時に、合図と、遊んだ時間に合う点数かを確かめる。署名の値は `DATABASE_URL` から作るので、別の設定はいらない
- **開始の回数制限:** 合図の発行は、同じ識別用の値は10分に40回、同じ接続元は10分に120回まで（`shared/rate-limit.js`）。超えると429。記録は表 `rate_hits` に入れ、接続元は変換した値だけを保存する。1日より古い記録はときどき消す
- **古いURL:** `vercel.json` で `dodge-maru.vercel.app` などを新しいURLへ転送している
- **ランキングの削除:** ユーザーに頼まれたときだけ行う
- `.env.local`（Vercel連携で作られる）は読まない。DB操作が必要なときは、スクリプトに環境変数として渡して実行する
