/** 数据形状：直接来自原版 D / ITEMS 的字段。 */

export interface ItemMeta {
  n: string;
  g?: number;
  t?: string[];
  ar?: number;
  mr?: number;
  ap?: number;
  ad?: number;
  hp?: number;
  as?: number;
  cr?: number;
  ah?: number;
  b?: number;
  c?: number;
  p?: number;
  survive?: number;
}

/** [单件装备 id, 出场率, 胜率, 场次] */
export type ItemRow = [number, number, number, number];
/** [一组装备 ids, 出场率, 胜率, 场次] */
export type ComboRow = [number[], number, number, number];

export interface Spell {
  s: string[];
  p: number;
  g: number;
}

export interface Champ {
  s: string;
  py?: string;
  k: number;
  id: string;
  n: string;
  ti?: string;
  t: string[];
  d?: string;
  core: ComboRow[];
  starter: ComboRow[];
  boots: ComboRow[];
  items: ItemRow[];
  spells?: Spell[];
  skill?: { o?: string; w?: number; n?: string[] };
}

export interface Data {
  patch: string;
  src?: string;
  built?: string;
  items: Record<string, ItemMeta>;
  champs: Champ[];
}

export interface SkillInfo {
  k: string;
  n: string;
  d: string;
  cd?: string;
  c?: string;
}

/* ---------- 出装库（）数据 ---------- */
export interface AkRoute {
  /** 购买顺序（成品装 id，按先后）。 */
  order: number[];
  pr: number | null;
  wr: number | null;
  n: number | null;
  /** 出门装组合，按出现率排序。 */
  starters: number[][];
  startersPr: (number | null)[];
  /** 鞋子，按出现率排序。 */
  boots: number[];
  bootsPr: (number | null)[];
}
export interface AkProfile {
  /** 这套固定三件（核心）。 */
  set: number[];
  pr: number | null;
  wr: number | null;
  n: number | null;
  cov: number | null;
  routes: AkRoute[];
}
export interface AkArch {
  /** crit / onhit / ap / tanky … 出装库 的流派键。 */
  key: string;
  pr: number | null;
  wr: number | null;
  n: number | null;
  profiles: AkProfile[];
}
export interface AkChamp {
  st: {
    winRate?: number;
    pickRate?: number;
    sampleCount?: number;
    kda?: number;
    damageToChampions?: number;
    damageTaken?: number;
    goldEarned?: number;
    gameDuration?: number;
  };
  tier?: string;
  rank?: number;
  builds: { n: number; pr: number; arch: AkArch[] };
  /** 该英雄的单件装备统计（按选取率排序，前 14 件）。 */
  items: { id: number; pr: number; wr: number; n: number }[];
  aug: { id: number; pr: number; wr: number }[];
}

export interface BuildBlock {
  type: string;
  /** 强制件的 id 在原版里是字符串（"3089"），保留以对齐客户端输出。 */
  items: (number | string)[];
}
