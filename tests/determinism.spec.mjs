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

// 玉をレールの真上から真下へ落とし、起きたイベントと得点を集める(blast は大砲の1発目の弾の分だけ数える)
const dropOn = (list, x) => {
  const L = window.__lab, w = L.newWorld(2, 'sq');
  for (const a of list) w.pieces.push(L.makePiece(w, ...a));
  L.addBall(w, x, 40, 0, 0);
  const ev = new Set(); const xs = []; let n = 0, blast = 0, fires = 0;
  while (w.balls.length && n < 3000) { L.tick(w); n++; if (w.balls[0]) xs.push(w.balls[0].x); for (const e of w.ev) { ev.add(e.t); if (e.t === 'canFire') fires++; if (e.t === 'blast' && fires === 1) blast++; } w.ev.length = 0; }
  return { w, ev: [...ev].sort(), blast, tally: w.tally.slice(0, 2), maxX: Math.max(...xs) };
};

test('ギミック:ワープ・×3ゲート・トンネル・大砲', async ({ page }) => {
  const r = await page.evaluate((src) => {
    const dropOn = eval(src), L = window.__lab;
    const warp = dropOn([['warp', 0, 5, 2, 0, { bc: 15, br: 12 }]], 165);
    const gate = dropOn([['gate', 0, 5, 5, 0]], 165);
    const tun = dropOn([['tunnel', 0, 5, 2, 0, { k: 8 }], ['O', 0, 5, 6, 1]], 165);
    // 大砲を真左に向け、縦の I を3本並べる。弾は「壊すマス数」の上限で止まる
    const wall = [['I', 1, 2, 8, 1], ['I', 1, 4, 8, 1], ['I', 1, 6, 8, 1]];
    L.RS.canBrk = 3; const can = dropOn([['cannon', 0, 8, 10, 0, { a: 60 }], ...wall], 270);
    L.RS.canBrk = 1; const can1 = dropOn([['cannon', 0, 8, 10, 0, { a: 60 }], ...wall], 270);
    L.RS.canBrk = 3;
    const down = L.makePiece(L.newWorld(2, 'sq'), 'cannon', 0, 3, 3, 0, { a: 30 }).st.a;
    return {
      warp: [warp.ev.includes('warp'), warp.maxX > 400, warp.tally],
      gate: [gate.ev.includes('gate'), gate.tally],
      tun: [tun.ev.includes('tunIn') && tun.ev.includes('tunOut'), tun.w.pieces[1].cells.length],
      can: [can.ev.includes('canFire'), can.blast, can1.blast, down],
    };
  }, dropOn.toString());
  expect(r.warp).toEqual([true, true, [0, 1]]);
  expect(r.gate).toEqual([true, [3, 0]]);
  expect(r.tun).toEqual([true, 4]);
  expect(r.can).toEqual([true, 3, 1, 60]); // 下向きは選べない(横に丸める)
});

test('試合:6段階の流れを最後まで進められる', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.startMatch(2);
    const seen = []; let guard = 0;
    while (!L.match.done && guard++ < 50) {
      const f = L.FLOW[L.match.ph]; seen.push(f.k);
      if (f.k === 'drop') L.shoot(); else L.matchPass();
    }
    const t = L.world.tally;
    return { done: L.match.done, phases: [...new Set(seen)], balls: t[0] + t[1] <= 25 };
  });
  expect(r.done).toBe(true);
  expect(r.phases).toEqual(['place', 'drop']);
  expect(r.balls).toBe(true);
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
