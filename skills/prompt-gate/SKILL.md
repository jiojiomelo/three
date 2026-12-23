---
name: prompt-gate
description: 用户指出本技能位置，或给出任务、需求、提示词时使用。先自行安装配置，模型只配一次；之后判断、追问、改写、复核，通过后把确认后的提示词交回对话继续。
---

# 提示词关卡

用户只要告诉你这个技能在哪里，你就负责安装、配置和调用。不要让用户自己打开网页，也不要让用户手动一直开着服务。网页只在用户要看设置或历史时才打开。

## 用户怎么指向技能

用户可能会说技能路径、仓库路径，或本文件所在目录。记下这个位置，后面都从这里运行脚本。

## 第一次：安装

在技能目录运行：

```bash
node install.mjs
```

这会记住仓库位置，并把技能复制到 `~/.cursor/skills/prompt-gate` 和 `~/.agents/skills/prompt-gate`。

然后检查是否已有模型：

```bash
node run.mjs --status
```

如果返回 `need_model`，向用户要一次：名称、接口地址、模型名、API 密钥。本地模型可说明不需要密钥。不要把密钥写进对话记录以外的地方，也不要写进 `data/`。

```bash
node setup.mjs --name "DeepSeek" --base-url "https://api.deepseek.com/v1" --model "deepseek-chat" --api-key "用户提供的密钥"
```

本地模型：

```bash
node setup.mjs --name "Ollama" --base-url "http://127.0.0.1:11434/v1" --model "模型名" --local-no-key
```

配置成功后不要再问模型，除非用户要更换。

## 之后每次对话

用户给出任务、需求或提示词时，先运行：

```bash
node run.mjs --prompt "用户原话"
```

用户回答追问后：

```bash
node run.mjs --prompt "用户原话" --answers '{"问题原文":"用户回答"}'
```

用户明确说不要改：

```bash
node run.mjs --prompt "用户原话" --do-not-change
```

`run.mjs` 会自己执行判断、追问、改写和复核，不需要先 `npm start`。

## 如何处理返回

- `status=ask`：把 `questions` 原样问用户，最多 3 个。不要编造缺失事实，也不要执行原任务。
- `status=ready`：复核已通过。只用 `confirmedPrompt` 继续对话。
- `status=review_failed`：不要使用结果。
- `status=need_model`：向用户要一次模型配置，运行 `setup.mjs`，然后重试。

## 关卡流程

1. 判断提示词
2. 不清楚就追问
3. 已经清楚，或用户要求不改：不改写
4. 用户回答追问后：必须按回答改写，不能把原文原样交回
5. 复核：是否改变意图、是否编造事实、是否改写了清楚提示词
6. 只有复核通过，才返回确认后的提示词

网页 `http://127.0.0.1:3780` 是可选的，只用于查看设置和历史。如需打开，运行 `node run.mjs --with-web --status`，它会在需要时自动启动本地页面服务。
