#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BRANCH = "cursor/prompt-gate-tool-4d46";
const ARCHIVE = `https://github.com/jiojiomelo/three/archive/refs/heads/${BRANCH}.tar.gz`;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dest = path.join(to, name);
    if (fs.statSync(src).isDirectory()) copyDir(src, dest);
    else fs.copyFileSync(src, dest);
  }
}

function findRepoRoot(start) {
  let dir = start;
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, "plugins", "prompt-gate", "plugin.json"))) return dir;
    dir = path.dirname(dir);
  }
  return "";
}

async function downloadRepo() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompt-gate-install-"));
  const archive = path.join(tmp, "src.tar.gz");
  const response = await fetch(ARCHIVE);
  if (!response.ok) throw new Error(`下载失败：HTTP ${response.status}`);
  fs.writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  const extracted = spawnSync("tar", ["-xzf", archive, "-C", tmp], { encoding: "utf8" });
  if (extracted.status !== 0) throw new Error(extracted.stderr || "无法解开安装包");
  const folder = fs.readdirSync(tmp).find((name) => name.startsWith("three-"));
  if (!folder) throw new Error("安装包里没有找到仓库目录");
  return path.join(tmp, folder);
}

function assemblePlugin(repo, target) {
  fs.rmSync(target, { recursive: true, force: true });
  copyDir(path.join(repo, "plugins", "prompt-gate"), target);
  const runtimeServer = path.join(target, "runtime", "server", "flow.js");
  if (!fs.existsSync(runtimeServer)) {
    copyDir(path.join(repo, "server"), path.join(target, "runtime", "server"));
    copyDir(path.join(repo, "defaults"), path.join(target, "runtime", "defaults"));
  }
  const serverPath = path.join(target, "mcp", "server.mjs");
  fs.writeFileSync(
    path.join(target, "mcp.json"),
    `${JSON.stringify(
      {
        $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
        mcpServers: {
          "prompt-gate": {
            type: "stdio",
            command: "node",
            args: [serverPath],
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  fs.writeFileSync(
    path.join(target, "mcp.cursor.json"),
    `${JSON.stringify(
      {
        mcpServers: {
          "prompt-gate": {
            command: "node",
            args: [serverPath],
            cwd: target,
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  fs.writeFileSync(
    path.join(target, ".mcp.json"),
    `${JSON.stringify({ mcpServers: { "prompt-gate": { command: "node", args: [serverPath], cwd: target } } }, null, 2)}\n`,
  );
}

function upsertMarketplace(file, pluginPath) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let data = { name: "prompt-gate-local", interface: { displayName: "Prompt Gate Local" }, plugins: [] };
  if (fs.existsSync(file)) {
    try {
      data = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      // replace invalid file
    }
  }
  data.plugins = (data.plugins || []).filter((item) => item.name !== "prompt-gate");
  data.plugins.push({
    name: "prompt-gate",
    source: { source: "local", path: pluginPath },
    policy: { installation: "AVAILABLE", authentication: "ON_USE" },
    category: "Productivity",
  });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

const localRoot = findRepoRoot(SCRIPT_DIR) || findRepoRoot(process.cwd());
const repo = localRoot || (await downloadRepo());
const home = os.homedir();

const cursorPlugin = path.join(home, ".cursor", "plugins", "local", "prompt-gate");
const cursorSkill = path.join(home, ".cursor", "skills", "prompt-gate");
const agentsSkill = path.join(home, ".agents", "skills", "prompt-gate");
const codexPlugin = path.join(home, ".codex", "plugins", "prompt-gate");
const personalPlugin = path.join(home, ".agents", "plugins", "prompt-gate");

assemblePlugin(repo, cursorPlugin);
assemblePlugin(repo, codexPlugin);
assemblePlugin(repo, personalPlugin);
fs.rmSync(cursorSkill, { recursive: true, force: true });
fs.rmSync(agentsSkill, { recursive: true, force: true });
copyDir(path.join(cursorPlugin, "skills", "prompt-gate"), cursorSkill);
copyDir(path.join(cursorPlugin, "skills", "prompt-gate"), agentsSkill);

upsertMarketplace(path.join(home, ".agents", "plugins", "marketplace.json"), "./prompt-gate");

const result = {
  status: "installed",
  cursorPlugin,
  cursorSkill,
  agentsSkill,
  chatgptPlugin: personalPlugin,
  codexPlugin,
  next: [
    "Reload Cursor, or restart the ChatGPT desktop app.",
    "Configure the model API once with prompt_gate_configure.",
    "History stays in ~/.config/prompt-gate/data.",
    "ChatGPT web and mobile cannot run this local plugin.",
  ],
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
