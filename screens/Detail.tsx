import { computed, Image, Scroll, Text, View } from "nsh";
import type { JSX } from "nsh";
import {
  AUGMETA,
  CHAUG,
  D,
  champBySlug,
  itemName,
  SKILLS,
  TAGS,
  akOf,
  aliasesOf,
  augMetaIcon,
  stats101,
} from "../lib/data";
import { buildBlocks, coreTrio, overrideOf } from "../lib/build";
import { options, selected } from "../lib/store";
import type { BuildBlock, Champ } from "../lib/types";
import { Bar, Btn, ChampAvatar, ItemIcon, Pane, PaneTitle, TierBadge, WinRate } from "../ui/kit";

/** 伤害类型：按 出装库 实际流派判断（比原始数据里的 d 字段可靠）。 */
function dmgLabel(ch: Champ): string {
  const ak = akOf(ch);
  const keys = ak ? ak.builds.arch.map((a) => a.key) : [];
  if (keys.indexOf("ap") >= 0) return "法系";
  if (keys.some((k) => k === "crit" || k === "lethality" || k === "ad")) return "物理";
  return ch.d === "ap" ? "法系" : ch.d === "ad" ? "物理" : "混合";
}

/** 出装库 的流派键 → 中文。 */
function archName(key: string): string {
  const m: Record<string, string> = {
    ap: "法系", crit: "暴击", bruiser: "战士", tank: "坦克",
    lethality: "穿甲", on_hit: "攻速特效", utility: "功能", ad: "物理", hybrid: "混伤",
  };
  return m[key] ?? key;
}

