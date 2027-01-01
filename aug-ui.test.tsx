import { expect, open, test } from "nsh/test";

test("海克斯排行：入口打开、列表与详情", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 820 });
  await app.press("id:btn-augments");
  await app.waitFor("id:aug-row-windspeaker-s-blessing");
  expect(app.shows("id:aug-row-draw-your-sword")).toBe(true);
  expect(app.shows("text:海克斯效果")).toBe(false);

  // 打开详情
  await app.press("id:aug-row-windspeaker-s-blessing");
  await app.waitFor("text:海克斯效果");
  expect(app.shows("text:最佳适配英雄")).toBe(true);
  expect(app.texts()).toContain("明烛");
});
