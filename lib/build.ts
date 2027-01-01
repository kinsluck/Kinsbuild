import rawOverrides from "../data/OVERRIDES.json";
import { LEGACY_ITEMS, LEGACY_STATS, akOf, D, ITEMS } from "./data";
import type { AkChamp, BuildBlock, Champ } from "./types";

/* ------------------------------------------------------------------
 * 手订出装（data/OVERRIDES.json）
 *
 * 数据统计是平均值，但个人的手感优先。表里写「前三件顺序」，生成时会被
 * 提到最前面，其余照旧由 出装库 的购买顺序补；鞋子跟着挪到这三件之后。
 * ------------------------------------------------------------------ */
export interface BuildOverride {
  /** 先出这三件（顺序即出装顺序）。 */
  lead: number[];
  /** 紧跟其后的候选件（比如「裂隙 or 面具」里的那个「or」）。 */
  then?: number[];
  note?: string;
  /** 只按手订走：完全不掺 出装库 的流派数据（塞拉斯这种「只要暴击流」就用它）。 */
  exclusive?: boolean;
  /** 出门件（守护者之刃等），exclusive 时排在最前。 */
  guard?: number;
  /** exclusive 时的鞋子，跟在三件之后。 */
  boots?: number;
  /** exclusive 时「其他可选」的备选件。 */
  spare?: number[];
}
const OVERRIDES = rawOverrides as unknown as Record<string, BuildOverride>;

export function overrideOf(ch: Champ): BuildOverride | undefined {
  return OVERRIDES[ch.s] ?? OVERRIDES[ch.id];
}

/** 这件装备是不是鞋（按 ITEMS 的 Boots 标签）。 */
export function isBootItem(id: number | string): boolean {
  const m = ITEMS[String(id)];
  return !!m && !!m.t && m.t.indexOf("Boots") >= 0;
}

/** 手订之外的第二层规则：某些类型固定首件。 */
export const ITEM_GUARDIAN_BLADE = 3177; // 守护者之刃
export const ITEM_LIANDRY = 6653; // 兰德里的折磨（大面具）
/** 穿透三件（B 线数值研究的结论）：法穿棒 40% / 大帽总 AP ×1.3 / 大物穿 35%（+巨人杀手）。 */
const ITEM_VOID_STAFF = 3135; // 虚空之杖（大法穿）
const ITEM_HAT = 3089; // 灭世者的死亡之帽
const ITEM_IE = 3031; // 无尽之刃
const ITEM_LDR = 3036; // 多米尼克领主的致意（大物穿）
const ITEM_MORTAL = 3033; // 凡性的提醒（大物穿 + 重伤）

/** 法师类 AP（与「首件大面具」同一判定）：法师标签排第一、且实际有人出法系。 */
function isMageAp(ch: Champ): boolean {
  const tags = ch.t || [];
  if (tags[0] !== "Mage") return false;
  const ak = akOf(ch);
  const apProfile = !!ak && ak.builds.arch.some((a) => a.key === "ap");
  return apProfile || ch.d === "ap";
}

/** 暴击流射手：Marksman 标签且 出装库 的第一流派就是 crit（物理暴击）。 */
function isCritMarksman(ch: Champ): boolean {
  const tags = ch.t || [];
  if (tags.indexOf("Marksman") < 0) return false;
  if (ch.d === "ap") return false;
  const ak = akOf(ch);
  const arch0 = ak && ak.builds.arch[0];
  return !!arch0 && arch0.key === "crit";
}

/**
 * 强制首件：
 *   1. AD 战士 / 刺客（Fighter 或 Assassin，非法系，且不在 AP_ONLY）→ 守护者之刃；
 *   2. 法师类 AP（带 Mage 标签、法系，但不是刺客）→ 大面具（兰德里的折磨）；
 *   其余返回 null，按 出装库 自己的顺序。
 */
