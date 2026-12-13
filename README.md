# Technical Art Digest

汇集图形学、制作工具与 AI 工作流的新进展。收录技术美术周报与材质渲染月报。

[访问 Technical Art Digest](https://jollyroger0118.github.io/technical-art-digest/)

## 功能

- 首页并排展示最新周报和渲染月报。
- 两个归档均可按关键词、主题、年份和月份查找。
- 月报图集可直接跳到对应案例，查看制作拆解、实践建议和图源。

## 本地运行

使用任意静态 HTTP 服务打开仓库根目录。页面由原生 HTML、CSS 和 JavaScript 构成，无构建依赖。

`content/issues.json` 提供周报数据。`content/monthly/` 存放月报索引、正文与配图。运行 `node tools/sync-monthly.mjs --check` 可检查月报数据和引用的本地配图。

## 部署

`.github/workflows/pages.yml` 将静态文件发布到 GitHub Pages。仓库需在 **Settings → Pages** 中选择 **GitHub Actions** 作为来源。
