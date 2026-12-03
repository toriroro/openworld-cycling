// App Store Connect の API キーが使えるかを確かめる（GitHub Actions の testflight で、アーカイブの前に実行）。
// キーの値そのものは表示しない。形の間違い・認証の失敗・アプリの登録漏れを、どこを直せばよいか分かる言葉で出す
//   環境変数：ASC_KEY_ID・ASC_ISSUER_ID・ASC_KEY_PATH（.p8 を書き出した場所）
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const keyId = (process.env.ASC_KEY_ID ?? "").trim();
const issuer = (process.env.ASC_ISSUER_ID ?? "").trim();
const pem = readFileSync(process.env.ASC_KEY_PATH ?? "", "utf8");
const bundleId = /appId:\s*"([^"]+)"/.exec(readFileSync(new URL("../capacitor.config.ts", import.meta.url), "utf8"))?.[1];

const fail = (msg) => {
  console.log(`::error::${msg}`);
  process.exitCode = 1;
};

// ── 形の確認（入れ違い・貼り間違い）
if (!/^[A-Z0-9]{10}$/.test(keyId)) fail(`ASC_KEY_ID がキーIDの形（英大文字・数字の10文字）ではありません（${keyId.length}文字）。Issuer ID と入れ違っていないか確かめてください`);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(issuer))
  fail(`ASC_ISSUER_ID が Issuer ID の形（8-4-4-4-12 の英数字とハイフン）ではありません（${issuer.length}文字）。キーIDと入れ違っていないか確かめてください`);
if (!pem.includes("-----BEGIN PRIVATE KEY-----") || !pem.includes("-----END PRIVATE KEY-----"))
  fail("ASC_PRIVATE_KEY に「-----BEGIN PRIVATE KEY-----」「-----END PRIVATE KEY-----」の行がありません。.p8 ファイルの中身を最初の行から最後の行まで全部貼ってください");
let key = null;
try {
  key = createPrivateKey(pem);
} catch (e) {
  fail(`ASC_PRIVATE_KEY を秘密鍵として読めません（${e instanceof Error ? e.message : e}）。.p8 ファイルの中身をそのまま貼り直してください`);
}
if (process.exitCode) process.exit();
console.log("✔ キーID・Issuer ID・秘密鍵の形は正しい");

// ── App Store Connect API に実際に問い合わせる（チームキーの JWT）
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const unsigned = `${b64({ alg: "ES256", kid: keyId, typ: "JWT" })}.${b64({ iss: issuer, iat: now, exp: now + 600, aud: "appstoreconnect-v1" })}`;
const jwt = `${unsigned}.${sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
const res = await fetch("https://api.appstoreconnect.apple.com/v1/apps?limit=200&fields[apps]=bundleId,name", { headers: { Authorization: `Bearer ${jwt}` } });
const json = await res.json().catch(() => ({}));
const err = json.errors?.[0];
if (res.status === 401) {
  fail(
    "App Store Connect に認証されませんでした（401）。次を確かめてください：" +
      "①「個人キー」ではなく「チームキー」で作ったか ②キーIDが、そのキーの行に表示されている ID か ③Issuer ID がチームキーの一覧の上にある ID か ④秘密鍵（.p8）がそのキーのものか ⑤キーを取り消していないか",
  );
} else if (res.status === 403) {
  fail(`App Store Connect に断られました（403：${err?.code ?? "?"}）。App Store Connect にログインして、同意していない規約がないか確かめてください。${err?.detail ?? ""}`);
} else if (!res.ok) {
  fail(`App Store Connect API がエラーを返しました（${res.status}：${err?.code ?? ""} ${err?.detail ?? ""}）`);
} else {
  console.log("✔ App Store Connect API に認証できた");
  const app = (json.data ?? []).find((a) => a.attributes?.bundleId === bundleId);
  if (app) console.log(`✔ App Store Connect にアプリ「${app.attributes.name}」（${bundleId}）がある`);
  else fail(`App Store Connect に ${bundleId} のアプリが見つかりません。「アプリ」→「＋」→「新規 App」で、このバンドルIDのアプリを作ってください`);
}
