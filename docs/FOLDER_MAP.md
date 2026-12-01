# 仓库目录地图

> 说明当前仓库的主要目录、入口和运维脚本。最后核对：2026-12-01。

## 一、主要目录

| 路径 | 用途 | 说明 |
| --- | --- | --- |
| `src/bridge.js` | 桥接主入口 | 负责 DSH 事件、会话调度、权限、控制台 API 与消息业务逻辑 |
| `src/milky/` | QQ 网关传输层 | Lagrange.Milky HTTP / Event WebSocket、事件转换、账号绑定、消息索引与媒体辅助模块 |
| `src/mcp-qq-safe.js` | QQ MCP server | 通过桥接 API 执行受控读写；只读查询使用已验证的 Milky client |
| `src/mcp-host-server.js` | Host 状态 MCP | 提供本机桥接与 Milky 状态信息 |
| `src/mcp-web-search-safe.js` | 安全网页 MCP | 只读搜索和网页抓取，使用安全网络边界 |
| `src/` 其他模块 | 业务与基础设施 | DSH client、媒体处理、角色、黑话、贴纸、计费、权限和安全下载器 |
| `scripts/` | 安装、运维、检查与回归 | 见下方脚本分类；真实网关探针和发送脚本可能访问外部服务 |
| `dsh/agent-presets/` | preset 权威源 | `qq-chat` / `qq-chat-v2` 的配置与工具守卫 |
| `plugins/` | DSH bundle | `qq-agent-presets` 与 `qq-mode-console` |
| `public/console.html` | 本地管理控制台 | 与 `src/bridge.js` 的 `/api/*` 路由配套 |
| `roles/` | 人格卡 | 用户可编辑内容；规则见 `RULES.md` 与 `roles/README.md` |
| `assets/` | 静态资源 | 仓库图片等资源 |
| `audio/` | 本地语音库 | 被 `.gitignore` 排除，不应提交用户音频 |
| `state/` | 运行时数据 | 会话、消息索引、模式、日志、锁和令牌；被 `.gitignore` 排除 |
| `docs/` | 使用与工程文档 | 索引见 `docs/README.md` |

## 二、脚本分类

| 文件 / 前缀 | 用途 |
| --- | --- |
| `setup-dsh.mjs`、`build-agent-preset-patches.mjs` | 安装 DSH MCP、bundle 与 preset |
| `check-milky-status.mjs` | 对配置的 Milky 网关执行只读 HTTP / WS 握手检查 |
| `recover-milky-lock.mjs`、`stop-bridge-instance.mjs` | 由操作者确认进程状态后恢复锁或停止本机实例 |
| `send-*.mjs` | 手动诊断或发送工具；可能连接真实网关或发送真实消息，运行前核对目标 |
| `probe-*.mjs`、`verify-*.mjs` | DSH 兼容性探针与适配检查；部分需要活的 DSH |
| `test-*.mjs` | 自动化回归；`scripts/test-audit.mjs` 列出审计子集 |
| `console-ui-*` | 控制台离线 fixture、契约和预览 |
| `privacy-scan.mjs` | 工作树与 Git 历史隐私扫描 |
| `diagnose-acl.mjs`、`harden-state-acl.mjs` | Windows ACL 诊断与收紧 |
| `dsh-modules.mjs`、`dsh-tool-names.mjs` | DSH 模块与工具名对账共享实现 |

## 三、配置与状态

- `config.example.json` 是公开配置模板；真实 `config.json` 不入库。
- `package.json` 与 `package-lock.json` 是依赖和脚本的权威清单。
- `state/` 绑定当前 Milky 账号，包含消息索引与业务数据。不要在不同 QQ 账号间复用；不要手工删除消息索引锁以外的账号状态。
- `node_modules/`、`.npm-cache/` 是本机依赖与缓存，不入库。
- `audio/` 与本机隐私扫描规则不入库。

## 四、检查原则

修改协议、权限、配置或 DSH 工具面时，优先检查对应源码、相对导入、配置模板、preset 与文档是否一致。`npm run check:milky` 会连接真实网关；`npm run test:milky` 和 `npm run test:audit` 会执行回归，不属于纯静态检查。
