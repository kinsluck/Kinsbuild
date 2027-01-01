import { expect, test } from "nsh/test";
import { detectInstalls, normalizePath, recommendedDirOf, rootFromExePath } from "./lib/client";

test("从 exe / 卸载程序路径反推游戏根目录", () => {
  // 客户端进程
  const a = rootFromExePath("F:\\wegay\\WeGameApps\\英雄联盟\\LeagueClient\\LeagueClientUx.exe");
  expect(a.length).toBe(1);
  expect(a[0]).toBe("F:\\wegay\\WeGameApps\\英雄联盟");
  // 游戏本体进程
  const b = rootFromExePath("F:\\wegay\\WeGameApps\\英雄联盟\\Game\\League of Legends.exe");
  expect(b[0]).toBe("F:\\wegay\\WeGameApps\\英雄联盟");
  // 卸载程序（可能带参数、引号）
  const c = rootFromExePath('"F:\\wegay\\WeGameApps\\英雄联盟\\英雄联盟卸载.exe" /S');
  expect(c[0]).toBe("F:\\wegay\\WeGameApps\\英雄联盟");
  // 目录本身（LCU 返回 ...\LeagueClient）
  const d = rootFromExePath("F:\\wegay\\WeGameApps\\英雄联盟\\LeagueClient");
  expect(d[0]).toBe("F:\\wegay\\WeGameApps\\英雄联盟");
  // Game 子目录不该被当成根
  const e = rootFromExePath("F:\\wegay\\WeGameApps\\英雄联盟\\Game");
  expect(e[0]).toBe("F:\\wegay\\WeGameApps\\英雄联盟");
  // 非法输入
  expect(rootFromExePath("").length).toBe(0);
});

test("路径归一化：混合斜杠、.. 段、末尾斜杠", () => {
  expect(normalizePath("f:/wegay/wegameapps/英雄联盟/riot client/../LeagueClient/")).toBe(
    "F:\\wegay\\wegameapps\\英雄联盟\\LeagueClient",
  );
  expect(normalizePath("D:\\a\\b\\")).toBe("D:\\a\\b");
  expect(recommendedDirOf("F:\\wegay\\wegameapps\\英雄联盟\\LeagueClient")).toBe(
    "F:\\wegay\\wegameapps\\英雄联盟\\Config\\Global\\Recommended",
  );
});

test("从 Riot 的安装登记里探测到客户端（不用扫盘）", async () => {
  const list = await detectInstalls();
  console.error("DETECTED: " + JSON.stringify(list));
  expect(list.length >= 1).toBe(true);
  expect(list[0].from).toBe("riot");
  expect(list[0].root.toLowerCase()).toContain("英雄联盟");
  expect(list[0].recommended.endsWith("Config\\Global\\Recommended")).toBe(true);
});
