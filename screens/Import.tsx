import { Clipboard, Scroll, signal, Text, View } from "nsh";
import type { JSX } from "nsh";
import { Input } from "nsh/base";
import { exists } from "fs/promises";
import { D } from "../lib/data";
import { options, showToast } from "../lib/store";
import {
  canImport,
  detectInstalls,
  looksLikeClientPath,
  recommendedDirOf,
  writeSets,
  type Install,
  type WriteResult,
} from "../lib/client";
import { Bar, Btn, Chip, Pane, PaneTitle } from "../ui/kit";
import { readLockfile, syncToAccount, type LcuCreds, type SyncResult } from "../lib/lcu";

export const showImport = signal(false);
const path = signal("");
const found = signal<Install[]>([]);
const scanning = signal(false);
const writing = signal(false);
const done = signal(0);
const total = signal(0);
const result = signal<WriteResult | null>(null);
const accountFile = signal(false);
/** 写入前这个目录还不存在（说明是本次新建的，见结果里的提示）。 */
const createdDir = signal(false);
/** 账号同步：客户端凭证 / 进行中 / 结果。 */
const creds = signal<LcuCreds | null>(null);
const syncing = signal(false);
const syncRes = signal<SyncResult | null>(null);
/** 本地写入是备选路径：默认收起，避免默认把人往「只对本机生效」的路引。 */
const showLocal = signal(false);

export function openImport() {
  result.set(null);
  done.set(0);
  total.set(0);
  showLocal.set(false);
  showImport.set(true);
  // 每次打开都重新探测：客户端可能刚启动/刚挪了位置
  if (canImport()) void scan();
}

async function scan() {
  scanning.set(true);
  found.set([]);
  try {
    const list = await detectInstalls();
    found.set(list);
    const best = list.find((i) => i.running) ?? list[0];
    // 有正在运行的客户端就直接用它；否则只在没手填过路径时自动填入
    if (best && (!path() || (list.some((i) => i.running) && best.running))) path.set(best.root);
    if (!list.length) showToast("没找到客户端，手动填一下安装目录");
    // 顺手看看客户端是否开着（lockfile 或启动日志里有连接参数才算）
    const root = path() || best?.root || "";
    creds.set(root ? await readLockfile(root) : null);
  } catch (err) {
    showToast("探测失败：" + String((err as Error).message ?? err));
  } finally {
    scanning.set(false);
  }
}

/** 直接同步到账号：读连接凭据 → 合并 → 写回。 */
async function doSync() {
  const root = path().trim() || (found()[0] ? found()[0].root : "");
  const dir = recommendedDirOf(root);
  if (!root || !dir) {
    showToast("先填一个客户端目录");
    return;
  }
  if (!creds()) {
    const c = await readLockfile(root);
    creds.set(c);
    if (!c) {
      showToast("没读到客户端连接信息：先开到主界面，再点一次「自动探测」");
      return;
    }
  }
  syncing.set(true);
  syncRes.set(null);
  try {
    const r = await syncToAccount(root, dir, options());
    syncRes.set(r);
    showToast(r.ok ? `已同步 ${r.added} 套到账号` : "同步失败，看下面提示");
  } catch (err) {
    const e = err as { message?: string };
    syncRes.set({ ok: false, added: 0, replaced: 0, total: 0, error: e.message ?? String(err) });
  } finally {
    syncing.set(false);
  }
}

async function start() {
  const dir = recommendedDirOf(path());
  if (!dir) {
    showToast("先填一个绝对路径，例如 D:\\Riot Games\\League of Legends");
    return;
  }
  writing.set(true);
  result.set(null);
  done.set(0);
  total.set(D.champs.length);
  try {
    createdDir.set(!(await exists(dir)));
  } catch {
    createdDir.set(false);
  }
  try {
    const r = await writeSets(dir, {
      accountFile: accountFile(),
      build: options(),
      onProgress: (d, t) => {
        done.set(d);
        total.set(t);
      },
    });
    result.set(r);
    if (r.fail === 0) showToast(`已写入 ${r.ok} 个文件`);
    else showToast(`写入完成，${r.fail} 个失败`);
  } catch (err) {
    const e = err as { code?: string; message?: string };
    result.set({
      ok: 0,
      fail: D.champs.length,
      bytes: 0,
      errors: [`${e.code ?? ""} ${e.message ?? String(err)}`.trim()],
      dir,
    });
  } finally {
    writing.set(false);
  }
}

