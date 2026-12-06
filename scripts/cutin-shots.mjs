// カットインの見た目の確かめ（2026-12-06。Dot の配達伝票の形 handoff-claude/2026-12-06-cutin-single-grid と、配達以外の右の絵）。
// はまなす島で、受注（実際の経路）・地区が開いた・寄る所の手当・名所・段・経歴・順位・縄張りを順に出して撮る。横 874×342＋左右 61px。
// 開発サーバー（MAP_BASE、既定 5180）。結果は artifacts/cutin/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/cutin";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [], shots: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
page.on("pageerror", (e) => r.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && r.errors.push(m.text()));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.market && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.stageGuide?.hide();
  gm.restCard.hide();
  gm.coach?.hide?.();
});

// 開業した形（営業所の印・縄張りの丁目のため）
r.open = await page.evaluate(async () => {
  const E = await import("/src/shared/economy.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const s = m.state;
  const today = gm.worldToday();
  const p = gm.ride.pose();
  const d = (x) => (x.x - p.x) ** 2 + (x.z - p.z) ** 2;
  const at = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null)).sort((a, b) => d(a) - d(b))[0];
  const c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 2_000_000);
  s.player.company = c.id;
  m.touch(today);
  const far = m.arena.chomes.filter((x) => d(x) > 600 ** 2 && d(x) < 1400 ** 2).slice(0, 2).map((x) => x.name);
  return { depot: at.name, far };
});

// 開業の自動のカットイン（経歴「開業」）と段の説明が済むのを待つ
await page.waitForTimeout(3000);
const hideGuides = () =>
  page.evaluate(() => {
    const gm = window.__dev.game;
    gm.stageGuide?.hide();
    gm.restCard.hide();
    gm.coach?.hide?.();
  });
const show = async (name, fn) => {
  await hideGuides();
  await page.evaluate(fn, r.open);
  await page.waitForTimeout(650);
  await page.screenshot({ path: `${out}/${name}.png` });
  r.shots.push({ name, scene: await page.evaluate(() => document.querySelector(".cutin")?.dataset.scene ?? null) });
  await page.waitForTimeout(900);
};

await show("01-order", () => {
  const gm = window.__dev.game;
  const m = gm.market;
  const p = gm.ride.pose();
  const ch = m.arena.chomes.find((x) => Math.hypot(x.x - p.x, x.z - p.z) > 700 && Math.hypot(x.x - p.x, x.z - p.z) < 1200);
  gm.hud.cutIn("受注！", { from: "ラーメン（南2西1）", to: ch.name, reward: "400 円", mapRoute: gm.ride.orderPreviewLine(ch) });
});
await show("02-district-open", () => {
  const gm = window.__dev.game;
  const a = gm.areaRules.areas.find((x) => x.id === "port");
  gm.hud.cutIn(`${a.name}へ通れる`, `注文も来る。${a.stopName}に寄ると手当 3,000 円`, "district", gm.areaScene([a.id], a));
});
await show("03-district-bonus", () => {
  const gm = window.__dev.game;
  const a = gm.areaRules.areas.find((x) => x.id === "hill");
  gm.hud.cutIn(a.stopName, `${a.name}の手当 3,000 円`, "district", gm.areaScene([a.id], a));
});
await show("04-checkpoint", () => {
  const gm = window.__dev.game;
  const lm = gm.view.landmarks.list[0];
  gm.hud.cutIn("チェックポイント", `${lm.name}  1 / ${gm.view.landmarks.list.length}`, "checkpoint", { map: { marks: [{ x: lm.x, z: lm.z, shape: "pin" }] } });
});
await show("05-stage-areas", () => {
  const gm = window.__dev.game;
  gm.hud.cutIn("配達圏を広げる", "届けた件数で地区が開く。開いた地区へ通れて、注文も来る", "milestone", gm.stageScene(2));
});
await show("06-stage-shops", () => window.__dev.game.hud.cutIn("町の頼み事・店", "旗の家の頼み事を受けられる。自転車店で修理、食べる店で体力が戻る", "milestone", window.__dev.game.stageScene(1)));
await show("07-stage-turf", () => window.__dev.game.hud.cutIn("商圏", "島の出前アプリが丁目を取り合っている。メニューの「順位」で見られる", "milestone", window.__dev.game.stageScene(3)));
await show("08-stage-app", () => window.__dev.game.hud.cutIn("所属", "配達する出前アプリを選べる", "milestone", window.__dev.game.stageScene(4)));
await show("09-career-carrier", () => window.__dev.game.hud.cutIn("リアキャリア", "同時に 2 件。大きめの小包", "milestone", window.__dev.game.careerScene("carrier")));
await show("10-career-car", () => window.__dev.game.hud.cutIn("軽自動車", "同時に 3〜5 件。車の注文", "milestone", window.__dev.game.careerScene("car")));
await show("11-career-open", () => window.__dev.game.hud.cutIn("開業", "営業所を開き、配達員を雇う", "milestone", window.__dev.game.careerScene("open")));
await show("12-career-freight", () => window.__dev.game.hud.cutIn("長距離の便", "トラックで町と町を結ぶ便（2 トン 300 万円）", "milestone", window.__dev.game.careerScene("freight")));
await show("13-rank", () => window.__dev.game.hud.cutIn("順位", "売上 1 週で 4 位 → 3 位（しまごはんを抜いた）", "rivalry", { art: "podium" }));
await show("14-took", (o) => window.__dev.game.hud.cutIn("縄張り", `${o.far.join("・")}を取った`, "rivalry", window.__dev.game.chomeScene(o.far)));
await show("15-career-start", () => window.__dev.game.hud.cutIn("自転車で配達", "背負い鞄で 1 件ずつ。配達アプリで注文を受ける", "milestone", window.__dev.game.careerScene("start")));

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
