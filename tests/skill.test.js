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

function runNode(script, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.on("error", reject);
  });
}

test("skill can install, configure once, and run gate without the web server", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompt-gate-skill-"));
  const env = {
    ...process.env,
    PROMPT_GATE_HOME: ROOT,
    PROMPT_GATE_DATA: path.join(tmp, "data"),
    PROMPT_GATE_SECRETS: path.join(tmp, "secrets.json"),
    MOCK_LLM_PORT: "3792",
    HOME: tmp,
  };

  const mock = spawn(process.execPath, ["scripts/mock-llm.mjs"], { cwd: ROOT, env, stdio: "ignore" });
  t.after(() => mock.kill());
  await waitFor("http://127.0.0.1:3792/health");

  const installed = await runNode("skills/prompt-gate/install.mjs", [], env);
  assert.equal(installed.code, 0, installed.stderr);
  const installJson = JSON.parse(installed.stdout);
  assert.equal(installJson.status, "installed");
  assert.equal(fs.existsSync(path.join(tmp, ".cursor", "skills", "prompt-gate", "SKILL.md")), true);

  const before = await runNode("skills/prompt-gate/run.mjs", ["--status"], env);
  assert.equal(JSON.parse(before.stdout).status, "need_model");

  const setup = await runNode(
    "skills/prompt-gate/setup.mjs",
    [
      "--name",
      "本地测试模型",
      "--base-url",
      "http://127.0.0.1:3792/v1",
      "--model",
      "mock",
      "--local-no-key",
    ],
    env,
  );
  assert.equal(setup.code, 0, setup.stdout + setup.stderr);
  assert.equal(JSON.parse(setup.stdout).status, "configured");

  const configText = fs.readFileSync(path.join(env.PROMPT_GATE_DATA, "config.json"), "utf8");
  assert.equal(configText.includes("apiKey"), false);

  const ask = await runNode("skills/prompt-gate/run.mjs", ["--prompt", "帮我写点东西"], env);
  const askJson = JSON.parse(ask.stdout);
  assert.equal(askJson.status, "ask");
  assert.equal(askJson.confirmedPrompt, "");

  const answers = {};
  for (const question of askJson.questions) {
    answers[question.question] = (question.choices || ["补充"])[0];
  }
  const ready = await runNode(
    "skills/prompt-gate/run.mjs",
    ["--prompt", "帮我写点东西", "--answers", JSON.stringify(answers)],
    env,
  );
  const readyJson = JSON.parse(ready.stdout);
  assert.equal(readyJson.status, "ready");
  assert.notEqual(readyJson.confirmedPrompt, "帮我写点东西");

  const clearPrompt = "写一封礼貌的邮件，提醒同事在周五 17:00 前发送周报，全文不超过 100 字。";
  const clear = await runNode("skills/prompt-gate/run.mjs", ["--prompt", clearPrompt], env);
  const clearJson = JSON.parse(clear.stdout);
  assert.equal(clearJson.status, "ready");
  assert.equal(clearJson.confirmedPrompt, clearPrompt);
});
