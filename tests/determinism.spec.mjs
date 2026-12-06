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
    L.RS.canBrk = 3; const can = dropOn([['cannon', 0, 8, 10, 0, { a: 60 }], ...wall], 242);
    L.RS.canBrk = 1; const can1 = dropOn([['cannon', 0, 8, 10, 0, { a: 60 }], ...wall], 242);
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
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.startMatch(2);
    const seen = [], who = []; let guard = 0;
    while (!L.match.done && guard++ < 80) {
      const f = L.FLOW[L.match.ph]; seen.push(f.k);
      if (f.k === 'drop') L.shoot(); else { who.push(L.match.ph + ':' + L.curPlayer()); L.matchPass(); }
    }
    const t = L.world.tally;
    return { done: L.match.done, phases: [...new Set(seen)], balls: t[0] + t[1] <= 25, who };
  });
  expect(r.done).toBe(true);
  expect(r.phases).toEqual(['place', 'drop']);
  expect(r.balls).toBe(true);
  // 1つずつ交代(1人3つ×2人=6手)、後半は順番が逆
  const ph0 = r.who.filter(x => x[0] === '0').map(x => x.slice(2)), ph4 = r.who.filter(x => x[0] === '4').map(x => x.slice(2));
  expect(ph0.length).toBe(6);
  expect(ph0[0]).not.toBe(ph0[1]);
  expect(ph4).toEqual(ph0.slice().reverse());
});

test('試合:ブロックは山の先頭2つから選び、山には全種類が入っている', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.startMatch(2);
    const offers = [], picked = [];
    for (let i = 0; i < 6; i++) {
      const o = L.offer(); offers.push(o.length);
      const k = o[i % 2], m = L.match, G = L.GRIDS[L.world.grid];
      L.pickTool(k);
      let done = false;
      for (let rr = 2; rr < 18 && !done; rr++) for (let c = 0; c < 20 && !done; c++) {
        if (!G.ok(c, rr)) continue;
        if (!L.validate(L.world, L.makePiece({ nextId: -1, grid: L.world.grid }, k, 0, c, rr, m.order[m.turn % 2]))) { L.tryPlace(c, rr); done = true; }
      }
      picked.push(k);
    }
    return { offers, picked, n: L.world.pieces.length };
  });
  expect(r.offers).toEqual([2, 2, 2, 2, 2, 2]);
  expect(r.n).toBe(6);
  // 同じ種の山は全種類を1回ずつ含む
  const bag = await page.evaluate(() => { const L = window.__lab; L.startMatch(2); const q = []; for (let i = 0; i < 7; i++) { q.push(L.match.q[0]); L.match.q.shift(); } return q; });
  expect(new Set(bag).size).toBe(7);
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

test('メニューからラボ・オフライン対戦に入って置ける(描画のループが止まらない)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const box = await page.locator('#view').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height * 0.3;
  await page.click('[data-go=lab]');
  await page.mouse.move(cx, cy); await page.waitForTimeout(200); await page.mouse.click(cx, cy);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__lab.world.pieces.length)).toBe(1);
  await page.evaluate(() => window.__lab.showHome('off'));
  await page.click('#hOffStart');
  await page.mouse.move(cx, cy); await page.waitForTimeout(200); await page.mouse.click(cx, cy);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__lab.world.pieces.length)).toBe(1);
  expect(errors).toEqual([]);
});

test('ギミックも回せる:×3ゲートとトンネルは向きで形が変わる(正方形・六角形)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, out = {};
    for (const g of ['sq', 'hex']) {
      const w = { nextId: -1, grid: g };
      out[g] = [0, 1].map((rot) => L.makePiece(w, 'gate', rot, 6, 10, 0).fp.map((c) => c.join(',')).join(' '));
      out[g + 't'] = L.makePiece(w, 'tunnel', 1, 6, 6, 0, { k: 4 }).fp.length;
      // 縦にしたトンネルに玉を落とすと、出口から出てゴールまで届く
      const ww = L.newWorld(2, g), tp = L.makePiece(ww, 'tunnel', 1, 6, 4, 0, { k: 4 }); ww.pieces.push(tp);
      const [ex] = L.GRIDS[g].center(tp.fp[0][0], tp.fp[0][1]); L.addBall(ww, ex, 40, 0, 0);
      const ev = new Set(); let n = 0, outY = 0;
      while (ww.balls.length && n < 3000) { L.tick(ww); n++; for (const e of ww.ev) { ev.add(e.t); if (e.t === 'tunOut') outY = e.y; } ww.ev.length = 0; }
      const [, ey] = L.GRIDS[g].center(tp.fp[2][0], tp.fp[2][1]);
      out[g + 'v'] = [ev.has('tunIn') && ev.has('tunOut'), Math.abs(outY - ey) < 2, ww.tally[0] + ww.tally[1]];
    }
    return out;
  });
  expect(r.sq).toEqual(['6,10 7,10', '6,10 6,11']);
  expect(r.sqv).toEqual([true, true, 1]); expect(r.hexv).toEqual([true, true, 1]);
  expect(r.hex).toEqual(['6,10 7,10', '6,10 6,11']);
  expect(r.sqt).toBe(4); expect(r.hext).toBe(4);
});