export function forcedFirst(ch: Champ, opt?: BuildOptions): number | null {
  if (opt && opt.useBuilds === false) return null;
  const ov = overrideOf(ch);
  if (ov && ov.exclusive) return null; // 手订独占时不掺任何通用规则
  const tags = ch.t || [];
  const ak = akOf(ch);
  // 用 出装库 的流派判断伤害形态：比 ch.d 靠谱（塞拉斯在原始数据里被标成 ad）
  const arches = ak ? ak.builds.arch.map((a) => a.key) : [];
  const apProfile = arches.indexOf("ap") >= 0;
  const isAssassin = tags.indexOf("Assassin") >= 0;
  const isMage = tags.indexOf("Mage") >= 0;

  // AD 近战：战士/刺客，不算法系体系（既没有 ap 流派，也不带法师标签）
  if ((tags.indexOf("Fighter") >= 0 || isAssassin) && !apProfile && !isMage) {
    return ITEMS[String(ITEM_GUARDIAN_BLADE)] ? ITEM_GUARDIAN_BLADE : null;
  }
  // 法师类 AP：法师标签排在第一位、且实际有人出法系（阿狸算，阿卡丽/乐芙兰不算）
  if (isMageAp(ch)) {
    return ITEMS[String(ITEM_LIANDRY)] ? ITEM_LIANDRY : null;
  }
  return null;
}

/** 核心三件套（第一套推荐）：卡片封面、详情页「核心三件套」都用这一份。 */
export interface CoreTrio {
  ids: (number | string)[];
  wr: number | null;
  pr: number | null;
  source: "override" | "build" | "fallback";
}

/** 暴击射手核心三件：数据首件 + 无尽 + 大穿（数据里两件已在三件内时尊重原顺序）。 */
function critCore(set: number[]): number[] {
  const three = set.slice(0, 3);
  if (three.includes(ITEM_IE) && (three.includes(ITEM_LDR) || three.includes(ITEM_MORTAL))) return three;
  const pen = set.includes(ITEM_MORTAL) && !set.includes(ITEM_LDR) ? ITEM_MORTAL : ITEM_LDR;
  const anchor = set.find((id) => id !== ITEM_IE && id !== ITEM_LDR && id !== ITEM_MORTAL);
  const out: number[] = [];
  if (anchor != null) out.push(anchor);
  out.push(ITEM_IE, pen);
  for (const id of set) if (!out.includes(id)) out.push(id);
  return out.slice(0, 3);
}

/**
 * 研究驱动的顺序修正（ B 线结论，2026-01 核对）：
 *   · 法师：首件大面具 →（鞋）→ 虚空之杖 3135（40% 法穿）→ 灭世者的死亡之帽 3089（总 AP ×1.3）
 *     数据排序会按出场率把「必须买」的穿透装挤出去（虚空之杖很多法师只有 2~5% 人出），
 *     所以手工提到第 2 / 第 3 件；同时把混进来的非法系件（无尽之刃、公理圆弧…）从法师块里剔掉。
 *   · 暴击射手：无尽之刃 + 大物穿（多米尼克 3036 / 凡性 3033）必须在前三件核心内
 *     —— 无尽 vs 大穿临界护甲：180 AD、0 暴击时 98 甲起大穿就赢（不计差价），ARAM 前排 2 件后普遍过百甲。
 * 只作用于 出装库 主路径；手订独占 / legacy 对照不走这里。
 */
function researchOrder(ch: Champ, ordered: number[]): number[] {
  if (isMageAp(ch)) {
    const out: number[] = [];
    if (ordered[0] === ITEM_LIANDRY) out.push(ITEM_LIANDRY);
    const rest = ordered.filter(
      (id) => id !== ITEM_LIANDRY && id !== ITEM_VOID_STAFF && id !== ITEM_HAT,
    );
    const boot = rest.find((id) => isBootItem(id));
    if (boot != null) out.push(boot);
    out.push(ITEM_VOID_STAFF, ITEM_HAT);
    for (const id of rest) {
      if (out.includes(id)) continue;
      if (AP_ITEMS.has(String(id)) || GUARDIAN_TOP.has(String(id)) || isBootItem(id)) out.push(id);
    }
    return out;
  }
  if (isCritMarksman(ch)) {
    const pre: number[] = [];
    let i = 0;
    while (
      i < ordered.length &&
      (GUARDIAN_TOP.has(String(ordered[i])) || isBootItem(ordered[i]))
    ) {
      pre.push(ordered[i]);
      i++;
    }
    const core = ordered.slice(i);
    const three = core.slice(0, 3);
    if (three.includes(ITEM_IE) && (three.includes(ITEM_LDR) || three.includes(ITEM_MORTAL))) {
      return ordered;
    }
    const pen = core.includes(ITEM_MORTAL) && !core.includes(ITEM_LDR) ? ITEM_MORTAL : ITEM_LDR;
    const anchor = core.find((id) => id !== ITEM_IE && id !== ITEM_LDR && id !== ITEM_MORTAL);
    const out = pre.slice();
    if (anchor != null) out.push(anchor);
    out.push(ITEM_IE, pen);
    for (const id of core) if (!out.includes(id)) out.push(id);
    return out;
  }
  return ordered;
}

