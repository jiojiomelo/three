#!/usr/bin/env node
import { runGate } from "../server/flow.js";
import { ensurePortableFolder } from "../server/store.js";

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

ensurePortableFolder();

const stdin = await readStdin();
const prompt = readArg("--prompt") || stdin.prompt || "";
const answers = readArg("--answers") ? parseAnswers(readArg("--answers")) : stdin.answers || {};
const doNotChange = process.argv.includes("--do-not-change") || Boolean(stdin.doNotChange);
const saveHistory = !process.argv.includes("--no-save");

try {
  const result = await runGate({ prompt, answers, doNotChange, saveHistory });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exit(result.status === "ready" ? 0 : 2);
} catch (error) {
  process.stdout.write(
    `${JSON.stringify(
      {
        status: error.code === "NEED_MODEL" ? "need_model" : "error",
        error: error.message,
        confirmedPrompt: "",
      },
      null,
      2,
    )}\n`,
  );
  process.exit(1);
}
