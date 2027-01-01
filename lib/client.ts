import { mkdir, exists, readFile, readdir, stat, unlink, writeFile } from "fs/promises";
import process from "process";
import { D } from "./data";
import { makeAccountFile, makeSet, type BuildOptions } from "./build";
import { ensureChampionDirs, lcuInstallDir, lcuInstallDirWith, parseLogArgs, publishGameGlobal, writeGameMirror } from "./lcu";

/* 把套装写进客户端目录。
 *
 * 探测优先级（从准到糊）：
 *   1. C://ProgramData//Riot Games\RiotClientInstalls.json —— Riot 启动器和 WeGame 版都会在这里登记，
 *      这是唯一「不用扫盘」就能拿到真实安装路径的来源；
 *   2. C://ProgramData//Riot Games\Metadata\*.product_settings.yaml 里的 install_location；
 *   3. 盘符 × 常见目录兜底扫描。
 * 另外用 <根>\LeagueClient\lockfile 有没有内容判断客户端是否正在运行
 * （运行时里面是 pid/端口/密码，不是空文件）。 */

const RIOT_INSTALLS = "C:\\ProgramData\\Riot Games\\RiotClientInstalls.json";
const RIOT_METADATA = [
  "C:\\ProgramData\\Riot Games\\Metadata\\league_of_legends.live\\league_of_legends.live.product_settings.yaml",
  "C:\\ProgramData\\Riot Games\\Metadata\\league_of_legends.live\\.product_settings.yaml",
];

