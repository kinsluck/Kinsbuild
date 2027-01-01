import { Clipboard, computed, Scroll, Text, View, windowSize } from "nsh";
import { Input } from "nsh/base";
import { aliasesOf, D, TAGS, TAGORDER } from "../lib/data";
import { makeAccountFile, makeSet } from "../lib/build";
import {
  avgBlocks,
  champCount,
  itemCount,
  options,
  perBlock,
  query,
  selected,
  showSettings,
  showHelp,
  sort,
  spareMax,
  tag,
  toast,
  showToast,
  visible,
  type Entry,
} from "../lib/store";
import { Btn, ChampAvatar, Chip, ItemIcon, Pane, PaneTitle, TierBadge, WinRate } from "../ui/kit";
import { Detail } from "./Detail";
import { ImportPanel, openImport } from "./Import";
import { Augments, openAugments } from "./Augments";

/* 一屏能放几张卡：跟着窗口宽度走，卡片宽度自己算，不依赖 grid 的 auto-fill。 */
const metrics = computed(() => {
  const w = windowSize().width;
  const pad = w < 520 ? 12 : 20;
  const gap = 12;
  const cols = w < 520 ? 2 : w < 780 ? 3 : w < 1040 ? 4 : w < 1360 ? 5 : 6;
  const cardW = Math.floor((w - pad * 2 - gap * (cols - 1)) / cols);
  return { pad, gap, cols, cardW, compact: w < 780 };
});

/** 卡片上只露第一个俗称，够用来认人。 */
const aliasOf = (ch: import("../lib/types").Champ) => aliasesOf(ch);

function ChampionCard(props: { e: Entry; width: number }) {
  const e = () => props.e;
  /** 封面用核心三件套（e.cover 已经剔掉守护者和鞋子）。 */
  const core = () => e().cover;
  return (
    <View
      testID={`card-${e().ch.s}`}
      onPress={() => selected.set(e().ch.s)}
      role="button"
      style={{ width: props.width }}
      class="gap-3 rounded-xl border border-border bg-card p-3 active:bg-accent"
    >
      <View class="flex-row items-center gap-3">
        <ChampAvatar ch={e().ch} size={40} />
        <View class="min-w-0 flex-1 gap-1">
          <View class="flex-row items-baseline gap-1.5">
            <Text class="truncate text-[14px] font-semibold text-foreground">{e().ch.n}</Text>
            <If when={aliasOf(e().ch).length > 0}>
              <Text class="truncate text-[11px] text-gold">{aliasOf(e().ch)[0]}</Text>
            </If>
          </View>
          <Text class="truncate text-[11px] text-dim-deep">
            {e().ch.t.map((t) => TAGS[t] ?? t).slice(0, 2).join(" · ")}
          </Text>
        </View>
      </View>
      <View class="flex-row items-center gap-1.5">
        <View class="flex-row items-center gap-1">
          <Each of={core()} key={(id) => String(id)}>
            {(id) => <ItemIcon id={id()} size={26} />}
          </Each>
        </View>
        <View class="flex-1" />
        <If when={!!e().tier}>
          <TierBadge tier={e().tier} size={18} />
        </If>
        <WinRate v={e().wr} />
      </View>
    </View>
  );
}

function Stepper(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  suffix?: string;
  testID?: string;
}) {
  const clamp = (v: number) => Math.max(props.min, Math.min(props.max, v));
  return (
    <View class="flex-row items-center gap-2">
      <Text class="text-[12px] text-dim">{props.label}</Text>
      <View class="h-8 flex-row items-center overflow-hidden rounded-lg border border-line-soft bg-card">
        <View
          onPress={() => props.onChange(clamp(props.value - 1))}
          role="button"
          class="h-8 w-8 items-center justify-center active:bg-accent"
        >
          <Text class="text-[14px] text-dim">−</Text>
        </View>
        <Text testID={props.testID} class="min-w-[36px] text-center text-[13px] text-foreground">
          {props.value}
        </Text>
        <View
          onPress={() => props.onChange(clamp(props.value + 1))}
          role="button"
          class="h-8 w-8 items-center justify-center active:bg-accent"
        >
          <Text class="text-[14px] text-dim">+</Text>
        </View>
      </View>
      {props.suffix ? <Text class="text-[11px] text-dim-deep">{props.suffix}</Text> : null}
    </View>
  );
}

