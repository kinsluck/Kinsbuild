import { Image, Text, View } from "nsh";
import type { JSX } from "nsh";
import { Button } from "nsh/base";
import { itemImgSrc, itemName, IMG, ITEMS } from "../lib/data";
import type { Champ } from "../lib/types";
import { ItemTip } from "./ItemTip";

/* ------------------------------------------------------------------ *
 * 设计系统 v2 · 令牌速查
 *
 * 间距（4px 栅格）：4 / 8 / 12 / 16 / 20 / 24 —— 只用 gap-1/2/3/4/5/6、p-3/p-4/p-5
 * 圆角：控件 rounded-lg(8) · 卡片 rounded-xl(12) · 徽标 rounded-md(6) · 胶囊 rounded-full
 * 字号：10 徽标字 · 11 辅助信息 · 12 次级正文 · 13 正文 · 16 页面标题 · 20 应用标题
 * 颜色：gold=品牌与唯一主操作；teal=次级高亮/数据正向；foreground=正文；
 *       dim=次级；dim-deep=说明；border=发丝线；line-soft=可见描边
 * ------------------------------------------------------------------ */

/** 字号阶梯（组件与页面共用，别再手写零散字号）。 */
export const T = {
  display: "text-[20px] font-semibold tracking-tight",
  title: "text-[16px] font-semibold",
  section: "text-[13px] font-semibold",
  body: "text-[13px]",
  small: "text-[12px]",
  caption: "text-[11px]",
};

/** 深色底上的筛选胶囊。选中 = 金色描边 + 浅金底；未选 = 卡片底 + 发丝线。 */
export function Chip(props: {
  on?: boolean;
  children: string;
  onPress?: () => void;
  testID?: string;
  count?: string;
}) {
  return (
    <Button
      testID={props.testID}
      onPress={props.onPress}
      class={
        "h-7 flex-row items-center gap-1.5 rounded-full border px-3 active:opacity-80 " +
        (props.on ? "border-primary/70 bg-primary/15" : "border-border bg-card")
      }
    >
      <Text class={`text-[12px] ${props.on ? "font-medium text-gold-light" : "text-dim"}`}>
        {props.children}
      </Text>
      {props.count ? <Text class="text-[10px] text-dim-deep">{props.count}</Text> : null}
    </Button>
  );
}

/** 按钮：primary=唯一主操作 · plain=次级实体钮 · ghost=轻量文字钮。统一 36 高。 */
export function Btn(props: {
  children: string;
  onPress?: () => void;
  variant?: "primary" | "plain" | "ghost";
  testID?: string;
  disabled?: boolean;
}) {
  const v = props.variant ?? "plain";
  const skin =
    v === "primary"
      ? "bg-primary active:opacity-90"
      : v === "ghost"
        ? "border border-transparent active:bg-accent"
        : "border border-line-soft bg-card active:bg-accent";
  const ink =
    v === "primary" ? "text-primary-foreground" : v === "ghost" ? "text-dim" : "text-foreground";
  return (
    <Button
      testID={props.testID}
      onPress={props.onPress}
      disabled={props.disabled}
      class={`h-9 flex-row items-center justify-center rounded-lg px-3.5 disabled:opacity-40 ${skin}`}
    >
      <Text class={`text-[13px] font-medium ${ink}`}>{props.children}</Text>
    </Button>
  );
}

/** 卡片面板：内容卡片与详情各栏统一用它。padding 16。 */
export function Pane(props: { children?: JSX.Element; testID?: string; class?: string }) {
  return (
    <View
      testID={props.testID}
      class={`gap-2 rounded-xl border border-border bg-card p-4 ${props.class ?? ""}`}
    >
      {props.children}
    </View>
  );
}

/** 面板小标题：左边标题（正文白色，不用金色），右边一行说明。 */
export function PaneTitle(props: { title: string; hint?: string }) {
  return (
    <View class="flex-row items-baseline justify-between gap-3">
      <Text class="text-[13px] font-semibold text-foreground">{props.title}</Text>
      {props.hint ? <Text class="text-[11px] text-dim-deep">{props.hint}</Text> : null}
    </View>
  );
}

