# e-hentai-checkin（Breeze 插件）

在官方 `Breeze-plugin-ehentai` 源码基础上改造的 e-hentai / exhentai 阅读器插件，新增**每日签到（Dawn Greeting 黎明问候）**。

- uuid：`fd831d0e-45e9-47eb-ba11-764fc6abfe6f`（与官方 `dba2a6cf-…` 不同，可与官方插件共存，不会互相覆盖）
- 版本：`0.2.0`，包名 `breeze-plugin-ehentai-checkin`
- bundle：`breeze-plugin-ehentai-checkin.bundle.cjs`（约 3.9 MiB，含标签翻译数据集）

## 1. 每日签到的行为

| 项 | 说明 |
| --- | --- |
| 触发时机 | 插件 `init()` **以及** 任意入口（`getInfo` / `getSettingsBundle` / `getPluginHomePagesBundle` / `getFunctionPage` / `searchComic` / `getComicDetail`）都会顺带触发一次判定；因为宿主只在「插件同步有 diff 或安装/更新后」才调 `init()`，冷启动未必走到，挂到入口上才能保证当天第一次用到插件时补签。进程内只触发一次（`kickAutoCheckin`），网络请求每天最多一次 |
| 时间门控 | 北京时间（`Asia/Shanghai`）当天 ≥ 设定小时（默认 8 点）才执行 |
| 去重 | 同一天已成功 → 当天不再请求；同一天失败 → 允许下次启动重试 |
| 请求 | `GET https://e-hentai.org/news.php`，带账号 cookie。**里站没有这个页面**（`exhentai.org/news.php` 实测 404），所以站点设成 EX 时先打里站，404 立刻回落到表站（同账号，跨站时剔掉 `sk`） |
| 成功判定 | 页面出现 `#eventpane` 且含 `dawn of a new day` → 解析 `You gain N EXP, N Credits / GP / Hath` |
| 已领取 | 页面无 `#eventpane`（当天已领）→ `already`，不报错 |
| 未登录 | 无 `ipb_member_id` / `ipb_pass_hash`，或页面跳到 `bounce_login.php` → `unauthorized` |
| 风控 | `IP Banned` / captcha / Cloudflare → `failed`，下次启动可重试 |
| 结果展示 | 顶部 toast + 插件首页「签到」功能页（今日状态、最近 20 条历史、立即签到按钮） |
| 手动入口 | ① 插件首页「签到」条目；② 插件设置页能力按钮「立即签到」 |

设置项（插件设置 →「每日签到」分区）：

- `checkinEnabled`：开关，默认开
- `checkinHour`：起始小时 0–23（下拉 `00:00`–`23:00`），默认 `08:00`

数据落盘（宿主 `pluginConfig`）：

- `checkinState`：`{ lastDate, lastStatus, history[≤20] }`，JSON 字符串
- `checkinEnabled` / `checkinHour`：偏好

## 2. 安装

### 2.1 从本地安装（无需 GitHub / 无网络也能装）

1. 把 `breeze-plugin-ehentai-checkin.bundle.cjs` 传到 iPhone（AirDrop / 文件 App / 局域网）。
2. Breeze → 底部「插件」→ 安装插件 → **网络安装**里填入占位符也行，但本地更简单：
   先在插件列表里装一次任意 e-hentai 插件形成条目（或先走网络安装 0.2.0 的 URL），
   再进入该插件详情 → 底部「插件管理」→ **更新** → **从本地安装** → 选中 `.cjs` 文件。
3. 宿主会先 `getInfo()` 校验 uuid，一致才安装。装完杀掉 Breeze 重开。

> 本仓库已把可直接安装的产物放在 `BreezeTweak/release/ehentai-checkin/`：
> `breeze-plugin-ehentai-checkin.bundle.cjs`、`.br`、`manifest.json`。

### 2.2 从网络安装（自家 GitHub）

宿主「网络安装」可以直接吃 bundle URL：

```
https://raw.githubusercontent.com/koosq/Breeze-plugin-ehentai-checkin/main/dist/breeze-plugin-ehentai-checkin.bundle.cjs
```

### 2.3 首次使用

