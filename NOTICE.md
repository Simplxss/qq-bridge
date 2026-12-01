# NOTICE

本文件说明 qq-bridge（下称「本软件」）的著作权、许可范围、第三方组件、外部服务与数据传输边界。本文件不是许可条款；如与 `LICENSE` 不一致，以 `LICENSE` 为准。

---

## 一、著作权与许可

本软件著作权由 Derpyu520 及 qq-bridge 贡献者共同享有，依 **PolyForm Noncommercial License 1.0.0**（SPDX：`PolyForm-Noncommercial-1.0.0`）授权。许可全文见 [`LICENSE`](LICENSE)，官方文本见 <https://polyformproject.org/licenses/noncommercial/1.0.0>。

许可范围以 `LICENSE` 正文为准。个人学习、研究、实验、业余项目，以及许可定义的非商业组织用途，可在该许可约束下使用；商业使用不在授权范围内。随软件分发时，应按 `LICENSE` 中的 Required Notice 要求保留许可声明。

`v0.2.1-r1` 及更早发布版本仍按其发布时的 MIT 条款处理；后续版本及其修改适用相应版本发布时附带的许可。仓库内 `plugins/qq-agent-presets` 与 `plugins/qq-mode-console` 子包随根项目采用相同许可。

## 二、第三方组件与外部服务

### 2.1 npm 依赖

本软件通过 `package.json` / `package-lock.json` 声明并锁定以下运行依赖。各组件仍受其自身许可约束：

| 组件 | 用途 | 许可信息 |
| --- | --- | --- |
| `@deepseek-ai/dsh-host-apiproxy`、`@deepseek-ai/schemastery` | DSH API 客户端与配置 schema | 以对应发布包中的许可文件为准 |
| `@modelcontextprotocol/sdk` | MCP server / client 协议实现 | MIT，详见发布包 |
| `js-yaml` | YAML 配置读写 | MIT，详见发布包 |
| `zod` | MCP 输入 schema 校验 | MIT，详见发布包 |

依赖版本以锁文件为准。分发或修改第三方组件时，应同时遵守其上游许可与 NOTICE 要求。

### 2.2 Lagrange.Milky

Lagrange.Milky 是独立部署的外部 QQ 网关，不包含在本仓库的源代码、安装包或依赖清单中。本软件通过其 HTTP API 与 Event WebSocket 进行互操作；不会下载、打包、安装或管理网关进程。网关本身的许可、使用条件与平台合规义务由其上游项目及使用者分别承担。

## 三、独立关系

qq-bridge 是独立维护的第三方工具，与 Lagrange、腾讯 / QQ、DeepSeek 之间不存在隶属、官方合作或背书关系。本软件不包含 QQ 客户端、账号登录实现或签名服务，也不修改 QQ 客户端或外部网关本体。

## 四、数据传输

本软件运行时的主要网络出口如下。部署方应在部署前知悉，并按适用法律与所在平台规则履行告知义务。

| 目的地 | 传输的数据 | 默认行为 | 关闭或限制方式 |
| --- | --- | --- | --- |
| 本机 DSH（示例默认 `127.0.0.1:3080`） | QQ 消息文本、昵称、会话上下文，以及按需处理的图片 / 音频内容 | 启用 | 不运行 DSH |
| LLM 提供方（经 DSH 调用） | DSH 发送的提示词、消息上下文和媒体内容 | 取决于 DSH provider / model 配置 | 在 DSH 中更换 provider / model 或停止调用 |
| Lagrange.Milky 网关（示例默认 `127.0.0.1:3000`） | 入站 QQ 事件与消息数据；出站消息段、动作参数及账号查询 | 启用 | 不接入 QQ 网关 |
| `web_search` → DeepSeek 搜索接口 / Bing 回退 / 自定义 `webSearch.baseURL` | 搜索关键词；自定义端点可能同时收到配置的 API key 请求头。黑话自动研究启用时，群聊提取的词条可能作为搜索关键词 | 取决于 `webSearch` 与 `slang.autoResearch` 配置 | 不挂载网页搜索 MCP，或关闭自动研究 |
| `web_fetch` → 公网 URL | 由模型或聊天内容线索决定的网页 URL 与请求 | 按工具调用启用 | 不挂载网页搜索 MCP；安全下载器会拦截内网、私有及保留地址 |
| QQ CDN 或其他公网媒体地址 | 消息中的媒体资源标识 / URL 与下载请求 | 收到或处理媒体时启用 | 不处理含媒体的消息；下载仍受 URL 与内容校验约束 |

Lagrange.Milky 的 HTTP API 使用配置的访问令牌；Event WebSocket 连接也会携带鉴权信息。部署方应保护令牌，并避免在反向代理访问日志中记录完整的鉴权查询参数。

本软件不包含遥测、统计或 phone-home 机制。上表不包括安装依赖、操作系统或使用者自行启动的其他服务所产生的网络流量。

## 五、使用风险与免责

1. 使用第三方协议工具接入 QQ，可能违反平台服务条款并导致账号受限，风险由使用者承担。
2. 本软件可能将聊天内容交由第三方大语言模型处理，并代账号发送消息。部署方应配置明确的白名单、权限与审计规则，不应向任意群聊或陌生人开放。
3. 部署方应保护网关令牌、DSH 凭据、控制台令牌、`config.json` 与 `state/` 的访问权限，不应将 DSH 或本软件的管理端口暴露到公网。
4. 本软件按「现状」提供，不附带任何明示或默示担保。在适用法律允许的最大范围内，著作权人不对使用本软件所产生的后果承担责任；具体以 `LICENSE` 的 No Liability 条款为准。

## 六、联系

- 安全漏洞：按 [SECURITY.md](SECURITY.md) 通过 GitHub 私密漏洞上报渠道提交，不要在公开 issue 中披露。
- 许可与合规问题：通过本仓库 issue 联系维护者。
