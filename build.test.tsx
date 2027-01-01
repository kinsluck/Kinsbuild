import { expect, test } from "nsh/test";
import golden from "./data/golden-blocks.json";
import { akOf, D, ITEMS } from "./lib/data";
import { buildBlocks, coreTrio, coverItems, isBootItem, makeSet, overrideOf } from "./lib/build";

/** 推荐块（排在最前的「出门装」不算主推荐）。 */
function mainBlock(ch: any, opt?: any) {
  return buildBlocks(ch, opt).find((b) => b.type !== "出门装")!;
}

const GOLD = golden as unknown as Record<string, { type: string; items: (number | string)[] }[]>;

test("关掉 出装库 时，173 名英雄的推荐块与原版 v1.9 完全一致", () => {
  const diff: string[] = [];
  for (const ch of D.champs) {
    const mine = JSON.stringify(buildBlocks(ch, { perBlock: 12, spareMax: 8, useBuilds: false }));
    const theirs = JSON.stringify(GOLD[ch.s]);
    if (mine !== theirs) diff.push(`${ch.n}(${ch.s}): ${mine} != ${theirs}`);
  }
  if (diff.length) console.error(diff.slice(0, 3).join("\n"));
  expect(diff.length).toBe(0);
});

test("套装 JSON 符合 ItemSets 结构", () => {
  const ch = D.champs.find((c) => c.s === "lissandra")!;
  const set = makeSet(ch);
  expect(set.associatedChampions).toContain(ch.k);
  expect(set.associatedMaps).toContain(12);
  expect(set.title).toContain("大乱斗");
  expect(set.blocks.length >= 1).toBe(true);
  expect(set.uid.split("-").length).toBe(5);
  // 商店默认显示：priority 必须为 true，否则默认落在 Riot 推荐页（大乱斗里是空白）
  expect(set.priority).toBe(true);
  expect(set.sortrank).toBeGreaterThan(0);
});

test("推荐条数变小时块也变小", () => {
  const ch = D.champs[0];
  const big = mainBlock(ch, { perBlock: 12, spareMax: 8 });
  const small = mainBlock(ch, { perBlock: 5, spareMax: 0 });
  expect(big.items.length >= small.items.length).toBe(true);
  expect(small.items.length <= 8).toBe(true);
  // 推荐块之外固定多一个「出门装」块（排在最前）
  expect(buildBlocks(ch, { perBlock: 5, spareMax: 0 }).length).toBe(2);
});

test("出装库 优先：每个有数据的英雄都有块，且件数不超限", () => {
  let withAk = 0;
  for (const ch of D.champs) {
    const blocks = buildBlocks(ch, { perBlock: 12, spareMax: 8 });
    expect(blocks.length >= 2).toBe(true);
    for (const b of blocks) expect(b.items.length <= 12).toBe(true);
    if (akOf(ch)) withAk++;
    // 不能出现表里没有的装备（否则客户端里是空图标）
    for (const b of blocks) for (const id of b.items) expect(!!ITEMS[String(id)]).toBe(true);
  }
  expect(withAk).toBe(173);
});

test("出装库 的顺序就是它的购买顺序", () => {
  const ekko = D.champs.find((c) => c.k === 157)!;
  const ak = akOf(ekko)!;
  const order = ak.builds.arch[0].profiles[0].routes[0].order;
  const main = mainBlock(ekko, { perBlock: 12, spareMax: 8 });
  // 推荐块里前三个成品装应当按 出装库 的顺序出现
  const firstFew = order.filter((id) => main.items.some((x) => Number(x) === id)).slice(0, 3);
  const inBlock = main.items.map((x) => Number(x)).filter((id) => firstFew.includes(id));
  expect(inBlock.join(",")).toBe(firstFew.join(","));
  expect(main.type).toContain("评级");
});

test("卡片封面是核心三件套，不含鞋子和守护者", () => {
  for (const ch of D.champs) {
    const cover = coverItems(ch, { perBlock: 12, spareMax: 8 });
    expect(cover.length >= 1).toBe(true);
    for (const id of cover) expect(isBootItem(id)).toBe(false);
    expect(cover.some((id) => String(id) === "2051" || String(id) === "3177")).toBe(false);
  }
});

test("武器：守护者之刃开局，紧接着黄昏 → 裂隙 → 死舞，鞋跟在后面", () => {
  const jax = D.champs.find((c) => c.s === "jax")!;
  const first = mainBlock(jax, { perBlock: 12, spareMax: 8 });
  expect(Number(first.items[0])).toBe(3177);                       // 守护者之刃
  expect(first.items.slice(1, 4).map(Number).join(",")).toBe("2510,4633,6333");
  expect(isBootItem(first.items[4])).toBe(true);
  expect(first.items.map(Number).indexOf(6653) >= 4).toBe(true);
  // 封面仍是三件核心，不显示守护者
  expect(coverItems(jax, { perBlock: 12, spareMax: 8 }).map(Number).join(",")).toBe("2510,4633,6333");
});

