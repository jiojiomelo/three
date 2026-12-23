# 提示词关卡

独立的小工具：把提示词判断、追问、改写、复核后，再交给 Cursor、GPT 或其他对话继续使用。

本仓库是单独实现，不基于、也不修改 [linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)。

网页用来配置模型、测试连接、选择模板和查看历史。对话里通过技能调用关卡，不要跳过关卡直接执行模糊原文。

## 新电脑怎么用

需要先安装 [Node.js 18 或更高版本](https://nodejs.org/)。这个工具没有第三方依赖，`npm install` 可以省略。

当前功能在分支 `cursor/prompt-gate-tool-4d46` 上。

```bash
git clone https://github.com/jiojiomelo/three.git
cd three
git checkout cursor/prompt-gate-tool-4d46
git pull origin cursor/prompt-gate-tool-4d46
npm install
npm start
```

如果这台电脑已经有仓库：

```bash
cd three
git fetch origin
git checkout cursor/prompt-gate-tool-4d46
git pull origin cursor/prompt-gate-tool-4d46
npm install
npm start
```

浏览器打开 [http://127.0.0.1:3780](http://127.0.0.1:3780)。

没有配置模型时，窗口仍会打开，并提示需要模型。判断、追问、改写、复核都要调用你自己配置的模型，工具不会内置密钥。

## 配置模型

1. 打开页面后，点顶部 **模型连接**，或点提示条上的 **去配置模型**。
2. 填写连接：
   - 名称：例如 `DeepSeek`
   - 接口地址：OpenAI 兼容地址，例如 `https://api.deepseek.com/v1`
   - 模型名：例如 `deepseek-chat`
   - API 密钥：你自己的密钥。本地模型如 Ollama 可勾选「本地模型，不需要密钥」
3. 点 **测试模型**。成功会显示模型已响应；失败会显示错误原因。
4. 点 **保存连接**。保存后会再自动测一次。
5. 回到主界面，确认 **优化模型** 已选中该连接。也可以再点主界面的 **测试模型**。

常用本地例子：接口地址 `http://127.0.0.1:11434/v1`，模型名填你在 Ollama 里的模型，勾选不需要密钥。

## 安装技能

技能文件夹是 `skills/prompt-gate/`，里面有 `SKILL.md`。仓库里也放了 Cursor 和其他工具能自动发现的副本：

- Cursor 项目技能：`.cursor/skills/prompt-gate/SKILL.md`
- 通用项目技能：`.agents/skills/prompt-gate/SKILL.md`

### Cursor

在本仓库里打开 Cursor 即可。如果要在所有项目里使用：

```bash
mkdir -p ~/.cursor/skills
cp -R skills/prompt-gate ~/.cursor/skills/
```

然后新开一个 Cursor 对话。输入 `/` 应能看到 `prompt-gate`。

### GPT 或其他聊天工具

1. 保持本机 `npm start` 运行。
2. 把 `skills/prompt-gate/SKILL.md` 的全文贴进该工具的自定义说明、系统提示或技能说明。
3. 允许该工具执行本机命令，或由你代为执行下面的调用。

## 对话里怎么调用

先保证网页已启动，并且模型已测试通过。然后让对话调用：

```bash
curl -s http://127.0.0.1:3780/api/gate \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"用户原话","doNotChange":false,"answers":{}}'
```

也可以：

```bash
node scripts/gate.mjs --prompt "用户原话"
```

返回值：

- `status=ask`：把 `questions` 问用户。不要编造事实，也不要继续执行原任务。
- 用户回答后，再调用一次，并把回答放进 `answers`。
- `status=ready`：复核已通过，只用 `confirmedPrompt` 继续对话。
- `status=review_failed`：不要使用结果。
- `status=need_model`：先回网页配置并测试模型。

用户明确说不要改时，传 `"doNotChange": true`。

## 关卡流程

1. 判断提示词。
2. 不清楚就追问，最多 3 个问题，不编造缺失事实。
3. 已经清楚，或用户要求不改：放行且不改写。
4. 用户回答追问后：必须按回答改写，不能把原文原样交回。
5. 复核：是否改变意图、是否编造事实、是否改写了清楚提示词。
6. 只有复核通过，才返回确认后的提示词，对话再继续。

## 可带走的文件夹

默认数据目录是仓库下的 `data/`。规则、模板、风格、历史和已确认提示词都在这个文件夹里。

```bash
PROMPT_GATE_DATA=/path/to/data npm start
```

- `rules/`：判断、追问、改写、复核规则
- `templates/`：优化模板。内置 33 个中文模板
- `styles/`：风格（和模板分开）
- `history/`：确认或关卡复核通过后写入的历史
- `confirmed/`：确认后的提示词
- `config.json`：普通配置（不含密钥）

模型 API 密钥单独保存在数据文件夹之外，默认是 `~/.config/prompt-gate/secrets.json`。可用 `PROMPT_GATE_SECRETS` 改路径。

## 网页使用流程

1. 配置并测试模型。
2. 输入原始提示词。输入停顿后自动判断。
3. 已经清楚、或勾选「不要改这条提示词」的，放行且不改写。
4. 不清楚的最多追问 3 个问题。
5. 回答追问后会改写，再复核。
6. 网页上仍可确认：接受、编辑后接受、再问一次、保留原文。
7. 历史可在顶部 **历史** 里查看。

## 测试

```bash
npm test
```
