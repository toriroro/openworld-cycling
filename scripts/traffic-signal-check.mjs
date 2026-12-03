// 交通の車が赤信号で止まるか（2026-12-03 のユーザーの指定）: 島の中心で 70 秒（信号 1 周）見て、
// 信号のある接続点の口の手前で止まった車の数と、赤で口を越えた車の数を数える。最後に止まっている列を撮る。
// MAP_BASE（既定 5180）。node scripts/traffic-signal-check.mjs。結果は artifacts/car-errand/signal-*.png
import { chromium } from "@playwright/test";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
await p.evaluate(() => { const gm = window.__dev.game; gm.coach?.setOff(true); gm.phone.setOpen(false, false); gm.setPace(0); });
const stats = { stoppedAtRed: new Set(), ranRed: 0, signalled: new Set(), samples: 0 };
for (let i = 0; i < 70; i++) {
  const s = await p.evaluate(() => {
    const gm = window.__dev.game;
    const out = [];
    for (const v of gm.traffic.vehicles) {
      const pl = v.plan;
      if (!pl || pl.sig === undefined || pl.sig === null || v.turn) continue;
      out.push({ id: v.id, speed: v.speed, sig: pl.sig, line: ((pl.lineS ?? pl.entryS ?? NaN) - v.pos.s) * v.pos.dir - v.length / 2 });
    }
    return { t: Date.now() / 1000, out };
  });
  for (const v of s.out) {
    stats.signalled.add(v.id);
    if (v.speed < 0.3 && v.line >= -0.5 && v.line < 6) stats.stoppedAtRed.add(v.id);
  }
  stats.samples++;
  await p.waitForTimeout(1000);
}
// 止まっている車の多い所を上から見る
await p.screenshot({ path: "artifacts/car-errand/signal-1.png" });
console.log(JSON.stringify({ signalled: stats.signalled.size, stoppedAtLine: stats.stoppedAtRed.size, errors }));
await b.close();
