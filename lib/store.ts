import { computed, signal } from "nsh";
import { aliasesOf, akOf, D, ITEMS } from "./data";
import { buildBlocks, coverItems, DEFAULT_OPTIONS, type BuildOptions } from "./build";
import type { BuildBlock, Champ } from "./types";

/** 生成设置：推荐块件数 / 备用件数。 */
export const perBlock = signal(DEFAULT_OPTIONS.perBlock);
export const spareMax = signal(DEFAULT_OPTIONS.spareMax);
/** 过滤与排序。 */
export const query = signal("");
export const tag = signal("all");
export const sort = signal<"name" | "wr" | "pop" | "blocks">("name");
/** 打开详情页的英雄 slug。 */
export const selected = signal<string | null>(null);
export const showSettings = signal(false);
/** 轻提示文案，2.2 秒后自动消失。 */
export const toast = signal("");
let toastTimer: number | undefined;
export function showToast(text: string) {
  toast.set(text);
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.set(""), 2200);
}
export const showHelp = signal(false);

export const options = (): BuildOptions => ({ perBlock: perBlock(), spareMax: spareMax() });

export interface Entry {
  ch: Champ;
  blocks: BuildBlock[];
  /** 卡片封面的核心三件（不含守护者与鞋子）。 */
  cover: (number | string)[];
  /** 英雄胜率：出装库 有数据时用它的，否则用核心三件套胜率。 */
  wr: number | null;
  /** 出场率。 */
  pick: number | null;
  /** 出装库 评级（S/A/B…）。 */
  tier?: string;
  /** 数据来源。 */
  source: "build" | "legacy";
}

/** 全部英雄的推荐块：设置变了才重算一次。 */
const ALL = computed<Entry[]>(() => {
  const o = options();
  return D.champs.map((ch) => {
    const blocks = buildBlocks(ch, o);
    const core = ch.core && ch.core[0];
    const ak = o.useBuilds === false ? undefined : akOf(ch);
    const hasAk = !!(ak && ak.builds && ak.builds.arch.length);
    return {
      ch,
      blocks,
      cover: coverItems(ch, o),
      // 出装库 的胜率是小数（0.5885），备用库 的是百分数（47.0）
      wr: hasAk && typeof ak!.st.winRate === "number" ? ak!.st.winRate! * 100 : core ? core[2] : null,
      pick: hasAk && typeof ak!.st.pickRate === "number" ? ak!.st.pickRate! * 100 : core ? core[1] : null,
      tier: hasAk ? ak!.tier : undefined,
      source: hasAk ? "build" : "legacy",
    };
  });
});

export const allEntries = () => ALL();

/** 当前可见列表（过滤 + 排序）。 */
export const visible = computed<Entry[]>(() => {
  const q = query().trim().toLowerCase().replace(/\s+/g, "");
  const t = tag();
  let list = ALL().filter((e) => {
    if (t !== "all" && !e.ch.t.includes(t)) return false;
    if (!q) return true;
    const ch = e.ch;
    if (ch.n.includes(q)) return true;
    if (ch.ti && ch.ti.toLowerCase().includes(q)) return true;
    if (ch.s.toLowerCase().includes(q)) return true;
    if (ch.py && ch.py.includes(q)) return true;
    // 社区俗称：人马、大虫子、奥巴马、ez…
    for (const a of aliasesOf(ch)) {
      const al = a.toLowerCase();
      if (al.includes(q) || q.includes(al)) return true;
    }
    return false;
  });
  const s = sort();
  if (s === "wr") list = list.slice().sort((a, b) => (b.wr ?? 0) - (a.wr ?? 0));
  else if (s === "pop") list = list.slice().sort((a, b) => (b.pick ?? 0) - (a.pick ?? 0));
  else if (s === "blocks") list = list.slice().sort((a, b) => b.blocks.length - a.blocks.length);
  else
    list = list.slice().sort((a, b) => {
      const pa = a.ch.py ?? a.ch.s;
      const pb = b.ch.py ?? b.ch.s;
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    });
  return list;
});

export const champCount = D.champs.length;
export const itemCount = Object.keys(ITEMS).length;

/** 当前列表的平均块数与平均推荐件数（顶部指标用）。 */
export const avgBlocks = computed(() => {
  const l = visible();
  if (!l.length) return 0;
  return Math.round((l.reduce((n, e) => n + e.blocks.length, 0) / l.length) * 10) / 10;
});

export const totalRecommended = computed(() => {
  const l = visible();
  return l.reduce((n, e) => n + ((e.blocks.find((b) => b.type !== "出门装") ?? e.blocks[0])?.items.length ?? 0), 0);
});
