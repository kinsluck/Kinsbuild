import { expect, test } from "nsh/test";
import { decodeLogAscii, mergeSets, missingSets, parseLockfile, parseLogArgs } from "./lib/lcu";
import { makeSet } from "./lib/build";
import { D } from "./lib/data";

test("lockfile 解析：正常 / 空文件 / 残缺", () => {
  const c = parseLockfile("LeagueClient:12345:54321:AbCdEf123:https");
  expect(c).not.toBe(null);
  expect(c!.port).toBe(54321);
  expect(c!.password).toBe("AbCdEf123");
  expect(c!.protocol).toBe("https");
  // 客户端没开时 lockfile 是空的
  expect(parseLockfile("")).toBe(null);
  expect(parseLockfile("   ")).toBe(null);
  expect(parseLockfile("LeagueClient:1:2")).toBe(null);
});

test("启动日志解析：WeGame 版 lockfile 为空时的兜底", () => {
  const c = parseLogArgs(
    "Command line arguments: --riotclient-auth-token=WRONG --riotclient-app-port=34442 " +
      "--remoting-auth-token=v9-AbCd1234 --app-port=34611 --install-directory=F:\\Games\\League",
  );
  expect(c).not.toBe(null);
  expect(c!.port).toBe(34611);
  expect(c!.password).toBe("v9-AbCd1234");
  expect(c!.protocol).toBe("https");
  expect(c!.source).toBe("log");
  // 只有启动器参数时不能当成客户端凭据
  expect(parseLogArgs("--riotclient-app-port=34442 --riotclient-auth-token=X")).toBe(null);
  expect(parseLogArgs("")).toBe(null);
});

test("日志含 GBK 字节时仍能取到启动参数（NSH utf8 严格解码会抛错）", () => {
  const head = "Command line arguments: --riotclient-app-port=34442 ";
  const tail = " --remoting-auth-token=v9-AbCd1234 --app-port=34611";
  const bytes = new Uint8Array(head.length + 6 + tail.length);
  for (let i = 0; i < head.length; i++) bytes[i] = head.charCodeAt(i);
  // 模拟 GBK 中文路径的非法 UTF-8 字节
  bytes.set([0xd3, 0xae, 0xd6, 0xb0, 0xc1, 0xaa], head.length);
  for (let i = 0; i < tail.length; i++) bytes[head.length + 6 + i] = tail.charCodeAt(i);
  const c = parseLogArgs(decodeLogAscii(bytes));
  expect(c).not.toBe(null);
  expect(c!.port).toBe(34611);
  expect(c!.password).toBe("v9-AbCd1234");
});

test("合并账号套装：覆盖同名、清掉旧补丁、保留别人的", () => {
  const ours = [makeSet(D.champs[0]), makeSet(D.champs[1])];
  const existing = [
    { uid: ours[0].uid, title: "同名旧版" } as never,
    { uid: "old-patch-uid", title: `${D.champs[2].n} · 大乱斗 · 99.1` } as never,
    { uid: "user-own", title: "我自己的套装" } as never,
  ];
  const r = mergeSets(existing, ours);
  // 只留用户自己的 + 两套新的
  expect(r.sets.length).toBe(3);
  expect(r.added).toBe(2);
  expect(r.replaced).toBe(2);
  expect(r.sets.some((s) => s.uid === "user-own")).toBe(true);
});

test("合并时清掉空壳套装（客户端收到非法 body 会补 uid/title 为空的默认套装）", () => {
  const ours = [makeSet(D.champs[0])];
  const existing = [
    { uid: "", title: "", associatedChampions: [], associatedMaps: [], blocks: [] } as never,
    { uid: "real-user", title: "我的真套装" } as never,
  ];
  const r = mergeSets(existing, ours);
  expect(r.sets.some((s) => String(s.uid || "") === "")).toBe(false);
  expect(r.sets.some((s) => s.uid === "real-user")).toBe(true);
  expect(r.added).toBe(1);
});

test("回读校对：按 uid 找出账号里还缺的套装", () => {
  const wants = D.champs.slice(0, 5).map((c) => makeSet(c));
  // 账号里只写进去了前 3 套
  const have = wants.slice(0, 3);
  const miss = missingSets(have, wants);
  expect(miss.length).toBe(2);
  expect(miss[0].uid).toBe(wants[3].uid);
  // 全齐时返回空
  expect(missingSets(wants, wants).length).toBe(0);
});
