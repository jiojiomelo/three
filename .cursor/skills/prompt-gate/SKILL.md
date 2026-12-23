---
name: prompt-gate
description: 在对话里先过提示词关卡。用户给出任务、需求或提示词时使用：判断是否清楚，不清楚就追问，清楚或不改就放行，需要时改写，复核通过后才把确认后的提示词交回对话继续执行。
---

# 提示词关卡

完整说明在 `skills/prompt-gate/SKILL.md`。Cursor 对话里遇到用户任务或提示词时，先调用本机关卡。

```bash
curl -s http://127.0.0.1:3780/api/gate \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"用户原话","doNotChange":false,"answers":{}}'
```

- `ask`：先问用户，不要执行原任务
- `ready`：只用 `confirmedPrompt` 继续
- `review_failed`：不要使用结果
- `need_model`：让用户打开 http://127.0.0.1:3780 配置并测试模型
