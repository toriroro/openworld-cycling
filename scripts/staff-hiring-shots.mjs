// アルバイトと正社員・求人・面接の確認（雇用の草案 docs/history/specs/2026-12-06-staff-hiring-draft.md）。横 874×342（左右 61px）で撮る。
// 開業の説明（アルバイトを雇う）→ 直下 5 人まで雇う → 配達員のタブ（直下の枠・応募の札）→ 正社員の応募と履歴書 → 面接の釦とダイアログ → 採用 →
// 組ごとの並び → 職業安定所の札 → 正社員・求人・面接の説明。開発サーバー（MAP_BASE、既定 5180）。結果は artifacts/staff-hiring/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/staff-hiring";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
page.on("pageerror", (e) => r.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && r.errors.push(m.text()));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.market && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
const shot = async (name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/${name}.png` });
};
const closeAll = () =>
  page.evaluate(() => {
    const gm = window.__dev.game;
    gm.companyPanel.close();
    gm.stageGuide?.hide();
    gm.interviewCard?.hide();
    gm.restCard.hide();
    gm.coach?.hide?.();
  });

// 開業（今いる所の近くの空いた丁目）。開業の説明を出す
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
  gm.unlockAll = false;
  gm.stageGuidePending = { stage: 6, at: 0, until: performance.now() + 600000 };
  return { depot: at.name, m: Math.round(Math.sqrt(d(at))) };
});
await page.waitForFunction(() => window.__dev.game.stageGuide?.isOpen, null, { timeout: 20000 });
await shot("1-open-guide-1");
for (let i = 0; i < 4; i++) {
  await page.locator(".stage-guide .btn.primary, .stage-guide button:has-text('次へ')").last().click();
  await page.waitForTimeout(250);
}
await shot("2-open-guide-last");
await closeAll();

// 直下 5 人まで雇う（それ以上は「束ねる人が足りない」）
r.hired = await page.evaluate(async () => {
  const E = await import("/src/shared/economy.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const s = m.state;
  const c = m.own();
  const today = gm.worldToday();
  let tries = 0;
  for (let d = 0; d <= 4; d++) for (const a of E.applicants(s, c, today - d)) tries += E.hire(s, c, today - d, a.id) ? 1 : 0;
  m.touch(today);
  return { crew: c.crew.length, why: E.partCheck(c) };
});
await page.evaluate(() => window.__dev.game.openCompany("crew"));
await page.waitForTimeout(500);
await shot("3-crew-direct-full");
await page.evaluate(() => document.querySelector(".company .company-apptabs")?.scrollIntoView({ block: "start" }));
await shot("4-applicants-part");

// 正社員の求人を出した形にして、正社員の応募と履歴書
r.full = await page.evaluate(async () => {
  const S = await import("/src/shared/staff.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const c = m.own();
  const today = gm.worldToday();
  c.ads = [{ kind: "full", office: "jobs:0", area: "center", from: today - 3, until: today + 4 }];
  m.touch(today);
  const list = S.fullApplicants(m.state, c, today);
  gm.companyPanel.showApplicants("full");
  gm.companyPanel.refresh();
  return list.map((x) => ({ id: x.id, wage: x.wage, cmd: x.cmd, read: x.read, shown: S.shownLevels(m.state.seed, x.id) }));
});
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector(".company .company-apptabs")?.scrollIntoView({ block: "start" }));
await shot("5-applicants-full");
await page.locator(".company button:has-text('履歴書を見る')").first().click();
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector(".company .resume-box")?.closest(".w-card")?.scrollIntoView({ block: "start" }));
await shot("6-resume");
await page.locator(".company button:has-text('面接に呼ぶ')").first().click();
await page.waitForTimeout(300);
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.includes("面接待ち"))?.scrollIntoView({ block: "start" }));
await shot("7-interview-wait");
await closeAll();

// 面接の釦: 営業所の丁目の中心の近くへ移して止める（事務所の印を今いる所に置く）
r.call = await page.evaluate(async () => {
  const gm = window.__dev.game;
  const c = gm.market.own();
  const p = gm.ride.pose();
  c.office = { stage: "home", x: p.x, z: p.z, since: gm.worldToday() };
  gm.ride.speed = 0;
  gm.setPace(0);
  return { interviews: c.interviews?.length ?? 0 };
});
// 撮影のために解放を切ったので、ほかの段の説明が割り込む。閉じながら釦を待つ
r.callShown = await page.evaluate(async () => {
  const gm = window.__dev.game;
  for (let i = 0; i < 40; i++) {
    if (gm.stageGuide?.isOpen) gm.stageGuide.hide();
    const b = document.querySelector(".interview-call");
    if (b) return b.textContent;
    await new Promise((res) => setTimeout(res, 250));
  }
  return null;
});
await shot("8-interview-call");
// 地図: 面接できる営業所の緑の「面」（寄った縮尺）
await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.toggleMap();
});
await page.waitForTimeout(300);
await page.evaluate(() => {
  const m = window.__dev.game.mapOverlay.map;
  const p = window.__dev.game.ride.pose();
  if (m) m.setView(p.x, p.z, 1.6);
});
await page.waitForTimeout(700);
await shot("8b-map-interview");
await page.evaluate(() => window.__dev.game.mapOverlay.close?.());
await page.waitForTimeout(300);
await page.evaluate(() => (document.querySelector(".interview-call") ? document.querySelector(".interview-call").click() : window.__dev.game.openInterview()));
await page.waitForTimeout(400);
await shot("9-interview-dialog");
await page.locator(".interview-card .btn.primary").click();
await page.waitForTimeout(400);
await shot("10-interview-hired");
r.after = await page.evaluate(async () => {
  const E = await import("/src/shared/economy.ts");
  const c = window.__dev.game.market.own();
  const t = E.teamsOf(c);
  return { direct: t.direct.length, teams: t.teams.map((x) => ({ lead: x.lead.id, cmd: x.lead.cmd, prep: x.lead.prep, read: x.lead.read, members: x.members.length })), idle: t.idle.length, part: E.partCheck(c) };
});
await closeAll();
await page.evaluate(() => window.__dev.game.openCompany("crew"));
await page.waitForTimeout(500);
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.includes("の組"))?.scrollIntoView({ block: "start" }));
await shot("11-crew-team");
await closeAll();

// 職業安定所の札: 安定所の前の道へ移す
await page.waitForFunction(() => !!window.__dev.game.jobSeeds, null, { timeout: 120000, polling: 500 });
r.jobs = await page.evaluate(() => {
  const gm = window.__dev.game;
  const p = gm.ride.pose();
  const list = gm.restsForMap().filter((s) => s.kind === "jobs");
  const st = list.sort((a, b) => Math.hypot(a.roadX - p.x, a.roadZ - p.z) - Math.hypot(b.roadX - p.x, b.roadZ - p.z))[0];
  if (!st) return { n: gm.jobSeeds.size, near: 0 };
  gm.ride.upcoming = null;
  gm.ride.setGoal(null);
  gm.ride.pos = { road: st.road, s: st.s, dir: 1 };
  gm.ride.speed = 0;
  gm.market.own().office = undefined;
  return { n: gm.jobSeeds.size, near: list.length, id: st.id, area: gm.areaAt(st.bx, st.bz) };
});
await page.waitForTimeout(1500);
// 人が増えると正社員の説明が自動で出る（ここでは閉じて、後で順に撮る）
r.staffGuideAuto = await page.evaluate(() => !!window.__dev.game.stageGuide?.isOpen);
await closeAll();
await page.evaluate(() => {
  const gm = window.__dev.game;
  const st = gm.restsForMap().find((s) => s.id === window.__jobId) ?? gm.restStops.find((s) => s.kind === "jobs");
  if (st && !gm.restCard.isOpen) gm.showRest(st, "");
});
await page.waitForTimeout(500);
await shot("12-jobs-card");
r.jobCard = await page.evaluate(() => document.querySelector(".rest-card")?.innerText ?? null);
await closeAll();

// 正社員・求人・面接の説明
await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.stageGuidePending = { stage: 91, at: 0, until: performance.now() + 600000 };
});
await page.waitForFunction(() => window.__dev.game.stageGuide?.isOpen, null, { timeout: 20000 });
await shot("13-staff-guide-1");
for (let i = 0; i < 2; i++) {
  await page.locator(".stage-guide .btn.primary, .stage-guide button:has-text('次へ')").last().click();
  await page.waitForTimeout(250);
}
await shot("14-staff-guide-jobs");
for (let i = 0; i < 2; i++) {
  await page.locator(".stage-guide .btn.primary, .stage-guide button:has-text('次へ')").last().click();
  await page.waitForTimeout(250);
}
await shot("15-staff-guide-last");
await closeAll();

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2).slice(0, 4000));
await browser.close();
