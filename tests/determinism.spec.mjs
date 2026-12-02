// 決定論の回帰テスト: 同じ盤面・同じ入力なら必ず同じ結果(ハッシュ値)になることを確かめる
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const golden = JSON.parse(fs.readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__lab);
});

test('サンプル盤面のハッシュが基準値と一致する', async ({ page }) => {
  const h = await page.evaluate(() => window.__lab.hashOf(window.__lab.sampleBoard(4, 'sq')));
  expect(h).toBe(golden.board);
});

test('各ショットの結果とハッシュが基準値と一致する', async ({ page }) => {
  const got = await page.evaluate((shots) => {
    const L = window.__lab, w0 = L.sampleBoard(4, 'sq');
    return shots.map(({ step, dir }) => { const w = L.cloneWorld(w0); const res = L.runShot(w, step, dir); return { step, dir, res, hash: L.hashOf(w) }; });
  }, golden.shots);
  expect(got).toEqual(golden.shots);
});

test('旧初期値の物理定数で、v0.4 の基準値と一致する(シミュレーション本体が変わっていない)', async ({ page }) => {
  const lg = golden.legacy;
  const got = await page.evaluate(({ rs, shots }) => {
    const L = window.__lab; Object.assign(L.RS, rs);
    const w0 = L.sampleBoard(4, 'sq'), board = L.hashOf(w0);
    return { board, shots: shots.map(({ step, dir }) => { const w = L.cloneWorld(w0); const res = L.runShot(w, step, dir); return { step, dir, res, hash: L.hashOf(w) }; }) };
  }, lg);
  expect(got).toEqual({ board: lg.board, shots: lg.shots });
});

test('同じショットを繰り返しても結果が変わらない(正方形・六角形)', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const L = window.__lab;
    const boards = [L.sampleBoard(4, 'sq')];
    const hex = L.newWorld(4, 'hex'); let s = 1; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    L.randomInto(hex, 14, true, R); boards.push(hex);
    for (const w0 of boards) for (let st = 0; st < 33; st += 4) for (const d of [1, -1]) {
      const a = L.cloneWorld(w0), b = L.cloneWorld(w0);
      L.runShot(a, st, d); L.runShot(b, st, d);
      if (L.hashOf(a) !== L.hashOf(b)) return `ずれ: ${w0.grid} 段${st} 向き${d}`;
    }
    return 'ok';
  });
  expect(ok).toBe('ok');
});

test('ページがエラーなく表示され、スクロールが出ない', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.reload(); await page.waitForTimeout(800);
  const [sh, ih] = await page.evaluate(() => [document.scrollingElement.scrollHeight, innerHeight]);
  expect(errors).toEqual([]);
  expect(sh).toBeLessThanOrEqual(ih);
});
