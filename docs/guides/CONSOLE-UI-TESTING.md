# 控制台离线预览

本仓库保留控制台 fixture 供开发预览。它只读取控制台 HTML，使用内存演示数据模拟 API；不会加载生产入口、`config.json`、真实 `state/`，也不会连接 QQ、Lagrange.Milky 或 DSH。重启、清空、发送消息等操作只改变内存或返回模拟结果。

## 启动预览

在项目根目录执行：

```sh
npm run preview:console
```

浏览器访问 `http://127.0.0.1:4173`。写请求会打印到终端，也可以访问 `/__fixture/requests` 查看记录。服务只监听 loopback 地址。按 `Ctrl+C` 退出，演示数据随之丢弃。

可用选项：

```sh
node scripts/console-ui-fixture.mjs --port=4174
node scripts/console-ui-fixture.mjs --html=path/to/console.html
```

默认读取 `public/console.html`；如需预览其他 HTML，可通过 `--html` 指定路径。

## 检查范围

当前 fixture 用于手动检查布局和基本交互，不构成浏览器自动化回归，也不代表真实 QQ / DSH 集成验证。控制台改动应同步检查 `public/console.html`、桥接 `/api/*` 路由与 `scripts/console-ui-fixture.mjs` 的 mock 响应。协议逻辑由 `src/milky/` 和桥接入口负责，不能用离线页面预览替代部署验证。