/** 梯队徽标：S 金 / A 青 / B 银 / C 灰 / D 暗；没有数据时是安静的空档。 */
export function tierSkin(tier?: string): string {
  switch (tier) {
    case "S":
      return "bg-gold";
    case "A":
      return "bg-teal";
    case "B":
      return "bg-silver";
    case "C":
      return "bg-dim";
    case "D":
      return "bg-dim-deep";
    default:
      return "bg-muted border border-border";
  }
}

export function TierBadge(props: { tier?: string; size?: number }) {
  const s = props.size ?? 20;
  const has = !!props.tier;
  return (
    <View
      class={`items-center justify-center rounded-md ${tierSkin(props.tier)}`}
      style={{ width: s, height: s }}
    >
      <Text class={`text-[11px] font-bold ${has ? "text-primary-foreground" : "text-dim-deep"}`}>
        {props.tier || "—"}
      </Text>
    </View>
  );
}

/** 数据小卡：一个大数字 + 一行说明。 */
export function StatTile(props: { value: string; label: string; tone?: string }) {
  return (
    <View class="min-w-[120px] flex-1 gap-1 rounded-xl border border-border bg-card px-4 py-3">
      <Text class={`text-[20px] font-semibold ${props.tone ?? "text-foreground"}`}>{props.value}</Text>
      <Text class="text-[11px] text-dim-deep">{props.label}</Text>
    </View>
  );
}

/** 装备图标：圆角 6，1px 描边由外层容器画，避免硬编码颜色。 */
export function ItemIcon(props: {
  id: number | string;
  size?: number;
  testID?: string;
  /** 该英雄身上的统计，鼠标悬停时一起显示。 */
  stats?: { wr?: number | null; pr?: number | null; games?: number | null };
}) {
  const s = props.size ?? 28;
  const src = itemImgSrc(props.id);
  const tip = (
    <ItemTip id={props.id} wr={props.stats?.wr} pr={props.stats?.pr} games={props.stats?.games} />
  );
  if (!src) {
    return (
      <View
        testID={props.testID}
        class="items-center justify-center rounded-md border border-line-soft bg-muted"
        style={{ width: s, height: s }}
        tooltip={tip}
      >
        <Text class="text-[10px] text-dim-deep">?</Text>
      </View>
    );
  }
  return (
    <View
      class="overflow-hidden rounded-md border border-line-soft bg-muted"
      style={{ width: s, height: s }}
    >
      <Image
        testID={props.testID}
        src={src}
        style={{ width: s - 2, height: s - 2 }}
        accessibilityLabel={itemName(props.id)}
        tooltip={tip}
      />
    </View>
  );
}

/** 英雄头像。 */
export function ChampAvatar(props: { ch: Champ; size?: number }) {
  const s = props.size ?? 40;
  const src = IMG.champion[props.ch.id];
  if (!src) {
    return (
      <View
        class="items-center justify-center rounded-lg border border-line-soft bg-accent"
        style={{ width: s, height: s }}
      >
        <Text class="text-[13px] font-semibold text-gold">{props.ch.n.slice(0, 1)}</Text>
      </View>
    );
  }
  return (
    <View
      class="overflow-hidden rounded-lg border border-line-soft bg-muted"
      style={{ width: s, height: s }}
    >
      <Image
        src={src}
        style={{ width: s - 2, height: s - 2 }}
        accessibilityLabel={props.ch.n}
      />
    </View>
  );
}

/** 细进度条（单件胜率 / 写入进度）。 */
export function Bar(props: { ratio: number; tone?: string }) {
  const w = Math.max(4, Math.min(100, props.ratio * 100));
  return (
    <View class="h-1 overflow-hidden rounded-full bg-muted">
      <View
        class={`h-1 rounded-full ${props.tone ?? "bg-teal-dim"}`}
        style={{ width: `${w}%` }}
      />
    </View>
  );
}

/** 胜率文本：≥50% 为正向色（薄荷青），低于 50% 收敛为灰蓝，不制造警报感。 */
export function WinRate(props: { v?: number | null; testID?: string }) {
  const v = props.v;
  const low = v != null && v < 50;
  return (
    <Text
      testID={props.testID}
      class={`text-[12px] font-semibold ${low ? "text-lose" : "text-win"}`}
    >
      {v == null ? "—" : v.toFixed(1) + "%"}
    </Text>
  );
}

/** 一件装备的名字（找得到就用表里的名字）。 */
export function itemLabel(id: number | string): string {
  const m = ITEMS[String(id)];
  return m && m.n ? m.n : "未知装备";
}
