import { computed, Image, Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import {
  AUGMENTS,
  AUGMETA2,
  augmentImgSrc,
  champBySlug,
  IMG,
  type Augment,
} from "../lib/data";
import { Btn, Chip, Pane, PaneTitle, StatTile, TierBadge } from "../ui/kit";

const TIERS = ["S", "A", "B", "C", "D"];
const STAGES = [1, 2, 3, 4];

/** 千分位（不用 Intl，避免运行时差异）。 */
function comma(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 阶段数组 → 紧凑文本：1–4 / 2–3 / 1、3。四个小徽章合并成一句，减少视觉噪声。 */
function stageText(st: number[] | undefined): string {
  const a = (st || []).slice().sort((x, y) => x - y);
  if (!a.length) return "—";
  const parts: string[] = [];
  let i = 0;
  while (i < a.length) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    parts.push(j > i ? `${a[i]}–${a[j]}` : String(a[i]));
    i = j + 1;
  }
  return parts.join("、");
}

/* ---------------- 页面状态 ---------------- */
export const showAugments = signal(false);
export const augQuery = signal("");
export const augRarity = signal("all");   // all / prismatic / gold / silver
export const augTier = signal("all");     // all / S / A / B / C / D
export const augStage = signal(0);        // 0=全部，1/2/3/4
export const augSort = signal<"rank" | "wr" | "pick">("rank");
export const augOpen = signal<string | null>(null); // 详情里的强化 slug

export function openAugments() {
  showAugments.set(true);
}

const RARITY: Record<string, string> = {
  prismatic: "棱彩",
  gold: "黄金",
  silver: "白银",
};
const RARITY_TONE: Record<string, string> = {
  prismatic: "text-prism",
  gold: "text-gold-aug",
  silver: "text-silver",
};

const visible = computed<Augment[]>(() => {
  const q = augQuery().trim().toLowerCase().replace(/\s+/g, "");
  let l = AUGMENTS.filter((a) => {
    if (augRarity() !== "all" && a.ra !== augRarity()) return false;
    if (augTier() !== "all" && a.t !== augTier()) return false;
    if (augStage() && !(a.st || []).includes(augStage())) return false;
    if (q && !a.n.toLowerCase().replace(/\s+/g, "").includes(q) && !a.k.includes(q)) return false;
    return true;
  });
  const s = augSort();
  if (s === "wr") l = l.slice().sort((a, b) => b.w - a.w);
  else if (s === "pick") l = l.slice().sort((a, b) => b.p - a.p);
  else l = l.slice().sort((a, b) => a.r - b.r);
  return l;
});

/** 强化图标：优先离线 data URL，缺失时按名称首字画方块。 */
function AugIcon(props: { a: Augment; size?: number }) {
  const s = props.size ?? 36;
  const src = augmentImgSrc(props.a);
  if (!src) {
    return (
      <View
        class="items-center justify-center rounded-md border border-line-soft bg-muted"
        style={{ width: s, height: s }}
      >
        <Text class="text-[13px] font-semibold text-gold">{props.a.n.slice(0, 1)}</Text>
      </View>
    );
  }
  return (
    <View class="overflow-hidden rounded-md border border-line-soft bg-muted" style={{ width: s, height: s }}>
      <Image
        src={src}
        style={{ width: s - 2, height: s - 2 }}
        accessibilityLabel={props.a.n}
      />
    </View>
  );
}

/** 筛选组：一行小标签 + 一组胶囊。 */
function FilterGroup(props: { label: string; children?: any }) {
  return (
    <View class="flex-row items-center gap-2">
      <Text class="w-8 text-[11px] text-dim-deep">{props.label}</Text>
      <View class="flex-row flex-wrap items-center gap-1.5">{props.children}</View>
    </View>
  );
}

/** 排行表的一行：与表头共用同一套列宽。 */
function Row(props: { a: Augment }) {
  const a = () => props.a;
  const hasW = () => a().w > 0;
  return (
    <View
      testID={`aug-row-${a().k}`}
      role="button"
      onPress={() => augOpen.set(a().k)}
      class="flex-row items-center gap-3 border-b border-border px-4 py-2.5 active:bg-accent"
    >
      <Text class="w-10 text-right text-[12px] text-dim-deep">{a().r}</Text>
      <AugIcon a={a()} size={34} />
      <View class="min-w-0 flex-1 gap-1">
        <View class="flex-row items-center gap-2">
          <Text class="truncate text-[13px] font-medium text-foreground">{a().n}</Text>
          <Text class={`shrink-0 text-[11px] ${RARITY_TONE[a().ra] ?? "text-dim-deep"}`}>
            {RARITY[a().ra] ?? a().ra}
          </Text>
        </View>
        <Text class="text-[11px] text-dim-deep">出现阶段 {stageText(a().st)}</Text>
      </View>
      <View testID={`aug-tier-${a().k}`} class="w-14 items-center">
        <TierBadge tier={a().t} size={22} />
      </View>
      <View testID={`aug-wr-${a().k}`} class="w-16 items-end">
        <Text class={`text-[13px] font-semibold ${!hasW() ? "text-dim-deep" : a().w >= 50 ? "text-win" : "text-lose"}`}>
          {hasW() ? a().w.toFixed(1) + "%" : "—"}
        </Text>
      </View>
      <View testID={`aug-pick-${a().k}`} class="w-16 items-end">
        <Text class="text-[12px] text-dim">{a().p > 0 ? a().p.toFixed(1) + "%" : "—"}</Text>
      </View>
    </View>
  );
}

/** 适配英雄头像（有头像用头像，否则首字）。 */
function HeroDot(props: { h: { s: string; n: string; w: number } }) {
  const ch = champBySlug(props.h.s);
  const src = ch ? IMG.champion[ch.id] : undefined;
  return (
    <View class="flex-row items-center gap-2 rounded-lg border border-border bg-muted px-2 py-1.5">
      {src ? (
        <View class="overflow-hidden rounded-md border border-line-soft" style={{ width: 26, height: 26 }}>
          <Image src={src} style={{ width: 24, height: 24 }} accessibilityLabel={props.h.n} />
        </View>
      ) : (
        <View class="items-center justify-center rounded-md border border-line-soft bg-accent" style={{ width: 26, height: 26 }}>
          <Text class="text-[11px] text-gold">{props.h.n.slice(0, 1)}</Text>
        </View>
      )}
      <View class="gap-0.5">
        <Text class="text-[12px] text-foreground">{props.h.n}</Text>
        <Text class="text-[11px] text-dim-deep">胜率 {props.h.w.toFixed(1)}%</Text>
      </View>
    </View>
  );
}

/** 强化详情覆盖面板。 */
function DetailPanel() {
  const a = computed(() => AUGMENTS.find((x) => x.k === augOpen()));
  return (
    <If when={a()}>
      {(sig) => (
        <View class="absolute inset-0 bg-background">
          <View class="border-b border-border">
            <View style={{ maxWidth: 920, width: "100%", alignSelf: "center", paddingHorizontal: 20 }} class="flex-row items-center gap-3 py-3">
              <Btn variant="ghost" onPress={() => augOpen.set(null)}>返回</Btn>
              <AugIcon a={sig()} size={44} />
              <View class="min-w-0 flex-1 gap-1">
                <View class="flex-row items-baseline gap-2">
                  <Text class="text-[18px] font-semibold text-foreground">{sig()!.n}</Text>
                  <Text class={`text-[12px] ${RARITY_TONE[sig()!.ra] ?? "text-dim-deep"}`}>
                    {RARITY[sig()!.ra] ?? sig()!.ra} · 第 {sig()!.r} 名
                  </Text>
                </View>
                <Text class="text-[12px] text-dim-deep">
                  {AUGMETA2.patch} · {AUGMETA2.date}
                </Text>
              </View>
            </View>
          </View>

          <Scroll class="flex-1">
            <View style={{ padding: 16, gap: 12, maxWidth: 920, width: "100%", alignSelf: "center" }}>
              {/* 数据概览 */}
              <View class="flex-row flex-wrap gap-3">
                <StatTile
                  value={sig()!.w > 0 ? sig()!.w.toFixed(1) + "%" : "—"}
                  label="平均胜率"
                  tone="text-win"
                />
                <StatTile
                  value={sig()!.p > 0 ? sig()!.p.toFixed(1) + "%" : "—"}
                  label="选取率"
                />
                <View class="min-w-[120px] flex-1 gap-1 rounded-xl border border-border bg-card px-4 py-3">
                  <View class="flex-row">
                    <TierBadge tier={sig()!.t} size={26} />
                  </View>
                  <Text class="text-[11px] text-dim-deep">强度梯队</Text>
                </View>
                <View class="min-w-[140px] flex-1 gap-1 rounded-xl border border-border bg-card px-4 py-3">
                  <Text class="text-[20px] font-semibold text-foreground">{stageText(sig()!.st)}</Text>
                  <Text class="text-[11px] text-dim-deep">出现阶段</Text>
                </View>
              </View>

              {/* 效果说明 */}
              <Pane>
                <PaneTitle title="海克斯效果" />
                <If when={!!sig()!.e} else={<Text class="text-[12px] text-dim-deep">暂无效果说明</Text>}>
                  <Text class="text-[13px] leading-relaxed text-foreground">{sig()!.e ?? ""}</Text>
                </If>
              </Pane>

              {/* 最佳适配英雄 */}
              <Pane>
                <PaneTitle title="最佳适配英雄" hint="按胜率与选取率综合排序" />
                <If when={(sig()!.h || []).length > 0} else={<Text class="text-[12px] text-dim-deep">暂无适配英雄数据</Text>}>
                  <View class="flex-row flex-wrap gap-2">
                    <Each of={sig()!.h || []} key={(h) => h.s}>
                      {(h) => <HeroDot h={h()} />}
                    </Each>
                  </View>
                </If>
              </Pane>
            </View>
          </Scroll>
        </View>
      )}
    </If>
  );
}

/** 海克斯排行主页面（覆盖层）。 */
export function Augments() {
  return (
    <If when={showAugments()}>
      <View class="absolute inset-0 bg-background">
        {/* 顶栏 */}
        <View class="border-b border-border">
          <View style={{ maxWidth: 960, width: "100%", alignSelf: "center", paddingHorizontal: 20 }} class="flex-row flex-wrap items-center gap-3 py-3">
            <Btn variant="ghost" onPress={() => showAugments.set(false)}>返回出装</Btn>
            <Text class="text-[18px] font-semibold text-foreground">海克斯排行</Text>
            <Text class="text-[12px] text-dim-deep">
              {AUGMENTS.length} 个强化 · {AUGMETA2.patch} · {comma(AUGMETA2.games)} 场
            </Text>
          </View>
        </View>

        {/* 工具栏 */}
        <View style={{ maxWidth: 960, width: "100%", alignSelf: "center", paddingHorizontal: 20 }}>
          <View class="gap-2 py-3">
          <View class="flex-row flex-wrap items-center gap-2">
            <View class="min-w-[200px] max-w-[420px] flex-1">
              <Input
                testID="aug-q"
                class="h-10 rounded-lg border border-line-soft bg-card px-3.5 text-[13px] text-foreground placeholder:text-dim-deep"
                placeholder="搜索强化：中文名 / 英文名"
                value={augQuery()}
                onChange={({ value }) => augQuery.set(value)}
              />
            </View>
            <Text class="pl-1 text-[11px] text-dim-deep">排序</Text>
            <Chip on={augSort() === "rank"} onPress={() => augSort.set("rank")}>排名</Chip>
            <Chip on={augSort() === "wr"} onPress={() => augSort.set("wr")}>胜率</Chip>
            <Chip on={augSort() === "pick"} onPress={() => augSort.set("pick")}>选取率</Chip>
          </View>
          <View class="flex-row flex-wrap items-center gap-x-4 gap-y-2">
            <FilterGroup label="品质">
              <Chip on={augRarity() === "all"} onPress={() => augRarity.set("all")}>全部</Chip>
              <Chip on={augRarity() === "prismatic"} onPress={() => augRarity.set("prismatic")}>棱彩</Chip>
              <Chip on={augRarity() === "gold"} onPress={() => augRarity.set("gold")}>黄金</Chip>
              <Chip on={augRarity() === "silver"} onPress={() => augRarity.set("silver")}>白银</Chip>
            </FilterGroup>
            <FilterGroup label="梯队">
              <Chip on={augTier() === "all"} onPress={() => augTier.set("all")}>不限</Chip>
              <Each of={TIERS} key={(t) => t}>
                {(t) => <Chip on={augTier() === t()} onPress={() => augTier.set(t())}>{t()}</Chip>}
              </Each>
            </FilterGroup>
            <FilterGroup label="阶段">
              <Chip on={augStage() === 0} onPress={() => augStage.set(0)}>不限</Chip>
              <Each of={STAGES} key={(n) => String(n)}>
                {(n) => <Chip on={augStage() === n()} onPress={() => augStage.set(n())}>{String(n())}</Chip>}
              </Each>
            </FilterGroup>
          </View>
          </View>
        </View>

        {/* 列表（与表头共用列宽） */}
        <Scroll class="flex-1">
          <If when={visible().length > 0} else={
            <View class="items-center justify-center py-16">
              <Text class="text-[13px] text-dim-deep">没有匹配的强化，换个筛选试试。</Text>
            </View>
          }>
            <View style={{ width: "100%", maxWidth: 960, alignSelf: "center", paddingHorizontal: 16, paddingBottom: 20 }}>
              <View class="flex-row items-center gap-3 border-b border-border px-4 py-2">
                <Text class="w-10 text-right text-[11px] text-dim-deep">#</Text>
                <View style={{ width: 34 }} />
                <Text class="flex-1 text-[11px] text-dim-deep">海克斯</Text>
                <Text testID="aug-h-tier" class="w-14 text-center text-[11px] text-dim-deep">梯队</Text>
                <Text testID="aug-h-wr" class="w-16 text-right text-[11px] text-dim-deep">胜率</Text>
                <Text testID="aug-h-pick" class="w-16 text-right text-[11px] text-dim-deep">选取率</Text>
              </View>
              <Each of={visible()} key={(a) => a.k}>
                {(a) => <Row a={a()} />}
              </Each>
              <Text class="pt-4 text-center text-[11px] text-dim-deep">
                共 {visible().length} / {AUGMENTS.length} 个强化 · 离线数据
              </Text>
            </View>
          </If>
        </Scroll>

        <DetailPanel />
      </View>
    </If>
  );
}
