import { expect, test } from "nsh/test";
import { AUGMENTS, AUGMETA2, AUGIMG, augmentImgSrc, augmentBySlug } from "./lib/data";

test("海克斯数据完整：240 个、字段齐全、排名连续", () => {
  expect(AUGMENTS.length).toBe(240);
  expect(AUGMETA2.patch).toBe("16.23");
  // 末尾 6 条（鞭挞/冰雪爆裂等）官网本身无统计，允许空梯队/零胜率。
  for (let i = 0; i < AUGMENTS.length - 6; i++) {
    const a = AUGMENTS[i];
    expect(a.r).toBe(i + 1);
    expect(a.k.length).toBeGreaterThan(0);
    expect(a.n.length).toBeGreaterThan(0);
    expect(a.t).toMatch(/^[SABCD]$/);
    expect(a.w).toBeGreaterThan(0);
    expect(a.p).toBeGreaterThanOrEqual(0);
    // 少数强化没有阶段标注，官网本身如此
    expect(["prismatic", "gold", "silver"]).toContain(a.ra);
  }
  expect(AUGMENTS.every((a) => a.r === AUGMENTS.indexOf(a) + 1)).toBe(true);
});

test("图标都在离线表里", () => {
  let ok = 0;
  for (const a of AUGMENTS) {
    if (a.ic && augmentImgSrc(a)) ok++;
  }
  expect(ok).toBe(AUGMENTS.length);
  expect(Object.keys(AUGIMG).length).toBeGreaterThan(100);
});

test("slug 可反查，顶部强化数据正确", () => {
  const first = augmentBySlug("windspeaker-s-blessing");
  expect(first).toBeDefined();
  expect(first!.n).toBe("风语者的祝福");
  expect(first!.w).toBeGreaterThan(55);
  expect(augmentBySlug("no-such-augment")).toBeUndefined();
});

test("详情有效果说明与适配英雄", () => {
  const withEffect = AUGMENTS.filter((a) => a.e && a.e.length > 3);
  const withHero = AUGMENTS.filter((a) => a.h && a.h.length > 0);
  expect(withEffect.length).toBeGreaterThan(200);
  expect(withHero.length).toBeGreaterThan(200);
  const first = AUGMENTS[0];
  expect(first.e).toContain("治疗");
  expect(first.h![0].w).toBeGreaterThan(50);
});
