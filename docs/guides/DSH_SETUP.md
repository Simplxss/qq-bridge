# DSH 端安装说明（本机或另一台设备）

`qq-bridge` 仓库本身包含桥接、控制台和插件，但 **DSH 端的两个聊天模式（`qq-chat` / `qq-chat-v2`）以及 MCP 挂载** 不在仓库根目录，需要通过本说明安装到目标设备的 DSH 环境中。

## 兼容范围

桌面版端口自动发现默认开启。多实例或固定端点部署可将 `config.json` 的
`dsh.autoDiscoverPort` 设为 `false`，此时桥接只使用配置的地址，不扫描或重绑其他实例。

协议代际与预设 schema 必须分别匹配，不能只凭斜杠 RPC 判断可用性（[#9](https://github.com/Derpyu520/qq-bridge/issues/9)）。

| DSH 版本 | 处理方式 |
| --- | --- |
| 0.1.1-rc.2 及更早 | 历史标签 `v0.1.0`；当前分支不支持旧点号协议 |
| 0.1.2-alpha.1 | 历史标签 `v0.1.2-alpha.1` 使用 `persona.text`；当前分支不兼容该 schema |
| 0.1.2 的其他版本～0.1.4 | 当前预设不支持；没有逐版本验证的标签映射，建议升级到已验证版本 |
| 0.1.5-rc.1 / 0.1.7-rc.2 | 分别使用历史标签 `v0.1.5` / `v0.1.7` |
| 0.2.0-rc.2 / 0.2.1-rc.2 | 上一版适配目标；0.2.1 线使用 `v0.2.1-r1` / `v0.2.1-r2` |
| 0.2.2-rc.1 | 当前版本已有适配与验证记录（最终版本 `v0.2.2-final`，需 Node.js ≥24.9） |

DSH 0.2.2 起上游要求 Node.js **≥24.9**；桥接程序本身仍兼容 `>=22.13`，
与 DSH 同机部署时请以 DSH 的要求为准。历史标签不包含后续安全修复；
0.2.1-rc.3 / rc.4 的变化已并入 0.2.2 的适配与验证记录（见
[DSH 0.2.2 适配记录](DSH_022_ADAPTATION.md)），但仍不能把某个环境成功或失败的结果
推广到全部安装。

## 安装步骤

在目标设备上：

1. **克隆/获取仓库**：

   ```bash
   git clone https://github.com/Derpyu520/qq-bridge.git
   cd qq-bridge
   ```

   > 默认分支 `main` 是正式发布线，具体版本以 [Releases](https://github.com/Derpyu520/qq-bridge/releases) 为准，clone 下来无需切换分支。
   > `dev` 是开发与测试线，不保证稳定；只在想参与开发或测试未发布改动时才切过去。

2. **安装依赖**：

   ```bash
   npm ci
   ```


3. **创建配置文件**：

   ```bash
   cp config.example.json config.json
   ```

   > Windows CMD 用户请用：`copy config.example.json config.json`

   然后编辑 `config.json`，填写：

   - `milky.baseUrl`（例如 `http://127.0.0.1:3000`，填写 Lagrange.Milky HTTP/WS 共用的服务 origin，不要附加 `/api` 或 `/event`）
   - `milky.accessToken`（HTTP 使用 Bearer；WebSocket 使用 `access_token` 查询参数）
   - `milky.expectedSelfId`（机器人 QQ 号，建议必填，用于启动和重连时校验账号）
   - `dsh.authToken`（通常留空：桥接优先使用本机 DSH 持久化签名密钥生成会话 Cookie，不依赖 guard 日志；旧启动日志仅作为兼容兜底）
   - `ownerQQ`
   - `allow.private` / `allow.groups`

   首次从旧版桥接迁移时，先停止桥接与 DSH，备份并移走整个旧 `state/` 目录，再启动当前版本。不同传输层的会话状态、消息 ID 索引和 agent token 不应合并；请按 `MILKY_FINAL.md` 的说明重新初始化账号绑定状态。

4. **运行 DSH 端安装脚本**：

   ```bash
   node scripts/setup-dsh.mjs
   ```

   默认安装到 `web` profile；如果 DSH 使用其他 profile，可以传参：

   ```bash
   node scripts/setup-dsh.mjs <profile名>
   ```

   脚本会完成：

   - 安装 agent preset：通过 `plugins/qq-agent-presets` 这个 DSH bundle 把 `qq-chat` / `qq-chat-v2` 两条 `@deepseek-ai/dsh-agent-preset` 行插入 profile（DSH 0.1.7 起 preset **不再是** `~/.dsh/.agent-presets/<名>/` 目录，该目录完全不被读取）。patch 由 `scripts/build-agent-preset-patches.mjs` 从 `dsh/agent-presets/` 的权威源生成
   - 在 `~/.dsh/profiles/web/cordis.patch.yml` 挂载：
     - `mcp-qq`（`src/mcp-qq-safe.js`，带 `toolCallTimeoutMs: 725000`）
     - `mcp-qq-host`（`src/mcp-host-server.js`，提供 `milky_status`）
     - `mcp-web-search-safe`（`src/mcp-web-search-safe.js`）
   - 在 `~/.dsh/profiles/web/package.json` 注册 `qq-mode-console` 与 `qq-agent-presets`（`dsh.profile.bundles` + `link:` 依赖），并维护 `node_modules` 下的 junction
   - 把 `qq-mode` 的默认模式设为 `reserved2`（二代仿真）
   - 创建本地 `state/mode.json`（`mode: reserved2`）作为 DSH settings 不可用时的兜底
   - 尝试自动执行 `dsh plugin --profile web install`（当 `dsh` CLI 在 PATH 中可用时），注册两个插件的 bundle 依赖；若 `dsh` 不在 PATH，缺失依赖时 DSH 会提示补跑

   > 脚本可重复运行（幂等）：它会重建 `qq-agent-presets` 的 preset patch、更新 MCP 路径并重建失效的插件链接。
   > MCP 条目通过 YAML 解析后**按顶层 `insert` 内的条目 id 增删**（不依赖标记注释），支持带引号的 id、共享 `insert` 与行内 YAML，并保留其他插件配置和嵌套数据。
   > 脚本在写入前验证 YAML；无法解析时停止，不覆盖配置或 preset。只修复历史版本在文件开头遗留的多余 `[]`，不会删除正文中的空数组或文本。
   > YAML 格式与注释会在序列化时规范化；每次**实际改动内容**前，完整原文会保存在同目录的 `cordis.patch.yml.bak-<ISO 时间戳>`（例如 `cordis.patch.yml.bak-2026-10-31T13-10-31-123Z`），只保留最近 5 份；内容无需改动时不会新增备份。
   > 当前协议离线检查使用 `npm run test:milky`；兼容审计使用 `npm run test:audit`。测试命令只在维护或升级时按需执行。
   > 已存在的 `qq-bridge/state/mode.json` 会被保留（不覆盖用户设置）；全新安装才会写入 `mode: reserved2`。
   > 如果之后把 `qq-bridge` 目录移动/重新 clone 到别的路径，请重新运行一次本脚本，否则 DSH 里的 MCP/插件绝对路径会指向旧位置。
   > 也可用环境变量指定 DSH 根目录：`DSH_HOME=/path/to/.dsh node scripts/setup-dsh.mjs <profile>`。
   > `<profile>` 必须是单个目录名，不能包含路径分隔符或 `..` 路径跳转。离线准备配置时，可设置 `QQ_BRIDGE_SKIP_DSH_INSTALL=1` 跳过自动安装 bundle，随后手动运行 `dsh plugin --profile <profile> install`。
   > Windows 下脚本通过隐藏的 `cmd.exe` 调用 npm 的 `dsh.cmd` 启动器；`DSH_HOME` 和 profile 参数会传给该进程。

5. **重启 DSH**：

   必须重启 DSH（或让 DSH 重新加载 profile），新 preset 和 MCP 工具才会生效。

   > 默认模式为 **`reserved2`（二代仿真）**，即“文本不自动转发、AI 通过工具自主收发”。如果你想改用 `chat` / `closed-agent` / `reserved`，在**桥接控制台**（默认 `http://127.0.0.1:3100`）顶部按钮切换即可 —— 桥接会同时写入 DSH 设置与本地 `state/mode.json`，**无需重启**（每 5 秒轮询即时生效）。本地文件保存模式兜底与 `closedAgentPreset`；正常情况下模式以 DSH 设置为准，请通过控制台切换。

## 验证是否装好

离线协议回归：`npm run test:milky`。兼容审计：`npm run test:audit`。更新 preset 后需重新运行安装脚本并重启 DSH，现有 DSH 安装中的副本才会更新。

1. **一键自检**：`npm run verify:adaptation` —— 覆盖 preset persona schema、bundle patch 与工具守卫、版本身份一致性、preset fail-closed 护栏，以及运行中 DSH 的协议与活体回合（`qq-mode`、`session/projections`、`session/control`、`stopSessionWork`、`$events`、`session/modelCatalog` 等）。具体断言数量以脚本输出为准。
   > 若你的环境禁止起子进程（例如在 DSH 的沙箱会话里跑），脚本内那批 `node --check` 语法检查会被**显式记为跳过**（`⏭`）而不是报假失败 —— 请在普通终端重跑以覆盖它们。
2. **切换桥接模式**：打开桥接控制台（默认 `http://127.0.0.1:3100`），顶部的「聊天模式 / 封闭 Agent / 一代仿真模式 / 二代仿真模式」按钮即为当前生效的切换入口。控制台会同时写入 DSH 设置与本地 `state/mode.json`。
   > ℹ️ DSH 设置页 `Plugins → Plugin configuration` 里**不会**出现 `qq-mode` 卡片：该槽位要求插件自带浏览器半（`package.json` 的 `dsh.client` + `lib/client.js`），而 `plugins/qq-mode-console` 只实现了 host 半。`qq-mode` 命名空间本身**可用**（`settings/describe` 能列出、`settings/update` 能写成功），缺的只是那张 GUI 表单 —— 所以模式改走控制台。参见下方「常见问题」。
   > DSH 0.2.0 起命名空间**不再需要任何注册调用**：它由 profile 里 `id: qq-mode` 那条 loader entry + 插件导出的 `Config`（带 `volatile` 字段）推导出来。0.1.x 的 `ctx.settings.register()` 已被 DSH 删除。
3. **新建会话时**：agent preset 列表中应能看到：
   - `QQ 聊天角色`（`qq-chat`）
   - `QQ 聊天角色（二代仿真）`（`qq-chat-v2`）
4. **工具列表**：QQ 会话中应能看到 `mcp__qq__*`、`mcp__qq-host__*`、`mcp__web-search-safe__*` 等工具；不应看到 `dev_*` 等开发工具。

## 常见问题

- **Milky WebSocket 连接失败或反复重连**：确认 Lagrange.Milky 已启用 Event WebSocket，路径为 `/event`；`milky.baseUrl` 只填写 origin（例如 `http://127.0.0.1:3000`），不要填写 `/api`、`/event` 或单独的 WS 端口。远程连接必须显式设置 `milky.allowRemote: true`，默认还要求 HTTPS。
- **Milky HTTP 返回 401/403**：核对 `milky.accessToken` 是否与 Lagrange.Milky API token 一致，并确认反向代理没有删除 `Authorization`。WebSocket 使用 `access_token` 查询参数；代理日志应避免记录完整查询字符串。
- **控制台显示 HTTP 身份已验证，但 QQ 没有消息**：HTTP 登录信息和 WebSocket 握手都不能证明 QQ 事件接收链路正常。确认 Lagrange.Milky 登录的是 `milky.expectedSelfId` 对应账号，检查 Lagrange 事件日志、Event WebSocket 是否持续连接，并检查桥接日志中的账号离线/事件处理错误。没有新消息本身不代表连接故障。
- **Milky API 返回 404/405**：确认服务端实现包含所调用的 `/api/<action>` 路由，并使用 POST；不要把 WebSocket URL 当作 HTTP API 地址。
- **看不到 `qq-mode` 设置卡片**：这是**已知限制**，不是配置错误。DSH 的 `settings.plugin.item` 槽位只渲染「host 已注册的命名空间 ∩ 声明了该 key 的卡片」，而卡片必须由插件的**浏览器半**（`package.json` 的 `dsh.client` + `lib/client.js`）注册；`plugins/qq-mode-console` 目前只有 host 半。反复重跑 `setup-dsh.mjs` 或重启 DSH 都不会让卡片出现。要真正修好需补一个 `lib/client.js`。
- **改了模式却不生效 / 5 秒后被改回去**：**此问题已在 `src/bridge.js` 修复**（桥接需重启后生效）。历史成因：`refreshMode()` 每 5 秒被 `checkDsh` 调用一次，先读 DSH 的 `qq-mode` 命名空间，只要有合法值就**直接 return，完全忽略本地 `state/mode.json`**；而命名空间的默认值始终存在，所以 DSH 侧永远有值 —— 于是控制台写本地文件会在下一次轮询被覆盖回滚。现在 `POST /api/mode` 会**写穿到 DSH 设置**（`api.settings.update({ ns: 'qq-mode', patch: { mode } })`），响应里新增 `dshSynced` 字段；若写穿失败（DSH 未运行等）会记日志并保留本地值。注意 `settings/update` 在 0.2.0 是**多参数** RPC：args 是 `{ ns, patch, expectedRevision }` 平铺，**不是** `{ request: {...} }`（传 request 会被网关拒为 `gateway/arguments-invalid`）。同源问题：`closedAgentPreset` 在 DSH schema 里不存在，原先也因这个提前 return 而失效，现已改为始终以本地 `state/mode.json` 为准。若仍看到回滚，检查桥接日志里是否有「写穿 DSH 设置失败」。
- **MCP 工具没有出现**：确认 `cordis.patch.yml` 中三个 MCP 条目的路径指向当前仓库，并重启 DSH。
- **preset 没有出现**：DSH 0.1.7 起 preset **不再**是 `~/.dsh/.agent-presets/<名>/` 目录（该目录完全不被读取）。preset 现在是 profile 里的一条 `@deepseek-ai/dsh-agent-preset` 行，由 `plugins/qq-agent-presets` 这个 bundle 提供。检查 profile 的 `package.json` 的 `dsh.profile.bundles` 是否含 `qq-agent-presets`、`dependencies` 是否有对应的 `link:`，以及 `~/.dsh/profiles/web/node_modules/qq-agent-presets` 链接是否存在；缺了就重跑 `node scripts/setup-dsh.mjs` 再重启 DSH。桥接里可用 `npm run probe:protocol` / `npm run verify:adaptation` 确认 `agentPresets/list` 里能看到 `qq-chat`、`qq-chat-v2`。
- **安装完成但 RPC 看不到预设或设置**：先对照安装脚本与运行中的 DSH/桥接是否使用相同用户、`DSH_HOME` 和 profile。终端里的 `--dump-config` 只证明该终端所用配置已合成，不证明后台进程使用同一份配置。[#77 的最终讨论](https://github.com/Derpyu520/qq-bridge/issues/77)已将该次故障定位为运行用户不一致。若同一进程的插件注册表能看到预设，而 RPC 仍看不到，需保留安装形态和最小诊断继续定位 DSH 作用域问题（[#97](https://github.com/Derpyu520/qq-bridge/issues/97)）；不能回退到完整工具预设绕过检查。
- **`Cannot find package 'js-yaml'` 等依赖缺失**：Release 源码包不包含 `node_modules`。在仓库根目录运行 `npm ci`，按 `package-lock.json` 安装依赖后再启动。当前依赖通过 `package-lock.json` 固定，不需要额外的协议 SDK 安装后修补步骤。
- **网页、搜索或图片因 fake-ip 被拦截**：Clash/mihomo 的 fake-ip 可能把域名映射到 `198.18.0.0/15`，该段仍属于禁止访问的保留地址。可按 [mihomo DNS 官方文档](https://wiki.metacubex.one/config/dns/)切换 `enhanced-mode: redir-host`，或在 `fake-ip-filter-mode: blacklist` 时让受影响的公网域名命中 `fake-ip-filter`，使其返回真实地址；修改后清理代理及系统 DNS 缓存再试。桥接仍会校验真实解析结果，不提供跳过私有地址检查的开关（[#40](https://github.com/Derpyu520/qq-bridge/issues/40)、[#111](https://github.com/Derpyu520/qq-bridge/issues/111)）。
- **启动 DSH 报 `failed to parse overlay cordis.patch.yml: YAMLException`**：多为历史版脚本残留的空数组 `[]` 引发。重新运行最新版脚本（会自动剥离）即可，或手动删除该文件里独立成行的 `[]` 后重启 DSH。
- **启动 DSH 报 `cannot resolve profile bundle "qq-mode-console"`**：profile 的 bundle 依赖尚未安装。运行 `dsh plugin --profile web install`（`web` 换成你的实际 profile 名）后重启 DSH；新版脚本会尝试自动执行这一步。
- **启动 DSH 报 `failed to apply loader entry persona (@deepseek-ai/dsh-persona): invalid config: $.prefix missing required value`**：preset 的 persona 段缺少 `prefix`。DSH 0.1.5 起 `dsh-persona` 只接受 `prefix` / `suffix` / `complete` / `includeRuntimeContext`，而旧写法用的是 `text` —— schemastery 的 `z.object` 非 strict，未知键会被**静默忽略**，于是真正报出来的是「缺 `prefix`」（**不是**「`text` 这个键被拒绝」）。重新运行 `node scripts/setup-dsh.mjs`（本仓库 preset 已改为 `prefix`），或手动把 preset 里的 `text:` 改成 `prefix:`。可用 `node scripts/verify-persona-config.mjs` 提前自检。
- **profile 的 bundle 条目被重置**：升级 DSH 可能重置 `~/.dsh/profiles/web/package.json`，把 `qq-mode-console` 的依赖与 bundle 条目删掉（症状是启动报 `cannot resolve profile bundle`，或桥接读不到 `qq-mode` 设置值）。重新运行 `node scripts/setup-dsh.mjs`，再跑 `dsh plugin --profile web install` 并重启 DSH。
- **QQ preset 挂载失败，群里 AI 完全没反应**：`chat` / `reserved` / `reserved2`（会话可能属于 QQ 群）**必须**挂上 `qq-chat` / `qq-chat-v2`，否则桥接**直接拒绝建会话**并打日志 `⛔ 群聊/仿真会话缺少 preset …`——QQ 上表现为「发了消息没人回」，而桥接日志里能查到原因。这是有意的 fail-closed 设计：**「无 preset 会话」= DSH 默认 preset（通常 `standard`，含 bash/文件读写）**，降级过去等于把本地工具暴露给群里的任何人。`closed-agent` 模式（仅 owner 私聊）是唯一例外，那里本就使用完整工具面，允许回落。修复：确认 `plugins/qq-agent-presets` bundle 已注册进 profile（`bundles` + `link:` 依赖 + `node_modules` junction 三者齐备，跑 `node scripts/setup-dsh.mjs` 可自动补齐）并重启 DSH；若手改过 `config.json` 的 `agentPreset`，确认该名字确实在 DSH 的 preset 清单里。
- **发送消息失败或账号不匹配**：检查 `milky.expectedSelfId`、Lagrange 当前登录账号、API token 和 `milky.baseUrl`。账号在运行期间发生变化时，桥接会 fail-closed 并要求重启；不要把旧账号的 `state/` 索引复制给新账号。
