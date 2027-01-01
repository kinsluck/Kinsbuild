import { exists, mkdir, readFile, readdir, stat, unlink, writeFile } from "fs/promises";
import process from "process";
import { makeSet, type BuildOptions, type ItemSet } from "./build";
import { D } from "./data";

/* 把套装直接同步进账号（不落盘、不用另跑脚本）。
 *
 * 走客户端自己的本地接口（LCU）：
 *   lockfile 里有 端口 / 密码 → GET 现有套装 → 合并 → PUT 回去。
 *
 * 两套传输通道，哪个通用哪个：
 *   1. fetch —— 最干净，但 LCU 是自签名证书，运行时可能拒绝；
 *   2. PowerShell —— 显式关掉证书校验，兜底。
 * 两者在 headless 测试宿主里都不可用，只能靠真机跑通。
 */

export interface LcuCreds {
  port: number;
  password: string;
  protocol: string;
  /** 凭据来自标准 lockfile，还是客户端启动日志（WeGame 版 lockfile 常是 0 字节）。 */
  source?: "lockfile" | "log";
}

/** lockfile 形如 `LeagueClient:12345:54321:AbCdEf:https`。 */
export function parseLockfile(text: string): LcuCreds | null {
  const line = text.replace(/^\uFEFF/, "").trim();
  if (!line) return null;
  const parts = line.split(":");
  if (parts.length < 5) return null;
  const port = Number(parts[2]);
  if (!port || !isFinite(port)) return null;
  const protocol = parts[4] === "http" ? "http" : "https";
  return { port, password: parts[3], protocol, source: "lockfile" };
}

/** 客户端启动日志里的 `--app-port` / `--remoting-auth-token`。
 *  WeGame 版把 lockfile 留成空文件，但每次启动都会把这些参数写进 LeagueClientUx.log。
 *  注意排除 `--riotclient-app-port` / `--riotclient-auth-token`（那是启动器的另一套凭据）。 */
