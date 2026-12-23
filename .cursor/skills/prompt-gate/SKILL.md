---
name: prompt-gate
description: 用户指出本技能位置，或给出任务、需求、提示词时使用。先自行安装配置，模型只配一次；之后判断、追问、改写、复核，通过后把确认后的提示词交回对话继续。
---

# 提示词关卡

完整步骤在仓库 `skills/prompt-gate/SKILL.md`。用户指出技能位置后，你自己安装和配置，不要让用户手动开网页或服务。

```bash
node skills/prompt-gate/install.mjs
node skills/prompt-gate/run.mjs --status
node skills/prompt-gate/run.mjs --prompt "用户原话"
```

- `need_model`：向用户要一次模型配置，运行 `skills/prompt-gate/setup.mjs`
- `ask`：先问用户，不要执行原任务
- `ready`：只用 `confirmedPrompt` 继续
- 网页只在用户要看设置或历史时才打开
