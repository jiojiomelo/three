# 提示词关卡

独立的小工具：把提示词判断、追问、改写、复核后，再交给 Cursor、GPT 或其他对话继续使用。

本仓库是单独实现，不基于、也不修改 [linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)。

用户只要告诉对话工具技能在哪里。对话工具负责安装、配置模型，并在之后的任务里先过关卡。网页不是必须的，只在查看设置或历史时打开。

## 对 Cursor 或 GPT 说这一句

把路径换成这台电脑上的实际位置：

```text
技能在 /path/to/three/skills/prompt-gate，请安装并配置提示词关卡；模型只配一次，之后我的任务都先过这个关卡再继续。
```

如果当前对话已经在这个仓库里，也可以说：

```text
技能在 skills/prompt-gate，请安装并配置提示词关卡；模型只配一次，之后我的任务都先过这个关卡再继续。
```

对话工具应自己运行安装和关卡脚本。只有第一次需要你提供模型名称、接口地址、模型名和密钥。

## 技能自己会做什么

1. 运行 `node skills/prompt-gate/install.mjs`，记住仓库位置，并复制到 `~/.cursor/skills/prompt-gate` 和 `~/.agents/skills/prompt-gate`
2. 运行 `node skills/prompt-gate/run.mjs --status` 检查是否已有模型
3. 如果还没有模型，向你要一次配置，再运行 `setup.mjs` 并测试连接
4. 之后每次任务运行 `run.mjs --prompt "用户原话"`
5. 不清楚就追问；回答后改写；复核通过才继续对话

这些步骤不需要先 `npm start`，也不需要一直开着网页。

## 可选：打开网页

网页只用于查看设置、测试连接和历史：

```bash
npm start
```

浏览器打开 [http://127.0.0.1:3780](http://127.0.0.1:3780)。

## 新电脑准备

需要 [Node.js 18 或更高版本](https://nodejs.org/)。

```bash
git clone https://github.com/jiojiomelo/three.git
cd three
git checkout cursor/prompt-gate-tool-4d46
git pull origin cursor/prompt-gate-tool-4d46
```

然后把上面那句告诉 Cursor 或 GPT，并把路径换成这台电脑上的 `skills/prompt-gate`。

## 关卡流程

1. 判断提示词。
2. 不清楚就追问，最多 3 个问题，不编造缺失事实。
3. 已经清楚，或用户要求不改：放行且不改写。
4. 用户回答追问后：必须按回答改写，不能把原文原样交回。
5. 复核：是否改变意图、是否编造事实、是否改写了清楚提示词。
6. 只有复核通过，才返回确认后的提示词，对话再继续。

## 可带走的文件夹

默认数据目录是仓库下的 `data/`。规则、模板、风格、历史和已确认提示词都在这个文件夹里。内置 33 个中文模板。

模型 API 密钥单独保存在 `~/.config/prompt-gate/secrets.json`，不会写进 `data/`。

## 测试

```bash
npm test
```
