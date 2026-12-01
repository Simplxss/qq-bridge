# qq-bridge · Lagrange.Milky

当前维护仓库（fork）: [Simplxss/qq-bridge](https://github.com/Simplxss/qq-bridge)

通过 Lagrange.Milky 将 QQ 群聊和私聊接入 DeepSeek Harness（DSH）。项目保留会话管理、角色、人设、记忆、白名单、限流、审计与本地媒体处理能力。QQ 网关由使用者独立部署和登录；本项目只通过 Lagrange.Milky 的 HTTP API 与 Event WebSocket 通信。

## 环境

- Windows 10 / 11。
- Node.js 22.13+；若当前 DSH 版本要求更高版本，以 DSH 要求为准。
- 独立运行并已登录的 Lagrange.Milky，启用 HTTP API 与 Event WebSocket。
- 可用的 DSH 实例，按实际环境配置地址与认证。
- 图片/语音处理按需安装 FFmpeg、ffprobe。

## 配置与启动

从 `config.example.json` 复制并按部署环境创建 `config.json`。至少配置：

```json
{
  "milky": {
    "baseUrl": "http://127.0.0.1:3000",
    "accessToken": "",
    "expectedSelfId": null,
    "allowRemote": false
  }
}
```

同时填写 DSH 地址与认证、QQ 白名单、管理员 QQ 号和控制台令牌。`MILKY_BASE_URL` / `MILKY_ACCESS_TOKEN` 环境变量可覆盖网关地址和令牌。远程网关默认拒绝；启用远程连接时必须显式设置 `milky.allowRemote: true`，默认还要求 HTTPS。

首次从较早版本升级时，先停止桥接与 DSH，备份并移走旧 `state/`，再启动当前版本。旧会话状态和消息索引不应直接合并到新的账号绑定状态。已经运行当前 Milky 版本的实例升级时，应保留现有账号标记与消息索引。

```sh
npm ci
node scripts/setup-dsh.mjs
# 重启 DSH，以加载 qq / qq-host MCP 与更新后的预设
npm start
```

控制台默认监听 `http://127.0.0.1:3100`。如果崩溃后锁文件残留，先停止所有桥接实例和自动重启程序，再执行：

```sh
node scripts/recover-milky-lock.mjs --confirm-stopped
```

该命令只恢复确认失效的进程锁，不删除消息索引或账号标记。

## 协议与能力边界

- HTTP 使用 `POST /api/<action>`；事件使用 WebSocket `/event`。
- 消息 ID 是桥接本地、按账号和会话隔离的索引，不等同于 Milky 原生消息序号。
- 支持文本、引用、群成员查询、撤回事件、拍一拍、图片、语音发送和会话隔离的本地表情库。
- 合并转发保留受限摘要，不提供完整节点展开；原生 QQ 收藏同步、语音转写、原生表情实体查询及 `face` / `market_face` 出站段不在当前能力范围内。
- 媒体下载经过安全 URL、文件大小和图片内容校验；本地表情按会话隔离。
- HTTP 身份验证或 WebSocket 握手成功，不等于 QQ 事件接收链路已正常；没有新消息也不能单独作为断线依据。

## 运维检查

```sh
npm run check:milky   # 对真实网关执行只读 HTTP / WS 握手检查
npm run privacy-scan  # 隐私扫描
```

## 文档与许可

- [DSH 安装与排障](docs/guides/DSH_SETUP.md)
- [Milky 协议与运行说明](docs/guides/MILKY_FINAL.md)
- [安全基线](docs/guides/SECURITY_BASELINE.md)
- [文档索引](docs/README.md)

项目按 [PolyForm Noncommercial 1.0.0](LICENSE) 发布；第三方组件和数据传输说明见 [NOTICE.md](NOTICE.md)。
