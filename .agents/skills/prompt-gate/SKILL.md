---
name: prompt-gate
description: 在对话里先过提示词关卡。用户给出任务、需求或提示词时使用：判断是否清楚，不清楚就追问，清楚或不改就放行，需要时改写，复核通过后才把确认后的提示词交回对话继续执行。
---

# 提示词关卡

完整说明与脚本在仓库的 `skills/prompt-gate/`。本文件让 Cursor 和其他读取 `.agents/skills` 的工具能发现这个技能。

在执行用户任务之前，先调用本机提示词关卡。不要跳过关卡直接按模糊原文开工。

## 调用

确保已运行 `npm start`，然后：

```bash
curl -s http://127.0.0.1:3780/api/gate \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"用户原话","doNotChange":false,"answers":{}}'
```

或：

```bash
node scripts/gate.mjs --prompt "用户原话"
```

## 如何处理返回

- `status=ask`：把问题原样问用户，不要编造事实，也不要执行原任务
- 用户回答后，带着 `answers` 再调用一次
- `status=ready`：只用 `confirmedPrompt` 继续对话
- `status=review_failed`：不要使用结果
- `status=need_model`：让用户先在 http://127.0.0.1:3780 配置并测试模型

用户说不要改时传 `doNotChange: true`。