test("法师类 AP 首件大面具：只进推荐块，不进封面（封面=核心三件套）", () => {
  for (const slug of ["lissandra", "ahri", "veigar", "syndra", "brand"]) {
    const ch = D.champs.find((c) => c.s === slug)!;
    const first = mainBlock(ch, { perBlock: 12, spareMax: 8 });
    // 推荐块首位是大面具
    expect(Number(first.items[0])).toBe(6653);
    // 封面 = 核心三件套，且不含大面具（强制首件不进封面）
    const trio = coreTrio(ch, { perBlock: 12, spareMax: 8 });
    const cover = coverItems(ch, { perBlock: 12, spareMax: 8 });
    expect(cover.map(String).join(",")).toBe(trio.ids.slice(0, 3).map(String).join(","));
    expect(cover.map(String).includes("6653")).toBe(false);
  }
  // AP 刺客（刺客标签排第一）不强制面具
  for (const slug of ["akali", "leblanc", "katarina", "diana", "ekko", "fizz"]) {
    const ch = D.champs.find((c) => c.s === slug)!;
    const first = mainBlock(ch, { perBlock: 12, spareMax: 8 });
    expect(Number(first.items[0])).not.toBe(6653);
  }
});

test("塞拉斯只要暴击流：坦克/法系全删掉", () => {
  const sylas = D.champs.find((c) => c.s === "sylas")!;
  const main = mainBlock(sylas, { perBlock: 12, spareMax: 8 });
  // 守护者之刃 → 夺萃之镰 → 毁坏仪式 → 死亡之舞 → 暴食胫甲 → 无尽 → 虚空之杖 → 无穷饥渴
  expect(main.items.map(Number).join(",")).toBe("3177,3508,123430,6333,3008,3031,3135,2517");
  // 一件坦克/法系件都不许出现
  for (const banned of [3065, 3084, 6653, 4633, 3068]) {
    expect(main.items.map(Number).includes(banned)).toBe(false);
  }
  // 封面是这套暴击流的三件核心
  expect(coverItems(sylas, { perBlock: 12, spareMax: 8 }).map(Number).join(",")).toBe("3508,123430,6333");
});

test("AD 战士/刺客默认首件守护者之刃，法系不掺和", () => {
  const cases: [string, boolean][] = [
    ["garen", true],     // 战士
    ["talon", true],     // 刺客
    ["zed", true],       // 刺客
    ["yasuo", true],     // 战士
    ["lissandra", false],// 法师
    ["ahri", false],     // 法师
  ];
  for (const [slug, expectGuard] of cases) {
    const ch = D.champs.find((c) => c.s === slug)!;
    const first = mainBlock(ch, { perBlock: 12, spareMax: 8 });
    const head = String(first.items[0]);
    if (expectGuard) expect(head).toBe("3177");
    else expect(head).not.toBe("3177");
  }
});

test("永恩：守护者之刃出门，第一件绿叉（幻影之舞）", () => {
  const yone = D.champs.find((c) => c.s === "yone")!;
  const first = mainBlock(yone, { perBlock: 12, spareMax: 8 });
  expect(Number(first.items[0])).toBe(3177);           // 守护者之刃
  expect(Number(first.items[1])).toBe(3046);           // 幻影之舞（绿叉）
  // 封面补足三件，不会只剩一个图标
  expect(coverItems(yone, { perBlock: 12, spareMax: 8 }).length).toBe(3);
});

test("法师：大面具之后第 2/3 件必是法穿棒，核心三件 = 法穿棒 + 大帽", () => {
  let mages = 0;
  for (const ch of D.champs) {
    const tags = ch.t || [];
    const ak = akOf(ch);
    const apProfile = ak ? ak.builds.arch.some((a) => a.key === "ap") : false;
    if (!(tags[0] === "Mage" && (apProfile || ch.d === "ap"))) continue;
    if (overrideOf(ch)?.exclusive) continue; // 手订独占（塞拉斯暴击流）不套法师规则
    mages++;
    const first = mainBlock(ch, { perBlock: 12, spareMax: 8 });
    const items = first.items.map(Number);
    expect(items[0]).toBe(6653); // 首件大面具不变
    // 虚空之杖 3135 落在第 2 或第 3 位（下标 1 或 2；中间若有鞋子就是第 3 位）
    const vi = items.indexOf(3135);
    expect(vi === 1 || vi === 2).toBe(true);
    // 大帽 3089 紧随法穿棒之后（第 3 或第 4 位）
    expect(items.indexOf(3089) >= 0 && items.indexOf(3089) <= vi + 1).toBe(true);
    // 法师块里不再混入非法系件（数据噪声）
    expect(items.includes(3031)).toBe(false); // 无尽之刃
    expect(items.includes(6696)).toBe(false); // 公理圆弧
    // 核心三件套 / 封面 = 法穿棒 + 大帽 + 数据首件
    const trio = coreTrio(ch, { perBlock: 12, spareMax: 8 }).ids.map(Number);
    expect(trio[0]).toBe(3135);
    expect(trio[1]).toBe(3089);
    expect(coverItems(ch, { perBlock: 12, spareMax: 8 }).map(Number).join(",")).toBe(trio.join(","));
  }
  expect(mages).toBeGreaterThan(25);
});