export function coreTrio(ch: Champ, opt?: BuildOptions): CoreTrio {
  const ov = opt && opt.useBuilds === false ? undefined : overrideOf(ch);
  if (ov && ov.lead.length) {
    const ids = ov.lead.slice(0, 3);
    // 手订只指定了一两件时，用 出装库 的顺序补足三格（永恩只指定了绿叉）
    if (ids.length < 3) {
      const akFill = akOf(ch);
      const prof = akFill && akFill.builds.arch[0] ? akFill.builds.arch[0].profiles[0] : undefined;
      const pool: number[] = [];
      if (prof) pool.push(...prof.set);
      if (prof && prof.routes[0]) pool.push(...prof.routes[0].order);
      if (akFill) pool.push(...akFill.items.map((i) => i.id));
      for (const id of pool) {
        if (ids.some((x) => String(x) === String(id))) continue;
        if (COMPONENTS.has(String(id)) || isBootItem(id)) continue;
        ids.push(id);
        if (ids.length >= 3) break;
      }
    }
    return { ids: ids.slice(0, 3), wr: null, pr: null, source: "override" };
  }
  const ak = opt && opt.useBuilds === false ? undefined : akOf(ch);
  const prof = ak && ak.builds.arch[0] ? ak.builds.arch[0].profiles[0] : undefined;
  if (prof && prof.set.length) {
    let ids = prof.set.slice(0, 3);
    if (isMageAp(ch)) {
      // 法师：核心 = 法穿棒 + 大帽 + 数据首件（与推荐块的 2/3 位一致）；
      // 第三件只从法术成品里挑，避免数据里混进的心之钢这类坦克件。
      const apFirst = prof.set.find(
        (id) => AP_ITEMS.has(String(id)) && id !== ITEM_VOID_STAFF && id !== ITEM_HAT,
      );
      ids = [ITEM_VOID_STAFF, ITEM_HAT, ...(apFirst != null ? [apFirst] : [])];
      if (ids.length < 3) ids = [ITEM_VOID_STAFF, ITEM_HAT, ...prof.set].filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
    } else if (isCritMarksman(ch)) {
      ids = critCore(prof.set);
    }
    return {
      ids,
      wr: typeof prof.wr === "number" ? prof.wr * 100 : null,
      pr: typeof prof.pr === "number" ? prof.pr * 100 : null,
      source: "build",
    };
  }
  const row = ch.core && ch.core[0];
  return {
    ids: row ? row[0].slice(0, 3) : [],
    wr: row ? row[2] : null,
    pr: row ? row[1] : null,
    source: "fallback",
  };
}


/* ------------------------------------------------------------------
 * 原版 v1.9 的装配规则，逐行移植。任何改动都要跑 App.test.tsx 里的
 * golden 对拍（173 名英雄逐条比对原版输出）。
 * ------------------------------------------------------------------ */

/** 「拉完了」档 16 件：只这一档进「其他可选」。 */
const BAD_DEAD = [
  "星蚀",
  "赛瑞尔达的怨恨",
  "纳沃利烁刃",
  "斯特拉克的挑战护手",
  "三相之力",
  "智慧末刃",
  "炼金朋克链锯剑",
  "夜之锋刃",
  "黯影阔剑",
  "玛莫提乌斯之噬",
  "幽梦之灵",
  "黑色切割者",
  "星界驱驰",
  "女妖面纱",
  "冰脉护手",
  "明朗之靴",
];
const BADSET = new Set(BAD_DEAD);

/** 散件（有合成去向的小件）：不参与推荐，鞋子除外。 */
const COMPONENTS = new Set([
  "1001", "1011", "1026", "1028", "1029", "1036", "1037", "1038", "1042", "1043",
  "1052", "1053", "2020", "2021", "2022", "2031", "2420", "2508", "2526", "3044",
  "3051", "3057", "3070", "3076", "3077", "3113", "3123", "3133", "3134", "3140",
  "3145", "3147", "3801", "3802", "3803", "3916", "4003", "4642", "6660",
]);

