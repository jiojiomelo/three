import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { judgePrompt, rewritePrompt, runGate } from "./flow.js";
import { testModelConnection } from "./llm.js";
import {
  connectionReady,
  ensurePortableFolder,
  folderStatus,
  listHistory,
  listStyles,
  listTemplates,
  loadConfig,
  loadSecrets,
  publicConnections,
  saveAccepted,
  saveConfig,
  saveSecrets,
  saveStyle,
  saveTemplate,
} from "./store.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3780);
const HOST = process.env.HOST || "127.0.0.1";

ensurePortableFolder();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function statePayload() {
  const config = loadConfig();
  const secrets = loadSecrets();
  const connections = publicConnections(config, secrets);
  const selected = connections.find((item) => item.id === config.selectedConnectionId);
  const folder = folderStatus();
  return {
    config: {
      selectedConnectionId: config.selectedConnectionId,
      selectedTemplateId: config.selectedTemplateId,
      selectedStyleId: config.selectedStyleId,
    },
    connections,
    templates: listTemplates(),
    styles: listStyles(),
    history: listHistory(),
    folder,
    modelReady: Boolean(selected && connectionReady(selected, secrets)),
    needModelMessage: "需要配置模型后才能判断、追问和改写。请打开「模型连接」，添加接口后点「测试模型」。窗口可以继续打开，工具不会内置密钥。",
  };
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/state") {
    return send(res, 200, statePayload());
  }
  if (req.method === "GET" && url.pathname === "/api/folder") {
    return send(res, 200, folderStatus());
  }
  if (req.method === "POST" && url.pathname === "/api/config") {
    const body = await readBody(req);
    const config = loadConfig();
    saveConfig({
      ...config,
      selectedConnectionId: body.selectedConnectionId ?? config.selectedConnectionId,
      selectedTemplateId: body.selectedTemplateId ?? config.selectedTemplateId,
      selectedStyleId: body.selectedStyleId ?? config.selectedStyleId,
    });
    return send(res, 200, statePayload());
  }
  if (req.method === "POST" && url.pathname === "/api/connections") {
    const body = await readBody(req);
    const config = loadConfig();
    const secrets = loadSecrets();
    const id = body.id || `conn-${Date.now()}`;
    const connection = {
      id,
      name: String(body.name || "未命名连接").trim(),
      provider: String(body.provider || "openai-compatible"),
      baseUrl: String(body.baseUrl || "").trim().replace(/\/+$/, ""),
      model: String(body.model || "").trim(),
      requiresKey: body.requiresKey !== false,
    };
    if (!connection.baseUrl || !connection.model) {
      return send(res, 400, { error: "请填写接口地址和模型名" });
    }
    config.connections = [...config.connections.filter((item) => item.id !== id), connection];
    if (body.apiKey) secrets.keys[id] = String(body.apiKey);
    if (body.select !== false) config.selectedConnectionId = id;
    saveSecrets(secrets);
    saveConfig(config);
    return send(res, 200, statePayload());
  }
  if (req.method === "POST" && url.pathname === "/api/connections/test") {
    const body = await readBody(req);
    const config = loadConfig();
    const secrets = loadSecrets();
    const saved = (config.connections || []).find((item) => item.id === body.id);
    const connection = {
      id: body.id || saved?.id || "",
      name: String(body.name || saved?.name || "未命名连接").trim(),
      baseUrl: String(body.baseUrl || saved?.baseUrl || "").trim().replace(/\/+$/, ""),
      model: String(body.model || saved?.model || "").trim(),
      requiresKey: body.requiresKey ?? saved?.requiresKey ?? true,
    };
    if (!connection.baseUrl || !connection.model) {
      return send(res, 400, { ok: false, error: "请填写接口地址和模型名" });
    }
    const apiKey = String(body.apiKey || secrets.keys[connection.id] || "");
    const local = ["127.0.0.1", "localhost", "::1"].some((host) => {
      try {
        return new URL(connection.baseUrl).hostname === host;
      } catch {
        return false;
      }
    });
    if (connection.requiresKey !== false && !apiKey && !local) {
      return send(res, 400, { ok: false, error: "请先填写 API 密钥，或勾选本地模型不需要密钥" });
    }
    try {
      const reply = await testModelConnection(connection, apiKey);
      const shortReply = reply.replace(/\s+/g, " ").trim();
      const message =
        shortReply && shortReply.length <= 40 && !shortReply.startsWith("{")
          ? `测试成功：模型已响应。回复：${shortReply}`
          : "测试成功：模型已响应。";
      return send(res, 200, {
        ok: true,
        message,
        reply,
      });
    } catch (error) {
      const message = error.name === "TimeoutError" || error.name === "AbortError"
        ? "测试失败：模型在 30 秒内没有响应"
        : `测试失败：${error.message}`;
      return send(res, 200, { ok: false, error: message });
    }
  }
  if (req.method === "DELETE" && url.pathname.startsWith("/api/connections/")) {
    const id = decodeURIComponent(url.pathname.slice("/api/connections/".length));
    const config = loadConfig();
    const secrets = loadSecrets();
    config.connections = config.connections.filter((item) => item.id !== id);
    delete secrets.keys[id];
    if (config.selectedConnectionId === id) config.selectedConnectionId = "";
    saveSecrets(secrets);
    saveConfig(config);
    return send(res, 200, statePayload());
  }
  if (req.method === "POST" && url.pathname === "/api/templates") {
    const body = await readBody(req);
    const saved = saveTemplate(body);
    const config = loadConfig();
    if (body.select) {
      config.selectedTemplateId = saved.id;
      saveConfig(config);
    }
    return send(res, 200, { template: saved, state: statePayload() });
  }
  if (req.method === "POST" && url.pathname === "/api/styles") {
    const body = await readBody(req);
    const saved = saveStyle(body);
    return send(res, 200, { style: saved, state: statePayload() });
  }
  if (req.method === "POST" && url.pathname === "/api/gate") {
    try {
      const body = await readBody(req);
      const result = await runGate({
        prompt: body.prompt,
        doNotChange: Boolean(body.doNotChange),
        answers: body.answers || {},
        saveHistory: body.saveHistory !== false,
      });
      return send(res, 200, result);
    } catch (error) {
      const status = error.code === "NEED_MODEL" ? 409 : 400;
      return send(res, status, {
        status: error.code === "NEED_MODEL" ? "need_model" : "error",
        error: error.message,
        code: error.code || "GATE_FAILED",
        confirmedPrompt: "",
      });
    }
  }
  if (req.method === "POST" && url.pathname === "/api/judge") {
    try {
      const body = await readBody(req);
      const result = await judgePrompt(body);
      return send(res, 200, result);
    } catch (error) {
      const status = error.code === "NEED_MODEL" ? 409 : 400;
      return send(res, status, { error: error.message, code: error.code || "JUDGE_FAILED" });
    }
  }
  if (req.method === "POST" && url.pathname === "/api/rewrite") {
    try {
      const body = await readBody(req);
      const result = await rewritePrompt(body);
      return send(res, 200, result);
    } catch (error) {
      const status = error.code === "NEED_MODEL" ? 409 : 400;
      return send(res, status, { error: error.message, code: error.code || "REWRITE_FAILED" });
    }
  }
  if (req.method === "POST" && url.pathname === "/api/confirm") {
    const body = await readBody(req);
    const action = body.action;
    if (!["accept", "edit_accept", "keep_original", "pass_accept"].includes(action)) {
      return send(res, 400, { error: "未知的确认操作" });
    }
    const originalPrompt = String(body.originalPrompt || "").trim();
    const confirmedPrompt =
      action === "keep_original"
        ? originalPrompt
        : String(body.confirmedPrompt || "").trim();
    if (!originalPrompt || !confirmedPrompt) {
      return send(res, 400, { error: "没有可保存的提示词" });
    }
    const config = loadConfig();
    const record = saveAccepted({
      originalPrompt,
      confirmedPrompt,
      action,
      rewritten: Boolean(body.rewritten) && action !== "keep_original",
      unsure: Boolean(body.unsure),
      templateId: config.selectedTemplateId,
      styleId: config.selectedStyleId,
      connectionId: config.selectedConnectionId,
    });
    return send(res, 200, { record, state: statePayload() });
  }

  return send(res, 404, { error: "未找到接口" });
}

function serveStatic(req, res, url) {
  const relative = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = path.normalize(path.join(PUBLIC, relative));
  if (!file.startsWith(PUBLIC)) return send(res, 403, "Forbidden");
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return send(res, 404, "Not found");
  }
  const ext = path.extname(file);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (error) {
    send(res, 500, { error: error.message || "服务器错误" });
  }
});

server.listen(PORT, HOST, () => {
  const folder = folderStatus();
  console.log(`提示词关卡已启动：http://${HOST}:${PORT}`);
  console.log("请用浏览器打开上面的地址，然后在「模型连接」里添加并测试模型。");
  console.log(`数据文件夹：${folder.dataPath}`);
  console.log(`密钥文件：${folder.secretsPath}`);
});