function comma(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const AUG_LABEL: Record<string, { name: string; tone: string }> = {
  P: { name: "棱彩", tone: "text-prism" },
  G: { name: "黄金", tone: "text-gold-aug" },
  S: { name: "白银", tone: "text-silver" },
};

/** 一件装备 + 名字 + 右侧数值。 */
function ItemLine(props: {
  id: number | string;
  right: string;
  ratio?: number;
  stats?: { wr?: number | null; pr?: number | null; games?: number | null };
  testID?: string;
}) {
  return (
    <View class="flex-row items-center gap-3 py-1.5">
      <ItemIcon id={props.id} size={28} stats={props.stats} testID={props.testID} />
      <View class="flex-1 gap-1.5">
        <Text class="truncate text-[13px] text-foreground">{itemName(props.id)}</Text>
        {props.ratio == null ? null : <Bar ratio={props.ratio} />}
      </View>
      <Text class="text-[11px] text-dim">{props.right}</Text>
    </View>
  );
}

function BlockView(props: { block: BuildBlock }) {
  return (
    <View class="gap-2 rounded-lg border border-border bg-muted p-3">
      <View class="flex-row items-baseline justify-between gap-2">
        <Text class="flex-1 text-[12px] text-gold-light">{props.block.type}</Text>
        <Text class="text-[11px] text-dim-deep">{props.block.items.length} 件</Text>
      </View>
      <View class="flex-row flex-wrap gap-1.5">
        <Each of={props.block.items} key={(id) => String(id)}>
          {(id) => <ItemIcon id={id()} size={32} />}
        </Each>
      </View>
    </View>
  );
}

function Panel(props: { slug: () => string; onCopy: () => void }) {
  const ch = computed<Champ | undefined>(() => champBySlug(props.slug()));
  const blocks = computed<BuildBlock[]>(() => {
    const c = ch();
    return c ? buildBlocks(c, options()) : [];
  });
  /** 出装库 数据（权重最高），没有就退回备用统计。 */
  const ak = computed(() => {
    const c = ch();
    return c ? akOf(c) : undefined;
  });
  /** 手订出装（有就在套装块上方标出来）。 */
  const ov = computed(() => {
    const c = ch();
    return c ? overrideOf(c) : undefined;
  });
  /** 核心三件套（第一套推荐）——封面用的也是这一份，保证两边一致。 */
  const trio = computed(() => {
    const c = ch();
    return c ? coreTrio(c, options()) : null;
  });
  const itemRows = computed(() => {
    const c = ch();
    if (!c) return [] as { id: string; wr: number; n: number }[];
    const a = ak();
    const ovNow = ov();
    if (a && a.items.length) {
      let rows = a.items;
      // 手订独占（比如塞拉斯只要暴击流）：只留这套用到的件，别把坦克/法系的摆出来
      if (ovNow && ovNow.exclusive) {
        const allow = new Set<string>(
          [ovNow.guard, ...ovNow.lead, ovNow.boots, ...(ovNow.then ?? []), ...(ovNow.spare ?? [])]
            .filter((x) => !!x)
            .map((x) => String(x)),
        );
        const only = rows.filter((i) => allow.has(String(i.id)));
        if (only.length >= 3) rows = only;
      }
      return rows
        .slice(0, 10)
        .map((i) => ({ id: String(i.id), wr: i.wr * 100, n: i.n }));
    }
    const s = stats101(c);
    const ids = Object.keys(s);
    if (ids.length) {
      ids.sort((a2, b) => s[b][1] - s[a2][1]);
      return ids.slice(0, 10).map((id) => ({ id, wr: s[id][0], n: s[id][1] }));
    }
    return (c.items || []).slice(0, 10).map((r) => ({ id: String(r[0]), wr: r[2] || 0, n: r[3] || 0 }));
  });
  const itemMax = computed(() => {
    const rows = itemRows();
    return rows.length ? Math.max(...rows.map((r) => r.n || 0), 1) : 1;
  });
  const augTiers = computed(() => {
    const c = ch();
    if (!c) return [] as { key: string; rows: [number, number][] }[];
    const rec = CHAUG[String(c.k)] || CHAUG[c.id];
    if (!rec) return [];
    return (["P", "G", "S"] as const)
      .filter((k) => (rec[k] || []).length > 0)
      .map((k) => ({ key: k, rows: (rec[k] || []).slice(0, 5) }));
  });
  const skills = computed(() => {
    const c = ch();
    return c ? SKILLS[c.id] || [] : [];
  });

  return (
    <View class="absolute inset-0 bg-background">
      {/* 顶栏：返回在左，主操作在右 */}
      <View class="border-b border-border">
        <View style={{ maxWidth: 920, width: "100%", alignSelf: "center", paddingHorizontal: 20 }} class="flex-row items-center gap-3 py-3">
        <Btn testID="detail-close" variant="ghost" onPress={() => selected.set(null)}>返回</Btn>
        <If when={ch()} else={<Text class="text-[13px] text-dim">载入中…</Text>}>
          {(c) => (
            <View class="min-w-0 flex-1 flex-row items-center gap-3">
              <ChampAvatar ch={c()} size={44} />
              <View class="min-w-0 flex-1 gap-1">
                <View class="flex-row items-baseline gap-2">
                  <Text class="text-[18px] font-semibold text-foreground">{c().n}</Text>
                  <Text class="text-[12px] text-dim">{c().ti ?? ""}</Text>
                </View>
                <View class="flex-row flex-wrap items-center gap-x-2">
                  <Text class="text-[12px] text-dim-deep">
                    {c().t.map((t) => TAGS[t] ?? t).join(" · ")} · {dmgLabel(c())}
                  </Text>
                  <If when={aliasesOf(c()).length > 0}>
                    <Text testID="champ-aliases" class="text-[12px] text-gold">
                      俗称 {aliasesOf(c()).join("、")}
                    </Text>
                  </If>
                </View>
              </View>
            </View>
          )}
        </If>
        <Btn testID="detail-copy" variant="primary" onPress={props.onCopy}>复制套装 JSON</Btn>
        </View>
      </View>

      <Scroll testID="detail-scroll" class="flex-1">
        <View style={{ padding: 16, gap: 12, maxWidth: 920, width: "100%", alignSelf: "center" }}>
          {/* 对局数据 + 核心三件套 */}
          <View class="flex-row flex-wrap gap-3">
            <View class="min-w-[260px] flex-1">
              <Pane testID="pane-games">
                <PaneTitle title="对局数据" hint="召唤师技能组合" />
                <If when={ch()} else={<View />}>
                  {(c) => (
                    <View class="gap-1">
                      <Each of={c().spells ?? []} key={(sp, i) => `sp-${i}`}>
                        {(sp) => (
                          <View class="flex-row items-center justify-between py-1">
                            <Text class="text-[13px] text-foreground">{sp().s.join(" + ")}</Text>
                            <Text class="text-[11px] text-dim">
                              {(sp().p ?? 0).toFixed(1)}% · {Math.round(sp().g)} 场
                            </Text>
                          </View>
                        )}
                      </Each>
                      <View class="mt-1 flex-row items-center gap-2 border-t border-border pt-2">
                        <Text class="w-8 text-[11px] text-dim-deep">加点</Text>
                        <Text class="text-[12px] text-foreground">{c().skill?.o ?? "—"}</Text>
                      </View>
                      <View class="flex-row items-center gap-2">
                        <Text class="w-8 text-[11px] text-dim-deep">主升</Text>
                        <Text class="text-[12px] text-foreground">
                          {(c().skill?.n ?? []).join(" > ") || "—"}
                        </Text>
                      </View>
                    </View>
                  )}
                </If>
              </Pane>
            </View>

            <View class="min-w-[260px] flex-1">
              <Pane testID="pane-core">
                <PaneTitle title="核心三件套" hint="第一套推荐" />
                <If when={trio()} else={<View />}>
                  {(t) => (
                    <View class="gap-2">
                      <View class="flex-row items-center gap-2">
                        <Each of={t().ids} key={(id) => String(id)}>
                          {(id) => <ItemIcon id={id()} size={34} />}
                        </Each>
                        <View class="flex-1" />
                        <If when={t().wr != null}>
                          <WinRate v={t().wr} />
                        </If>
                        <If when={(t().pr ?? 0) > 0}>
                          <Text class="text-[11px] text-dim">{(t().pr ?? 0).toFixed(1)}%</Text>
                        </If>
                      </View>
                      <Text class="text-[11px] leading-relaxed text-dim">
                        {t().ids.map((id) => itemName(id)).join(" → ")}
                      </Text>
                    </View>
                  )}
                </If>
              </Pane>
            </View>
          </View>

          {/* 出装库 评级与流派 */}
          <If when={ak()}>
            {(a) => (
              <Pane testID="pane-rating">
                <PaneTitle title="强度评级" hint="综合胜率 · 出场率 · 样本量" />
                <View class="flex-row flex-wrap items-center gap-3">
                  <TierBadge tier={a().tier} size={24} />
                  <Text class="text-[12px] text-foreground">第 {a().rank ?? "—"} 名</Text>
                  <Text testID="ak-wr" class={`text-[12px] font-semibold ${((a().st.winRate ?? 0) * 100) >= 50 ? "text-win" : "text-lose"}`}>
                    胜率 {((a().st.winRate ?? 0) * 100).toFixed(1)}%
                  </Text>
                  <Text class="text-[12px] text-dim">
                    选取 {((a().st.pickRate ?? 0) * 100).toFixed(1)}%
                  </Text>
                  <Text class="text-[12px] text-dim">
                    {comma(a().st.sampleCount ?? 0)} 局
                  </Text>
                </View>
                <View class={ov() && ov()!.exclusive ? "hidden" : "gap-2 pt-1"}>
                  <Text class="text-[11px] text-dim-deep">流派（按出场率）</Text>
                  <Each of={a().builds.arch} key={(x) => x.key}>
                    {(x) => (
                      <View class="gap-1 border-t border-border pt-2">
                        <View class="flex-row items-center gap-2">
                          <Text class="w-[60px] text-[12px] text-foreground">{archName(x().key)}</Text>
                          <Text class="text-[11px] text-dim">
                            选取 {((x().pr ?? 0) * 100).toFixed(1)}% · 胜率 {((x().wr ?? 0) * 100).toFixed(1)}%
                          </Text>
                        </View>
                        <View class="flex-row flex-wrap items-center gap-1.5">
                          <Each of={x().profiles[0] ? x().profiles[0].set : []} key={(id) => String(id)}>
                            {(id) => <ItemIcon id={id()} size={22} />}
                          </Each>
                          <Text class="flex-1 truncate text-[11px] text-dim">
                            {x().profiles[0] ? x().profiles[0].set.map((id) => itemName(id)).join(" + ") : ""}
                          </Text>
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
                <If when={!!(a().builds.arch[0].profiles[0]?.routes[0]) && !(ov() && ov()!.exclusive)}>
                  {() => (
                    <View class="gap-1 border-t border-border pt-2">
                      <Text class="text-[11px] text-dim-deep">最热购买顺序</Text>
                      <Text class="text-[12px] leading-relaxed text-foreground">
                        {(a().builds.arch[0].profiles[0].routes[0].order || [])
                          .map((id) => itemName(id))
                          .join(" → ")}
                      </Text>
                    </View>
                  )}
                </If>
              </Pane>
            )}
          </If>

          {/* 单件装备胜率 */}
          <Pane testID="pane-items">
            <PaneTitle title="单件装备胜率" hint={ak() ? "胜率 · 场次" : "单件统计"} />
            <Each of={itemRows()} key={(r) => r.id}>
              {(r) => (
                <ItemLine
                  testID={`row-item-${r().id}`}
                  id={r().id}
                  ratio={Math.max(0.04, Math.min(1, r().n / itemMax()))}
                  right={`${r().wr.toFixed(1)}% · ${comma(r().n)} 局`}
                  stats={{ wr: r().wr, games: r().n }}
                />
              )}
            </Each>
            <If when={itemRows().length === 0}>
              <Text class="text-[12px] text-dim-deep">这名英雄暂无单件统计。</Text>
            </If>
          </Pane>

          {/* 海克斯 */}
          <Pane testID="pane-aug">
            <PaneTitle title="适配海克斯" hint="该英雄选取率前 5 · 括号内为全局胜率" />
            <If when={augTiers().length > 0} else={<Text class="text-[12px] text-dim-deep">这名英雄暂无海克斯样本。</Text>}>
              <View class="gap-2">
                <Each of={augTiers()} key={(t) => t.key}>
                  {(t) => (
                    <View class="flex-row flex-wrap items-center gap-1.5">
                      <Text class={`w-8 text-[11px] ${AUG_LABEL[t().key].tone}`}>
                        {AUG_LABEL[t().key].name}
                      </Text>
                      <Each of={t().rows} key={(r) => String(r[0])}>
                        {(r) => (
                          <View class="flex-row items-center gap-1.5 rounded-lg border border-border bg-muted px-2 py-1">
                            <If when={AUGMETA[String(r()[0])]} else={<View />}>
                              {(meta) => (
                                <View class="flex-row items-center gap-1.5">
                                  <Image
                                    src={augMetaIcon(String(r()[0]))}
                                    style={{ width: 20, height: 20, borderRadius: 4 }}
                                  />
                                  <Text class="text-[12px] text-foreground">{meta()[0]}</Text>
                                  <Text class="text-[10px] text-dim-deep">
                                    {r()[1].toFixed(1)}% · {Number(meta()[2] ?? 0).toFixed(1)}%
                                  </Text>
                                </View>
                              )}
                            </If>
                          </View>
                        )}
                      </Each>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </Pane>

          {/* 技能 */}
          <Pane testID="pane-skills">
            <PaneTitle title="技能详情" hint="括号内是分等级数值" />
            <If when={skills().length > 0} else={<Text class="text-[12px] text-dim-deep">暂无技能数据。</Text>}>
              <View class="gap-3">
                <Each of={skills()} key={(s, i) => `sk-${i}`}>
                  {(s) => (
                    <View class="flex-row gap-3">
                      <View class="h-7 w-7 items-center justify-center rounded-md border border-line-soft bg-accent">
                        <Text class="text-[11px] font-semibold text-gold">{s().k}</Text>
                      </View>
                      <View class="flex-1 gap-1">
                        <View class="flex-row items-baseline gap-2">
                          <Text class="text-[13px] font-medium text-foreground">{s().n}</Text>
                          {s().cd ? <Text class="text-[11px] text-dim-deep">CD {s().cd}</Text> : null}
                          {s().c ? <Text class="text-[11px] text-dim-deep">蓝 {s().c}</Text> : null}
                        </View>
                        <Text class="text-[12px] leading-relaxed text-dim">{s().d}</Text>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </Pane>

          {/* 套装块 */}
          <Pane testID="pane-blocks">
            <PaneTitle title="将写入的套装块" hint={`${blocks().length} 块 · 游戏内以按钮形式列出`} />
            <If when={ov()}>
              {(o) => (
                <Text testID="champ-override" class="text-[11px] leading-relaxed text-gold">
                  手订 · {o().note ?? "前三件由 data/OVERRIDES.json 指定"}
                </Text>
              )}
            </If>
            <View class="gap-2">
              <Each of={blocks()} key={(b, i) => `blk-${i}`}>
                {(b) => <BlockView block={b()} />}
              </Each>
            </View>
          </Pane>

          {/* 一行版本信息，替代每栏零碎的 hint 和底部技术说明 */}
          <Text class="pt-1 text-center text-[11px] text-dim-deep">
            数据版本 {D.patch} · 离线统计
          </Text>
        </View>
      </Scroll>
    </View>
  );
}

export function Detail(props: { onCopy: () => void }) {
  return (
    <If when={selected() != null}>
      {() => <Panel slug={() => selected() ?? ""} onCopy={props.onCopy} />}
    </If>
  );
}
