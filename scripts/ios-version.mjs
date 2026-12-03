// iOS アプリのバージョン（Xcode の MARKETING_VERSION）を package.json に合わせる（npm run ios:sync の中で実行）。
// ビルド番号（CURRENT_PROJECT_VERSION）は App Store Connect へ送るたびに増やす必要があるので、
// GitHub Actions（.github/workflows/ios.yml）が実行番号で上書きする
import { readFileSync, writeFileSync } from "node:fs";

const pbxproj = new URL("../ios/App/App.xcodeproj/project.pbxproj", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf-8"));
const src = readFileSync(pbxproj, "utf-8");
const out = src.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`);
if (out !== src) {
  writeFileSync(pbxproj, out);
  console.log(`iOS: MARKETING_VERSION = ${version}`);
}
