// メニューの釦の組・並び・絵（配達の草案 44 章）。絵は自作の線の絵（24×24、currentColor）。外部の素材は使わない。

export type MenuGroup = "work" | "ride";

/** 線の絵の中身（SVG の要素） */
const ICONS: Record<string, string> = {
  map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  gear: '<path d="M4 9h16v11H4z"/><path d="M8 9V5h8v4M4 13h16"/>',
  parcel: '<path d="M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
  rank: '<path d="M4 20h16M6 20v-7h4v7M10 20V6h4v14M14 20v-10h4v10"/>',
  shop: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6M8 11h2M14 11h2"/>',
  stamp: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4h12l-2.5 4L18 12H6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  trainer: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M9 6h3M10 9l2.5 7"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  outfit: '<path d="M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3c0 2-1.8 3-4 3S8 5 8 3z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.8M12 17v.5"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5.5 9.5V21h13V9.5M10 21v-6h4v6"/>',
  dot: '<circle cx="12" cy="12" r="3"/>',
};

/** 釦の名前ごとの組・並び（小さい方が先）・絵。無い名前は addButton の place で組を決め、並びは 50 */
export const MENU_ITEMS: Record<string, { group: MenuGroup; order: number; icon: string }> = {
  地図: { group: "work", order: 1, icon: "map" },
  マイページ: { group: "work", order: 2, icon: "me" },
  配達: { group: "work", order: 3, icon: "parcel" },
  装備: { group: "work", order: 4, icon: "gear" },
  経営: { group: "work", order: 5, icon: "shop" },
  順位: { group: "work", order: 6, icon: "rank" },
  遊び方: { group: "work", order: 7, icon: "help" },
  スタンプ帳: { group: "work", order: 3, icon: "stamp" },
  チェックポイント: { group: "work", order: 4, icon: "flag" },
  冒険: { group: "work", order: 5, icon: "compass" },
  トレーナー: { group: "work", order: 6, icon: "trainer" },
  一時停止: { group: "ride", order: 11, icon: "pause" },
  視点: { group: "ride", order: 12, icon: "camera" },
  眺める: { group: "ride", order: 13, icon: "eye" },
  自転車と装い: { group: "ride", order: 14, icon: "outfit" },
  設定: { group: "ride", order: 15, icon: "settings" },
  操作: { group: "ride", order: 16, icon: "help" },
  ホームへ: { group: "ride", order: 17, icon: "home" },
};

/** 絵の SVG（字は持たない。textContent が釦の名前だけになるように） */
export function menuIcon(name: string | undefined): string {
  const body = ICONS[name ?? "dot"] ?? ICONS.dot;
  return `<svg class="menu-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
