# CLAUDE.md — ブロックラボ

玉取りパチンコ(友人内大会「焚火」用の自作ゲーム)の**検証用ラボ**。テトリス型ブロックとギミックブロックを盤面に置き、上から玉を落として、どのゴールに入るかを試す。GitHub Pages で公開する静的サイト(ビルド不要)。

UIの文言・コメント・ドキュメントは日本語。

## ファイル構成

| パス | 内容 |
|---|---|
| `index.html` | 画面の骨組み(HUD、メニューウィンドウ、下部の操作列とブロック一覧) |
| `src/style.css` | 見た目。色はCSS変数(`--ink` `--yellow` など)で管理 |
| `src/sound.js` | 効果音(WebAudio で合成。描画側と同じ扱いで、シミュレーションには触れない) |
| `src/tables.js` | 角度の定数表 `D16` `R120` `A25`(後述の決定論のため、計算せず直書き) |
| `src/main.js` | 本体。シミュレーション・three.js描画・UIが1ファイルに同居(リファクタ候補) |
| `tests/` | Playwright による決定論の回帰テスト。`golden.json` が基準値 |
| `docs/SPEC.md` | 現在の仕様 |
| `docs/BACKLOG.md` | 試遊のフィードバックと改善案 |
| `.github/workflows/` | Pages への自動公開(main への push)とPRテスト |

`src/main.js` の中の区切り(`/* ---- ... ---- */` のコメント)はおおよそ次の順:
1. rules(`RS0`/`RS` 物理定数、`PARAMS` スライダー定義)
2. grids(`GRIDS.sq` / `GRIDS.hex`。座標変換、頂点、隣接、範囲判定)
3. pieces(`TET` テトリス型、`HEXT` 六角4連、`GIM` ギミック=バンパー・ワープ・×3ゲート・トンネル・大砲、`placeCells` `makePiece`。ワープとトンネルは出口を `st` に持ち、`gimFp` で足跡を作る)
4. geometry / shapes(当たり判定の形:円 `C()` とカプセル `S()`、`cellShapesOf` はブロックの外周辺だけを作る)
5. world / sim(`tick` `substep` `resolve` `explode` `runShot`)
6. placement(`validate` 重なり・範囲・ゴールを塞ぐ配置の判定 `reach`)
7. hash & codes(`hashOf` FNV-1a、盤面コード `B1.` + Base64URL の `encode`/`decode`)
8. three.js 描画(トゥーンシェーディング、外側に法線押し出しの輪郭線、見上げ/正面の2つのカメラ)
9. UI(`refreshUI`、メニューウィンドウ `openSheet`、タッチのドラッグ配置、2回クリックで置くワープ/トンネルの `ui.pend`)
10. 試合(`FLOW` 6段階の定義、`startMatch` `enterPhase` `afterPlace` `matchDrop`、上部の帯 `renderBanner`)
11. main loop(`frame`)

デバッグ・テスト用に `window.__lab` からシミュレーション関数を触れる。テストが依存しているので消さないこと。

## 最重要ルール:決定論(同じ盤面と同じ入力なら必ず同じ結果)

練習と研究が成り立つ根拠であり、将来のオンライン対戦(行動だけを送り合う方式)の前提でもある。シミュレーション部分(`tick` から呼ばれるすべて)では次を守る。

- 使ってよい演算は四則演算と `Math.sqrt`、`Math.floor` / `Math.min` / `Math.max` / `Math.abs`、整数の `Math.imul` だけ。
- `Math.sin` `Math.cos` `Math.atan2` `Math.pow` `Math.random` `Date` は**使わない**。角度は `src/tables.js` の定数表から引く。
- 乱数が必要なら `rng(seed, a, b, c)`(盤面のシードから決まるハッシュ乱数)を使う。
- 処理順を固定する(玉は配列順=ID順、パーツは配列順)。`Map`/`Set` の反復順に結果を依存させない。
- 描画側(three.js、演出、パーティクル)は乱数も三角関数も自由に使ってよいが、シミュレーションの状態を書き換えてはいけない。
- 1ティック=1/60秒、4サブステップ。描画は記録を映すだけで、再生速度を変えても結果は変わらない。

物理や盤面コードを**意図して**変えたときは、`tests/golden.json` を更新し、コミットメッセージに理由を書く。意図せず golden がずれたらバグとして扱う。

## よく使うコマンド

```bash
npm install
```

```bash
npm run dev
```
(http://127.0.0.1:4173 で確認)

```bash
npm run test:chromium
```

```bash
npm test
```
(chromium / firefox / webkit / iPhone 13 の全部。ブラウザ間でハッシュが一致することも確かめる)

## 画面とUIの約束

- 1画面で完結し、ページはスクロールさせない(メニュー内だけスクロール可)。390px幅のスマホでも盤面・操作列・ブロック一覧が収まること。
- 盤面はメイン画面。設定や検証は「☰ メニュー」のウィンドウ(タブ:試合・発射・検証・盤面・物理・保存)にまとめる。
- 起動すると2人の試合が始まる。試合中は手番の色に固定し、ラボ専用の操作(消す・盤面切り替え・一括検証など)は止める。
- スマホの配置は「タップで仮置き → ドラッグで相対移動 → ここに置く」で確定。
- 見た目はゲームキューブ時代の明るいパーティーゲーム風。紺の太い輪郭、白いカード、黄・ピンク・青・ミントの差し色、フォントは M PLUS Rounded 1c。
- three.js は 0.160.0 を CDN の UMD 版で読んでいる(コンソールに非推奨警告が1件出る)。ES modules への移行は BACKLOG 参照。

## 作業の進め方

- 小さく分けてコミットし、各段階で `npm run test:chromium` を通す。
- シミュレーションに触る変更では、変更前後で `golden.json` のハッシュがどうなるかを必ず報告する。
- ルール変更(BACKLOGの案など)は、可能なら設定で切り替えられる形にし、既存の挙動もラボで再現できるようにしておく(比較して試遊するため)。
