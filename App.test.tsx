import { expect, open, test } from "nsh/test";

test("首屏列出全部英雄", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 820 });
  expect(app.texts()).toContain("大乱斗出装工坊");
  expect(app.shows("text:丽桑卓")).toBe(true);
  expect(app.shows("id:card-lissandra")).toBe(true);
});

test("搜索与筛选同时生效", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 820 });
  await app.type("id:q", "丽桑卓");
  await app.waitFor("text:丽桑卓");
  expect(app.shows("id:card-lissandra")).toBe(true);
  expect(app.shows("text:亚托克斯")).toBe(false);
  // 丽桑卓是法师：再加「坦克」过滤就什么都不剩
  await app.press("text:坦克");
  expect(app.shows("text:没有匹配的英雄，换个关键词试试。")).toBe(true);
  await app.press("text:全部");
  expect(app.shows("id:card-lissandra")).toBe(true);
});

test("打开详情能看到推荐块与技能", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 820 });
  await app.type("id:q", "丽桑卓");
  await app.waitFor("id:card-lissandra");
  await app.press("id:card-lissandra");
  await app.waitFor("id:pane-core");
  expect(app.shows("text:核心三件套")).toBe(true);
  expect(app.shows("text:将写入的套装块")).toBe(true);
  expect(app.shows("text:冰霜女巫")).toBe(true);
  await app.press("id:detail-close");
  expect(app.shows("id:pane-core")).toBe(false);
});

test("设置里改推荐条数会改变块件数", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 820 });
  await app.press("text:生成设置");
  await app.waitFor("id:per-block");
  expect(app.shows("text:推荐条数")).toBe(true);
  await app.press("text:精简 5");
  expect(app.texts()).toContain("5");
  await app.press("text:收起设置");
  await app.type("id:q", "丽桑卓");
  await app.waitFor("id:card-lissandra");
  await app.press("id:card-lissandra");
  await app.waitFor("id:pane-blocks");
  // 精简后第一个块的标题从「推荐 12 件」变成「推荐 5 件」
  expect(app.texts().some((t) => t.startsWith("推荐 5 件"))).toBe(true);
  expect(app.texts().some((t) => t.startsWith("推荐 12 件"))).toBe(false);
});

test("社区俗称能搜到英雄", async () => {
  const cases: [string, string][] = [
    ["人马", "hecarim"],
    ["大虫子", "chogath"],
    ["奥巴马", "lucian"],
    ["ez", "ezreal"],
    ["石头人", "malphite"],
    ["快乐风男", "yasuo"],
  ];
  for (const [q, slug] of cases) {
    const app = await open("./App.tsx", { width: 1180, height: 860 });
    await app.type("id:q", q);
    await app.waitFor(`id:card-${slug}`, { timeout: 4000 });
    expect(app.shows(`id:card-${slug}`)).toBe(true);
  }
});

test("详情页列出俗称", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 860 });
  await app.type("id:q", "人马");
  await app.waitFor("id:card-hecarim");
  await app.press("id:card-hecarim");
  await app.waitFor("id:champ-aliases");
  expect(app.texts().some((t) => t.includes("人马"))).toBe(true);
});