const PICK_PROMOTE = 30;
const SHRINK_K = 300;
const MIN_PICK = 8;
const CORE_PICK = 25;
const TRAP_DELTA = -3;

const FORCE_AP = "3135"; // 虚空之杖
const FORCE_HAT = "3089"; // 灭世者的死亡之帽
const FORCE_ADC = "3036"; // 多米尼克领主的致意

/** 法术伤害成品装（SpellDamage 且售价 ≥ 2000）。 */
const AP_ITEMS = new Set([
  "2065", "2503", "2510", "2522", "3003", "3087", "3089", "3100", "3102", "3107",
  "3115", "3116", "3118", "3124", "3128", "3135", "3137", "3146", "3152", "3157",
  "3165", "3430", "3504", "4005", "4010", "4011", "4013", "4015", "4016", "4403",
  "4628", "4629", "4633", "4645", "4646", "6616", "6617", "6620", "6621", "6653",
  "6655", "6657", "8010",
]);
/** 手动按 AP 处理的双修英雄：装备池只留法术装。 */
const AP_ONLY: Record<string, number> = { Galio: 1, KogMaw: 1, Volibear: 1 };

/** 大乱斗出门必买：凡推荐里出现就置顶。 */
const GUARDIAN_TOP = new Set(["2051", "3177"]);

export interface BuildOptions {
  /** 一个推荐块最多几件（3–24）。 */
  perBlock: number;
  /** 「其他可选」最多几件（0–24）。 */
  spareMax: number;
  /** 用 出装库（）数据优先；false 时退回 v1.9 的 备用库 逻辑。 */
  useBuilds?: boolean;
}

export const DEFAULT_OPTIONS: BuildOptions = { perBlock: 12, spareMax: 8 };

interface Row {
  ids: (number | string)[];
  pick: number;
  win: number;
  n: number;
  boot?: boolean;
  synth?: boolean;
  delta?: number;
  dadj?: number;
  both?: boolean;
  kLegacy?: number;
  srcLegacy?: boolean;
  bootBest?: boolean;
}

