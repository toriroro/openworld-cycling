// 遊んだ端末を数えるための、端末で作る乱数の ID（src/shared/visit.ts。2026-12-06 のユーザーの指定「ゲストも数える」）。
// 名前・広告の識別子・端末の識別子とは結び付かない。アプリを消す・ブラウザの保存を消すと作り直す。

import { platform } from "../platform/index.ts";
import { isDeviceId } from "../shared/visit.ts";

const KEY = "device-id";
let cached: string | null = null;

function makeId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function deviceId(): Promise<string> {
  if (cached) return cached;
  const saved = await platform.storage.load(KEY).catch(() => null);
  if (isDeviceId(saved)) return (cached = saved);
  const id = makeId();
  cached = id;
  await platform.storage.save(KEY, id).catch(() => {});
  return id;
}
