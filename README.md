# ブロックラボ

玉取りパチンコの検証用ラボ。テトリス型ブロック(正方形/六角形グリッド)とギミックブロックを置き、往復する発射台のタイミングで玉を落として、どのゴールに入るかを試します。

- 仕様:[docs/SPEC.md](docs/SPEC.md)
- 改善案:[docs/BACKLOG.md](docs/BACKLOG.md)
- Claude Code 向けガイド:[CLAUDE.md](CLAUDE.md)

## ローカルで動かす

ビルドは不要です。静的ファイルをそのまま配信します。

```bash
npm install
```

```bash
npm run dev
```

ブラウザで http://127.0.0.1:4173 を開きます。

## テスト

同じ盤面と同じ入力から必ず同じ結果になること(決定論)を、基準のハッシュ値と比べて確かめます。

```bash
npx playwright install
```

```bash
npm test
```

## GitHub Pages で公開する

1. このフォルダの中身をリポジトリのルートに置いて、`main` に push します。
2. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にします。
3. `main` に push するたびに、テストが通ったら `.github/workflows/pages.yml` が自動で公開します。
