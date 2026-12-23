#!/usr/bin/env node
import { loadRepoModule, resolveHome, saveHome } from "./home.mjs";

function readArg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return "";
  return process.argv[index + 1] || "";
}

async function readStdin() {
  if (process.stdin.isTTY) return {};
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : {};
}

const home = resolveHome();
saveHome(home);
const store = await loadRepoModule("server/store.js");
const llm = await loadRepoModule("server/llm.js");
store.ensurePortableFolder();

const stdin = await readStdin();
const name = readArg("--name") || stdin.name || "默认模型";
const baseUrl = String(readArg("--base-url") || stdin.baseUrl || "").trim().replace(/\/+$/, "");
const model = String(readArg("--model") || stdin.model || "").trim();
const apiKey = String(readArg("--api-key") || stdin.apiKey || "");
const localNoKey = process.argv.includes("--local-no-key") || Boolean(stdin.localNoKey);

if (!baseUrl || !model) {
  process.stdout.write(
    `${JSON.stringify({ status: "need_model", error: "请提供接口地址和模型名", confirmedPrompt: "" }, null, 2)}\n`,
  );
  process.exit(1);
}

const config = store.loadConfig();
const secrets = store.loadSecrets();
const id = `conn-${Date.now()}`;
const connection = {
  id,
  name,
  provider: "openai-compatible",
  baseUrl,
  model,
  requiresKey: !localNoKey,
};
config.connections = [...(config.connections || []), connection];
config.selectedConnectionId = id;
if (apiKey) secrets.keys[id] = apiKey;
store.saveSecrets(secrets);
store.saveConfig(config);

try {
  const reply = await llm.testModelConnection(connection, apiKey);
  process.stdout.write(
    `${JSON.stringify(
      {
        status: "configured",
        name,
        model,
        baseUrl,
        test: "测试成功：模型已响应。",
        reply: String(reply).slice(0, 80),
      },
      null,
      2,
    )}\n`,
  );
} catch (error) {
  process.stdout.write(
    `${JSON.stringify(
      {
        status: "configured_but_test_failed",
        error: error.message,
        name,
        model,
        baseUrl,
      },
      null,
      2,
    )}\n`,
  );
  process.exit(2);
}
