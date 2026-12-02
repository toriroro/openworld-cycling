// 地図の札が重ならないかの確かめ（2026-12-02 ユーザーの指定）: 近い所に受け取り・届け先の印を 4 つ置き、横 874×342 で地図を撮る。
// 印は __dev.game.deliveryMarks を一時的に差し替えて作る（ゲームの状態は変えない）。
// MAP_BASE=http://localhost:5183 node scripts/map-label-overlap-shots.mjs
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5183";
const out = process.env.OUT ?? "artifacts/ride-ui/phone-tabs";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
await p.goto(`${base}/?fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.evaluate(() => {
  const g = window.__dev.game;
  const pose = g.ride.pose();
  const x = pose.x ?? 0, z = pose.z ?? 0;
  g.deliveryMarks = () => [
    { x: x + 120, z: z - 60, name: "南2条西3丁目", kind: "dropoff", active: true, id: 1 },
    { x: x + 150, z: z - 40, name: "定食 まんぷく亭（南2西2）", kind: "pickup", active: false, id: 2 },
    { x: x + 100, z: z - 30, name: "そば処（南3西2）", kind: "pickup", active: false, preview: true },
    { x: x + 170, z: z - 80, name: "南1条西4丁目", kind: "dropoff", active: false, preview: true },
  ];
  document.querySelector(".minimap").click();
});
await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/7-map-labels-close.png` });
await b.close();