test('左右の端のやり直しゴール:入った玉はランダムな位置から打ち直し、結果は毎回同じ。幅0で無効', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const run = () => {
      const w = L.newWorld(2, 'sq'); const b = L.addBall(w, 20, 700, -50, 200); w.shot = b.id; w.res = null;
      const ev = []; let n = 0;
      while (w.balls.length && n < 5000) { L.tick(w); n++; for (const e of w.ev) if (e.t === 'refire' || e.t === 'goal') ev.push(e.t + ':' + Math.round(e.nx || e.x)); w.ev.length = 0; }
      return { ev: ev.join(','), res: w.res, hash: L.hashOf(w) };
    };
    const a = run(), b = run();
    L.RS.sideG = 0; const off = run(); L.RS.sideG = 0.125;
    return { a, same: JSON.stringify(a) === JSON.stringify(b), off };
  });
  expect(r.a.ev.startsWith('refire:')).toBe(true);
  expect(r.a.res).toMatch(/^g[01]$|^side$/);
  expect(r.same).toBe(true);
  expect(r.off.ev).toBe('goal:' + r.off.ev.split(':')[1]);
  expect(r.off.res).toBe('g0');
});

test('試合:落とす玉の数は開始時の設定に従う', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.showHome(null);
    L.startMatch(2, { N: 2, grid: 'hex', seed: 3, wseed: 3, gap: 30, timer: 0, gb: 0, balls: [3, 7] });
    const a = [L.dropN(2), L.dropN(5)];
    L.startMatch(2, { N: 2, grid: 'hex', seed: 3, wseed: 3, gap: 30, timer: 0, gb: 0 });
    return [...a, L.dropN(2), L.dropN(5)];
  });
  expect(r).toEqual([3, 7, 10, 15]);
});

test('発射した玉が画面に描かれる', async ({ page }) => {
  await page.click('[data-go=lab]');
  await page.evaluate(() => { window.__lab.ui.speed = 0.5; window.__lab.shoot(); });
  await expect.poll(() => page.evaluate(() => window.__lab.ballObjs)).toBeGreaterThan(0);
});

test('盤面のグリッドは左右対称(正方形・六角形)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const out = {};
    for (const g of ['sq', 'hex']) {
      const G = window.__lab.GRIDS[g], pts = [];
      for (let c = -5; c < 40; c++) for (let rr = -30; rr < 40; rr++) if (G.ok(c, rr)) pts.push(G.center(c, rr));
      out[g] = pts.filter(([x, y]) => !pts.some(([a, b]) => Math.abs(a - (540 - x)) < 0.5 && Math.abs(b - y) < 0.5)).length;
    }
    return out;
  });
  expect(r).toEqual({ sq: 0, hex: 0 });
});

test('トンネルは盤面の高さの1/3まで、少しだけ斜めにできる。×3ゲートは下1/3に置けない', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2, 'sq');
    const v = (k, rot, c, rr, ex) => L.validate(w, L.makePiece({ nextId: -1, grid: 'sq' }, k, rot, c, rr, 0, ex));
    // 斜めのトンネルに落とした玉は出口の位置から出てくる
    const ww = L.newWorld(2, 'sq'), tp = L.makePiece(ww, 'tunnel', 0, 6, 3, 0, { k: 6, dc: 2 }); ww.pieces.push(tp);
    const [ex] = L.GRIDS.sq.center(tp.fp[0][0], tp.fp[0][1]); L.addBall(ww, ex + 5, 40, 0, 0);
    let out = null, n = 0; while (ww.balls.length && n < 3000) { L.tick(ww); n++; for (const e of ww.ev) if (e.t === 'tunOut') out = e.x; ww.ev.length = 0; }
    const [ox] = L.GRIDS.sq.center(tp.fp[2][0], tp.fp[2][1]);
    return {
      ok9: v('tunnel', 0, 5, 2, { k: 9 }), long10: v('tunnel', 0, 5, 2, { k: 10 }),
      slant: v('tunnel', 0, 5, 2, { k: 6, dc: 2 }), steep: v('tunnel', 0, 5, 2, { k: 4, dc: 3 }), near: v('tunnel', 0, 5, 2, { k: 1 }),
      gateHi: v('gate', 0, 8, 10), gateLo: v('gate', 0, 8, 16),
      out: out !== null && Math.abs(out - ox) < 20,
    };
  });
  expect(r.ok9).toBe(''); expect(r.long10).toContain('長すぎ');
  expect(r.slant).toBe(''); expect(r.steep).toContain('傾き'); expect(r.near).toContain('2段以上');
  expect(r.gateHi).toBe(''); expect(r.gateLo).toContain('下1/3');
  expect(r.out).toBe(true);
});

