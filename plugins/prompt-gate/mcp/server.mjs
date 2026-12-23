#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME = path.join(PLUGIN_ROOT, "runtime");
process.env.PROMPT_GATE_HOME = process.env.PROMPT_GATE_HOME || RUNTIME;

const store = await import(pathToFileURL(path.join(RUNTIME, "server", "store.js")).href);
const flow = await import(pathToFileURL(path.join(RUNTIME, "server", "flow.js")).href);
const llm = await import(pathToFileURL(path.join(RUNTIME, "server", "llm.js")).href);

store.ensurePortableFolder();

const TOOLS = [
  {
    name: "prompt_gate_status",
    description: "Check whether the local prompt gate has a configured model.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "prompt_gate_configure",
    description: "Save the model connection once. The API key stays in the local secrets file, not in history.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        baseUrl: { type: "string" },
        model: { type: "string" },
        apiKey: { type: "string" },
        localNoKey: { type: "boolean" },
      },
      required: ["baseUrl", "model"],
    },
  },
  {
    name: "prompt_gate_run",
    description: "Judge a prompt, ask if unclear, rewrite after answers, review, and return a confirmed prompt only when review passes.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        doNotChange: { type: "boolean" },
        answers: { type: "object" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "prompt_gate_history",
    description: "Read local prompt-gate history from this computer.",
    inputSchema: { type: "object", properties: {} },
  },
];

function send(message) {
  const json = JSON.stringify(message);
  process.stdout.write(`Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`);
}

function result(id, value) {
  send({ jsonrpc: "2.0", id, result: value });
}

function fail(id, message) {
  send({ jsonrpc: "2.0", id, error: { code: -32000, message } });
}

function textResult(value) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

async function configure(args) {
  const config = store.loadConfig();
  const secrets = store.loadSecrets();
  const id = `conn-${Date.now()}`;
  const connection = {
    id,
    name: String(args.name || "默认模型"),
    provider: "openai-compatible",
    baseUrl: String(args.baseUrl || "").trim().replace(/\/+$/, ""),
    model: String(args.model || "").trim(),
    requiresKey: !args.localNoKey,
  };
  if (!connection.baseUrl || !connection.model) {
    return { status: "need_model", error: "请提供接口地址和模型名" };
  }
  config.connections = [...(config.connections || []), connection];
  config.selectedConnectionId = id;
  if (args.apiKey) secrets.keys[id] = String(args.apiKey);
  store.saveSecrets(secrets);
  store.saveConfig(config);
  try {
    await llm.testModelConnection(connection, args.apiKey || "");
    return { status: "configured", name: connection.name, model: connection.model, test: "测试成功：模型已响应。" };
  } catch (error) {
    return { status: "configured_but_test_failed", error: error.message };
  }
}

async function callTool(name, args = {}) {
  if (name === "prompt_gate_status") {
    const config = store.loadConfig();
    const secrets = store.loadSecrets();
    const selected = (config.connections || []).find((item) => item.id === config.selectedConnectionId);
    const ready = Boolean(selected && store.connectionReady(selected, secrets));
    return {
      status: ready ? "ready_to_run" : "need_model",
      model: selected ? { name: selected.name, model: selected.model, baseUrl: selected.baseUrl } : null,
      dataPath: store.dataDir(),
    };
  }
  if (name === "prompt_gate_configure") return configure(args);
  if (name === "prompt_gate_run") {
    try {
      return await flow.runGate({
        prompt: args.prompt,
        doNotChange: Boolean(args.doNotChange),
        answers: args.answers || {},
        saveHistory: true,
      });
    } catch (error) {
      return {
        status: error.code === "NEED_MODEL" ? "need_model" : "error",
        error: error.message,
        confirmedPrompt: "",
      };
    }
  }
  if (name === "prompt_gate_history") {
    return { history: store.listHistory() };
  }
  throw new Error(`Unknown tool: ${name}`);
}

let buffer = Buffer.alloc(0);
process.stdin.on("data", async (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) return;
    const header = buffer.slice(0, headerEnd).toString("utf8");
    const match = header.match(/Content-Length:\s*(\d+)/i);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) return;
    const body = buffer.slice(start, start + length).toString("utf8");
    buffer = buffer.slice(start + length);
    let message;
    try {
      message = JSON.parse(body);
    } catch {
      continue;
    }
    try {
      if (message.method === "initialize") {
        result(message.id, {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "prompt-gate", version: "0.2.0" },
        });
      } else if (message.method === "notifications/initialized" || message.method === "initialized") {
        // no response
      } else if (message.method === "tools/list") {
        result(message.id, { tools: TOOLS });
      } else if (message.method === "tools/call") {
        const value = await callTool(message.params?.name, message.params?.arguments || {});
        result(message.id, textResult(value));
      } else if (message.method === "ping") {
        result(message.id, {});
      } else if (message.id !== undefined) {
        fail(message.id, `Unsupported method: ${message.method}`);
      }
    } catch (error) {
      if (message.id !== undefined) fail(message.id, error.message);
    }
  }
});