export function Home() {
  const copyAll = async () => {
    const json = JSON.stringify(makeAccountFile(options()), null, 2);
    const r = await Clipboard.writeText(json);
    showToast(r === "failed" ? "复制失败，请重试" : `已复制 ${D.champs.length} 套套装（${Math.round(json.length / 1024)} KB）`);
  };

  const copyOne = async () => {
    const slug = selected();
    if (!slug) return;
    const ch = D.champs.find((c) => c.s === slug);
    if (!ch) return;
    const json = JSON.stringify(makeSet(ch, options()), null, 2);
    const r = await Clipboard.writeText(json);
    showToast(r === "failed" ? "复制失败，请重试" : `已复制 ${ch.n} 的套装`);
  };

  return (
    <View class="flex-1 bg-background">
      {/* 顶栏：品牌 + 一行数据版本，不再堆指标卡 */}
      <View class="flex-row items-center gap-3 px-5 pb-4 pt-5">
        <View class="h-10 w-10 items-center justify-center rounded-xl border border-primary/40 bg-accent">
          <Text class="text-[12px] font-bold tracking-wide text-gold">AR</Text>
        </View>
        <View class="min-w-0 flex-1 gap-1">
          <Text class="text-[20px] font-semibold tracking-tight text-foreground">大乱斗出装工坊</Text>
          <Text class="truncate text-[12px] text-dim">
            {champCount} 名英雄 · {itemCount} 件装备 · 版本 {D.patch}
          </Text>
        </View>
      </View>

      {/* 工具栏 */}
      <View style={{ paddingHorizontal: metrics().pad }} class="gap-3 pb-3">
        <View class="flex-row flex-wrap items-center gap-2">
          <View class="min-w-[200px] flex-1">
            <Input
              testID="q"
              class="h-10 rounded-lg border border-line-soft bg-card px-3.5 text-[13px] text-foreground placeholder:text-dim-deep"
              placeholder="搜索英雄：名字 / 俗称（人马、大虫子、ez）/ 拼音"
              value={query()}
              onChange={({ value }) => query.set(value)}
            />
          </View>
          <Btn testID="btn-augments" onPress={openAugments}>海克斯排行</Btn>
          <Btn variant="ghost" onPress={() => showSettings.set(!showSettings())}>
            {showSettings() ? "收起设置" : "生成设置"}
          </Btn>
          <Btn variant="ghost" onPress={() => showHelp.set(!showHelp())}>安装说明</Btn>
        </View>

        <View class="flex-row flex-wrap items-center gap-1.5">
          <Chip testID="tag-all" on={tag() === "all"} onPress={() => tag.set("all")}>全部</Chip>
          <Each of={TAGORDER} key={(t) => t}>
            {(t) => (
              <Chip on={tag() === t()} onPress={() => tag.set(t())}>
                {TAGS[t()] ?? t()}
              </Chip>
            )}
          </Each>
          <View class="flex-1" />
          <Text class="pr-1 text-[11px] text-dim-deep">排序</Text>
          <Chip on={sort() === "name"} onPress={() => sort.set("name")}>名称</Chip>
          <Chip on={sort() === "wr"} onPress={() => sort.set("wr")}>核心胜率</Chip>
          <Chip on={sort() === "pop"} onPress={() => sort.set("pop")}>核心选取</Chip>
        </View>

        <If when={showSettings()}>
          <Pane>
            <PaneTitle title="生成设置" hint="只影响导出与写入的件数，不改变装配顺序" />
            <View class="flex-row flex-wrap items-center gap-4 pt-1">
              <Stepper
                testID="per-block"
                label="推荐条数"
                value={perBlock()}
                min={3}
                max={24}
                onChange={(v) => perBlock.set(v)}
                suffix="件"
              />
              <Stepper
                testID="spare-max"
                label="备用条数"
                value={spareMax()}
                min={0}
                max={24}
                onChange={(v) => spareMax.set(v)}
                suffix="件"
              />
              <View class="flex-row gap-1.5">
                <Chip onPress={() => { perBlock.set(5); spareMax.set(4); }}>精简 5</Chip>
                <Chip onPress={() => { perBlock.set(9); spareMax.set(6); }}>标准 9</Chip>
                <Chip onPress={() => { perBlock.set(13); spareMax.set(8); }}>全覆盖 13</Chip>
              </View>
            </View>
          </Pane>
        </If>

        <If when={showHelp()}>
          <Pane>
            <PaneTitle title="怎么把方案带进游戏" hint="不用重启游戏" />
            <Text class="text-[12px] leading-relaxed text-dim">
              1. 点底部「导入客户端」→ 面板里点「同步到账号」。客户端开着时一条命令写进账号并立即生效。
            </Text>
            <Text class="text-[12px] leading-relaxed text-dim">
              2. 客户端没开也能用：在同一个面板的「写入本地文件」里自动探测游戏目录后写入。
            </Text>
            <Text class="text-[12px] leading-relaxed text-dim">
              3. 进对局打开商店（P）→「物品套装」页签，下拉里就是这个英雄的大乱斗方案。
            </Text>
          </Pane>
        </If>
      </View>

      {/* 英雄网格 */}
      <Scroll class="flex-1">
        <If when={visible().length > 0} else={
          <View class="items-center justify-center py-16">
            <Text class="text-[13px] text-dim-deep">没有匹配的英雄，换个关键词试试。</Text>
          </View>
        }>
          <View style={{ paddingHorizontal: metrics().pad, paddingBottom: 20, gap: metrics().gap }} class="flex-row flex-wrap">
            <Each of={visible()} key={(e) => e.ch.s}>
              {(e) => <ChampionCard e={e()} width={metrics().cardW} />}
            </Each>
          </View>
        </If>
      </Scroll>

      {/* 底部操作条：主操作只有一个 —— 导入客户端 */}
      <View class="flex-row flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <Text testID="count" class="text-[12px] text-dim">
          共 <Text class="font-semibold text-foreground">{visible().length}</Text> 名英雄 · 平均{" "}
          <Text class="font-semibold text-foreground">{avgBlocks()}</Text> 块
        </Text>
        <View class="flex-1" />
        <Btn variant="ghost" testID="btn-copy-one" onPress={copyOne} disabled={selected() == null}>
          复制当前英雄
        </Btn>
        <Btn testID="btn-copy-all" onPress={copyAll}>
          导出全部套装
        </Btn>
        <Btn variant="primary" testID="btn-import" onPress={openImport}>
          导入客户端
        </Btn>
      </View>

      {/* 轻提示 */}
      <If when={toast() !== ""}>
        <View class="absolute bottom-16 left-0 right-0 items-center">
          <View class="rounded-full border border-line-soft bg-accent px-4 py-2">
            <Text testID="toast" class="text-[12px] text-gold-light">{toast()}</Text>
          </View>
        </View>
      </If>

      <Detail onCopy={copyOne} />
      <ImportPanel />
      <Augments />
    </View>
  );
}
