# 参与贡献

## 1. 环境

| 需要 | 版本 | 说明 |
| --- | --- | --- |
| Windows | 10 / 11 | 当前支持范围；项目依赖 Windows ACL、控制台编码与进程行为 |
| Node.js | **>= 22.13** | 见 `package.json` 的 `engines`；与较新 DSH 同机部署时按 DSH 要求升级 |
| npm | 随 Node | 使用仓库中的 `package-lock.json` 固定依赖 |

QQ 网关传输层以 Lagrange.Milky 为唯一实现。协议相关改动应同步检查 `src/milky/`、`src/bridge.js`、MCP 工具、示例配置和运行文档；不要引入并行网关适配层。

## 2. 本地准备

```bat
git clone https://github.com/Derpyu520/qq-bridge.git
cd qq-bridge
npm ci
```

将 `config.example.json` 复制为 `config.json`，配置 Lagrange.Milky、DSH、白名单和本机令牌。不要提交真实配置或 `state/`。

## 3. 检查与回归

| 命令 | 环境要求 | 说明 |
| --- | --- | --- |
| `npm run test:audit` | 离线，无需 QQ / DSH | 兼容审计回归子集 |
| `npm run test:milky` | 离线 | Milky HTTP / WS mock 协议烟测 |
| `npm run privacy-scan` | 无需额外环境 | 扫描 token、本机路径、真实 QQ 号/群号（CI 会运行） |
| `npm run privacy-scan:history` | 需要完整 clone | 追加扫描 Git 历史 |
| `npm run verify:adaptation` | **需要运行中的 DSH** | DSH API 与 preset 适配检查 |
| `npm run check:milky` | **需要可访问的 Lagrange.Milky** | 真实 HTTP 身份与 WS 握手，只读，不发送消息 |
| `npm run test:mcp-servers` | 离线 | MCP server 工具清单 |
| `node src/self-test.js` | 需要 DSH | DSH 会话、prompt 与事件流检查 |

`privacy-scan` 的本机规则文件 `scripts/privacy-rules.json` 不进仓库。没有该文件时只使用内置默认规则；本机规则会在默认规则之上追加。

## 4. 提交 PR

一个 PR 尽量只处理一个主题。请写清楚：

1. 改了什么、为什么，以及关联 issue；
2. 行为是否变化（配置项、工具名、端点、默认值）；
3. 做过哪些检查，以及哪些检查因环境限制没有执行；
4. 是否需要更新配置、重启 DSH 或重新运行安装脚本。

新增行为应补充相应回归，并加入 `scripts/test-audit.mjs`（如适合该审计子集）。配置、协议、工具名或权限边界变化时，同步更新 README、`docs/` 和 `config.example.json`。

不要提交真实 QQ 号 / 群号 / 昵称、token、密钥、本机绝对路径、`state/` 或 `node_modules/`。

## 5. 分支与许可

本仓库以 `main` 作为发布线、`dev` 作为开发线；外部 PR 请以 `dev` 为目标分支。提交 PR 即表示你同意贡献按本仓库的 [PolyForm Noncommercial 1.0.0](LICENSE) 发布。许可与第三方组件声明见 [NOTICE.md](NOTICE.md)。

## 6. 安全

不要用公开 issue 报告漏洞。请按 [SECURITY.md](SECURITY.md) 的私密上报流程提交。
