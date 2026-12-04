// 画面の決まった文言の英語（business の画面）。日本語をそのまま鍵にする（src/shared/i18n.ts の tr）。書き方は src/shared/i18n-en.ts の頭と同じ。
// 経営の画面（company-panel.ts）・順位（ranking-panel.ts）・段の道筋（career.ts）・経営の理由の文（economy.ts）・速報（news.ts）。
// 数を入れる文は各ファイルで L(日本語, 英語)。業者・住所の名前は names-en.ts。

export const EN_BUSINESS: Readonly<Record<string, string>> = {
  // 経営の画面のタブ・見出し
  収支: "Ledger",
  乗り物: "Vehicles",
  営業所: "Depots",
  運輸: "Transport",
  便: "Freight",
  開業: "Start a company",
  開業する: "Start company",
  開業の条件: "Requirements",
  "今いる丁目に営業所を 1 か所開く（開業の時は費用なし）": "Opens 1 depot in your current block (free when starting)",
  "開業すると、所持金がすべて業者の資金になる": "All your money becomes company funds",
  "近いほかの営業所 無し": "Nearest other depot: none",
  平日の見込み: "Weekday estimate",
  名前: "Name",

  // 数字の札・収支
  資金: "Funds",
  商圏: "Territory",
  "世界の 1 日の終わりに締める": "Closes at the end of the world day",
  運ぶ件数: "Orders served",
  あふれ: "Overflow",
  運びきれない注文: "Orders not served",
  売上: "Sales",
  費用: "Costs",
  締めた日の利益: "Daily profit",
  "値段 1 件": "Price per order",
  "営業所ごとの値段を決めた営業所は、その値段（営業所のタブ）": "Depots with their own price use it (Depots tab)",
  締めた日: "Past days",
  締めた日はまだ無い: "No past days yet",

  // 配達員
  "1 日に運べる": "Capacity/day",
  "給料 1 日": "Wages/day",
  配達員がいない: "No couriers",
  リアキャリア: "Rear rack",
  背負い鞄: "Backpack",
  便の運転手: "Freight driver",
  速さ: "Speed",
  辞めてもらう: "Dismiss",
  今日の応募は無い: "No applicants today",
  応募: "Applicant",
  雇う: "Hire",

  // 乗り物
  自前の自転車: "Own bike",
  電動自転車: "E-bike",
  バイク: "Motorbike",
  軽自動車: "Kei car",
  軽バン: "Kei van",
  "2 トン": "2-ton truck",
  "3 トン": "3-ton truck",
  "10 トン": "10-ton truck",
  自分は自転車: "You ride a bike",
  "軽自動車・軽バン・2 トン（便に付けていない物）を持っていれば、1 台を自分で乗れる。その 1 台は配達員・便に割り当てない。2 トンは大きい荷だけを運ぶ。止まっている時だけ乗り換える":
    "If the company owns a kei car, kei van, or 2-ton truck not on a freight run, you can drive one. It is not assigned to couriers or runs. The 2-ton truck carries large loads only. Switch only while stopped",
  円の中で止まって歩いて渡す: "Stop in the circle and walk to hand over",
  体力を使わない: "No energy used",
  自転車に戻る: "Back to bike",
  買う: "Buy",
  "自分で 1 台": "1 for you",
  割り当ての無い配達員: "Couriers without a vehicle",
  "届く距離 1.00 倍": "Reach ×1.00",

  // 便
  "トラック  運転手は遅い配達員から回す。世界の 1 日待たせた荷は落とし、運賃の半分を違約金で払う":
    "Trucks  Drivers come from the slowest couriers. Loads left waiting 1 world day are dropped, and half the fare is paid as a penalty",
  契約は無い: "No contracts",
  更新: "Renew",
  行き先までの道を調べている: "Finding routes to destinations",
  今日の申し込みは無い: "No requests today",
  "入札は 1 件に 1 回。荷主は運賃・信頼・定時の率・空いたトラックで選ぶ。負けた申し込みは相手が取る":
    "One bid per request. Shippers choose by fare, trust, on-time rate, and free trucks. Requests you lose go to the winner",
  大口: "Bulk",

  // 島内の運輸
  運ぶ荷: "Loads",
  運賃: "Fares",
  取引先: "Client",
  "地区をまたぐ大きめの荷。車 1 台に配達員 1 人を運転手に回す（町の配達からは外れる）。荷主は運輸の車の数・信頼・営業所からの近さ・取引の深さで頼む先を分ける。遅れると取引が浅くなる":
    "Large loads between districts. Each vehicle takes 1 courier as its driver (off town delivery). Shippers split loads by transport vehicles, trust, distance from depots, and ties. Delays weaken ties",
  "空いた車が無い（乗り物のタブで買う）": "No free vehicle (buy in Vehicles)",
  運転手に回せる配達員がいない: "No courier free to drive",
  申し込みが無い: "No such request",
  契約できない: "Cannot sign the contract",
  縄張り: "Territory",
  "荷主がいない（地区が 1 つだけの場）": "No shippers (only 1 district)",
  締めた日の運輸: "Past days (transport)",

  // 営業所
  "空き営業所（行かずに開ける）": "Vacant depots (open without going there)",
  買える営業所: "Depots for sale",
  畳む: "Wind up",
  "畳む…": "Wind up…",
  もう一度押すと畳む: "Press again to wind up",
  業者を畳む: "Wind up the company",
  "乗り物を半値で売り、資金がプラスならそれが所持金。マイナスなら 0 円": "Vehicles sell at half price. Positive funds become your money; negative funds leave you ¥0",
  "配達員は辞める。個人に戻る": "Couriers leave. You go back to solo",

  // できない理由（economy.ts）
  "持っていない（便のタブで買う）": "None owned (buy in Freight)",
  "持っていない（便のタブか整備工場で買う）": "None owned (buy in Freight or at a garage)",
  "持っていない（乗り物のタブか整備工場で買う）": "None owned (buy in Vehicles or at a garage)",
  "持っていない（乗り物のタブで買う）": "None owned (buy in Vehicles)",
  "2 トンはどれも便に付けている": "All 2-ton trucks are on freight runs",
  経営中: "Already running a company",
  配達の範囲の外: "Outside the delivery area",
  この丁目には営業所がある: "This block already has a depot",
  資金が足りない: "Not enough funds",
  もう買えない: "No longer for sale",

  // 業者の段・方針・気質・業態（economy.ts・rivals.ts・lines.ts の表。表は日本語のまま、出す時に引く）
  大手: "Large",
  中堅: "Mid-size",
  個人: "Solo",
  安さ: "Price",
  広さ: "Coverage",
  攻め: "Aggressive",
  守り: "Defensive",
  安売り: "Discount",
  堅実: "Steady",
  町の配達: "Town delivery",
  島内の運輸: "Island transport",
  長距離: "Long haul",
  総合: "Mixed",
  "あなた（個人）": "You (solo)",

  // 順位
  全体: "All",
  速報: "News",
  "売上 1 週": "Sales 1 wk",
  "売上 1 か月": "Sales 1 mo",
  従業員: "Staff",
  商圏面積: "Territory area",
  "運賃 1 週": "Fares 1 wk",
  "運賃 1 か月": "Fares 1 mo",
  "まだ無い（世界の 1 日の終わりに締めると出る）": "None yet (appears when the world day closes)",
  "直近 1 か月に便の運賃のある業者は無い": "No company had freight fares in the last month",
  "直近 1 か月に運輸の運賃のある業者は無い": "No company had transport fares in the last month",
  入る: "Join",
  "売上 1 週 1 位": "#1 in weekly sales",
  昨日: "Yesterday",

  // 廃業の理由（Company.reason。保存は日本語のまま）
  "経営者が 2 か月来なかった": "owner absent for 2 months",
  営業所をすべて売った: "sold all depots",
  畳んだ: "wound up",

  // 自分で乗る車を選べない理由（game.ts の chooseDrive。経営の画面の乗り物のタブに出る）
  経営していない: "Not running a company",
  止まってから: "Stop first",
  車の注文を持っている: "Carrying car orders",
  "2 トンでは小さい注文を持てない": "A 2-ton truck can't carry small orders",
  持っている注文が多い: "Carrying too many orders",

  // 段の道筋（career.ts）
  自転車で配達: "Bike delivery",
  "背負い鞄で 1 件ずつ。配達アプリで注文を受ける": "One order at a time with a backpack. Take orders in the delivery app",
  "同時に 2 件。大きめの小包": "2 orders at once. Larger parcels",
  業者の資金: "Company funds",
  "業者の軽自動車・軽バンに自分で乗る。同時に 3〜5 件。車の注文": "Drive the company kei car or kei van. 3–5 orders at once. Car orders",
  "営業所を開き、配達員を雇う": "Open depots and hire couriers",
  長距離の便: "Long-haul freight",
  "8 トンまでの荷の便": "Freight runs with loads up to 8 t",
  地区を開く: "Open districts",
  配達の範囲の全部で注文が来る: "Orders come from the whole delivery area",
  開いた地区: "Districts open",
  本土へ渡れる: "Mainland open",
  "島の全地区でシェア 1 位。本土は準備中": "Top share in every island district. Mainland coming soon",
  "シェア 1 位の地区": "Districts at No. 1",

  // 長距離の便の荷主と荷（hauls.ts の SHIPPERS）と島の地区の名前は、ほかの表（delivery.ts・cycling.ts）にある

  // 島内の運輸の荷主の業種（src/shared/isle.ts の TRADES）と地区の名前
  青果の卸: "Produce wholesaler",
  建材店: "Building supply store",
  役場の出張所: "Town office branch",
  病院: "Hospital",
  ホームセンター: "Home center",
  酒の卸: "Liquor wholesaler",
  印刷所: "Print shop",
  製パン所: "Bakery",
  クリーニング工場: "Laundry plant",
  家具店: "Furniture store",
  水産の卸: "Seafood wholesaler",
  薬の卸: "Drug wholesaler",
  大通: "Odori",
  "札幌駅・道庁": "Sapporo Station",
  北大: "Hokkaido University",
  "すすきの・中島公園": "Susukino",
  創成川の東: "East of Sosei River",
  "西 11 丁目の辺り": "Nishi 11-chome area",
};
