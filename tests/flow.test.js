import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(url) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // retry
    }
    await wait(100);
  }
  throw new Error(`timeout waiting for ${url}`);
}

test("judge flow with mock model: vague asks, clear passes, confirm saves", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompt-gate-flow-"));
  const env = {
    ...process.env,
    PROMPT_GATE_DATA: path.join(tmp, "data"),
    PROMPT_GATE_SECRETS: path.join(tmp, "secrets.json"),
    PORT: "3790",
    MOCK_LLM_PORT: "3791",
    HOST: "127.0.0.1",
  };

  const mock = spawn(process.execPath, ["scripts/mock-llm.mjs"], { cwd: ROOT, env, stdio: "ignore" });
  const app = spawn(process.execPath, ["server/index.js"], { cwd: ROOT, env, stdio: "ignore" });
  t.after(() => {
    mock.kill();
    app.kill();
  });

  await waitFor("http://127.0.0.1:3791/health");
  await waitFor("http://127.0.0.1:3790/api/state");

  const empty = await fetch("http://127.0.0.1:3790/api/state").then((res) => res.json());
  assert.equal(empty.modelReady, false);
  assert.equal(empty.folder.exists, true);
  assert.match(empty.needModelMessage, /需要配置模型/);

  const blocked = await fetch("http://127.0.0.1:3790/api/judge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "帮我写点东西" }),
  });
  assert.equal(blocked.status, 409);

  const draftTest = await fetch("http://127.0.0.1:3790/api/connections/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "本地测试模型",
      baseUrl: "http://127.0.0.1:3791/v1",
      model: "mock",
      requiresKey: false,
    }),
  }).then((res) => res.json());
  assert.equal(draftTest.ok, true);
  assert.match(draftTest.message, /测试成功/);
  assert.match(draftTest.message, /模型已响应/);

  const badTest = await fetch("http://127.0.0.1:3790/api/connections/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      baseUrl: "http://127.0.0.1:3799/v1",
      model: "missing",
      requiresKey: false,
    }),
  }).then((res) => res.json());
  assert.equal(badTest.ok, false);
  assert.match(badTest.error, /测试失败/);

  await fetch("http://127.0.0.1:3790/api/connections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "本地测试模型",
      baseUrl: "http://127.0.0.1:3791/v1",
      model: "mock",
      apiKey: "local-mock",
      requiresKey: false,
    }),
  });

  const saved = await fetch("http://127.0.0.1:3790/api/state").then((res) => res.json());
  const savedTest = await fetch("http://127.0.0.1:3790/api/connections/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: saved.config.selectedConnectionId }),
  }).then((res) => res.json());
  assert.equal(savedTest.ok, true);

  const configText = fs.readFileSync(path.join(env.PROMPT_GATE_DATA, "config.json"), "utf8");
  assert.equal(configText.includes("local-mock"), false);
  assert.equal(configText.includes("apiKey"), false);

  const vague = await fetch("http://127.0.0.1:3790/api/judge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "帮我写点东西" }),
  }).then((res) => res.json());
  assert.equal(vague.status, "ask");
  assert.ok(vague.questions.length > 0 && vague.questions.length <= 3);

  const answered = await fetch("http://127.0.0.1:3790/api/judge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "帮我写点东西",
      answers: {
        "这段提示词要完成什么具体任务？": "写邮件",
        "结果给谁用，或用在哪个工具里？": "Cursor",
        "有没有必须遵守的长度、语气或格式？": "没有额外要求",
      },
    }),
  }).then((res) => res.json());
  assert.equal(answered.rewritten, true);
  assert.notEqual(answered.result, "帮我写点东西");
  assert.equal(answered.reviewPassed, true);
  assert.match(answered.result, /写邮件/);

  const clearPrompt =
    "写一封礼貌的邮件，提醒同事在周五 17:00 前发送周报，全文不超过 100 字。";
  const clear = await fetch("http://127.0.0.1:3790/api/judge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: clearPrompt }),
  }).then((res) => res.json());
  assert.equal(clear.status, "pass");
  assert.equal(clear.rewritten, false);
  assert.equal(clear.result, clearPrompt);
  assert.equal(clear.reviewPassed, true);

  const gateAsk = await fetch("http://127.0.0.1:3790/api/gate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "帮我写一本小说", saveHistory: false }),
  }).then((res) => res.json());
  assert.equal(gateAsk.status, "ask");
  assert.equal(gateAsk.confirmedPrompt, "");

  const gateReady = await fetch("http://127.0.0.1:3790/api/gate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: clearPrompt, saveHistory: false }),
  }).then((res) => res.json());
  assert.equal(gateReady.status, "ready");
  assert.equal(gateReady.confirmedPrompt, clearPrompt);

  const before = await fetch("http://127.0.0.1:3790/api/state").then((res) => res.json());
  assert.equal(before.history.length, 0);

  const confirmed = await fetch("http://127.0.0.1:3790/api/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "pass_accept",
      originalPrompt: clearPrompt,
      confirmedPrompt: clearPrompt,
      rewritten: false,
    }),
  }).then((res) => res.json());
  assert.equal(confirmed.state.history.length, 1);

  const folder = await fetch("http://127.0.0.1:3790/api/folder").then((res) => res.json());
  assert.equal(folder.exists, true);
  assert.equal(fs.existsSync(folder.dataPath), true);
  assert.equal(folder.parts.rules, true);
  assert.equal(folder.parts.templates, true);
  assert.equal(folder.parts.styles, true);
  assert.equal(folder.parts.history, true);
  assert.equal(folder.parts.confirmed, true);
});
