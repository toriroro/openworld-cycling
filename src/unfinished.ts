// まだ仕上がっていない機能を出すか（2026-12-05 のユーザーの指定「サイクリングの未完成の機能は隠す。トレーナーとか」）。
// トレーナー（実機の機器で確かめていない）と冒険（Garmin・Strava の書き出しファイルで確かめていない）は、開発の時（npm run dev・?dev=1・自動操作のブラウザ）だけ出す。
// 公開の版では隠す。冒険を始めてある記録は、続けられるように冒険の画面だけ出す（game.ts）

const q = typeof location === "undefined" ? null : new URLSearchParams(location.search);

export const SHOW_UNFINISHED: boolean = import.meta.env.DEV || q?.get("dev") === "1" || (typeof navigator !== "undefined" && navigator.webdriver);
