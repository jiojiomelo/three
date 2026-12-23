import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompt-gate-"));
process.env.PROMPT_GATE_DATA = path.join(tmp, "data");
process.env.PROMPT_GATE_SECRETS = path.join(tmp, "secrets", "secrets.json");

const store = await import("../server/store.js");

test("portable folder contains rules, templates, styles, history, confirmed", () => {
  const dir = store.ensurePortableFolder();
  assert.equal(dir, process.env.PROMPT_GATE_DATA);
  for (const name of ["rules", "templates", "styles", "history", "confirmed", "config.json"]) {
    assert.equal(fs.existsSync(path.join(dir, name)), true, name);
  }
  const status = store.folderStatus();
  assert.equal(status.exists, true);
  assert.equal(status.dataPath, dir);
  const templates = store.listTemplates();
  assert.equal(templates.length, 33);
  assert.equal(templates.some((item) => item.id === "professional" && item.content.includes("精准")), true);
  assert.equal(templates.some((item) => item.name === "电影感单镜头"), true);
  assert.equal(fs.existsSync(path.join(dir, "rules", "review.md")), true);
});

test("secrets stay outside the portable folder", () => {
  store.saveSecrets({ keys: { demo: "not-a-real-secret" } });
  const config = store.loadConfig();
  store.saveConfig({
    ...config,
    connections: [
      {
        id: "demo",
        name: "demo",
        baseUrl: "https://example.com/v1",
        model: "demo",
        apiKey: "should-not-be-saved",
      },
    ],
  });
  const saved = JSON.parse(fs.readFileSync(path.join(store.dataDir(), "config.json"), "utf8"));
  assert.equal(saved.connections[0].apiKey, undefined);
  assert.equal(fs.existsSync(store.secretsPath()), true);
  assert.equal(store.secretsPath().startsWith(store.dataDir()), false);
});

test("history is written only through saveAccepted", () => {
  assert.equal(store.listHistory().length, 0);
  const record = store.saveAccepted({
    originalPrompt: "原文",
    confirmedPrompt: "确认后的提示词",
    action: "accept",
    rewritten: true,
    unsure: false,
    templateId: "professional",
    styleId: "keep-voice",
    connectionId: "demo",
  });
  assert.equal(store.listHistory().length, 1);
  assert.equal(store.listHistory()[0].id, record.id);
  assert.equal(
    fs.existsSync(path.join(store.dataDir(), "confirmed", `${record.id}.md`)),
    true,
  );
});
