import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export function configDir() {
  return path.join(os.homedir(), ".config", "prompt-gate");
}

export function homeFile() {
  return path.join(configDir(), "home.json");
}

export function skillDir() {
  return path.dirname(fileURLToPath(import.meta.url));
}

function looksLikeRepo(dir) {
  return (
    fs.existsSync(path.join(dir, "server", "flow.js")) &&
    fs.existsSync(path.join(dir, "defaults", "config.json"))
  );
}

export function resolveHome() {
  const candidates = [
    process.env.PROMPT_GATE_HOME,
    readHomeFile(),
    path.resolve(skillDir(), "../.."),
    process.cwd(),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (looksLikeRepo(resolved)) return resolved;
  }
  throw new Error("找不到提示词关卡仓库。请把技能目录告诉对话，或设置 PROMPT_GATE_HOME。");
}

function readHomeFile() {
  try {
    const data = JSON.parse(fs.readFileSync(homeFile(), "utf8"));
    return data.home || "";
  } catch {
    return "";
  }
}

export function saveHome(home) {
  fs.mkdirSync(configDir(), { recursive: true });
  fs.writeFileSync(homeFile(), `${JSON.stringify({ home: path.resolve(home) }, null, 2)}\n`);
}

export async function loadRepoModule(relativePath) {
  const home = resolveHome();
  return import(pathToFileURL(path.join(home, relativePath)).href);
}

export function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dest = path.join(to, name);
    if (fs.statSync(src).isDirectory()) copyDir(src, dest);
    else fs.copyFileSync(src, dest);
  }
}
