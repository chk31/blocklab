// オンライン対戦の回帰テスト:ローカルのシグナリングサーバー(tests/peer-server.cjs)で2人が同じ部屋に入り、
// 1試合を最後まで進めて、両方の盤面ハッシュと得点が一致することを確かめる
import { test, expect } from '@playwright/test';

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'WebRTC の自動テストは chromium だけで行う');

async function open(browser, name) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.__peerOpts = { host: '127.0.0.1', port: 9000, path: '/', secure: false, config: { iceServers: [] } }; });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__lab);
  await page.click('[data-go=on]');
  await page.fill('#hName', name);
  await page.fill('#hCode', '7351');
  await page.click('#hJoin');
  await page.waitForSelector('[data-h=lobby]:not([hidden])', { timeout: 20000 });
  return page;
}

// 自分の番なら置ける場所を探して置く(ブロックは候補の1つ目、ギミックはバンパー)。落とす段階はホストが押す
const step = (p) => p.evaluate(() => {
  const L = window.__lab, m = L.match; if (!m) return 'none'; if (m.done) return 'done'; if (m.wait) return 'wait';
  const f = L.FLOW[m.ph];
  if (f.k === 'drop') {
    if (m.host) { if (!m.dropping) L.matchDrop(); return 'drop'; }
    // ゲストは落とせない(押しても何も起きない)
    if (!m.dropping) { L.matchDrop(); return m.wait || !document.getElementById('banner').textContent.includes('ホストが落とします') ? 'gbad' : 'drop'; }
    return 'drop';
  }
  // ギミックの段階は全員が同時に置く。1回目はわざと2人とも同じ場所(被って両方なし)、2回目は別々の場所
  const sim = f.sim && m.simG;
  if (sim ? m.plans[m.me] !== undefined : L.curPlayer() !== m.me) return 'other';
  const kind = f.what === 't' ? L.offer()[0] : 'bumper'; L.pickTool(kind);
  const w = L.world, G = L.GRIDS[w.grid];
  for (let r = sim && m.ph > 1 ? 2 + m.me * 7 : 2; r < 18; r++) for (let c = 0; c < 20; c++) {
    if (!G.ok(c, r) || (!sim && (c * 7 + r * 3 + m.turn) % 4)) continue;
    if (!L.validate(w, L.makePiece({ nextId: -1, grid: w.grid }, kind, 0, c, r, m.me))) { L.tryPlace(c, r); return 'place'; }
  }
  L.matchPass(); return 'pass';
});

test('2人で部屋に入り、1試合の結果が両方で一致する', async ({ browser }) => {
  test.setTimeout(180_000);
  const A = await open(browser, 'ホスト');
  const B = await open(browser, 'ゲスト');
  await expect(A.locator('#lCount')).toHaveText(/^2人/);
  await expect(B.locator('#lStart')).toBeHidden();
  await expect(B.locator('#lList')).toContainText('ホスト');
  await A.click('#lStart');
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match && window.__lab.match.net, null, { timeout: 15000 });
  for (const p of [A, B]) await p.evaluate(() => { window.__lab.ui.speed = 0; });
  // 持ち時間:手番の人の時計を30秒進めると、自動でパスされて両方で次の手番になる
  // 席(色と順番)はホストが配る種で決まり、両方で同じ
  const seats = await Promise.all([A, B].map((p) => p.evaluate(() => [window.__lab.match.seat, window.__lab.match.names, window.__lab.match.me])));
  expect(seats[1][0]).toEqual(seats[0][0]); expect(seats[1][1]).toEqual(seats[0][1]); expect(seats[0][2]).not.toBe(seats[1][2]);
  const who = await A.evaluate(() => window.__lab.curPlayer());
  await (who === seats[0][2] ? A : B).evaluate(() => { window.__lab.match.tStart -= 30500; });
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match.turn === 1, null, { timeout: 10000 });
  await expect(A.locator('#banner .tm')).toBeVisible();
  const t0 = Date.now();
  while (Date.now() - t0 < 150_000) {
    const r = await Promise.all([A, B].map(step));
    expect(r).not.toContain('gbad');
    if (r.every((x) => x === 'done')) break;
    await A.waitForTimeout(50);
  }
  const res = await Promise.all([A, B].map((p) => p.evaluate(() => ({ done: window.__lab.match.done, hash: window.__lab.hashOf(window.__lab.world), tally: window.__lab.world.tally.slice(0, 2), n: window.__lab.world.pieces.length }))));
  expect(res[0].done).toBe(true);
  expect(res[0].tally[0] + res[0].tally[1]).toBeGreaterThan(0);
  expect(res[1]).toEqual(res[0]);
  // 同時配置の公開結果:1回目は被って2人ともなし、2回目は2人とも置けた(両方で同じ)
  const rv = await Promise.all([A, B].map((p) => p.evaluate(() => window.__lab.match.reveals)));
  expect(rv[1]).toEqual(rv[0]);
  expect(rv[0][1].clash.length).toBe(2); expect(rv[0][3].put.length).toBe(2);
  // 勝者の演出:両方に結果のカードが出る。1人だけ勝ったなら片方が「あなたの勝ち!」
  const titles = await Promise.all([A, B].map(async (p) => { await expect(p.locator('#winPop')).toBeVisible(); return p.locator('#winPop .wtitle').textContent(); }));
  if (res[0].tally[0] !== res[0].tally[1]) expect(titles.filter((t) => t === 'あなたの勝ち!').length).toBe(1);
  else expect(titles).toEqual(['引き分け!', '引き分け!']);
  for (const p of [A, B]) await p.click('#winOk');
  // スタンプ:ゲストが盤面に貼るとホストにも出る
  await B.click('#stampB'); await B.click('#stampPal button:first-child');
  const bb = await B.locator('canvas').first().boundingBox();
  await B.mouse.click(bb.x + bb.width / 2, bb.y + bb.height * 0.45);
  await expect.poll(() => B.evaluate(() => window.__lab.stamps)).toBe(1);
  await expect.poll(() => A.evaluate(() => window.__lab.stamps)).toBe(1);
  // もう一度:ホストが押すと同じ2人で次の試合が始まる
  await A.click('#banner [data-a=again]');
  await B.waitForFunction(() => window.__lab.match && !window.__lab.match.done && window.__lab.match.ph === 0, null, { timeout: 15000 });
  // 再戦:前回の勝者の名前に👑(引き分けなら2人とも)
  const prev = await B.evaluate(() => window.__lab.match.prev.map((i) => window.__lab.match.names[i]));
  const winNames = res[0].tally[0] === res[0].tally[1] ? 2 : 1; expect(prev.length).toBe(winNames);
  await expect(B.locator('#banner')).toBeVisible();
});
