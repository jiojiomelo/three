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

function encode(message) {
  const json = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`;
}

function readMessages(stream, count) {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    const messages = [];
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (true) {
        const headerEnd = buffer.indexOf("\r\n\r\n");
        if (headerEnd === -1) return;
        const header = buffer.slice(0, headerEnd).toString("utf8");
        const match = header.match(/Content-Length:\s*(\d+)/i);
        const length = Number(match[1]);
        const start = headerEnd + 4;
        if (buffer.length < start + length) return;
        messages.push(JSON.parse(buffer.slice(start, start + length).toString("utf8")));
        buffer = buffer.slice(start + length);
        if (messages.length >= count) {
          stream.off("data", onData);
          resolve(messages);
        }
      }
    };
    stream.on("data", onData);
    stream.on("error", reject);
  });
}

test("plugin installer and local MCP keep the gate on this computer", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompt-gate-plugin-"));
  const env = {
    ...process.env,
    HOME: tmp,
    PROMPT_GATE_DATA: path.join(tmp, "data"),
    PROMPT_GATE_SECRETS: path.join(tmp, "secrets.json"),
    MOCK_LLM_PORT: "3793",
  };

  const install = spawn(process.execPath, ["scripts/install-plugin.mjs"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  install.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  const code = await new Promise((resolve) => install.on("close", resolve));
  assert.equal(code, 0, stdout);
  const installed = JSON.parse(stdout);
  assert.equal(installed.status, "installed");
  assert.equal(fs.existsSync(path.join(ROOT, "plugins", "prompt-gate", "runtime", "server", "flow.js")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "plugins", "prompt-gate", "README.md")), true);
  assert.equal(fs.existsSync(path.join(tmp, ".cursor", "plugins", "local", "prompt-gate", "plugin.json")), true);
  assert.equal(fs.existsSync(path.join(tmp, ".cursor", "plugins", "local", "prompt-gate", "runtime", "server", "flow.js")), true);
  assert.equal(fs.existsSync(path.join(tmp, ".agents", "plugins", "marketplace.json")), true);
  assert.equal(fs.existsSync(path.join(tmp, ".cursor", "skills", "prompt-gate", "SKILL.md")), true);

  const mock = spawn(process.execPath, ["scripts/mock-llm.mjs"], { cwd: ROOT, env, stdio: "ignore" });
  t.after(() => mock.kill());
  await waitFor("http://127.0.0.1:3793/health");

  const server = spawn(process.execPath, [path.join(tmp, ".cursor", "plugins", "local", "prompt-gate", "mcp", "server.mjs")], {
    cwd: path.join(tmp, ".cursor", "plugins", "local", "prompt-gate"),
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  t.after(() => server.kill());

  const pending = readMessages(server.stdout, 4);
  server.stdin.write(encode({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
  server.stdin.write(encode({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }));
  server.stdin.write(
    encode({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "prompt_gate_configure",
        arguments: {
          name: "本地测试模型",
          baseUrl: "http://127.0.0.1:3793/v1",
          model: "mock",
          localNoKey: true,
        },
      },
    }),
  );
  server.stdin.write(
    encode({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "prompt_gate_run",
        arguments: { prompt: "写一封礼貌的邮件，提醒同事在周五 17:00 前发送周报，全文不超过 100 字。" },
      },
    }),
  );
  const messages = await pending;
  const listed = messages.find((item) => item.id === 2);
  assert.equal(listed.result.tools.some((tool) => tool.name === "prompt_gate_run"), true);
  const configured = JSON.parse(messages.find((item) => item.id === 3).result.content[0].text);
  assert.equal(configured.status, "configured");
  const ran = JSON.parse(messages.find((item) => item.id === 4).result.content[0].text);
  assert.equal(ran.status, "ready");
  assert.equal(ran.confirmedPrompt.includes("周五"), true);
  assert.equal(fs.existsSync(path.join(tmp, "data", "config.json")), true);
  assert.equal(fs.readFileSync(path.join(tmp, "data", "config.json"), "utf8").includes("apiKey"), false);
});
