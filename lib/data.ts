import rawData from "../data/D.json";
import rawCards from "../data/ITEMINFO.json";
import rawImg from "../data/IMG.json";
import rawLEGACY_ITEMS from "../data/LEGACY_ITEMS.json";
import rawLEGACY_STATS from "../data/LEGACY_STATS.json";
import rawAugMeta from "../data/AUGMETA.json";
import rawChAug from "../data/CHAUG.json";
import rawSkills from "../data/SKILLS-lite.json";
import rawExtraItems from "../data/EXTRA_ITEMS.json";
import rawExtraIcons from "../data/EXTRA_ICONS.json";
import rawBuilds from "../data/BUILDS.json";
import rawNicknames from "../data/NICKNAMES.json";
import rawNameExtra from "../data/ITEMNAME_EXTRA.json";
import rawAugments from "../data/AUGMENTS.json";
import rawAugImg from "../data/AUGIMG.json";
import type { AkChamp, Champ, Data, ItemMeta, SkillInfo } from "./types";

export const D = rawData as unknown as Data;
/** 装备表：原版 D.items 再并入备用表独有的几件。 */
export const ITEMS: Record<string, ItemMeta> = { ...D.items };
export const IMG = rawImg as unknown as {
  champion: Record<string, string>;
  item: Record<string, string>;
};

const extraItems = rawExtraItems as unknown as Record<string, ItemMeta>;
const extraIcons = rawExtraIcons as unknown as Record<string, string>;
for (const id of Object.keys(extraItems)) {
  if (!ITEMS[id]) ITEMS[id] = extraItems[id];
  if (!IMG.item[id] && extraIcons[id]) IMG.item[id] = extraIcons[id];
}

/* 装备表补名：出装库 用到的 16 件（散件为主）在 备用库 表里没有，从 Data Dragon 16.23.1 补名字与图标。 */
const nameExtra = rawNameExtra as unknown as Record<string, { n: string; g?: number; icon?: string }>;
for (const id of Object.keys(nameExtra)) {
  if (!ITEMS[id]) ITEMS[id] = { n: nameExtra[id].n, g: nameExtra[id].g ?? 0 };
  if (!IMG.item[id] && nameExtra[id].icon) IMG.item[id] = nameExtra[id].icon as string;
}

/** 出装库（）数据：按英雄数字 id 索引，权重最高。 */
export const BUILDS = rawBuilds as unknown as Record<string, AkChamp>;

/** 取某英雄的 出装库 数据。 */
export function akOf(ch: Champ): AkChamp | undefined {
  return BUILDS[String(ch.k)] ?? BUILDS[ch.id];
}

/** 装备卡片文案（属性 / 效果 / 备注）。 */export const ITEMINFO = rawCards as unknown as Record<
  string,
  { s?: string; e?: string; r?: string[]; n?: string }
>;
/** 单件统计：每个英雄的高频装备 id。 */
export const LEGACY_ITEMS = rawLEGACY_ITEMS as unknown as Record<string, string[]>;
/** 单件统计：每件装备的 [胜率, 场次]。 */
export const LEGACY_STATS = rawLEGACY_STATS as unknown as Record<string, Record<string, [number, number]>>;
/** 海克斯强化元数据：[名称, 图标 data URL, 全局胜率]。 */
export const AUGMETA = rawAugMeta as unknown as Record<string, [string, string, number]>;
/** 每个英雄的适配海克斯：[P 棱彩 / G 黄金 / S 白银] → [[强化 id, 选取率], …]。 */
export const CHAUG = rawChAug as unknown as Record<
  string,
  { P?: [number, number][]; G?: [number, number][]; S?: [number, number][] }
>;
/** 技能：{ ChampionId: [{k,n,d,cd,c}] }。 */
export const SKILLS = rawSkills as unknown as Record<string, SkillInfo[]>;

/** 海克斯大乱斗强化排行（/zh-CN/augments 离线快照）。 */
export interface Augment {
  r: number;          // 排名
  k: string;          // slug
  n: string;          // 名称
  ic: string;         // 图标文件名
  ra: string;         // 稀有度 prismatic / gold / silver
  st: number[];       // 出现阶段
  t: string;          // 梯队 S/A/B/C/D
  w: number;          // 胜率 %
  p: number;          // 选取率 %
  e?: string;         // 效果说明
  h?: { s: string; n: string; w: number }[]; // 最佳适配英雄
}
const augRaw = rawAugments as unknown as {
  meta: { patch: string; date: string; games: number; source: string; count: number };
  list: Augment[];
};
export const AUGMENTS = augRaw.list;
export const AUGMETA2 = augRaw.meta;
/** 强化图标：文件名 → data URL。 */
export const AUGIMG = rawAugImg as unknown as Record<string, string>;
export function augmentImgSrc(a: Augment): string | undefined {
  return AUGIMG[a.ic];
}
/** 按 slug 找强化。 */
export function augmentBySlug(slug: string): Augment | undefined {
  return AUGMENTS.find((a) => a.k === slug);
}

/** 强化数字 id → 图标：多数复用强化图标表（键形如 `1095-xxx.webp`，前缀即 id），
 *  少数（数据里没有大图的）仍内联在 AUGMETA 的第二个字段里。 */
const AUG_ICON_BY_ID: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const k of Object.keys(AUGIMG)) {
    const hit = /^(\d+)-/.exec(k);
    if (hit && !m[hit[1]]) m[hit[1]] = AUGIMG[k];
  }
  return m;
})();
export function augMetaIcon(id: string): string | undefined {
  const row = AUGMETA[id];
  return (row && row[1]) || AUG_ICON_BY_ID[id];
}

export const TAGS: Record<string, string> = {
  Mage: "法师",
  Marksman: "射手",
  Fighter: "战士",
  Tank: "坦克",
  Assassin: "刺客",
  Support: "辅助",
};
export const TAGORDER = ["Mage", "Fighter", "Tank", "Assassin", "Marksman", "Support"];

export function champImgSrc(ch: Champ): string | undefined {
  return IMG.champion[ch.id];
}
export function itemImgSrc(id: number | string): string | undefined {
  return IMG.item[String(id)];
}
export function itemName(id: number | string): string {
  const m = ITEMS[String(id)];
  return m && m.n ? m.n : "?";
}

/** 按 slug 找英雄。 */
export function champBySlug(slug: string): Champ | undefined {
  return D.champs.find((c) => c.s === slug);
}

/* ---------------- 社区俗称 ----------------
 * 官方名/称号之外，玩家真正打出来的是「人马」「大虫子」「奥巴马」这类叫法，
 * 搜索必须认。表在 data/NICKNAMES.json，按 slug 索引，173 个英雄全覆盖。 */
const NICKNAMES = rawNicknames as unknown as Record<string, string[]>;

/** 一个英雄的全部俗称（可能为空）。 */
export function aliasesOf(ch: Champ): string[] {
  const list = NICKNAMES[ch.s] || NICKNAMES[ch.id];
  return list ? list : [];
}

/** 详情页要用的两站数据。 */
export function stats101(ch: Champ): Record<string, [number, number]> {
  return LEGACY_STATS[String(ch.k)] || LEGACY_STATS[ch.id] || {};
}
export function top101(ch: Champ): string[] {
  return LEGACY_ITEMS[String(ch.k)] || LEGACY_ITEMS[ch.id] || [];
}