/** v1.9 的原始逻辑：备用库 为主、补位。保留作对照与 出装库 缺数据时的兜底。 */
function buildFromLegacy(ch: Champ, opt?: BuildOptions): BuildBlock[] {
  const o = opt ?? DEFAULT_OPTIONS;
  const rows: Row[] = [];
  (ch.items || []).forEach((r) => rows.push({ ids: [r[0]], pick: r[1] || 0, win: r[2] || 0, n: r[3] || 0 }));
  (ch.boots || []).forEach((r) =>
    rows.push({ ids: (r[0] || []).slice(), pick: r[1] || 0, win: r[2] || 0, n: r[3] || 0, boot: true }),
  );

  const apOnly = !!AP_ONLY[ch.id];
  let pool = rows;
  if (apOnly) pool = rows.filter((r) => r.boot || AP_ITEMS.has(String(r.ids[0])));
  const minPick = apOnly ? 0 : MIN_PICK;

  /* 基线 = 该英雄所有装备的场次加权平均胜率，再按 n/(n+K) 做贝叶斯收缩。 */
  let totW = 0;
  let totS = 0;
  pool.forEach((r) => {
    const n = r.n || 1;
    totW += n;
    totS += n * r.win;
  });
  const BASE = totW ? totS / totW : 50;
  rows.forEach((r) => {
    r.delta = r.win - BASE;
    r.dadj = (r.delta * (r.n || 0)) / ((r.n || 0) + SHRINK_K);
  });

  /* 补漏：单件统计前十里、备用库 完全没收录的成品装。 */
  const stAll = LEGACY_STATS[String(ch.k)] || LEGACY_STATS[ch.id] || {};
  const have: Record<string, number> = {};
  const haveName: Record<string, number> = {};
  pool.forEach((r) => {
    const k = String(r.ids[0]);
    have[k] = 1;
    const m = ITEMS[k];
    if (m && m.n) haveName[m.n] = 1;
  });
  Object.keys(stAll).forEach((id) => {
    if (have[id] || have[id.slice(1)] || COMPONENTS.has(id)) return;
    if (apOnly && !AP_ITEMS.has(id)) return;
    const meta = ITEMS[id];
    if (meta && meta.n && haveName[meta.n]) return;
    if (meta && meta.n) haveName[meta.n] = 1;
    const st = stAll[id];
    pool.push({
      ids: [id],
      pick: 0,
      win: st[0],
      n: st[1],
      synth: true,
      delta: st[0] - BASE,
      dadj: ((st[0] - BASE) * st[1]) / (st[1] + SHRINK_K),
    });
  });

  /* 双站命中：单件统计的表里也有它 → 置信度更高。 */
  const legacyIds = LEGACY_ITEMS[String(ch.k)] || LEGACY_ITEMS[ch.id] || [];
  const stMap = LEGACY_STATS[String(ch.k)] || LEGACY_STATS[ch.id] || {};
  pool.forEach((r) => {
    const k = String(r.ids[0]);
    r.both = legacyIds.indexOf(k) >= 0;
    r.kLegacy = (stMap[k] && stMap[k][1]) || 0;
    r.srcLegacy = r.kLegacy > 0;
  });

  /* 鞋子只留选取率最高的那双进前段。 */
  let best: Row | null = null;
  pool.forEach((r) => {
    if (r.boot && (!best || r.pick > best.pick)) best = r;
  });
  if (best) {
    const b: Row = best;
    b.srcLegacy = true;
    b.kLegacy = b.pick * 50;
    b.bootBest = true;
  }

  const isCore = (r: Row) => r.pick >= CORE_PICK && (r.dadj ?? 0) > TRAP_DELTA;
  pool.sort((a, b) => {
    if (a.srcLegacy !== b.srcLegacy) return a.srcLegacy ? -1 : 1;
    if (a.srcLegacy) return (b.kLegacy ?? 0) - (a.kLegacy ?? 0) || (b.dadj ?? 0) - (a.dadj ?? 0);
    const ca = isCore(a) ? 1 : 0;
    const cb = isCore(b) ? 1 : 0;
    if (ca !== cb) return cb - ca;
    if (ca) return b.pick - a.pick;
    return (b.dadj ?? 0) - (a.dadj ?? 0) || b.pick - a.pick;
  });

  const winOf: Record<string, number> = {};
  rows.forEach((r) => r.ids.forEach((id) => {
    if (winOf[String(id)] == null) winOf[String(id)] = r.win;
  }));

  const main: (number | string)[] = [];
  const spare: (number | string)[] = [];
  const seen = new Set<number | string>();
  pool.forEach((r) =>
    r.ids.forEach((id) => {
      if (id == null || seen.has(id)) return;
      const key = String(id);
      if (COMPONENTS.has(key)) return;
      seen.add(id);
      const isBad = BADSET.has((ITEMS[key] || { n: "" }).n);
      const lowPick = !r.synth && !r.srcLegacy && r.pick < minPick;
      const trap = !r.srcLegacy && (r.dadj ?? 0) <= TRAP_DELTA;
      if (r.boot && !r.bootBest) spare.push(id);
      else if (trap || lowPick || (isBad && r.pick < PICK_PROMOTE && (r.dadj ?? 0) <= -1)) spare.push(id);
      else main.push(id);
    }),
  );

  const guards: number[] = [];
  (ch.starter || []).forEach((r) =>
    (r[0] || []).forEach((id) => {
      const k = String(id);
      if (GUARDIAN_TOP.has(k) && !guards.some((g) => String(g) === k)) guards.push(id);
    }),
  );
  let mainList = main.filter((i) => !guards.some((g) => String(g) === String(i)));
  if (mainList.length < 6 && spare.length) {
    const need = 6 - mainList.length;
    const fill = spare.splice(0, need);
    mainList = mainList.concat(fill);
  }

  /* 强制件：法系必带大法穿 + 死亡之帽；射手必带大物穿。 */
  const chTags = ch.t || [];
  const forcedIds: string[] = [];
  if (ch.d === "ap" || apOnly) {
    forcedIds.push(FORCE_HAT);
    forcedIds.push(FORCE_AP);
  }
  if (chTags.indexOf("Marksman") >= 0 && ch.d !== "ap" && !apOnly) forcedIds.push(FORCE_ADC);
  const force = forcedIds.filter((id) => !!ITEMS[id] && !guards.some((g) => String(g) === id));
  let rest = mainList.filter((i) => force.every((f) => String(f) !== String(i)));
  for (let fi = spare.length - 1; fi >= 0; fi--) {
    if (force.some((f) => String(f) === String(spare[fi]))) spare.splice(fi, 1);
  }
  if (force.length) {
    const keep = Math.max(3, o.perBlock - force.length - guards.length);
    rest = rest.slice(0, keep);
  }
  /* 原版这里保留强制件的字符串 id（JSON 里就是 "3089"），不要转数字。 */
  const ordered: (number | string)[] = [...guards, ...rest, ...force];

  const blocks: BuildBlock[] = [];
  const maxMain = Math.max(3, Math.min(24, o.perBlock || 12));
  const maxSpare = Math.max(0, Math.min(24, o.spareMax == null ? 8 : o.spareMax));
  if (ordered.length) {
    const shown = ordered.slice(0, maxMain);
    const kn = shown.filter((id) => typeof winOf[String(id)] === "number");
    const avg = kn.length ? kn.reduce<number>((n, id) => n + winOf[String(id)], 0) / kn.length : null;
    const bothN = shown.filter((id) => legacyIds.indexOf(String(id)) >= 0).length;
    let label = "推荐 " + shown.length + " 件";
    if (bothN) label += " · 双站 " + bothN;
    if (avg != null) label += " · 均胜 " + avg.toFixed(1) + "%";
    blocks.push({ type: label, items: shown });
  }
  if (maxSpare && spare.length) {
    const shownSpare = spare.slice(0, maxSpare);
    blocks.push({ type: "其他可选 " + shownSpare.length + " 件", items: shownSpare });
  }
  return blocks;
}

