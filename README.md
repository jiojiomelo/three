# 提示词关卡

本地提示词关卡：判断、追问、改写、复核，通过后再让 Cursor 或 ChatGPT 继续。没有本产品账号，也不做账号同步。历史和配置留在这台电脑。

本仓库是单独实现，不基于、也不修改 [linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)。许可证是 MIT，见 `LICENSE`。

安装方式按 2026-12-23 的官方格式：Cursor 使用 Skill / Plugin；ChatGPT 使用当前 Plugins 模型（skills + 本地 MCP）。Custom GPTs 已退役，不再作为安装方式。

## 安装、配置、使用

需要 Node.js 18 或更高版本。不必先手动 clone，也不必告诉对话一个本地路径。

### 一条命令安装

```bash
curl -fsSL https://raw.githubusercontent.com/jiojiomelo/three/cursor/prompt-gate-tool-4d46/scripts/install-plugin.sh | bash
```

如果这台电脑已经有本仓库：

```bash
node scripts/install-plugin.mjs
```

安装脚本会：

- 把 Cursor 插件放到 `~/.cursor/plugins/local/prompt-gate`
- 把技能放到 `~/.cursor/skills/prompt-gate` 和 `~/.agents/skills/prompt-gate`
- 把 ChatGPT / Codex 本地插件放到 `~/.codex/plugins/prompt-gate`
- 写入个人插件目录 `~/.agents/plugins/marketplace.json`

当前还没有上架到 Cursor 市场或 ChatGPT 公共插件目录。两个上架入口都要发布者本人登录，并经过审核。在上架完成前，继续用上面的本地安装。

### Cursor

1. 运行上面的安装命令。
2. 重新加载 Cursor 窗口。
3. 打开 Customize，确认 `prompt-gate` 插件或技能已出现。
4. 新开对话，让它调用 `prompt_gate_status`。
5. 如果还没有模型，只配置一次：名称、接口地址、模型名、API 密钥。本地模型可以不填密钥。
6. 之后直接提任务。关卡会判断、追问、改写、复核，通过后才继续。

Cursor 个人技能和本地插件装在本机。换电脑需要再装一次，并再配置一次 API。

### ChatGPT / GPT

ChatGPT 当前官方连接方式是插件里的应用授权，不是在 ChatGPT 网页里填写本机 API key。本关卡要调用你自己的模型，并要求历史留在本机，所以最接近的官方安装是 **ChatGPT 桌面版的本地插件 + 本地 MCP**。

1. 运行上面的安装命令。
2. 重启 ChatGPT 桌面版。
3. 打开 Plugins，选择个人来源 Prompt Gate Local，安装 `prompt-gate`。
4. 如提示连接本地 MCP，允许本机 `prompt-gate` 服务。
5. 新开对话，调用 `prompt_gate_status`。
6. 如果还没有模型，只配置一次本地 API：名称、接口地址、模型名、API 密钥。密钥保存在 `~/.config/prompt-gate/secrets.json`。
7. 之后直接提任务。

必须由你完成、而且不能做成 ChatGPT 网页一键安装的部分：

- 使用 ChatGPT 桌面版。网页和手机不能运行这个本地 MCP，也拿不到本机历史。
- 本机要有 Node.js。
- 第一次在本机配置你自己的模型 API。这不是 ChatGPT 账号授权，也不是我们的产品登录。
- 插件还没有提交到 ChatGPT 公共目录。本地 MCP 的公共上架目前只对已批准的合作方开放，并且要发布者完成身份验证。未上架前，只能走本地/个人插件目录。

符合条件的 ChatGPT Business / Enterprise 等工作区如果支持 Skills 上传，也可以上传技能包；那仍然不能代替本机模型和本地历史。

## 关卡流程

1. 判断提示词。
2. 不清楚就追问，最多 3 个问题，不编造缺失事实。
3. 已经清楚，或用户要求不改：放行且不改写。
4. 用户回答追问后：必须按回答改写，不能把原文原样交回。
5. 复核：是否改变意图、是否编造事实、是否改写了清楚提示词。
6. 只有复核通过，才返回确认后的提示词。

## 本地数据

- 历史和配置：`~/.config/prompt-gate/data`
- 密钥：`~/.config/prompt-gate/secrets.json`
- 可选网页：`npm start` 后打开 http://127.0.0.1:3780，只用于查看设置和历史

## 测试

```bash
npm test
```
