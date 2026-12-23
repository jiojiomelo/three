import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  process.env.PROMPT_GATE_HOME || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."),
);
const DEFAULTS = path.join(ROOT, "defaults");

export function dataDir() {
  if (process.env.PROMPT_GATE_DATA) return path.resolve(process.env.PROMPT_GATE_DATA);
  if (process.env.PROMPT_GATE_HOME) {
    return path.join(os.homedir(), ".config", "prompt-gate", "data");
  }
  return path.join(ROOT, "data");
}

export function secretsPath() {
  return path.resolve(
    process.env.PROMPT_GATE_SECRETS ||
      path.join(os.homedir(), ".config", "prompt-gate", "secrets.json"),
  );
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  fs.renameSync(tmp, file);
}

function copyIfMissing(from, to) {
  if (!fs.existsSync(to)) {
    ensureDir(path.dirname(to));
    fs.copyFileSync(from, to);
  }
}

function copyDirFiles(fromDir, toDir) {
  ensureDir(toDir);
  if (!fs.existsSync(fromDir)) return;
  for (const name of fs.readdirSync(fromDir)) {
    const src = path.join(fromDir, name);
    if (fs.statSync(src).isFile()) copyIfMissing(src, path.join(toDir, name));
  }
}

function syncBuiltinTemplates() {
  const fromDir = path.join(DEFAULTS, "templates");
  const toDir = path.join(dataDir(), "templates");
  ensureDir(toDir);
  if (!fs.existsSync(fromDir)) return;
  for (const name of fs.readdirSync(fromDir)) {
    if (!name.endsWith(".json")) continue;
    const src = path.join(fromDir, name);
    const dest = path.join(toDir, name);
    const incoming = readJson(src, null);
    if (!incoming) continue;
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(src, dest);
      continue;
    }
    const existing = readJson(dest, null);
    if (!existing || existing.builtin) fs.copyFileSync(src, dest);
  }
}

export function ensurePortableFolder() {
  const dir = dataDir();
  ensureDir(dir);
  ensureDir(path.join(dir, "rules"));
  ensureDir(path.join(dir, "templates"));
  ensureDir(path.join(dir, "styles"));
  ensureDir(path.join(dir, "history"));
  ensureDir(path.join(dir, "confirmed"));
  copyIfMissing(path.join(DEFAULTS, "config.json"), path.join(dir, "config.json"));
  copyDirFiles(path.join(DEFAULTS, "rules"), path.join(dir, "rules"));
  syncBuiltinTemplates();
  copyDirFiles(path.join(DEFAULTS, "styles"), path.join(dir, "styles"));
  const readme = path.join(dir, "README.md");
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(
      readme,
      [
        "# 提示词关卡数据文件夹",
        "",
        "把整个文件夹复制到另一台电脑即可带走规则、模板、风格、历史和已确认提示词。",
        "模型 API 密钥不在这个文件夹里。",
        "",
      ].join("\n"),
      "utf8",
    );
  }
  return dir;
}

export function loadConfig() {
  ensurePortableFolder();
  const config = readJson(path.join(dataDir(), "config.json"), {});
  return {
    selectedConnectionId: config.selectedConnectionId || "",
    selectedTemplateId: config.selectedTemplateId || "professional",
    selectedStyleId: config.selectedStyleId || "keep-voice",
    connections: Array.isArray(config.connections)
      ? config.connections.map(stripKey)
      : [],
  };
}

function stripKey(connection) {
  const { apiKey, key, secret, ...rest } = connection || {};
  return rest;
}

export function saveConfig(next) {
  const clean = {
    selectedConnectionId: next.selectedConnectionId || "",
    selectedTemplateId: next.selectedTemplateId || "professional",
    selectedStyleId: next.selectedStyleId || "keep-voice",
    connections: (next.connections || []).map(stripKey),
  };
  writeJson(path.join(dataDir(), "config.json"), clean);
  return clean;
}

export function loadSecrets() {
  const file = secretsPath();
  const data = readJson(file, { keys: {} });
  return { keys: data.keys && typeof data.keys === "object" ? data.keys : {} };
}

