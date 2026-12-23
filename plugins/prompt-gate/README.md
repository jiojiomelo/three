# 提示词关卡

本机插件。没有本产品登录。历史和配置留在这台电脑。安装后只配置一次模型 API。

需要 Node.js 18 或更高版本。

## 做什么

1. 判断提示词是否已经清楚。
2. 不清楚时最多追问 3 个问题，不编造缺失事实。
3. 已经清楚，或用户要求不改：放行且不改写。
4. 用户回答追问后，按回答改写。
5. 复核通过后，才返回确认后的提示词。

## 配置

第一次调用 `prompt_gate_status`。如果返回 `need_model`，调用 `prompt_gate_configure`，提供：

- 名称
- OpenAI 兼容接口地址
- 模型名
- API 密钥。本地模型可以不提供密钥。

密钥保存在 `~/.config/prompt-gate/secrets.json`，不写入插件目录，也不写入历史。

历史和普通配置在 `~/.config/prompt-gate/data`。

## 工具

- `prompt_gate_status`：检查是否已有模型
- `prompt_gate_configure`：保存一次模型连接并测试
- `prompt_gate_run`：判断、追问、改写、复核
- `prompt_gate_history`：读取本机历史

ChatGPT 网页和手机不能运行这个本地 MCP。需要桌面版，并且本地 MCP 的公共上架目前只对已批准的合作方开放。
