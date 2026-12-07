# 0.2.0 — 每日签到（黎明问候）

## 新增

- **每日签到**：北京时间 8:00 之后第一次用到本插件，自动带登录 cookie 请求 `news.php`
  （里站为 `exhentai.org/news.php`），解析服务端下发的 `#eventpane` 奖励块。
- **插件首页「签到」**：今日状态、最近 14 条历史、立即签到按钮。
- **插件设置「每日签到」分区**：开关 + 起始小时（0–23，默认 08:00）。
- **能力按钮「立即签到」**：设置页可直接触发一次。
- **toast 反馈**：签到成功 / 已签到 / 登录态失效 / 被风控，各自一条；未登录每天只提示一次。

## 触发与去重

- 宿主只在「插件同步有 diff」或安装/更新后调 `init()`，冷启动未必走到，因此判定同时挂在
  `init`、`getInfo`、`getSettingsBundle`、`getPluginHomePagesBundle`、`getFunctionPage`、
  `searchComic`、`getComicDetail`：进程内只放行一次，且当天已成功即不再请求。
- 失败 / 未登录不锁定，当天登录后还能补一次。

## 判定

| 页面现象 | 结果 |
| --- | --- |
| `#eventpane` + `dawn of a new day` | `success`（解析 `You gain N EXP, N Credits / GP / Hath`） |
| 无 `#eventpane` | `already`（今天已领过） |
| `IP Banned` / captcha / Cloudflare | `failed` |
| `bounce_login.php`，或只有 `act=Login` 且无 `eventpane/gdd/gd5/news` 容器 | `unauthorized` |

## 兼容

- uuid `fd831d0e-45e9-47eb-ba11-764fc6abfe6f`，与官方 `Breeze-plugin-ehentai`（`dba2a6cf-…`）不同，
  两个插件可同时安装，互不覆盖。
- 阅读器功能与官方同源（最新 / 热门 / 排行榜 / 收藏 / 搜索 / 详情 / 阅读 / 评论 / 登录）。

## 安装

- 网络安装（bundle URL）：
  `https://github.com/<owner>/Breeze-plugin-ehentai-checkin/releases/download/0.2.0/breeze-plugin-ehentai-checkin.bundle.cjs`
- 本地安装：下载上面的 `.cjs` → 插件条目 → 插件管理 → 更新 → 从本地安装。
