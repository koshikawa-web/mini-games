# ミニゲーム集

公開先: https://koshikawa-mini-games.vercel.app

| ゲーム | フォルダ | 公開URL |
| --- | --- | --- |
| ドッジ丸 | `dodge-maru/` | https://koshikawa-mini-games.vercel.app/dodge-maru/ |
| 連打割り | `renda-wari/` | https://koshikawa-mini-games.vercel.app/renda-wari/ |

- `home/` : ゲーム一覧のページ
- `<名前>/` : ゲーム一式。`<名前>/public/` が `/<名前>/` で公開される
- `api/<名前>/` : サーバー側の入口。Vercelの決まりでここに置き、本体はゲームのフォルダにある
- ゲームを追加するときは `build.js` の `GAMES` にフォルダ名を足し、`home/index.html` に紹介を足す

全体で1つのVercelプロジェクト。テスト、ローカル確認、デプロイは、この一番上のフォルダで行う。

```bash
npm test
npm run dev
vercel deploy --prod
```

`dodge-maru.vercel.app` を開くと、ドッジ丸の新しいURLへ転送する。