/* ------------------------------------------------------------------
 * 出装库（）优先路径
 *
 * 数据形态：builds.arch[流派] → profiles[固定三件] → routes[购买顺序]，
 * 外加该英雄的单件榜单 items[]（按选取率）。所以这里直接用它的
 * 购买顺序当推荐顺序，只在不够件数时用它的单件榜单补齐。
 * ------------------------------------------------------------------ */
function buildFromStats(ch: Champ, ak: AkChamp, o: BuildOptions): BuildBlock[] {
  const seen = new Set<string>();
  const isBoot = (id: number | string) => {
    const t = ITEMS[String(id)] && ITEMS[String(id)].t;
    return !!t && t.indexOf("Boots") >= 0;
  };
  /** 块里只留一双鞋：其它鞋只在显式允许时进来。 */
  const put = (dst: number[], ids: (number | string)[], allowBoot?: boolean) => {
    for (const raw of ids) {
      // 出装库 用 0 表示空位
      if (!raw) continue;
      const k = String(raw);
      if (seen.has(k) || COMPONENTS.has(k)) continue;
      // 只留一双鞋：别的鞋记下来，最后放进「其他可选」
      if (!allowBoot && isBoot(k) && bootTaken !== k) {
        bootExtra.push(Number(raw));
        seen.add(k);
        continue;
      }
      seen.add(k);
      dst.push(Number(raw));
    }
  };
  const bootExtra: number[] = [];
  let bootTaken = "";

  const arch0 = ak.builds.arch[0];
  const prof0 = arch0.profiles[0];
  const route0 = prof0 && prof0.routes[0];

  /* 出门装：只取大乱斗专属的守护者号角 / 之刃（散件不进块）。 */
  const head: number[] = [];
  const guards: number[] = [];
  /* 只取第一个含守护者的出门装组合（各英雄通常只带其中一件）。 */
  for (const starter of (route0 && route0.starters) || []) {
    const g = starter.filter((id) => GUARDIAN_TOP.has(String(id)));
    if (g.length) {
      for (const id of g) if (!guards.some((x) => String(x) === String(id))) guards.push(id);
      break;
    }
  }
  put(head, guards);

  /* 强制首件：
     · AD 战士/刺客（Fighter、Assassin 且非法系）→ 守护者之刃 3177（大乱斗开局件）；
     · 法师类 AP（带 Mage、法系、但不是刺客）→ 大面具 6653（兰德里的折磨）。
     都盖掉 备用库/出装库 出门装里排的那一件。 */
  const forced = forcedFirst(ch, o);
  if (forced === 3177) {
    const keep = head.filter((id) => !GUARDIAN_TOP.has(String(id)));
    head.length = 0;
    seen.add("3177");
    head.push(3177);
    for (const id of keep) head.push(id);
  } else if (forced) {
    const idx = head.indexOf(forced);
    if (idx >= 0) head.splice(idx, 1);
    seen.add(String(forced));
    head.unshift(forced);
  }

  /* 鞋子只放最常出的那双，紧跟出门装。 */
  if (route0 && route0.boots.length) {
    bootTaken = String(route0.boots[0]);
    put(head, route0.boots.slice(0, 1), true);
  }

  /* 核心：出装库 的购买顺序 → 固定三件 → 其它流派的核心。 */
  const core: number[] = [];
  if (route0) put(core, route0.order);
  if (prof0) put(core, prof0.set);
  for (const a of ak.builds.arch.slice(1)) {
    const p = a.profiles[0];
    if (!p) continue;
    put(core, p.set);
    if (p.routes[0]) put(core, p.routes[0].order);
  }

  /* 兜底：该英雄的单件榜单，按选取率从高到低。 */
  const ranked = ak.items.slice().sort((a, b) => (b.pr ?? 0) - (a.pr ?? 0));
  const tail: number[] = [];
  put(tail, ranked.map((i) => i.id));

  const maxMain = Math.max(3, Math.min(24, o.perBlock || 12));
  const maxSpare = Math.max(0, Math.min(24, o.spareMax == null ? 8 : o.spareMax));
  const ordered = researchOrder(ch, head.concat(core).concat(tail).concat(bootExtra));
  const shown = ordered.slice(0, maxMain);
  const rest = ordered.slice(maxMain);

  const wrOf = new Map<number, number>();
  for (const i of ak.items) if (typeof i.wr === "number") wrOf.set(i.id, i.wr);
  const known = shown.filter((id) => wrOf.has(id));
  const avg = known.length
    ? known.reduce((sum, id) => sum + (wrOf.get(id) as number), 0) / known.length
    : null;

  const blocks: BuildBlock[] = [];
  if (shown.length) {
    const tier = ak.tier ? ` · 评级 ${ak.tier}` : "";
    const avgTxt = avg != null ? ` · 均胜 ${(avg * 100).toFixed(1)}%` : "";
    blocks.push({ type: `推荐 ${shown.length} 件${tier}${avgTxt}`, items: shown });
  }
  if (maxSpare && rest.length) {
    const spare = rest.slice(0, maxSpare);
    blocks.push({ type: `其他可选 ${spare.length} 件`, items: spare });
  }
  return blocks;
}

