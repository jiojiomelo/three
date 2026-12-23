#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { copyDir, resolveHome, saveHome, skillDir } from "./home.mjs";

const home = resolveHome();
saveHome(home);

const targets = [
  path.join(os.homedir(), ".cursor", "skills", "prompt-gate"),
  path.join(os.homedir(), ".agents", "skills", "prompt-gate"),
];

const source = skillDir();
for (const target of targets) {
  if (path.resolve(target) === path.resolve(source)) continue;
  fs.rmSync(target, { recursive: true, force: true });
  copyDir(source, target);
}

const result = {
  status: "installed",
  home,
  installedTo: targets,
  next: "如果还没有模型，先运行 setup.mjs 配置一次。之后用 run.mjs 过关卡。网页不是必须的。",
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
