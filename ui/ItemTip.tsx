import { Image, Text, View } from "nsh";
import { Tooltip } from "nsh/base";
import { ITEMINFO, ITEMS, itemImgSrc } from "../lib/data";
import type { ItemMeta } from "../lib/types";

/** 装备的江湖俗称（社区叫法，搜索和说明里用得上）。 */
export const ITEM_ALIAS: Record<string, string> = {
  "123430": "盾书",
  "3430": "盾书",
  "6653": "大面具",
  "3147": "小面具",
  "4633": "裂隙",
  "6333": "死舞",
  "3177": "守护者刀",
  "2051": "守护者角",
  "3112": "守护者球",
  "3031": "血刃",
  "6672": "海妖",
  "3153": "破败",
  "3089": "帽子",
  "3118": "影焰",
  "4645": "影焰",
  "2504": "残疫",
  "3078": "三项",
  "3116": "书",
};

const TAG_LABEL: Record<string, string> = {
  Damage: "伤害",
  SpellDamage: "法术强度",
  AttackDamage: "攻击力",
  Health: "生命值",
  Mana: "法力值",
  Armor: "护甲",
  SpellBlock: "魔抗",
  LifeSteal: "生命偷取",
  Boots: "鞋子",
  CriticalStrike: "暴击",
  AttackSpeed: "攻速",
  CooldownReduction: "技能急速",
  HealthRegen: "生命回复",
  ManaRegen: "法力回复",
  Slow: "减速",
  NonbootsMovement: "移速",
  OnHit: "攻击特效",
  MagicResist: "魔抗",
  ArmorPenetration: "穿甲",
  SpellPenetration: "法穿",
  AbilityHaste: "急速",
  Tenacity: "韧性",
};

/** 没有人工属性文本时，用标签拼一行出来。 */
function tagsLine(m: ItemMeta): string {
  const t = (m.t || []).map((x) => TAG_LABEL[x] ?? x);
  return t.slice(0, 4).join(" · ");
}

/** 一件装备的详细卡片：价格 / 属性 / 效果 / 俗称 / 当前英雄的统计。 */
export function ItemTip(props: {
  id: number | string;
  /** 该英雄身上的统计（胜率 / 选取率 / 场次），没有就不显示这行。 */
  wr?: number | null;
  pr?: number | null;
  games?: number | null;
}) {
  const id = String(props.id);
  const m = ITEMS[id] ?? { n: "未知装备" };
  const info = ITEMINFO[id];
  const alias = ITEM_ALIAS[id];
  const effects = (info?.e ?? "").split("\n").filter((s) => s.trim() !== "");

  return (
    <Tooltip class="rounded-xl border border-line-soft bg-card p-3" placement="right" delay={180} offset={8}>
      <View style={{ width: 280 }} class="gap-2">
        {/* 标题 */}
        <View class="flex-row items-center gap-2.5">
          <View class="overflow-hidden rounded-md border border-line-soft bg-muted" style={{ width: 36, height: 36 }}>
            <Image
              src={itemImgSrc(id)}
              style={{ width: 34, height: 34 }}
              accessibilityLabel={m.n}
            />
          </View>
          <View class="flex-1 gap-0.5">
            <Text class="text-[13px] font-semibold text-foreground">{m.n}</Text>
            <Text class="text-[11px] text-dim-deep">
              {m.g ? `${m.g} 金币` : "—"}
              {alias ? ` · 俗称「${alias}」` : ""}
            </Text>
          </View>
        </View>

        {/* 属性 */}
        <Text class="text-[12px] leading-relaxed text-teal">
          {info?.s && info.s.trim() ? info.s : tagsLine(m)}
        </Text>

        {/* 效果 */}
        {effects.length ? (
          <View class="gap-1 border-t border-border pt-2">
            <Each of={effects} key={(line, i) => `${i}`}>
              {(line) => <Text class="text-[11px] leading-relaxed text-dim">{line()}</Text>}
            </Each>
          </View>
        ) : null}

        {/* 备注 / 系数 */}
        {info?.n ? <Text class="text-[11px] leading-relaxed text-dim-deep">{info.n}</Text> : null}

        {/* 该英雄的统计 */}
        {props.wr != null || props.pr != null ? (
          <View class="flex-row items-center gap-3 border-t border-border pt-2">
            {props.wr != null ? (
              <Text class="text-[11px] font-medium text-win">胜率 {props.wr.toFixed(1)}%</Text>
            ) : null}
            {props.pr != null ? <Text class="text-[11px] text-dim">选取 {props.pr.toFixed(1)}%</Text> : null}
            {props.games != null ? (
              <Text class="text-[11px] text-dim-deep">{Math.round(props.games).toLocaleString()} 局</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Tooltip>
  );
}
