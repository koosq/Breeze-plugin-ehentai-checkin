# Breeze-plugin-ehentai-checkin 0.2.3

## 签到修复

- 页面判定改为结构识别，避免把公告正文中的 `captcha` 误判为真人验证；
- 里站没有 `news.php` 时自动回落到表站，4xx 响应不再无意义重试。

## 发布流程

- `pnpm run build` 生成 `breeze-plugin-ehentai-checkin.bundle.cjs`、对应 `.br` 与 `manifest.json`；
- Manual Release 仅在手工触发时运行：先测试、构建、校验版本和三个产物，再提交版本递增并发布 Release；
- Release tag 与插件版本完全一致（例如 `0.2.3`），插件更新只走 GitHub Releases；
- 移除 npm 发布与旧的手工发布脚本，避免 GitHub 与 npm 两套版本源不一致。

## 安装

- 网络安装：在 Breeze 插件中填入 GitHub Release 的 `.bundle.cjs` 下载地址；
- 本地安装：下载 Release 的 `breeze-plugin-ehentai-checkin.bundle.cjs`，在插件详情 → 插件管理 → 更新 → 从本地安装。

插件 uuid 为 `fd831d0e-45e9-47eb-ba11-764fc6abfe6f`，可与官方 e-hentai 插件共存。
