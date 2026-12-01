# Lagrange.Milky 协议与运行说明

本文描述当前仓库的 QQ 网关实现。`src/milky/` 是唯一的传输层；主桥接通过 `MilkyBridgeBackend` 使用 Lagrange.Milky HTTP API 与 Event WebSocket，不提供其他网关后端。

## 1. 模块职责

| 模块 | 职责 |
| --- | --- |
| `connection.js` | 规范化 `milky` 配置、校验 URL / 账号 ID、处理环境变量覆盖与远程连接限制 |
| `client.js` | HTTP API 客户端、Bearer 鉴权、超时、响应体限制与类型化错误；不自动重试非幂等动作 |
| `events.js` | Event WebSocket 生命周期、连接超时、指数退避重连、事件边界与连接状态 |
| `message.js` | Milky 消息段和事件转换、引用作用域检查、出站段序列化 |
| `message-index.js` | 将 `(selfId, scene, peerId, messageSeq)` 映射为桥接本地正整数 ID；反向查找必须提供账号和会话作用域 |
| `bridge-backend.js` | 账号身份绑定、事件缓冲与去重、重连代次控制、发送前身份复核和消息索引生命周期 |
| `media.js` | 本地贴纸资源存储、文件边界与媒体辅助函数 |
| `operator-client.js` | MCP / CLI 使用的只读 Milky client；不打开桥接进程独占写入的消息索引 |

## 2. 配置

在 `config.json` 中设置：

```json
{
  "milky": {
    "baseUrl": "http://127.0.0.1:3000",
    "accessToken": "",
    "expectedSelfId": 123456789,
    "allowRemote": false
  }
}
```

- `baseUrl` 只填写 HTTP origin，不要附加 `/api` 或 `/event`。
- `accessToken` 是 Lagrange.Milky API 令牌。也可用 `MILKY_ACCESS_TOKEN` 覆盖。
- `expectedSelfId` 建议填写机器人 QQ 号；启动与重连时会验证账号一致性。
- `allowRemote` 默认为 `false`。远程连接必须显式启用；默认要求 HTTPS。
- `MILKY_BASE_URL` 可覆盖 `baseUrl`。

HTTP API 使用 `POST /api/<action>` 和 Bearer 鉴权；事件 WebSocket 使用 `/event`。WebSocket 鉴权参数可能出现在请求 URL 中，反向代理日志不得记录完整查询字符串。优先将网关绑定到回环接口或可信内网。

## 3. 身份与连接生命周期

桥接启动时读取登录信息并绑定 `state/milky-account.json`。账号与已配置的 `expectedSelfId` 或既有状态不一致时，启动或连接会失败关闭，不会把旧账号消息索引继续用于新账号。

每次 WebSocket 打开或重连时，桥接会重新验证账号身份。验证完成前收到的事件暂存于有界缓冲区；账号变化会锁定后端并停止事件连接。发送动作执行前也会再次验证身份和连接代次。网络超时不能证明远端未处理发送请求，因此不会盲目重试非幂等发送。

HTTP 登录信息成功或 WebSocket 握手成功，只能说明相应接口可达，不能证明 QQ 事件接收链路正常。显式离线事件会阻止发送；单纯没有新消息不代表连接故障。

## 4. 消息 ID 与引用

Milky 原生 `message_seq` 不是全局唯一值。桥接使用本地索引，将账号、会话场景、对端 ID 和原生序号绑定为本地消息 ID。反向查询必须同时匹配当前账号和会话，跨群、跨好友或跨账号引用会被拒绝。

索引采用有界持久化快照；过期或被裁剪的引用可能无法再解析。撤回事件会使相应引用失效。MCP 子进程只使用经过桥接授权的 API，不直接读写桥接进程独占的索引。

## 5. 消息与媒体能力

当前实现支持：

- 文本、群成员查询、消息引用与撤回事件；
- 群拍一拍 / 好友拍一拍事件及受控发送；
- 图片、语音发送和受限媒体读取；
- 按账号和会话隔离的本地表情库。

媒体 URL 与资源标识均视为不可信输入。图片 / 表情下载经过安全 URL 检查、重定向校验、响应体大小限制和图片内容检查；本地语音与表情文件受目录、文件类型和大小限制。不会让网关代为读取任意本地路径。

以下能力不在当前实现范围内：完整合并转发展开、原生 QQ 收藏同步、语音转写、原生表情实体查询，以及出站 `face` / `market_face` 消息段。合并转发仅保留经过限制的摘要和消息元数据。

## 6. DSH / MCP 集成

`setup-dsh.mjs` 管理以下 MCP server：

- `mcp__qq__*`：QQ 会话工具；发送操作仍通过桥接 API 和既有权限闸门。
- `mcp__qq-host__*`：本机桥接与 Milky 状态信息。
- `mcp__web-search-safe__*`：只读网页搜索和抓取。

preset 的工具注册期隐藏和执行期白名单由 `plugins/qq-agent-presets/qq-tool-restrict.mjs` 统一约束。更新 preset 或 MCP 路径后，重新运行 `node scripts/setup-dsh.mjs` 并重启 DSH。

## 7. 状态迁移与锁恢复

从较早的桥接传输版本升级时，先停止桥接与 DSH，备份并移走旧 `state/`，再使用当前版本初始化新的账号绑定状态。不要把旧会话 token、消息 ID 索引或账号标记合并到新的 Milky 状态。

已经运行当前 Milky 版本的实例进行普通升级时，应保留 `state/milky-account.json` 与 `state/milky-message-index.json`。不要只删除消息索引而保留账号标记。

异常退出后若遗留锁文件：

1. 停止所有桥接进程及自动重启程序；
2. 确认锁文件中的 PID 不存在且没有歧义；
3. 执行 `node scripts/recover-milky-lock.mjs --confirm-stopped`。

恢复脚本不会删除账号标记或消息索引。若锁文件损坏或进程状态不明确，应人工检查，不要强制删除。

## 8. 检查命令

- `npm run check:milky`：连接配置的真实网关，执行只读 HTTP 身份与 WebSocket 握手检查。
- `npm run test:milky`：本地 mock 协议回归，不代表真实 QQ 收发验证。
- `npm run test:audit`：执行审计子集中的离线回归。

以上命令会执行运行时检查或测试；仅需静态审查时，不应运行它们。
