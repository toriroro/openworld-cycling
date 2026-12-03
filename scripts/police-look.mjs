// パトカーの見た目（2026-12-03）: 自分の前 14m に 1 台置いて撮る。昼と夜。MAP_BASE（既定 5180）。結果は artifacts/car-errand/police-*.png
import { chromium } from "@playwright/test";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const b = await chromium.launch({ channel: "chrome" });
for (const time of [11, 21]) {
  const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
  await p.routeWebSocket(/.*/, () => {});
  await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=${time}&weather=clear`);
  await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
  await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
  await p.click(".join-card .join-choice").catch(() => {});
  await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
  await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => { const gm = window.__dev.game; gm.coach?.setOff(true); gm.phone.setOpen(false, false); });
  await p.waitForTimeout(2500);
  await p.waitForFunction(() => window.__dev.game.traffic.vehicles.some((v) => v.type === "police"), null, { timeout: 60000 });
  for (let i = 0; i < 20; i++) {
    await p.evaluate(() => {
      const gm = window.__dev.game;
      gm.setPace(0);
      const pc = gm.traffic.vehicles.find((v) => v.type === "police");
      const r = gm.ride;
      pc.pos = { road: r.pos.road, s: r.pos.s + 14 * r.pos.dir, dir: (-r.pos.dir) };
      pc.speed = 0;
      pc.offset = r.road.width / 4;
    });
    await p.waitForTimeout(50);
  }
  await p.screenshot({ path: `artifacts/car-errand/police-${time}.png` });
  await p.close();
}
await b.close();