test('×3の玉:バンパーの得点にも倍率が効き、やり直しゴールで打ち直しても倍率を保つ', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const w = L.newWorld(2, 'sq'); w.pieces.push(L.makePiece(w, 'gate', 0, 9, 3, 0), L.makePiece(w, 'bumper', 0, 9, 9, 1));
    const [gx] = L.GRIDS.sq.center(9, 3); L.addBall(w, gx + 14, 40, 0, 0);
    let bump = null, n = 0; while (w.balls.length && n < 3000) { L.tick(w); n++; for (const e of w.ev) if (e.t === 'score') bump = e.v; w.ev.length = 0; }
    const w2 = L.newWorld(2, 'sq'), b = L.addBall(w2, 20, 700, -50, 200); b.val = 3;
    let rf = 0, goal = null; n = 0; while (w2.balls.length && n < 5000) { L.tick(w2); n++; for (const e of w2.ev) { if (e.t === 'refire') rf++; if (e.t === 'goal') goal = e.v; } w2.ev.length = 0; }
    return { bump, rf, goal };
  });
  expect(r.bump).toBe(3);
  expect(r.rf).toBeGreaterThan(0);
  expect([3, null]).toContain(r.goal);
});

test('ブロックのマスが壊れるとその場に玉が出る(設定で切れる)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const run = () => {
      const w = L.newWorld(2, 'sq'), p = L.makePiece(w, 'I', 0, 7, 6, 0); p.cells.forEach((q) => { q.hp = 1; }); w.pieces.push(p);
      const [x] = L.GRIDS.sq.center(8, 6); L.addBall(w, x, 40, 0, 0);
      let spawn = 0, n = 0; while (w.balls.length && n < 4000) { L.tick(w); n++; for (const e of w.ev) if (e.t === 'spawn') spawn++; w.ev.length = 0; }
      return spawn;
    };
    const on = run(); L.RS.brkBall = 0; const off = run(); L.RS.brkBall = 1;
    return { on, off };
  });
  expect(r.on).toBeGreaterThan(0);
  expect(r.off).toBe(0);
});

test('試合:ギミックは全員が同時に置き、置き場所が被った人どうしは置けない(設定で順番にも戻せる)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.startMatch(3);
    const m = L.match, tk = () => m.ph * 100 + m.turn;
    while (m.ph === 0) L.matchPass();
    // 1人目と2人目は同じ場所にかかる置き方(バンパーと×3ゲート)、3人目は離れた場所
    const plan = [['bumper', 0, 4, 5, 0, null], ['gate', 0, 4, 5, 0, null], ['bumper', 0, 14, 9, 0, null]];
    const n0 = L.world.pieces.length, mid = [];
    for (let i = 0; i < 3; i++) { const by = L.curPlayer(), a = plan[i]; L.applyAct({ k: 'place', by, tk: tk(), p: [a[0], a[1], a[2], a[3], null] }); mid.push(L.world.pieces.length); }
    const after = L.world.pieces.slice(n0).map((p) => p.kind), rv = m.reveals[1];
    // 設定を切ると、これまで通り1人ずつ順番に置く
    L.ui.simG = false; L.startMatch(2); const m2 = L.match; while (m2.ph === 0) L.matchPass();
    const by2 = L.curPlayer(); L.applyAct({ k: 'place', by: by2, tk: m2.ph * 100 + m2.turn, p: ['bumper', 0, 4, 5, null] });
    L.ui.simG = true;
    return { n0, mid, after, nClash: rv.clash.length, nPut: rv.put.length, ph: m.ph, seq: [m2.simG, L.world.pieces.length, m2.ph] };
  });
  expect(r.mid).toEqual([r.n0, r.n0, r.n0 + 1]); // 全員がそろうまで盤面には出ない
  expect(r.after).toEqual(['bumper']);
  expect([r.nClash, r.nPut]).toEqual([2, 1]);
  expect(r.ph).toBe(2);
  expect(r.seq).toEqual([false, 1, 1]);
});