装完进插件设置登录账号（任一方式）：

- 「前往网页登录」走论坛登录后回填 cookie；
- 4xx 不重试（404/403 再试也一样），只有超时/连接错误/408/429/5xx 才会重试最多 2 次。
- 或旧版宿主在设置里手填 `ipb_member_id` / `ipb_pass_hash`（里站再加 `igneous`）。

登录后打开一次插件，首页会多出「签到」入口，可先手动点一次确认链路。

## 3. 发版（让「同步 / 检查更新」生效）

清单文件 `manifest.json` 由 `pnpm run build` 生成，推仓库根目录即可被插件列表收录。硬性规则（见 Breeze 文档 `docs/docs/guide/debug-and-release.md`）：

1. 先改 `src/domain/constants.ts` 的 `PLUGIN_VERSION`（构建会同步进 `package.json`）；
2. `pnpm run build`；
3. GitHub Release 的 **tag 必须与 `version` 完全一致**（这里 `0.2.0`）；
4. Release 资产上传 `dist/breeze-plugin-ehentai-checkin.bundle.cjs`；
5. `getInfo().updateUrl` 指向 `https://api.github.com/repos/<owner>/<repo>/releases/latest`；
6. `npmName` 与 `package.json` 的 `name` 一致（本仓库已改为 `breeze-plugin-ehentai-checkin`）。

把占位符换掉：

```bash
cd BreezeTweak/plugin-ehentai
sed -i '' 's/\[GITHUB_USER\]/你的GitHub用户名/g' src/domain/constants.ts
pnpm run build
```

推到自己的仓库：

```bash
cd /Users/qrviom2/DSH_Code/BreezeTweak/plugin-ehentai
git init && git add -A && git commit -m "feat: e-hentai 每日签到 0.2.0"
git branch -M main
git remote add origin https://github.com/koosq/Breeze-plugin-ehentai-checkin.git
git push -u origin main
git tag 0.2.0 && git push origin 0.2.0
# 然后在 GitHub 建 release：tag=0.2.0，上传 dist/breeze-plugin-ehentai-checkin.bundle.cjs
```

## 4. 开发

```bash
pnpm install
pnpm run typecheck     # tsc --noEmit
pnpm run build         # typecheck → version → manifest → rspack → brotli
```

`src/data.js`（标签翻译数据集）在 `.gitignore` 里，需要先生成：

```bash
curl -sL -o /tmp/db.text.json \
  "https://github.com/EhTagTranslation/Database/releases/latest/download/db.text.json"
python3 - <<'PY'
raw = open('/tmp/db.text.json', encoding='utf-8').read().rstrip()
open('src/data.js', 'w', encoding='utf-8').write('export const data = ' + raw + ';\n')
PY
```

### 沙箱自测（不需要真机）

```bash
node test/sandbox/bundle-smoke.cjs      # 在 vm 里加载 bundle，检查 info / 签到页 / 设置分区 / 能力按钮
npx tsx test/sandbox/checkin-flow.mts   # 用 EhPanda fixture 跑 success / already / unauthorized / 自动门控
```

`checkin-flow.mts` 通过运行时替换 `httpClient.getText` 与打桩 `bridge.call` 来离线复现四条分支，
其中 cookie 必须写在 `ipb_member_id` / `ipb_pass_hash` 两个独立配置键里（`readSettings` 不读聚合的 `forumCookie`，只做向后兼容）。

## 5. 与官方插件的关系

代码同源（Apache-2.0，见 `LICENSE`），本仓库只做了三处增量：

1. `src/services/checkin.service.ts` + `src/parsers/greeting.parser.ts` + `src/mappers/checkin.mapper.ts`：签到引擎、解析、功能页；
2. `src/index.ts`：`fnPath: "runCheckInNow"` 能力、`getFunctionPage` 的 `checkin` 分支、`init()` 里 `maybeAutoCheckin()`；
3. `src/mappers/{info,settings}.mapper.ts`：首页「签到」条目、设置「每日签到」分区。

因为 uuid 不同，两个插件可以同时装；官方插件负责更新阅读器，本插件负责签到。
