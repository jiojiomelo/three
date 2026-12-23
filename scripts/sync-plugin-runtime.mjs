#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(ROOT, "plugins", "prompt-gate");
const RUNTIME = path.join(PLUGIN, "runtime");

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dest = path.join(to, name);
    if (fs.statSync(src).isDirectory()) copyDir(src, dest);
    else fs.copyFileSync(src, dest);
  }
}

fs.rmSync(RUNTIME, { recursive: true, force: true });
copyDir(path.join(ROOT, "server"), path.join(RUNTIME, "server"));
copyDir(path.join(ROOT, "defaults"), path.join(RUNTIME, "defaults"));
process.stdout.write(`synced ${RUNTIME}\n`);
