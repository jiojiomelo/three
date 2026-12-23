---
name: prompt-gate
description: Use when the user gives a task, request, or prompt. Configure the local model API once if needed, then judge, ask, rewrite, review, and continue only with the confirmed prompt.
---

# Prompt Gate

This plugin runs locally. Do not ask the user to log in to a prompt-gate account. History and config stay on this computer.

## First use

1. Call `prompt_gate_status`.
2. If it returns `need_model`, ask once for name, API base URL, model name, and API key. Local models can skip the key.
3. Call `prompt_gate_configure` with those values. Do not write the key into project files.
4. After configure succeeds, do not ask again unless the user wants to change the model.

## Every task

Call `prompt_gate_run` with the user's original prompt.

- `ask`: ask the returned questions. Do not invent missing facts. Do not start the original task.
- After the user answers, call `prompt_gate_run` again with `answers`.
- `ready`: continue only with `confirmedPrompt`.
- `review_failed`: do not use the result.
- If the user says not to change the prompt, set `doNotChange` to true.

The optional local page is only for viewing settings and history.
