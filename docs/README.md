# 文档索引

本索引只列出当前仓库中仍适用的使用指南、工程说明与安全资料。目录结构见 [FOLDER_MAP.md](FOLDER_MAP.md)。

## 安装、使用与运维

| 文档 | 内容 |
| --- | --- |
| [DSH 安装指南](guides/DSH_SETUP.md) | DSH 依赖、MCP / preset 安装、启动与故障排查 |
| [Milky 协议与运行说明](guides/MILKY_FINAL.md) | 当前唯一 QQ 网关实现、配置、消息索引、媒体边界与运行限制 |
| [权限与安全规则](../RULES.md) | 运行模式、权限分层、人格与管理命令 |
| [控制台「令牌与花费」看板](guides/TOKEN_USAGE_CONSOLE.md) | 用量来源、计价口径、API、配置和存储 |
| [控制台离线预览](guides/CONSOLE-UI-TESTING.md) | `npm run preview:console` 与内存 fixture 使用说明 |
| [发布前隐私检查](guides/PRIVACY.md) | 工作树与历史扫描、命中判读及 CI 用法 |
| [安全基线与威胁模型](guides/SECURITY_BASELINE.md) | 已实现的安全边界、残余风险与改动检查单 |
| [第三方组件与数据传输说明](../NOTICE.md) | 许可、依赖、外部网关、网络出口与使用风险 |
| [安全报告策略](../SECURITY.md) | 私密漏洞报告渠道与部署侧要求 |
| [参与贡献](../CONTRIBUTING.md) | 环境、检查、PR 与分支协作方式 |

## 工程适配记录

| 文档 | 内容 | 状态 |
| --- | --- | --- |
| [DSH 0.2.2 适配记录](guides/DSH_022_ADAPTATION.md) | DSH 0.2.2-rc.1 适配证据、思考强度、会话恢复权限与 Node 基线 | 历史工程记录；当前安装说明以 DSH 安装指南为准 |

## 按需求查找

| 需求 | 入口 |
| --- | --- |
| 安装、升级或排查网关连接 | [DSH 安装指南](guides/DSH_SETUP.md) 与 [Milky 运行说明](guides/MILKY_FINAL.md) |
| 了解模式、权限与管理命令 | [使用规则](../RULES.md) |
| 修改人格卡 | [人格卡写作规范](../roles/README.md) |
| 查看用量与费用口径 | [用量看板](guides/TOKEN_USAGE_CONSOLE.md) |
| 预览控制台 | [控制台离线预览](guides/CONSOLE-UI-TESTING.md) |
| 修改安全相关代码 | [安全基线](guides/SECURITY_BASELINE.md) |
| 查找目录或脚本用途 | [FOLDER_MAP](FOLDER_MAP.md) |
| 报告安全问题 | [安全策略](../SECURITY.md) |