/** 把 / 与 \ 混用、含 . 和 .. 的段、末尾斜杠统一成 Windows 规范形式。 */
export function normalizePath(input: string): string {
  const raw = input.trim().replace(/[\\/]+/g, "\\");
  if (!raw) return "";
  const drive = /^[a-zA-Z]:/.exec(raw);
  const parts = raw.split("\\");
  const out: string[] = [];
  const start = drive ? 1 : 0;
  if (drive) out.push(drive[0][0].toUpperCase() + ":");
  for (let i = start; i < parts.length; i++) {
    const seg = parts[i];
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (out.length > (drive ? 1 : 0)) out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join("\\");
}

/** 用户可能给的是游戏根目录、LeagueClient 目录、Config 目录，或已经是 Recommended 目录。 */
export function recommendedDirOf(input: string): string | null {
  // 统一成单反斜杠；用户常从网页/资源管理器粘出混合斜杠，也常粘出 …\LeagueClient
  const p = normalizePath(input);
  if (!p) return null;
  if (/^[a-zA-Z]:\\/.test(p) === false) return null;
  if (/\\LeagueClient$/i.test(p)) {
    return p.replace(/\\LeagueClient$/i, "") + "\\Config\\Global\\Recommended";
  }
  if (/\\Config\\Global\\Recommended$/i.test(p)) return p;
  if (/\\Config\\Global$/i.test(p)) return p + "\\Recommended";
  if (/\\Config$/i.test(p)) return p + "\\Global\\Recommended";
  return p + "\\Config\\Global\\Recommended";
}

/** 输入的是不是「看起来像客户端目录」。 */
export function looksLikeClientPath(input: string): boolean {
  const p = input.trim().replace(/\//g, "\\").toLowerCase();
  return p.includes("league") || p.includes("英雄联盟") || p.endsWith("recommended");
}

const PS = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";

const DRIVES = "CDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const SUBDIRS = [
  "Riot Games\\League of Legends",
  "Program Files\\Riot Games\\League of Legends",
  "Program Files (x86)\\Riot Games\\League of Legends",
  "WeGameApps\\英雄联盟",
  "wegay\\WeGameApps\\英雄联盟",
  "WeGame\\英雄联盟",
  "腾讯游戏\\英雄联盟",
  "网络游戏\\英雄联盟",
  "Games\\英雄联盟",
  "游戏\\英雄联盟",
  "英雄联盟",
];

export type InstallFrom = "process" | "lcu" | "registry" | "cache" | "riot" | "metadata" | "scan";

export interface Install {
  root: string;
  recommended: string;
  /** Recommended 目录是否已存在（否则写入时创建）。 */
  ready: boolean;
  /** 客户端此刻是否在运行（lockfile 有内容）。 */
  running: boolean;
  /** 路径来源，界面上告诉用户一句。 */
  from: InstallFrom;
}

/** 从 exe / 安装目录反推游戏根目录候选。
 *  `...\LeagueClient\LeagueClientUx.exe` → 上一级；
 *  `...\Game\League of Legends.exe` → 上一级；
 *  卸载程序路径、MuiCache 里的 exe、`...\LeagueClient` 目录都兼容。 */
export function rootFromExePath(input: string): string[] {
  let p = String(input || "").trim();
  if (!p) return [];
  if (p.startsWith('"')) {
    const j = p.indexOf('"', 1);
    if (j > 1) p = p.slice(1, j);
  } else {
    const exeMatch = /^(.+?\.exe)(\s|$)/i.exec(p);
    if (exeMatch) p = exeMatch[1];
  }
  p = p.replace(/^"+|"+$/g, "");
  const n = normalizePath(p);
  if (!n) return [];
  const out: string[] = [];
  const push = (d: string) => {
    if (d && !out.includes(d)) out.push(d);
  };
  if (/\.exe$/i.test(n)) {
    const dir = n.replace(/\\[^\\]+$/i, "");
    // ...\LeagueClient\LeagueClientUx.exe / ...\Game\League of Legends.exe → 只取上一级根
    if (/\\(LeagueClient|Game)$/i.test(dir)) push(dir.replace(/\\(LeagueClient|Game)$/i, ""));
    else push(dir);
  } else {
    if (/\\(LeagueClient|Game)$/i.test(n)) push(n.replace(/\\(LeagueClient|Game)$/i, ""));
    else push(n);
  }
  return out;
}

/** 一次 PowerShell 查完：运行中进程路径 / 命令行 / 卸载注册表 / MuiCache。
 *  输出每行 `类别|值`，P=进程路径 L=命令行 R=注册表 U=卸载命令 C=系统运行记录。 */
async function systemProbeLines(): Promise<string[]> {
  if (typeof process === "undefined" || !process.run) return [];
  const script = [
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8",
    "$ErrorActionPreference='SilentlyContinue'",
    "Get-CimInstance Win32_Process -Filter \"Name='LeagueClientUx.exe' OR Name='LeagueClient.exe' OR Name='League of Legends.exe'\" | ForEach-Object { if ($_.ExecutablePath) { 'P|' + $_.ExecutablePath }; if ($_.CommandLine) { 'L|' + $_.CommandLine } }",
    "$roots=@('HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall')",
    "foreach($r in $roots){ Get-ChildItem $r | ForEach-Object { $p=Get-ItemProperty $_.PSPath; if ($p.DisplayName -match '英雄联盟|League of Legends') { if ($p.InstallSource) { 'R|' + $p.InstallSource }; if ($p.InstallLocation) { 'R|' + $p.InstallLocation }; if ($p.UninstallString) { 'U|' + $p.UninstallString } } } }",
    "$k='HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache'",
    "$m=Get-ItemProperty $k; if ($m) { $m.PSObject.Properties | Where-Object { $_.Name -match 'LeagueClientUx\\.exe|League of Legends\\.exe|LeagueClient\\.exe' } | ForEach-Object { 'C|' + ($_.Name -replace '\\.(FriendlyAppName|ApplicationCompany)$','') } }",
  ].join("; ");
  try {
    const r = await process.run(PS, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], {
      timeoutMs: 20000,
    });
    return (r.stdout || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** 系统层面的线索：运行中进程 / 注册表 / MuiCache / 客户端接口（LCU）。 */
async function fromSystemProbes(): Promise<{ path: string; from: InstallFrom }[]> {
  const out: { path: string; from: InstallFrom }[] = [];
  for (const line of await systemProbeLines()) {
    const m = /^([PLRUC])\|(.*)$/.exec(line);
    if (!m) continue;
    const kind = m[1];
    const val = m[2].trim();
    if (!val) continue;
    if (kind === "P") {
      for (const root of rootFromExePath(val)) out.push({ path: root, from: "process" });
    } else if (kind === "C") {
      for (const root of rootFromExePath(val)) out.push({ path: root, from: "cache" });
    } else if (kind === "R" || kind === "U") {
      for (const root of rootFromExePath(val)) out.push({ path: root, from: "registry" });
      out.push({ path: normalizePath(val), from: "registry" });
    } else if (kind === "L") {
      // 命令行里有 --app-port / --remoting-auth-token → 直接问客户端要安装目录
      const creds = parseLogArgs(val);
      if (creds) {
        const dir = await lcuInstallDirWith(creds);
        if (dir) for (const root of rootFromExePath(dir)) out.push({ path: root, from: "lcu" });
      }
    }
  }
  return out;
}

const key = (p: string) => normalizePath(p).toLowerCase();

/** RiotClientInstalls.json：Riot / WeGame 启动器都会登记客户端位置。 */
async function fromRiotInstalls(): Promise<string[]> {
  if (!(await exists(RIOT_INSTALLS))) return [];
  const out: string[] = [];
  try {
    const txt = await readFile(RIOT_INSTALLS, "utf8");
    const json = JSON.parse(txt) as {
      associated_client?: Record<string, string>;
      rc_default?: string;
      patchlines?: Record<string, string>;
    };
    const push = (p?: string | null) => {
      if (!p) return;
      const n = normalizePath(String(p).replace(/riotclientservices\.exe$/i, ""));
      if (!n) return;
      if (/\\Riot Client$/i.test(n)) out.push(n.replace(/\\Riot Client$/i, ""));
      else if (/\\LeagueClient$/i.test(n)) out.push(n.replace(/\\LeagueClient$/i, ""));
      else out.push(n);
    };
    for (const k of Object.keys(json.associated_client || {})) push(k);
    push(json.rc_default);
    const pl = json.patchlines || {};
    for (const k of Object.keys(pl)) push(pl[k]);
  } catch {
    /* 文件坏了就当没有 */
  }
  return out;
}

/** product_settings.yaml 里的 install_location。 */
async function fromMetadata(): Promise<string[]> {
  const out: string[] = [];
  for (const f of RIOT_METADATA) {
    if (!(await exists(f))) continue;
    try {
      const txt = await readFile(f, "utf8");
      const m = /install_location:\s*["']?([^"'\r\n]+)["']?/.exec(txt);
      if (m) out.push(m[1].trim());
    } catch {
      /* 忽略 */
    }
  }
  return out;
}

/** 客户端是否在运行：lockfile 非空即认为在跑。
 *  WeGame 版的 lockfile 常年是 0 字节，改看启动日志最近有没有更新。 */
async function isRunning(root: string): Promise<boolean> {
  for (const p of [`${root}\\LeagueClient\\lockfile`, `${root}\\lockfile`]) {
    if (!(await exists(p))) continue;
    try {
      const st = await stat(p);
      if (st.size > 0) return true;
    } catch {
      /* 忽略 */
    }
  }
  for (const d of [`${root}\\LeagueClient`, `${root}\\Game\\Logs\\LeagueClient Logs`]) {
    try {
      for (const f of await readdir(d)) {
        if (!/LeagueClientUx\.log$/i.test(f)) continue;
        const st = await stat(`${d}\\${f}`);
        if (Date.now() - Number(st.mtimeMs || st.mtime) < 2 * 60 * 60 * 1000) return true;
      }
    } catch {
      /* 忽略 */
    }
  }
  return false;
}

/** 校验一个候选根目录；不像客户端就返回 null。
 *  必须真有 LeagueClient 目录，或 Game 下有游戏本体 exe（只看 Config 容易把
 *  `...\英雄联盟\Game` 这种子目录误判成根）。 */
async function probe(root: string, from: Install["from"]): Promise<Install | null> {
  const r = normalizePath(root);
  if (!r) return null;
  const hasClient = await exists(`${r}\\LeagueClient`);
  const hasGame = (await exists(`${r}\\Game\\League of Legends.exe`)) || (await exists(`${r}\\Game\\LeagueClient`));
  if (!hasClient && !hasGame) return null;
  const recommended = `${r}\\Config\\Global\\Recommended`;
  const ready = await exists(recommended);
  return { root: r, recommended, ready, running: await isRunning(r), from };
}

/** 自动探测：先读安装登记，再读元数据，最后才扫盘。只读，安全。 */
export async function detectInstalls(): Promise<Install[]> {
  const found: Install[] = [];
  const seen = new Set<string>();
  const add = (i: Install | null) => {
    if (!i) return;
    const k = key(i.root);
    if (seen.has(k)) return;
    seen.add(k);
    found.push(i);
  };

  // 1) 系统层面：运行中进程路径 / 进程命令行 / 注册表 / 系统运行记录
  //    网吧机器没有 Riot 安装登记，但客户端开着时这几条最快也最准。
  for (const c of await fromSystemProbes()) add(await probe(c.path, c.from));

  // 2) Riot 安装登记（Riot 官方登录器与 WeGame 都会写）
  for (const root of await fromRiotInstalls()) add(await probe(root, "riot"));
  // 3) 安装元数据
  for (const root of await fromMetadata()) add(await probe(root, "metadata"));

  // 4) 顺藤摸瓜：对已找到且正在运行的客户端，直接问它自己的安装目录
  for (const i of found.filter((x) => x.running).slice(0, 2)) {
    const dir = await lcuInstallDir(i.root);
    if (dir) for (const root of rootFromExePath(dir)) add(await probe(root, "lcu"));
  }

  /* 5) 兜底扫描：前几步有结果就不扫盘，省时间 */
  if (!found.length) {
    for (const root of await scanDirs()) add(await probe(root, "scan"));
  }

  /* 运行中的排最前，其次目录已就绪的 */
  found.sort((a, b) => Number(b.running) - Number(a.running) || Number(b.ready) - Number(a.ready));
  return found;
}

/** 兜底扫描：固定常见目录 + 盘根/常见父目录里名字带「英雄联盟 / League」的目录。 */
async function scanDirs(): Promise<string[]> {
  const out: string[] = [];
  const PARENTS = [
    "WeGameApps\\",
    "wegay\\WeGameApps\\",
    "wegay\\",
    "WeGame\\",
    "腾讯游戏\\",
    "网络游戏\\",
    "Games\\",
    "游戏\\",
    "Program Files\\",
    "Program Files (x86)\\",
  ];
  for (const d of DRIVES) {
    const base = `${d}:\\`;
    try {
      if (!(await exists(base))) continue;
    } catch {
      continue;
    }
    for (const sub of SUBDIRS) out.push(`${base}${sub}`);
    const listMatching = async (dir: string) => {
      try {
        for (const name of await readdir(dir)) {
          if (/英雄联盟|League\s*of\s*Legends|LeagueClient/i.test(name)) out.push(`${dir}${name}`);
        }
      } catch {
        /* 目录读不了就跳过 */
      }
    };
    await listMatching(base);
    for (const p of PARENTS) await listMatching(`${base}${p}`);
  }
  return out;
}

export interface WriteResult {
  ok: number;
  fail: number;
  bytes: number;
  errors: string[];
  dir: string;
}

export interface WriteOptions {
  /** 额外写一个带 uid 的账号清单 ItemSets.json。 */
  accountFile: boolean;
  build: BuildOptions;
  onProgress?: (done: number, total: number) => void;
}

/** 逐英雄写 `<ChampionId>_ARAM.json`，可再写一份账号清单。 */
export async function writeSets(dir: string, o: WriteOptions): Promise<WriteResult> {
  const res: WriteResult = { ok: 0, fail: 0, bytes: 0, errors: [], dir };
  await mkdir(dir, { recursive: true });

  const total = D.champs.length;
  for (let i = 0; i < D.champs.length; i++) {
    const ch = D.champs[i];
    try {
      const text = JSON.stringify(makeSet(ch, o.build), null, 2);
      await writeFile(`${dir}\\${ch.id}_ARAM.json`, text);
      res.ok++;
      res.bytes += text.length;
    } catch (err) {
      res.fail++;
      if (res.errors.length < 5) {
        const e = err as { code?: string; message?: string };
        res.errors.push(`${ch.id}: ${e.code ?? e.message ?? "写入失败"}`);
      }
    }
    if (o.onProgress && (i % 10 === 0 || i === total - 1)) o.onProgress(i + 1, total);
  }

  // ItemSets.json 是「给注入脚本用的账号清单」，不是游戏要加载的套装文件。
  // 但客户端会把 Global\Recommended 下每个 json 都当套装加载，于是它会被显示成
  // 额外的空白页/重复页。所以：不勾选时必须删掉旧残留，勾选时才写回。
  if (o.accountFile) {
    try {
      const text = JSON.stringify(makeAccountFile(o.build), null, 2);
      await writeFile(`${dir}\\ItemSets.json`, text);
      res.ok++;
      res.bytes += text.length;
    } catch (err) {
      res.fail++;
      const e = err as { code?: string; message?: string };
      res.errors.push(`ItemSets.json: ${e.code ?? e.message ?? "写入失败"}`);
    }
  } else {
    try {
      await unlink(`${dir}\\ItemSets.json`);
    } catch {
      /* 本来就没有：正常 */
    }
  }

  // 游戏内商店读的是 <root>\Game\Config\Global\Recommended（不是上面这个 Config 目录）。
  // 社区实测：把套装 json 放进那里面，不用重启游戏，打开商店就有「物品套装」页签。
  // 这里顺手发布一份，否则只写 Config 的话游戏里看不到。
  const root = dir.replace(/\\Config\\Global\\Recommended$/i, "");
  if (root !== dir) {
    await publishGameGlobal(root, o.build);
    // 游戏内商店真正读的是 Game\Config\ItemSets.json（账号套装镜像）和
    // Game\Config\Champions\<英雄>\Recommended：这里一并补齐，游戏里才看得到全部。
    await ensureChampionDirs(root, o.build);
    await writeGameMirror(root, D.champs.map((ch) => makeSet(ch, o.build)));
  }

  return res;
}

/** 当前是不是能写本地文件的平台（客户端只有 Windows 版）。 */
export function canImport(): boolean {
  try {
    // 浏览器里 fs 是私有 OPFS，写不到客户端目录，直接不给入口
    return typeof process !== "undefined" && process.platform === "windows";
  } catch {
    return false;
  }
}
