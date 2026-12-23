# 提示词关卡

独立的小工具：把提示词判断、追问、改写后，由你确认，再复制到 Cursor、GPT 或其他 AI 里使用。

本仓库是单独实现，不基于、也不修改 [linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)。

## 新电脑怎么用

需要先安装 [Node.js 18 或更高版本](https://nodejs.org/)。这个工具没有第三方依赖，`npm install` 可以省略；如果习惯先安装也可以执行。

当前功能在分支 `cursor/prompt-gate-tool-4d46` 上。新电脑按下面做：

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

没有配置模型时，窗口仍会打开，并提示需要模型。判断、追问、改写都要调用你自己配置的模型，工具不会内置密钥。

## 配置模型

1. 打开页面后，点顶部 **模型连接**，或点提示条上的 **去配置模型**。
2. 填写连接：
   - 名称：例如 `DeepSeek`
   - 接口地址：OpenAI 兼容地址，例如 `https://api.deepseek.com/v1`
   - 模型名：例如 `deepseek-chat`
   - API 密钥：你自己的密钥。本地模型如 Ollama 可勾选「本地模型，不需要密钥」
3. 点 **测试模型**。成功会显示模型回复；失败会显示错误原因。
4. 点 **保存连接**。保存后会再自动测一次。
5. 回到主界面，确认 **优化模型** 已选中该连接。也可以再点主界面的 **测试模型**。
6. 然后输入提示词即可使用。

常用本地例子：接口地址 `http://127.0.0.1:11434/v1`，模型名填你在 Ollama 里的模型，勾选不需要密钥。

## 可带走的文件夹

默认数据目录是仓库下的 `data/`。规则、模板、风格、历史和已确认提示词都在这个文件夹里。把整个文件夹复制到另一台电脑后，用环境变量指向它即可继续用：

```bash
PROMPT_GATE_DATA=/path/to/data npm start
```

界面顶部会显示当前数据文件夹的绝对路径。

目录内容：

- `rules/`：判断、追问、改写规则
- `templates/`：优化模板。内置 33 个中文模板，文本来自提示词优化器模板管理的查看内容；仍可在模板设置里新增自己的模板
- `styles/`：风格（和模板分开）
- `history/`：确认后才写入的历史
- `confirmed/`：确认后的提示词
- `config.json`：普通配置（不含密钥）

模型 API 密钥单独保存在数据文件夹之外，默认是 `~/.config/prompt-gate/secrets.json`。可用 `PROMPT_GATE_SECRETS` 改路径。复制数据文件夹时不会带上密钥。换电脑后需要重新填写密钥，再点一次 **测试模型**。

## 使用流程

1. 按上面的步骤配置并测试模型。
2. 输入原始提示词。输入停顿后自动判断。
3. 已经清楚、或勾选「不要改这条提示词」的，放行且不改写。
4. 不清楚的最多追问 3 个问题，不会编造缺失事实。
5. 需要改写时，按所选模板和风格改写，不改变原意。
6. 改写过、或工具不确定时，需要确认：接受、编辑后接受、再问一次、保留原文。
7. 只有确认后才写入历史。确认后的提示词可一键复制。

## 测试

```bash
npm test
```