function sourceLabel(from: Install["from"]): string {
  switch (from) {
    case "process":
      return "运行中进程";
    case "lcu":
      return "客户端接口";
    case "registry":
      return "注册表";
    case "cache":
      return "系统记录";
    case "riot":
      return "Riot 登记";
    case "metadata":
      return "安装元数据";
    default:
      return "盘符扫描";
  }
}

function Field(props: { label: string; children?: JSX.Element }) {
  return (
    <View class="gap-1.5">
      <Text class="text-[11px] text-dim-deep">{props.label}</Text>
      {props.children}
    </View>
  );
}

/** 路径 A / B 的小标：推荐用金色描边胶囊，备选不用标签。 */
function Tag(props: { children: string }) {
  return (
    <View class="rounded-full border border-primary/50 bg-primary/15 px-2 py-0.5">
      <Text class="text-[10px] font-medium text-gold-light">{props.children}</Text>
    </View>
  );
}

export function ImportPanel() {
  const dir = () => recommendedDirOf(path()) ?? "";
  const ratio = () => (total() ? done() / total() : 0);

  return (
    <If when={showImport()}>
      <View class="absolute inset-0 bg-background">
        <View class="border-b border-border">
          <View style={{ maxWidth: 720, width: "100%", alignSelf: "center", paddingHorizontal: 16 }} class="flex-row items-center gap-3 py-3">
            <Btn variant="ghost" testID="import-close" onPress={() => showImport.set(false)}>返回</Btn>
            <View class="min-w-0 flex-1 gap-1">
              <Text class="text-[18px] font-semibold text-foreground">导入到客户端</Text>
              <Text class="text-[12px] text-dim-deep">
                默认同步到账号：换台电脑、换网吧登录，推荐出装都跟着走。两种路径都不用重启游戏。
              </Text>
            </View>
          </View>
        </View>

        <Scroll class="flex-1">
          <View style={{ padding: 16, gap: 12, maxWidth: 720, width: "100%", alignSelf: "center" }}>
            {/* ---------------- 路径 A：同步到账号（推荐） ---------------- */}
            <Pane>
              <View class="flex-row flex-wrap items-center gap-2">
                <Tag>推荐</Tag>
                <Text class="text-[13px] font-semibold text-foreground">同步到账号</Text>
                <Text class="text-[12px] text-dim-deep">写进账号，换台电脑也带着走</Text>
              </View>

              <View class="flex-row flex-wrap items-center gap-2">
                <Text class="text-[12px] text-dim">客户端</Text>
                <Text testID="sync-status" class={`text-[12px] ${creds() ? "text-win" : "text-dim-deep"}`}>
                  {creds()
                    ? `运行中 · 端口 ${creds()!.port}${creds()!.source === "log" ? "（从日志读取）" : ""}`
                    : "未检测到，先把客户端开到主界面"}
                </Text>
                <View class="flex-1" />
                <If when={!syncRes() || !syncRes()!.ok}>
                  <Btn
                    testID="import-sync"
                    variant={creds() ? "primary" : "plain"}
                    onPress={() => void doSync()}
                  >
                    {syncing() ? "同步中…" : creds() ? "同步到账号" : "重新检测客户端"}
                  </Btn>
                </If>
              </View>

              <If when={!!syncRes()}>
                <View class="gap-1.5">
                  <Text
                    testID="sync-result"
                    class={`text-[12px] font-medium ${syncRes()!.ok ? "text-win" : "text-danger"}`}
                  >
                    {syncRes()!.ok
                      ? `同步成功：本工具 ${syncRes()!.added} 套已逐套回读校验，账号共 ${syncRes()!.total} 套${
                          syncRes()!.mirror ? "；已写入游戏内套装文件" : ""
                        }`
                      : `同步失败：${syncRes()!.error}`}
                  </Text>
                  <If when={syncRes()!.ok}>
                    <Text class="text-[12px] leading-relaxed text-dim">
                      已写进游戏内目录，不用重启游戏。进对局打开商店（P）→「物品套装」页签即可看到。
                    </Text>
                  </If>
                </View>
              </If>

              <Text class="text-[11px] leading-relaxed text-dim-deep">
                会替换本工具的旧套装，保留你自己建的套装；写完后逐套校验，缺了自动补写。
              </Text>
            </Pane>

            {/* ---------------- 路径 B：写入本地文件（备选，默认收起） ---------------- */}
            <If when={showLocal()}>
            <Pane>
              <View class="flex-row flex-wrap items-center gap-2">
                <Text class="text-[13px] font-semibold text-foreground">写入本地文件</Text>
                <Text class="text-[12px] text-dim-deep">只在本机生效，换机后要重写；客户端没开时才用</Text>
              </View>

              <Field label="游戏目录">
                <View class="flex-row items-center gap-2">
                  <View class="flex-1">
                    <Input
                      testID="import-path"
                      class="h-10 rounded-lg border border-line-soft bg-card px-3.5 text-[12px] text-foreground placeholder:text-dim-deep"
                      placeholder="D:\Riot Games\League of Legends"
                      value={path()}
                      onChange={({ value }) => path.set(value)}
                    />
                  </View>
                  <Btn testID="import-scan" variant="ghost" onPress={() => void scan()}>
                    {scanning() ? "探测中…" : "自动探测"}
                  </Btn>
                  <If when={path().length > 0}>
                    <Btn testID="import-clear" variant="ghost" onPress={() => path.set("")}>清空</Btn>
                  </If>
                </View>
              </Field>

              <If when={found().length > 0}>
                <View class="gap-1">
                  <View class="flex-row items-center gap-2">
                    <Text class="text-[11px] text-dim-deep">找到的安装（点一行填入）：</Text>
                    <If when={found().some((i) => i.running)}>
                      <View class="rounded-full bg-teal/20 px-2 py-0.5">
                        <Text testID="import-running" class="text-[10px] text-teal">客户端正在运行</Text>
                      </View>
                    </If>
                  </View>
                  <Each of={found()} key={(i) => i.root}>
                    {(i) => (
                      <View
                        onPress={() => path.set(i().root)}
                        role="button"
                        class={`flex-row items-center gap-2 rounded-lg border px-3 py-2 active:bg-accent ${
                          i().running ? "border-teal/50 bg-teal/10" : "border-border bg-muted"
                        }`}
                      >
                        <Text class="flex-1 text-[12px] text-foreground">{i().root}</Text>
                        <Text class="text-[11px] text-dim-deep">{sourceLabel(i().from)}</Text>
                        <Text
                          class={`text-[11px] ${
                            i().running ? "text-teal" : i().ready ? "text-win" : "text-dim-deep"
                          }`}
                        >
                          {i().running ? "运行中" : i().ready ? "可直接写" : "将创建目录"}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
              </If>
              <If when={!scanning() && found().length === 0 && canImport()}>
                <Text testID="import-none" class="text-[11px] text-dim-deep">
                  没找到安装记录。手动粘贴游戏目录，或开着客户端再点一次「自动探测」。
                </Text>
              </If>

              <View class="flex-row items-center gap-2">
                <Text class="text-[11px] text-dim-deep">将写入</Text>
                <Text testID="import-dir" class="flex-1 text-[11px] text-teal">
                  {dir() || "（先填路径）"}
                </Text>
              </View>
              <If when={path().trim().length > 0 && !recommendedDirOf(path())}>
                <Text class="text-[11px] text-danger">要写绝对路径：盘符开头，例如 D:\Riot Games\League of Legends</Text>
              </If>
              <If when={looksLikeClientPath(path()) === false && path().trim().length > 0}>
                <Text class="text-[11px] text-dim-deep">
                  这个路径看着不像客户端目录，确认没问题也可以继续写。
                </Text>
              </If>

              <Field label="写入方式">
                <View class="flex-row flex-wrap items-center gap-2">
                  <Chip on={!accountFile()} onPress={() => accountFile.set(false)}>
                    仅游戏内套装
                  </Chip>
                  <Chip on={accountFile()} onPress={() => accountFile.set(true)}>
                    另存账号清单
                  </Chip>
                  <Text class="text-[11px] text-dim-deep">
                    {accountFile()
                      ? "额外写一个带 uid 的 ItemSets.json，配合本地注入脚本用"
                      : "写 173 个 <英雄名>_ARAM.json，客户端直接读"}
                  </Text>
                </View>
              </Field>
              <Text class="text-[11px] leading-relaxed text-dim-deep">
                当前：推荐条数 {options().perBlock} 件 / 备用 {options().spareMax} 件（首页「生成设置」里改）。
                文件名固定，重复写入会覆盖同一批文件。
              </Text>

              <If when={writing()}>
                <View class="gap-1.5">
                  <View class="flex-row items-baseline justify-between">
                    <Text class="text-[12px] text-dim">正在写入…</Text>
                    <Text testID="import-progress" class="text-[12px] text-gold-light">
                      {done()} / {total()}
                    </Text>
                  </View>
                  <Bar ratio={ratio()} tone="bg-primary" />
                </View>
              </If>

              <If when={result()} else={
                <If when={!writing()}>
                  <View class="flex-row">
                    <Btn testID="import-write" variant="plain" onPress={() => void start()}>
                      开始写入客户端
                    </Btn>
                  </View>
                </If>
              }>
                {(r) => (
                  <View class="gap-1.5">
                    <Text testID="import-result" class="text-[12px] font-medium text-win">
                      写入成功 {r().ok} 个文件 · {(r().bytes / 1024).toFixed(1)} KB
                    </Text>
                    {r().fail > 0 ? (
                      <Text class="text-[12px] text-danger">失败 {r().fail} 个</Text>
                    ) : null}
                    <Text class="text-[11px] text-dim-deep">{r().dir}</Text>
                    <Each of={r().errors} key={(e) => e}>
                      {(e) => <Text class="text-[11px] text-danger">· {e()}</Text>}
                    </Each>
                    <Text class="text-[12px] leading-relaxed text-dim">
                      已写进客户端目录与游戏内目录，不用重启游戏；进对局打开商店（P）→「物品套装」页签即可看到。
                    </Text>
                    <If when={createdDir()}>
                      <Text class="text-[11px] leading-relaxed text-dim-deep">
                        这个客户端以前没有 Config\Global\Recommended 目录，是这次新建的。
                      </Text>
                    </If>
                    <View class="flex-row flex-wrap gap-2 pt-1">
                      <Btn
                        variant="ghost"
                        onPress={async () => {
                          await Clipboard.writeText(r().dir);
                          showToast("目录路径已复制");
                        }}
                      >
                        复制目录路径
                      </Btn>
                      <Btn variant="ghost" onPress={() => { result.set(null); done.set(0); }}>
                        再写一次
                      </Btn>
                    </View>
                  </View>
                )}
              </If>

              <If when={!canImport()}>
                <Text class="text-[11px] text-dim-deep">
                  当前平台写不了本地客户端目录（浏览器版请在 Windows 桌面版里用这个功能）。
                </Text>
              </If>
            </Pane>
            </If>

            <View class="flex-row flex-wrap items-center justify-center gap-2">
              <Text class="text-[11px] text-dim-deep">
                {showLocal() ? "本地文件只在本机生效：" : "客户端没开，或只需要本机生效？"}
              </Text>
              <Btn testID="import-local-toggle" variant="ghost" onPress={() => showLocal.set(!showLocal())}>
                {showLocal() ? "收起本地写入" : "展开本地写入（仅本机生效）"}
              </Btn>
            </View>

            <Text class="text-center text-[11px] text-dim-deep">
              自动探测顺序：运行中的客户端 → 注册表 → Riot 安装登记 → 盘符扫描
            </Text>
          </View>
        </Scroll>
      </View>
    </If>
  );
}