/** 出门装标签页：所有英雄共用这一组（守护者三件 + 女神之泪）。 */
export const STARTER_ITEMS: number[] = [3177, 3112, 2051, 3070];
export const STARTER_BLOCK_TYPE = "出门装";

/** 把「出门装」块放在最前面（游戏内标签页按块顺序排，最上面就是它）；老版对照模式（useBuilds:false）不补。 */
function withStarter(blocks: BuildBlock[]): BuildBlock[] {
  if (blocks.some((b) => b.type === STARTER_BLOCK_TYPE)) return blocks;
  return [{ type: STARTER_BLOCK_TYPE, items: STARTER_ITEMS.slice() }].concat(blocks);
}

/**
 * 生成一个英雄的套装块（推荐 + 其他可选 + 出门装）。
 * 出装库 有数据就用它（权重最高），否则退回 备用库。
 * 表里手订过的英雄再把前三件提到最前面。
 */
export function buildBlocks(ch: Champ, opt?: BuildOptions): BuildBlock[] {
  const o = opt ?? DEFAULT_OPTIONS;
  const ov = o.useBuilds === false ? undefined : overrideOf(ch);
  if (ov && ov.exclusive) return withStarter(buildFromOverride(ov, o));
  const raw =
    o.useBuilds === false
      ? buildFromLegacy(ch, o)
      : akOf(ch) && akOf(ch)!.builds.arch.length && akOf(ch)!.builds.arch[0].profiles.length
        ? buildFromStats(ch, akOf(ch)!, o)
        : buildFromLegacy(ch, o);
  // useBuilds: false 是「纯 v1.9 对照」模式，连手订都不掺（golden 对拍要用）
  return o.useBuilds === false ? raw : withStarter(applyOverride(ch, raw, o));
}