export function parseLogArgs(text: string): LcuCreds | null {
  const pm = /(^|\s)--app-port=(\d+)/.exec(text);
  const tm = /(^|\s)--remoting-auth-token=([^\s"'&]+)/.exec(text);
  if (!pm || !tm) return null;
  const port = Number(pm[2]);
  if (!port || !isFinite(port)) return null;
  return { port, password: tm[2], protocol: "https", source: "log" };
}

const PS = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const CURL = "C:\\Windows\\System32\\curl.exe";
const psq = (s: string) => "'" + String(s).replace(/'/g, "''") + "'";
/** fetch / PowerShell 用的 Authorization 值。 */
const authHeader = (c: LcuCreds) => "Basic " + btoa(`riot:${c.password}`);
/** curl 的 -H 要的是完整一行 `名字: 值`，只给值会变成匿名请求 → 401 且被 -s 静默。 */
const curlAuthLine = (c: LcuCreds) => "Authorization: " + authHeader(c);

/** stderr 里挑一句能说明问题的话：优先带 "option"/"error"/"(N)" 的那行，
 *  curl 的最后一行永远是 "try 'curl --help'"，只取末行等于把真因丢掉。 */
function pickStderr(raw: string, fallback: string): string {
  const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return fallback;
  const useful = lines.find((s) => /option|unknown|error|\(\d+\)|failed|could not/i.test(s));
  return useful ?? lines[lines.length - 1];
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

/** 账号里还缺哪些套装（按 uid 对比）。 */
export function missingSets(have: ItemSet[], wants: ItemSet[]): ItemSet[] {
  const uids = new Set(have.map((s) => String(s.uid || "")));
  return wants.filter((s) => !uids.has(String(s.uid || "")));
}

async function runPs(lines: string[]): Promise<string> {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "[Net.ServicePointManager]::ServerCertificateValidationCallback = {$true}",
    "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12",
  ]
    .concat(lines)
    .join("; ");
  const r = await process.run(
    PS,
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    { timeoutMs: 30000 },
  );
  if (r.code !== 0) {
    throw new Error(pickStderr(r.stderr || "", `PowerShell 退出码 ${r.code}`));
  }
  return r.stdout;
}

/** 日志里混着 GBK 编码的中文路径，NSH 的 fs 用 utf8 严格解码会直接抛错。
 *  启动参数全是 ASCII 且在文件开头，按字节读、非 ASCII 替换成空格即可。 */
export function decodeLogAscii(raw: unknown): string {
  if (typeof raw === "string") return raw.slice(0, 32768);
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as ArrayBuffer);
  const end = Math.min(bytes.length, 32768);
  const chars: string[] = new Array(end);
  for (let i = 0; i < end; i++) {
    const b = bytes[i];
    chars[i] = b < 128 ? String.fromCharCode(b) : " ";
  }
  return chars.join("");
}

async function readLogAscii(path: string): Promise<string> {
  return decodeLogAscii(await readFile(path));
}

/** 从启动日志取凭据。日志虽被客户端持有，但只读打开是允许的（实测 Node readFile 可读）。 */
async function readCredsFromLog(root: string): Promise<LcuCreds | null> {
  const dirs = [`${root}\\LeagueClient`, `${root}\\Game\\Logs\\LeagueClient Logs`];
  const candidates: { path: string; mtime: number }[] = [];
  for (const d of dirs) {
    try {
      for (const f of await readdir(d)) {
        if (!/LeagueClientUx\.log$/i.test(f)) continue;
        const p = `${d}\\${f}`;
        try {
          const st = await stat(p);
          candidates.push({ path: p, mtime: Number(st.mtimeMs || st.mtime) });
        } catch {
          /* 忽略 */
        }
      }
    } catch {
      /* 忽略 */
    }
  }
  candidates.sort((a, b) => b.mtime - a.mtime);
  for (const c of candidates.slice(0, 3)) {
    if (Date.now() - c.mtime > 6 * 60 * 60 * 1000) break;
    try {
      const creds = parseLogArgs(await readLogAscii(c.path));
      if (creds) return creds;
    } catch {
      /* 换下一份日志 */
    }
  }
  return null;
}

/** 先读 lockfile；WeGame 等版本 lockfile 是空文件时，退回启动日志。 */
export async function readLockfile(root: string): Promise<LcuCreds | null> {
  for (const p of [`${root}\\LeagueClient\\lockfile`, `${root}\\lockfile`]) {
    if (!(await exists(p))) continue;
    try {
      const c = parseLockfile(await readFile(p, "utf8"));
      if (c) return c;
    } catch {
      /* 忽略 */
    }
  }
  return readCredsFromLog(root);
}

/** 直接问运行中的客户端：它的安装目录是什么。
 *  `/data-store/v1/install-dir` 返回 `...\LeagueClient`，上一级就是游戏根目录。 */
export async function lcuInstallDirWith(creds: LcuCreds): Promise<string | null> {
  try {
    const dir = (await lcuGet(creds, "/data-store/v1/install-dir")) as unknown;
    return typeof dir === "string" && dir.trim() ? dir.trim() : null;
  } catch {
    return null;
  }
}

export async function lcuInstallDir(root: string): Promise<string | null> {
  try {
    const creds = await readLockfile(root);
    if (!creds) return null;
    return await lcuInstallDirWith(creds);
  } catch {
    return null;
  }
}

/** 通过 PowerShell 请求（自签名证书直接放过）。 */
async function psRequest(
  c: LcuCreds,
  method: "GET" | "PUT",
  path: string,
  bodyPath?: string,
): Promise<string> {
  const url = `${c.protocol}://127.0.0.1:${c.port}${path}`;
  const lines = [
    `$b = ${psq(authHeader(c))}`,
    "$h = @{ Authorization = $b; 'Content-Type' = 'application/json' }",
    bodyPath ? `$body = [IO.File]::ReadAllText(${psq(bodyPath)}, [Text.Encoding]::UTF8)` : "$body = $null",
    method === "PUT"
      ? `$r = Invoke-RestMethod -Uri ${psq(url)} -Headers $h -Method Put -Body $body -ContentType 'application/json'`
      : `$r = Invoke-RestMethod -Uri ${psq(url)} -Headers $h -Method Get`,
    method === "PUT" ? "'ok'" : "$r | ConvertTo-Json -Depth 24 -Compress",
  ];
  return runPs(lines);
}

function parseMaybe(text: string): unknown {
  const t = (text || "").trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/** 系统自带 curl：-k 放过自签名证书，--noproxy 绕开系统代理（PowerShell 的 HTTP 栈常被代理拦住）。 */
async function curlRequest(
  c: LcuCreds,
  method: "GET" | "PUT" | "POST",
  path: string,
  bodyPath?: string,
): Promise<string> {
  const url = `${c.protocol}://127.0.0.1:${c.port}${path}`;
  const args = [
    "-sS",
    "-f", // HTTP 4xx/5xx 让 curl 非零退出，别把 401 当成空成功
    "-k",
    "--noproxy",
    "*",
    "--max-time",
    "25",
    "-H",
    curlAuthLine(c),
  ];
  if (method === "PUT" || method === "POST") {
    args.push("-X", method, "-H", "Content-Type: application/json");
    args.push("--data-binary", bodyPath ? `@${bodyPath}` : "");
  }
  args.push(url);
  const r = await process.run(CURL, args, { timeoutMs: 30000 });
  if (r.code !== 0) {
    throw new Error(pickStderr(r.stderr || "", `curl 退出码 ${r.code}`));
  }
  return r.stdout;
}

/** GET：fetch → curl → PowerShell，哪个通用哪个。 */
async function lcuGet(c: LcuCreds, path: string): Promise<unknown> {
  const url = `${c.protocol}://127.0.0.1:${c.port}${path}`;
  try {
    const r = await fetch(url, { headers: { Authorization: authHeader(c) } });
    if (r.ok) return await r.json();
  } catch {
    /* 证书 / 网络栈问题：走外部通道 */
  }
  try {
    return parseMaybe(await curlRequest(c, "GET", path));
  } catch {
    /* curl 不存在（老系统）时退回 PowerShell */
  }
  return parseMaybe(await psRequest(c, "GET", path));
}

/** PUT：fetch → curl → PowerShell（body 落临时文件，避开命令行长度限制）。 */
async function lcuPut(c: LcuCreds, path: string, body: unknown, tmpPath: string): Promise<void> {
  const url = `${c.protocol}://127.0.0.1:${c.port}${path}`;
  try {
    const r = await fetch(url, {
      method: "PUT",
      headers: { Authorization: authHeader(c), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok || r.status === 204) return;
  } catch {
    /* 同上 */
  }
  await writeFile(tmpPath, JSON.stringify(body));
  try {
    let done = false;
    try {
      await curlRequest(c, "PUT", path, tmpPath);
      done = true;
    } catch {
      /* curl 不通再试 PowerShell */
    }
    if (!done) await psRequest(c, "PUT", path, tmpPath);
  } finally {
    try {
      await unlink(tmpPath);
    } catch {
      /* 忽略 */
    }
  }
}

/**
 * POST：往账号追加单个套装（LCU 的 PUT 是全量替换且约 64KB 封顶，173 套一次写不进去；
 * POST /sets 带一个完整套装对象则是追加，实测 71→72→73 成功）。
 */
async function lcuPostSet(c: LcuCreds, path: string, set: ItemSet, tmpPath: string): Promise<void> {
  const url = `${c.protocol}://127.0.0.1:${c.port}${path}`;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { Authorization: authHeader(c), "Content-Type": "application/json" },
      body: JSON.stringify(set),
    });
    if (r.ok || r.status === 204) return;
  } catch {
    /* 走 curl */
  }
  await writeFile(tmpPath, JSON.stringify(set));
  try {
    await curlRequest(c, "POST", path, tmpPath);
  } finally {
    try {
      await unlink(tmpPath);
    } catch {
      /* 忽略 */
    }
  }
}

/** 单套追加 + 失败重试：批量写 173 套时偶发丢包，重试后基本都能补上。 */
async function postWithRetry(c: LcuCreds, path: string, set: ItemSet, tmpPath: string): Promise<void> {
  let last: unknown = null;
  for (let i = 0; i < 3; i++) {
    try {
      await lcuPostSet(c, path, set, tmpPath);
      return;
    } catch (err) {
      last = err;
      await sleep(150);
    }
  }
  const e = last as { message?: string } | null;
  throw new Error(e?.message ? e.message : String(last));
}

/** 把当前版本的套装逐个补齐到 `Game\Config\Champions\<英雄>\Recommended`。
 *  客户端生成的同名套装文件内容可能是旧版（uid 只含英雄+补丁号，内容更新时 uid 不变），
 *  所以命中同一 uid 时也要把最新内容覆盖进去；其他残留的大乱斗文件删掉；
 *  用户自己建的套装不动。 */
export async function ensureChampionDirs(root: string, opt?: BuildOptions): Promise<{ written: number; removed: number }> {
  let written = 0;
  let removed = 0;
  const base = `${root}\\Game\\Config\\Champions`;
  for (const ch of D.champs) {
    const dir = `${base}\\${ch.id}\\Recommended`;
    const want = makeSet(ch, opt);
    try {
      await mkdir(dir, { recursive: true });
    } catch {
      continue;
    }
    let files: string[] = [];
    try {
      files = await readdir(dir);
    } catch {
      continue;
    }
    let kept = false;
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const p = `${dir}\\${f}`;
      try {
        const j = JSON.parse(await readFile(p, "utf8")) as ItemSet;
        if (!OURS.test(String(j.title || ""))) continue; // 不是我们的：保留
        if (String(j.uid || "") === want.uid && !kept) {
          await writeFile(p, JSON.stringify(want, null, 2));
          kept = true;
          written++;
        } else {
          await unlink(p);
          removed++;
        }
      } catch {
        /* 坏文件别动 */
      }
    }
    if (!kept) {
      await writeFile(`${dir}\\RIOT_ItemSet_${ch.k}_ARAM.json`, JSON.stringify(want, null, 2));
      written++;
    }
  }
  return { written, removed };
}

/** 把校验过的账号套装写进 `Game\Config\ItemSets.json`（游戏内商店读的镜像）。
 *  实测客户端写完账号后要等几十秒到两分钟才刷新这个文件；
 *  不写的话，进游戏会看到旧的/不完整的列表（比如只有 38 个英雄）。
 *  accountId 缺失时沿用文件里已有的。 */
export async function writeGameMirror(
  root: string,
  sets: ItemSet[],
): Promise<boolean> {
  const p = `${root}\\Game\\Config\\ItemSets.json`;
  try {
    let accountId = 0;
    let timestamp = 0;
    try {
      const old = JSON.parse(await readFile(p, "utf8")) as { accountId?: number; timestamp?: number };
      accountId = Number(old.accountId ?? 0);
      timestamp = Number(old.timestamp ?? 0);
    } catch {
      /* 文件不存在或坏了：accountId 取不到就不写 */
    }
    if (!accountId) return false;
    await writeFile(p, JSON.stringify({ accountId, itemSets: sets, timestamp }));
    return true;
  } catch {
    return false;
  }
}

/** 读账号里现有的套装（顺便拿 accountId / summonerId）。 */
export async function fetchAccountSets(
  c: LcuCreds,
): Promise<{ accountId: number; summonerId: number; sets: ItemSet[] }> {
  const me = (await lcuGet(c, "/lol-summoner/v1/current-summoner")) as {
    accountId?: number;
    summonerId?: number;
  } | null;
  if (!me || !me.summonerId) throw new Error("读不到账号信息：客户端可能还在登录中");
  const raw = (await lcuGet(c, `/lol-item-sets/v1/item-sets/${me.summonerId}/sets`)) as unknown;
  const sets: ItemSet[] = Array.isArray(raw)
    ? (raw as ItemSet[])
    : raw && Array.isArray((raw as { itemSets?: ItemSet[] }).itemSets)
      ? ((raw as { itemSets: ItemSet[] }).itemSets as ItemSet[])
      : [];
  return { accountId: Number(me.accountId ?? 0), summonerId: Number(me.summonerId), sets };
}

/** 我们自己的套装特征：标题里带「· 大乱斗 ·」。 */
const OURS = / · 大乱斗 · /;

/**
 * 清理游戏内套装目录（`<root>\Game\Config`）。
 *
 * 游戏内商店读的是这两个地方（和客户端 UI 读的 Config\Global 不是同一个）：
 *   · Game\Config\Global\Recommended\      —— 全局套装，对每个英雄都可见
 *   · Game\Config\Champions\<英雄>\Recommended\ —— 该英雄专属
 *
 * 两个坑：
 *   1) 客户端每次同步都会在英雄目录新增一个 RIOT_ItemSet_<递增编号>.json（不覆盖），
 *      累积后进游戏就得在下拉里挑，看起来像"要手动选择"。
 *   2) Global 里会留下「新的配装方案」「空白」这类 items 为 0 的空壳，
 *      对每个英雄都显示，就是"第一页空白"。
 *
 * 做法：英雄目录只保留 uid 与当前版本一致的那一个；Global 里删掉 items=0 的空壳。
 * 只删带大乱斗标记或明确是空壳的文件，用户自己的套装不动。
 */
export async function pruneGameSets(root: string): Promise<{ removed: number }> {
  let removed = 0;
  const gameCfg = `${root}\\Game\\Config`;

  // 1) 全局空壳
  try {
    const g = `${gameCfg}\\Global\\Recommended`;
    for (const f of await readdir(g)) {
      if (!f.endsWith(".json")) continue;
      const p = `${g}\\${f}`;
      try {
        const j = JSON.parse(await readFile(p, "utf8")) as ItemSet;
        const items = (j.blocks || []).reduce((n, b) => n + ((b.items || []).length), 0);
        const noChamp = !(j.associatedChampions || []).length;
        if (items === 0 && noChamp) {
          await unlink(p);
          removed++;
        }
      } catch {
        /* 读不了就跳过 */
      }
    }
  } catch {
    /* 目录不存在 */
  }

  // 2) 每英雄只留当前版本那一套
  const want = new Map<number, string>();
  for (const ch of D.champs) want.set(ch.k, makeSet(ch).uid);

  try {
    const champRoot = `${gameCfg}\\Champions`;
    for (const dir of await readdir(champRoot)) {
      const rec = `${champRoot}\\${dir}\\Recommended`;
      let files: string[];
      try {
        files = await readdir(rec);
      } catch {
        continue;
      }
      const keep: string[] = [];
      for (const f of files) {
        if (!f.endsWith(".json")) continue;
        const p = `${rec}\\${f}`;
        try {
          const j = JSON.parse(await readFile(p, "utf8")) as ItemSet;
          const chId = Number((j.associatedChampions || [])[0] ?? 0);
          const target = chId ? want.get(chId) : undefined;
          const isOur = OURS.test(String(j.title || ""));
          // 不是我们的套装：保留（可能是用户自己建的）
          if (!isOur) {
            keep.push(p);
            continue;
          }
          // 是我们的：只有 uid 对得上当前版本才留
          if (target && String(j.uid || "") === target) {
            keep.push(p);
          } else {
            await unlink(p);
            removed++;
          }
        } catch {
          keep.push(p); // 解析失败的别乱删
        }
      }
      // 同一英雄如果留下了多个（同 uid 的重复文件），只保留一个
      const byUid = new Map<string, string[]>();
      for (const p of keep) {
        try {
          const j = JSON.parse(await readFile(p, "utf8")) as ItemSet;
          const u = String(j.uid || "");
          if (!u) continue;
          const arr = byUid.get(u) ?? [];
          arr.push(p);
          byUid.set(u, arr);
        } catch {
          /* 忽略 */
        }
      }
      for (const arr of byUid.values()) {
        if (arr.length <= 1) continue;
        // 同一 uid 的重复文件：留第一个，删其余（内容相同，无需比较时间）
        for (const p of arr.slice(1)) {
          try {
            await unlink(p);
            removed++;
          } catch {
            /* 忽略 */
          }
        }
      }
    }
  } catch {
    /* Champions 目录不存在 */
  }

  return { removed };
}

/**
 * 把 173 套装发布到游戏内商店真正读取的全局目录
 * (`<root>\Game\Config\Global\Recommended`)，并清掉里面的空壳/旧版残留。
 *
 * 社区实测做法（2026-12-23 用户验证有效）：
 *   1. 清空 Game\Config\Global\Recommended 里的文件
 *   2. 把 Game\Config\Champions\<英雄>\Recommended 里的套装 json 复制进去
 *   3. 多个英雄的 json 都放进去（靠各自文件里的 associatedChampions 区分英雄）
 *   4. 不用重启游戏，打开商店就能看到「物品套装」页签
 *
 * 注意：这个目录空了游戏里就没有配装方案按钮；也不能只放空壳。
 * 文件名用 `<英雄英文名>_ARAM.json` 避免多英雄重名（客户端自带的 RIOT_ItemSet_N 会撞号）。
 */
/**
 * 清理 `Game\Config\Global\Recommended`：把本工具的套装和空壳删掉，**不往这里写**。
 *
 * 血的教训（2026-12-23）：Global 是「全局套装」目录，放在里面的套装对**所有英雄**
 * 都可见，不按 associatedChampions 过滤。之前把 173 个英雄的套装全复制进去，
 * 结果任一英雄都能看到全部 173 套。
 *
 * 正确的分工：
 *   · 每个英雄自己的套装 → `Game\Config\Champions\<英雄>\Recommended\`（按英雄）
 *     以及账号里的套装（LCU 同步，带 associatedChampions，游戏按英雄过滤）
 *   · `Global\Recommended` → 只放真正想对所有英雄生效的通用套装；本工具不放东西
 *   · `Config\Global\Recommended`（客户端藏品页）→ 173 份，客户端 UI 读这里
 *
 * 返回的 removed 是清掉的文件数；written 恒为 0（保留字段兼容）。
 */
export async function publishGameGlobal(root: string, opt?: BuildOptions): Promise<{ written: number; removed: number }> {
  let removed = 0;
  const g = `${root}\\Game\\Config\\Global\\Recommended`;
  try {
    // 清掉空壳（items=0 且无英雄关联）和我们旧版留下的文件；用户自己建的全局套装保留
    for (const f of await readdir(g)) {
      if (!f.endsWith(".json")) continue;
      const p = `${g}\\${f}`;
      try {
        const j = JSON.parse(await readFile(p, "utf8")) as ItemSet;
        const items = (j.blocks || []).reduce((n, b) => n + ((b.items || []).length), 0);
        const noChamp = !(j.associatedChampions || []).length;
        const isOur = OURS.test(String(j.title || ""));
        if (isOur || (items === 0 && noChamp)) {
          await unlink(p);
          removed++;
        }
      } catch {
        /* 解析失败：别动 */
      }
    }
  } catch {
    /* 目录不存在：正常 */
  }
  void opt;
  return { written: 0, removed };
}

/** 明显是垃圾/空壳的套装：uid 或 title 为空（客户端在收到非法 body 时会补这种）。 */
function isJunk(s: ItemSet): boolean {
  if (!s || typeof s !== "object") return true;
  const title = String(s.title || "").trim();
  const uid = String(s.uid || "").trim();
  return title === "" || uid === "";
}

/** 合并：扔掉空壳、我们旧版本的同名套装（含跨补丁残留），再追加本次的。 */
export function mergeSets(
  existing: ItemSet[],
  ours: ItemSet[],
): { sets: ItemSet[]; replaced: number; added: number } {
  const ourUids = new Set(ours.map((s) => s.uid));
  const keep = existing.filter((s) => {
    if (!s || typeof s !== "object") return false;
    if (isJunk(s)) return false; // 空壳：清掉
    const uid = String(s.uid || "");
    const title = String(s.title || "");
    if (ourUids.has(uid)) return false; // 同一个套装：覆盖
    if (OURS.test(title)) return false; // 我们旧补丁留下的：清掉
    return true;
  });
  return { sets: keep.concat(ours), replaced: existing.length - keep.length, added: ours.length };
}

export interface SyncResult {
  ok: boolean;
  added: number;
  replaced: number;
  total: number;
  /** 写进本地 Recommended 目录的套装文件数（客户端 UI 读这里）。 */
  files?: number;
  /** 发布到 Game\Config\Global\Recommended 的套装数（游戏内商店读这里）。 */
  global?: number;
  /** 是否已把校验过的套装写进 Game\Config\ItemSets.json（游戏内直接生效）。 */
  mirror?: boolean;
  /** 补写/覆盖到 Game\Config\Champions\<英雄>\Recommended 的文件数。 */
  champs?: number;
  /** 出错时的原始信息，界面上直接显示。 */
  error?: string;
}

/**
 * 一键同步：读 lockfile → 拉现有套装 → 合并 → 写回。
 * `workDir` 放临时 payload（游戏目录下，已知可写）。
 */
export async function syncToAccount(
  root: string,
  workDir: string,
  opt?: BuildOptions,
): Promise<SyncResult> {
  const fail = (error: string): SyncResult => ({ ok: false, added: 0, replaced: 0, total: 0, error });
  const creds = await readLockfile(root);
  if (!creds) return fail("没读到 lockfile：客户端没开，或这不是客户端目录");

  const ours: ItemSet[] = D.champs.map((ch) => makeSet(ch, opt));
  try {
    const cur = await fetchAccountSets(creds);
    const path = `/lol-item-sets/v1/item-sets/${cur.summonerId}/sets`;
    // 唯一临时名：避免两次同步（或上次残留）抢同一个文件，curl 读到被删的文件会报参数错。
    const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const tmp = `${workDir}\\.aram-sync-${stamp}.tmp`;

    // PUT 是全量替换且有约 64KB 上限：只用它清掉账号里本工具生成的旧套装与空壳，
    // 保留用户自己的套装（通常很少，不会超上限）。
    const userOwned = cur.sets.filter(
      (s) => s && typeof s === "object" && !isJunk(s) && !OURS.test(String(s.title || "")),
    );
    await lcuPut(creds, path, { accountId: cur.accountId, itemSets: userOwned }, tmp);

    // 173 套用 POST 逐套追加，绕过 PUT 的体积上限。
    // 实测批量写时偶尔会漏几套（客户端忙时会丢掉个别 POST），所以写完必须回读账号校对，
    // 缺的补写，两轮之后还缺就如实报错，不能假装成功（否则游戏里就是"数据不全"）。
    let lastErr = "";
    for (const set of ours) {
      try {
        await postWithRetry(creds, path, set, tmp);
      } catch (err) {
        const e = err as { message?: string };
        lastErr = e.message ?? String(err);
      }
    }
    let account = await fetchAccountSets(creds);
    let missing = missingSets(account.sets, ours);
    for (let round = 0; round < 2 && missing.length; round++) {
      await sleep(300);
      for (const set of missing) {
        try {
          await postWithRetry(creds, path, set, tmp);
        } catch (err) {
          const e = err as { message?: string };
          lastErr = e.message ?? String(err);
        }
      }
      account = await fetchAccountSets(creds);
      missing = missingSets(account.sets, ours);
    }
    if (missing.length) {
      const names = missing.slice(0, 5).map((s) => String(s.title || "").split(" · ")[0]).join("、");
      return fail(
        `只写入了 ${ours.length - missing.length}/${ours.length} 套，还缺 ${missing.length} 套（${names}${missing.length > 5 ? "…" : ""}）。${lastErr ? "最后一次错误：" + lastErr : "再点一次「同步到账号」通常就能补齐。"}`,
      );
    }
    // 账号同步成功后，把同一份数据写进本地 Recommended 目录（覆盖，不删）。
    // 原因：客户端的「藏品 → 物品 → 物品套装」页面读的就是这个目录，
    // 上一版在这里删文件，直接导致整个套装页签消失、账号被回写成少量套装。
    let files = 0;
    try {
      await mkdir(workDir, { recursive: true });
      for (const ch of D.champs) {
        await writeFile(`${workDir}\\${ch.id}_ARAM.json`, JSON.stringify(makeSet(ch, opt), null, 2));
        files++;
      }
      // 聚合清单不是给游戏加载的，会显示成空白页，删掉
      try {
        await unlink(`${workDir}\\ItemSets.json`);
      } catch {
        /* 本来就没有 */
      }
    } catch {
      /* 目录不可写：账号已同步成功，文件只是让客户端 UI 显示 */
    }

    // 清掉游戏内目录里的旧版重复套装，并保证每个英雄目录里都有当前版本的那一份。
    // 客户端每次同步会在 Game\Config\Champions\<英雄>\Recommended 里新增一个
    // RIOT_ItemSet_<n>.json（编号递增、不覆盖），累积后进游戏就要在下拉里挑。
    await pruneGameSets(root);
    const champs = await ensureChampionDirs(root, opt);

    // 把校验过的套装直接写进 Game\Config\ItemSets.json —— 游戏内商店读的就是它。
    // 客户端自己刷新这个文件有延迟（实测几十秒到两分钟），不主动写的话，
    // 进游戏会看到旧的/不完整的列表（比如只有部分英雄）。
    const mirror = await writeGameMirror(root, account.sets);

    // 清掉误放到 Global 的全局套装（那会让所有英雄都看到同一批套装）。
    const pub = await publishGameGlobal(root, opt);

    return {
      ok: true,
      added: ours.length,
      replaced: cur.sets.length - userOwned.length,
      total: account.sets.length,
      files,
      global: pub.written,
      mirror,
      champs: champs.written,
    };
  } catch (err) {
    const e = err as { message?: string; code?: string };
    return fail(`${e.code ? e.code + ": " : ""}${e.message ?? String(err)}`);
  }
}

/** 目录里已经写了多少个套装文件。 */
export async function countWritten(dir: string): Promise<number> {
  try {
    const files = await readdir(dir);
    return files.filter((f) => f.endsWith("_ARAM.json")).length;
  } catch {
    return 0;
  }
}