export function saveSecrets(secrets) {
  const file = secretsPath();
  ensureDir(path.dirname(file));
  writeJson(file, { keys: secrets.keys || {} });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Windows or restricted FS may ignore chmod.
  }
}

export function readRule(name) {
  return fs.readFileSync(path.join(dataDir(), "rules", name), "utf8");
}

function listJsonDir(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => readJson(path.join(dir, name), null))
    .filter(Boolean)
    .sort((a, b) => {
      const left = `${a.category || ""}/${a.group || ""}/${a.name || a.id}`;
      const right = `${b.category || ""}/${b.group || ""}/${b.name || b.id}`;
      return left.localeCompare(right, "zh");
    });
}

export function listTemplates() {
  return listJsonDir(path.join(dataDir(), "templates"));
}

export function listStyles() {
  return listJsonDir(path.join(dataDir(), "styles"));
}

export function getTemplate(id) {
  return listTemplates().find((item) => item.id === id) || listTemplates()[0];
}

export function getStyle(id) {
  return listStyles().find((item) => item.id === id) || listStyles()[0];
}

function safeId(id) {
  return String(id || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 64);
}

export function saveTemplate(template) {
  const id = safeId(template.id) || `tpl-${Date.now()}`;
  const record = {
    id,
    name: String(template.name || "未命名模板").trim(),
    description: String(template.description || "").trim(),
    category: String(template.category || "自定义").trim(),
    group: String(template.group || "自定义").trim(),
    format: String(template.format || "").trim(),
    builtin: Boolean(template.builtin),
    content: String(template.content || ""),
  };
  writeJson(path.join(dataDir(), "templates", `${id}.json`), record);
  return record;
}

export function saveStyle(style) {
  const id = safeId(style.id) || `style-${Date.now()}`;
  const record = {
    id,
    name: String(style.name || "未命名风格").trim(),
    description: String(style.description || "").trim(),
    content: String(style.content || ""),
  };
  writeJson(path.join(dataDir(), "styles", `${id}.json`), record);
  return record;
}

export function listHistory() {
  const dir = path.join(dataDir(), "history");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => readJson(path.join(dir, name), null))
    .filter(Boolean)
    .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
}

export function saveAccepted({
  originalPrompt,
  confirmedPrompt,
  action,
  rewritten,
  unsure,
  templateId,
  styleId,
  connectionId,
}) {
  const id = `h-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const savedAt = new Date().toISOString();
  const record = {
    id,
    savedAt,
    originalPrompt,
    confirmedPrompt,
    action,
    rewritten: Boolean(rewritten),
    unsure: Boolean(unsure),
    templateId,
    styleId,
    connectionId,
  };
  writeJson(path.join(dataDir(), "history", `${id}.json`), record);
  const confirmedName = `${id}.md`;
  fs.writeFileSync(
    path.join(dataDir(), "confirmed", confirmedName),
    `${confirmedPrompt}\n`,
    "utf8",
  );
  writeJson(path.join(dataDir(), "confirmed", `${id}.json`), {
    id,
    savedAt,
    file: confirmedName,
    prompt: confirmedPrompt,
  });
  return record;
}

export function publicConnections(config, secrets) {
  return (config.connections || []).map((connection) => {
    const local = isLocalUrl(connection.baseUrl);
    const hasKey = Boolean(secrets.keys[connection.id]);
    return {
      ...stripKey(connection),
      hasKey,
      ready: local || hasKey || connection.requiresKey === false,
    };
  });
}

export function isLocalUrl(baseUrl) {
  try {
    const url = new URL(baseUrl);
    return ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function connectionReady(connection, secrets) {
  if (!connection) return false;
  if (isLocalUrl(connection.baseUrl) || connection.requiresKey === false) return true;
  return Boolean(secrets.keys[connection.id]);
}

export function folderStatus() {
  const dir = ensurePortableFolder();
  const required = ["rules", "templates", "styles", "history", "confirmed", "config.json"];
  return {
    dataPath: dir,
    secretsPath: secretsPath(),
    exists: fs.existsSync(dir),
    parts: Object.fromEntries(
      required.map((name) => [name, fs.existsSync(path.join(dir, name))]),
    ),
  };
}