test("暴击射手：无尽之刃 + 大物穿都在前三件核心内", () => {
  const marksmen = D.champs.filter((ch) => {
    const tags = ch.t || [];
    if (tags.indexOf("Marksman") < 0 || ch.d === "ap") return false;
    const ak = akOf(ch);
    return !!ak && ak.builds.arch[0].key === "crit";
  });
  expect(marksmen.length).toBeGreaterThan(8);
  for (const ch of marksmen) {
    const items = mainBlock(ch, { perBlock: 12, spareMax: 8 }).items.map(Number);
    const ie = items.indexOf(3031);
    const pen = Math.max(items.indexOf(3036), items.indexOf(3033));
    expect(ie >= 0 && ie <= 4).toBe(true);
    expect(pen >= 0 && pen <= 4).toBe(true);
  }
});


test("每个英雄最上面都多一个「出门装」标签页：守护者之刃 / 法球 / 号角 / 女神之泪", () => {
  for (const ch of D.champs) {
    const blocks = buildBlocks(ch, { perBlock: 12, spareMax: 8 });
    const starter = blocks[0];
    expect(starter.type).toBe("出门装");
    expect(starter.items.map(Number).join(",")).toBe("3177,3112,2051,3070");
    // 主推荐紧跟在后面
    expect(blocks[1].type).not.toBe("出门装");
    // 套装 JSON 里也要带上（游戏内最上面的标签页）
    const set = makeSet(ch);
    const sb = set.blocks[0];
    expect(sb.type).toBe("出门装");
    expect(sb.items.map((x) => x.id).join(",")).toBe("3177,3112,2051,3070");
  }
  // 对照模式不补（golden 对拍不受影响）
  const legacy = buildBlocks(D.champs[0], { perBlock: 12, spareMax: 8, useBuilds: false });
  expect(legacy.some((b) => b.type === "出门装")).toBe(false);
});

test("加里奥：AP 手订独占流，整块不含坦克件", () => {
  const galio = D.champs.find((c) => c.s === "galio")!;
  const blocks = buildBlocks(galio, { perBlock: 12, spareMax: 8 });
  expect(blocks[0].type).toBe("出门装");
  const main = blocks.find((b) => b.type !== "出门装")!;
  expect(main.items.map(Number).join(",")).toBe("6653,3135,3089,4633,3020,4645,3157,3116");
  // 核心三件套 / 封面 = 法穿棒 + 大帽 + 裂隙制造者
  expect(coreTrio(galio, { perBlock: 12, spareMax: 8 }).ids.map(Number).join(",")).toBe("3135,3089,4633");
  expect(coverItems(galio, { perBlock: 12, spareMax: 8 }).map(Number).join(",")).toBe("3135,3089,4633");
  // 不能混进坦克件（心之钢 / 狂徒 / 无终恨意）
  for (const tank of [3084, 3083, 2502]) expect(main.items.map(Number).includes(tank)).toBe(false);
  // 分类：主标签改为法师
  expect(galio.t[0]).toBe("Mage");
});

test("英雄分类：纯物理英雄不再挂在「法师」下", () => {
  for (const slug of ["jhin", "ezreal", "corki", "varus"]) {
    const ch = D.champs.find((c) => c.s === slug)!;
    expect(ch.t.includes("Mage")).toBe(false);
    expect(ch.t[0]).toBe("Marksman");
  }
  // 所有标了法师的英雄，都得真的有法系路线（法系 / 混伤底子 / 法系或混伤流派）
  for (const ch of D.champs) {
    if (!ch.t.includes("Mage")) continue;
    const ak = akOf(ch);
    const arches = ak ? ak.builds.arch.map((a) => a.key) : [];
    const ok = ch.d === "ap" || ch.d === "hybrid" || arches.includes("ap") || arches.includes("hybrid");
    if (!ok) console.log("BAD_MAGE", ch.s);
    expect(ok).toBe(true);
  }
});
