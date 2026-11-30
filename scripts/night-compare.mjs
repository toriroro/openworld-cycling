// 夜の明るさの前後を並べる（scripts/night-shots.mjs で artifacts/night/before と after を撮った後）。node scripts/night-compare.mjs
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const dir = process.cwd() + "/artifacts/night";
const b = JSON.parse(readFileSync(`${dir}/before/result.json`)), a = JSON.parse(readFileSync(`${dir}/after/result.json`));
const img = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
for (const [tag, w] of [["eye-横", 560], ["eye-縦", 200], ["high-横", 560]]) {
  const cases = ["21h", "02h", "18h", "05h", "21h-cloudy", "21h-fog", "21h-light", "12h"];
  const rows = cases.map((c) => `<tr><th>${c}</th><td><img src="${img(`${dir}/before/${c}-${tag}.png`)}" width=${w}><br>前 ${b[`${c}-${tag}`]}</td><td><img src="${img(`${dir}/after/${c}-${tag}.png`)}" width=${w}><br>後 ${a[`${c}-${tag}`]}</td></tr>`).join("");
  await page.setContent(`<body style="margin:0;background:#222;color:#eee;font:14px sans-serif"><table cellspacing=4>${rows}</table></body>`);
  await page.screenshot({ path: `${dir}/compare-${tag}.png`, fullPage: true });
  console.log(`${dir}/compare-${tag}.png`);
}
await browser.close();
