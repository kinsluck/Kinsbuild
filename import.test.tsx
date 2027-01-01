import { expect, open, test } from "nsh/test";
import { exists, readdir, readFile, unlink } from "fs/promises";
import { recommendedDirOf } from "./lib/client";

// 改成当前机器可写的临时目录即可（测试会往这里写 173 个文件再删掉）
const TMP = "C:/Users/Public/kinsbuild-import-test";

test("目录归一化：根目录 / Config / Recommended 三种输入", () => {
  expect(recommendedDirOf("D:\\Riot Games\\League of Legends")).toBe(
    "D:\\Riot Games\\League of Legends\\Config\\Global\\Recommended",
  );
  expect(recommendedDirOf("D:\\Riot Games\\League of Legends\\Config")).toBe(
    "D:\\Riot Games\\League of Legends\\Config\\Global\\Recommended",
  );
  expect(recommendedDirOf("D:/Games/LoL/Config/Global/Recommended/")).toBe(
    "D:\\Games\\LoL\\Config\\Global\\Recommended",
  );
  expect(recommendedDirOf("随便写的")).toBe(null);
  expect(recommendedDirOf("   ")).toBe(null);
});

test("写入客户端目录：173 个套装 + 账号清单", async () => {
  if (process.platform !== "windows") {
    console.log("非 Windows，跳过写盘测试");
    return;
  }
  const app = await open("./App.tsx", { width: 1180, height: 860 });
  await app.press("id:btn-import");
  await app.waitFor("id:import-sync");
  // 默认走同步到账号：本地写入是折叠的，手动展开才出现
  expect(app.shows("id:import-path")).toBe(false);
  await app.press("id:import-local-toggle");
  await app.waitFor("id:import-path");
  // 打开面板会自动探测，可能已把真实客户端路径填进去：等探测结束，再清空换成临时目录
  await app.waitFor("text:自动探测", { timeout: 20000 });
  if (app.shows("id:import-clear")) await app.press("id:import-clear");
  await app.type("id:import-path", TMP);
  expect(app.shows("id:import-dir")).toBe(true);
  await app.press("text:另存账号清单");
  await app.press("id:import-write");
  await app.waitFor("id:import-result", { timeout: 20000 });

  const dir = TMP + "\\Config\\Global\\Recommended";
  const files = await readdir(dir);
  const sets = files.filter((f) => f.endsWith("_ARAM.json"));
  expect(sets.length).toBe(173);
  expect(files.includes("ItemSets.json")).toBe(true);
  expect(await exists(dir + "\\Lissandra_ARAM.json")).toBe(true);

  const one = JSON.parse(await readFile(dir + "\\Lissandra_ARAM.json", "utf8"));
  expect(one.title).toContain("大乱斗");
  expect(one.associatedMaps).toContain(12);
  expect(one.blocks.length >= 1).toBe(true);

  const account = JSON.parse(await readFile(dir + "\\ItemSets.json", "utf8"));
  expect(Object.keys(account).length).toBe(173);
  expect(account["127"].uid.length).toBe(36);

  // 收尾：删掉写进去的文件
  for (const f of files) await unlink(dir + "\\" + f);
});