/** 手订独占：整块只由 OVERRIDES 决定，一个 出装库 件都不掺。 */
function buildFromOverride(ov: BuildOverride, o: BuildOptions): BuildBlock[] {
  const max = Math.max(3, Math.min(24, o.perBlock || 12));
  const main: number[] = [];
  const put = (id?: number) => {
    if (!id) return;
    if (main.some((x) => x === id)) return;
    main.push(id);
  };
  put(ov.guard);
  for (const id of ov.lead) put(id);
  put(ov.boots);
  for (const id of ov.then ?? []) put(id);

  const items = main.slice(0, max);
  const blocks: BuildBlock[] = [{ type: `推荐 ${items.length} 件 · 手订`, items }];
  const spareMax = Math.max(0, Math.min(24, o.spareMax == null ? 8 : o.spareMax));
  const spare = (ov.spare ?? [])
    .filter((id) => !main.some((x) => x === id))
    .slice(0, spareMax);
  if (spare.length) blocks.push({ type: `其他可选 ${spare.length} 件`, items: spare });
  return blocks;
}

/** 把手订的前三件（及候选件、鞋子）提到块首。 */
function applyOverride(ch: Champ, blocks: BuildBlock[], o: BuildOptions): BuildBlock[] {
  const ov = overrideOf(ch);
  if (!ov || !blocks.length || !ov.lead.length) return blocks;
  const first = blocks[0];
  // 守护者（大乱斗开局件）留在最前，手订的三件紧跟其后
  const guardIds = first.items.filter((id) => GUARDIAN_TOP.has(String(id)));
  const bootId = first.items.find((id) => isBootItem(id));
  const prefix: number[] = [];
  for (const id of ov.lead) if (!prefix.some((x) => x === id)) prefix.push(Number(id));
  if (bootId != null) prefix.push(Number(bootId));
  for (const id of ov.then ?? []) if (!prefix.some((x) => x === id)) prefix.push(Number(id));
  const rest = first.items.filter(
    (id) =>
      !prefix.some((p) => String(p) === String(id)) && !GUARDIAN_TOP.has(String(id)),
  );
  const max = Math.max(3, Math.min(24, o.perBlock || 12));
  const items: (number | string)[] = [...guardIds, ...prefix, ...rest].slice(0, max);
  blocks[0] = { type: first.type, items };
  return blocks;
}

/**
 * 卡片封面：就是「核心三件套」的第一套推荐（详情页那一行）。
 * 大面具这类「强制首件」只进推荐块第一位，不写进核心三件套。
 */
export function coverItems(ch: Champ, opt?: BuildOptions): (number | string)[] {
  return coreTrio(ch, opt).ids.slice(0, 3);
}

/** 账号层套装的稳定 uid（英雄 + 版本），避免重复导入产生多套。 */
export function setUid(ch: Champ): string {
  const s = ch.k + "|" + D.patch;
  let h = 2166136261;
  let hx = "";
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  for (let j = 0; j < 8; j++) {
    hx += ("0000000" + h.toString(16)).slice(-8);
    h = Math.imul(h ^ (h >>> 13), 16777619) >>> 0;
  }
  hx = hx.slice(0, 32);
  return (
    hx.slice(0, 8) + "-" + hx.slice(8, 12) + "-4" + hx.slice(13, 16) + "-8" + hx.slice(17, 20) + "-" + hx.slice(20, 32)
  );
}

/** 客户端物品套装（ItemSets 格式）里的一个套装。 */
export interface ItemSet {
  uid: string;
  title: string;
  type: string;
  map: string;
  mode: string;
  startedFrom: string;
  priority: boolean;
  sortrank: number;
  associatedChampions: number[];
  associatedMaps: number[];
  blocks: { type: string; items: { id: string; count: number }[] }[];
}

export function makeSet(ch: Champ, opt?: BuildOptions): ItemSet {
  const blocks = buildBlocks(ch, opt);
  return {
    uid: setUid(ch),
    title: ch.n + " · 大乱斗 · " + D.patch,
    type: "custom",
    map: "any",
    mode: "any",
    startedFrom: "heuristic",
    // priority=true 让这套装排到商店下拉最前、成为默认选中的那套；
    // 否则默认落在 Riot 推荐页（大乱斗里基本空白），还得手动选。
    priority: true,
    sortrank: 100,
    associatedChampions: [ch.k],
    associatedMaps: [12],
    blocks: blocks.map((b) => ({
      type: b.type,
      items: b.items.map((id) => ({ id: String(id), count: 1 })),
    })),
  };
}

/** 客户端认的账号清单：{ [英雄 id]: 套装 }。 */
export function makeAccountFile(opt?: BuildOptions): Record<string, ItemSet> {
  const out: Record<string, ItemSet> = {};
  D.champs.forEach((ch) => {
    out[String(ch.k)] = makeSet(ch, opt);
  });
  return out;
}