test('再生の長さは描画の回数(モニターの Hz・処理の重さ)によらず、経過時間で決まる', async ({ page }) => {
  const run = (busy) => page.evaluate(async (busy) => {
    const L = window.__lab; L.showHome(null); L.ui.speed = 1; L.ui.mode = 'pick'; L.ui.pos = 2; L.ui.dir = 1;
    // 重い端末のまね:毎フレーム busy ミリ秒ふさいで、描画の回数を落とす
    let on = true, frames = 0;
    const hog = () => { if (!on) return; frames++; const t = performance.now(); while (performance.now() - t < busy); requestAnimationFrame(hog); };
    requestAnimationFrame(hog); await new Promise((r) => setTimeout(r, 100)); frames = 0;
    const t0 = performance.now(); L.shoot();
    while (L.world.balls.length) await new Promise((r) => setTimeout(r, 10));
    const sec = (performance.now() - t0) / 1000; on = false;
    return { sec, fps: frames / sec };
  }, busy);
  const a = await run(0), b = await run(30);
  expect(b.fps).toBeLessThan(a.fps * 0.75);                    // 描画の回数はちゃんと減っている
  expect(Math.abs(b.sec - a.sec) / a.sec).toBeLessThan(0.2);    // それでも再生の長さはほぼ同じ
});

test('CPU:自分の番に自動で置き、人は CPU の番に操作できない。考える結果は毎回同じ', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null);
    L.ui.cpuN = 1; L.ui.cpuLv = 1; L.ui.offTimer = false; L.startMatch(2);
    const m = L.match, cpu = m.cpu.slice();
    while (!cpu[L.curPlayer()]) L.matchPass();
    const a1 = JSON.stringify(L.cpuThinkNow(L.curPlayer())), a2 = JSON.stringify(L.cpuThinkNow(L.curPlayer()));
    const n0 = L.world.pieces.length; L.matchPass(); const blocked = L.world.pieces.length === n0 && cpu[L.curPlayer()];
    // 最後まで:人はパス、落とすのは人、CPU は自動
    let g = 0; const placed = new Set();
    while (!m.done && g++ < 3000) {
      const f = L.FLOW[m.ph];
      for (const p of L.world.pieces) if (p.owner === 1) placed.add(p.id);
      if (f.k === 'drop') { if (!m.dropping) L.shoot(); } else if (!cpu[L.curPlayer()]) L.matchPass();
      await new Promise((res) => setTimeout(res, 20));
    }
    L.ui.cpuN = 0;
    return { cpu, same: a1 === a2, a1, blocked, done: m.done, placed: placed.size };
  });
  expect(r.cpu).toEqual([false, true]);
  expect(r.same).toBe(true);
  expect(r.a1).not.toBe('null');
  expect(r.blocked).toBe(true);
  expect(r.done).toBe(true);
  expect(r.placed).toBeGreaterThan(0);
});

test('ゴールの演出:止めても落下全体の長さはほぼ同じ。数字と積み上がりは得点に追いつく', async ({ page }) => {
  const run = (on) => page.evaluate(async (on) => {
    const L = window.__lab; L.showHome(null); L.setJuice(on);
    L.world = L.newWorld(2, 'sq'); L.changed(); L.ui.speed = 1; L.ui.mode = 'pick';
    const t0 = performance.now();
    for (let i = 0; i < 8; i++) { L.ui.pos = 2 + i * 4; L.ui.dir = i % 2 ? 1 : -1; L.shoot(); }
    while (L.world.balls.length) await new Promise((r) => setTimeout(r, 10));
    const sec = (performance.now() - t0) / 1000;
    await new Promise((r) => setTimeout(r, 800));
    return { sec, tally: L.world.tally.slice(0, 2), goals: L.goals, hash: L.hashOf(L.world) };
  }, on);
  const off = await run(false), on = await run(true);
  expect(on.hash).toBe(off.hash);                                   // 結果は変わらない
  expect(Math.abs(on.sec - off.sec)).toBeLessThan(0.6);              // 止めた分は取り返す
  for (const [o, shown, pile, cap] of on.goals) { expect(shown).toBe(on.tally[o]); expect(pile).toBe(Math.min(cap, shown)); }
  await page.evaluate(() => window.__lab.setJuice(true));
});
