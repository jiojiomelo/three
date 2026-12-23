#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { configDir, loadRepoModule, resolveHome, saveHome } from "./home.mjs";

function readArg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return "";
  return process.argv[index + 1] || "";
}

function parseAnswers(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    throw new Error("answers 必须是 JSON 对象");
  }
}

async function readStdin() {
  if (process.stdin.isTTY) return {};
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : {};
}

async function ensureHelper(home) {
  if (!process.argv.includes("--with-web")) return { started: false };
  try {
    const response = await fetch("http://127.0.0.1:3780/api/state");
    if (response.ok) return { started: false, url: "http://127.0.0.1:3780" };
  } catch {
    // start below
  }
  fs.mkdirSync(configDir(), { recursive: true });
  const log = fs.openSync(path.join(configDir(), "web.log"), "a");
  const child = spawn(process.execPath, [path.join(home, "server", "index.js")], {
    cwd: home,
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, PROMPT_GATE_HOME: home },
  });
  child.unref();
  for (let i = 0; i < 20; i += 1) {
    try {
      const response = await fetch("http://127.0.0.1:3780/api/state");
      if (response.ok) return { started: true, url: "http://127.0.0.1:3780" };
    } catch {
      // wait until the helper is listening
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { started: true, url: "http://127.0.0.1:3780", warning: "本地页面服务已尝试启动，但还没有响应" };
}

const home = resolveHome();
saveHome(home);
const store = await loadRepoModule("server/store.js");
const flow = await loadRepoModule("server/flow.js");
store.ensurePortableFolder();

const helper = await ensureHelper(home);

if (process.argv.includes("--status")) {
  const config = store.loadConfig();
  const secrets = store.loadSecrets();
  const selected = (config.connections || []).find((item) => item.id === config.selectedConnectionId);
  process.stdout.write(
    `${JSON.stringify(
      {
        status: selected && store.connectionReady(selected, secrets) ? "ready_to_run" : "need_model",
        home,
        model: selected ? { name: selected.name, model: selected.model, baseUrl: selected.baseUrl } : null,
        webOptional: "http://127.0.0.1:3780",
        helper,
      },
      null,
      2,
    )}\n`,
  );
  process.exit(0);
}
const stdin = await readStdin();
const prompt = readArg("--prompt") || stdin.prompt || "";
const answers = readArg("--answers") ? parseAnswers(readArg("--answers")) : stdin.answers || {};
const doNotChange = process.argv.includes("--do-not-change") || Boolean(stdin.doNotChange);

try {
  const result = await flow.runGate({ prompt, answers, doNotChange, saveHistory: true });
  process.stdout.write(`${JSON.stringify({ ...result, helper }, null, 2)}\n`);
  process.exit(result.status === "ready" ? 0 : 2);
} catch (error) {
  process.stdout.write(
    `${JSON.stringify(
      {
        status: error.code === "NEED_MODEL" ? "need_model" : "error",
        error: error.message,
        confirmedPrompt: "",
        chatHint: "请向用户要一次模型名称、接口地址、模型名和密钥，然后运行 setup.mjs。不要打开网页，除非用户要看设置或历史。",
      },
      null,
      2,
    )}\n`,
  );
  process.exit(1);
}
