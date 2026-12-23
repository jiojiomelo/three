import { chatCompletion, extractJson, stripPromptFence } from "./llm.js";
import {
  connectionReady,
  getStyle,
  getTemplate,
  loadConfig,
  loadSecrets,
  readRule,
} from "./store.js";

function selectedConnection(config) {
  return (config.connections || []).find((item) => item.id === config.selectedConnectionId);
}

function requireModel() {
  const config = loadConfig();
  const secrets = loadSecrets();
  const connection = selectedConnection(config);
  if (!connection) {
    const error = new Error("需要配置模型后才能判断、追问和改写");
    error.code = "NEED_MODEL";
    throw error;
  }
  if (!connectionReady(connection, secrets)) {
    const error = new Error("需要配置模型密钥后才能判断、追问和改写");
    error.code = "NEED_MODEL";
    throw error;
  }
  return { config, secrets, connection, apiKey: secrets.keys[connection.id] || "" };
}

function clipQuestions(questions) {
  if (!Array.isArray(questions)) return [];
  return questions
    .slice(0, 3)
    .map((item, index) => ({
      id: String(item.id || `q${index + 1}`),
      question: String(item.question || "").trim(),
      choices: Array.isArray(item.choices)
        ? item.choices.map((choice) => String(choice)).filter(Boolean).slice(0, 6)
        : [],
    }))
    .filter((item) => item.question);
}

export function normalizeJudgement(raw) {
  const decision = ["pass", "ask", "rewrite"].includes(raw?.decision) ? raw.decision : "ask";
  const questions = clipQuestions(raw?.questions);
  const unsure = Boolean(raw?.unsure) || (decision === "ask" && questions.length === 0);
  return {
    decision: decision === "ask" && questions.length === 0 ? "rewrite" : decision,
    confidence: Number(raw?.confidence) || 0,
    unsure,
    understoodIntent: String(raw?.understoodIntent || "").trim(),
    reason: String(raw?.reason || "").trim(),
    questions: decision === "ask" ? questions : [],
  };
}

function answersText(answers) {
  if (!answers || typeof answers !== "object") return "（无）";
  const lines = Object.entries(answers)
    .filter(([, value]) => String(value || "").trim())
    .map(([key, value]) => `- ${key}: ${String(value).trim()}`);
  return lines.length ? lines.join("\n") : "（无）";
}

export async function judgePrompt({ prompt, doNotChange, answers }) {
  const text = String(prompt || "").trim();
  if (!text) {
    const error = new Error("请先输入提示词");
    error.code = "EMPTY";
    throw error;
  }

  if (doNotChange) {
    return {
      status: "pass",
      rewritten: false,
      needsConfirm: false,
      prompt: text,
      result: text,
      reason: "用户标记为不要改，放行且不改写",
      understoodIntent: "",
      unsure: false,
      questions: [],
    };
  }

  const { config, connection, apiKey } = requireModel();
  const template = getTemplate(config.selectedTemplateId);
  const style = getStyle(config.selectedStyleId);
  const content = await chatCompletion(connection, apiKey, [
    {
      role: "system",
      content: `${readRule("judge.md")}\n\n${readRule("ask.md")}`,
    },
    {
      role: "user",
      content: [
        "请判断下面的提示词。",
        `当前模板：${template?.name || ""}`,
        `当前风格：${style?.name || ""}`,
        "原始提示词：",
        text,
        "用户已回答的追问：",
        answersText(answers),
      ].join("\n"),
    },
  ]);

  const judgement = normalizeJudgement(extractJson(content));

  if (judgement.decision === "pass") {
    return {
      status: "pass",
      rewritten: false,
      needsConfirm: judgement.unsure,
      prompt: text,
      result: text,
      ...judgement,
    };
  }

  if (judgement.decision === "ask") {
    return {
      status: "ask",
      rewritten: false,
      needsConfirm: false,
      prompt: text,
      result: "",
      ...judgement,
    };
  }

  const rewritten = await rewritePrompt({
    prompt: text,
    answers,
    judgement,
  });
  return rewritten;
}

export async function rewritePrompt({ prompt, answers, judgement }) {
  const { config, connection, apiKey } = requireModel();
  const template = getTemplate(config.selectedTemplateId);
  const style = getStyle(config.selectedStyleId);
  const content = await chatCompletion(connection, apiKey, [
    {
      role: "system",
      content: [
        readRule("rewrite.md"),
        "",
        `当前模板：${template?.name || ""}`,
        template?.content || "",
        "",
        `当前风格：${style?.name || ""}`,
        style?.content || "",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        "请改写下面的提示词。不要编造缺失事实。",
        "原始提示词：",
        String(prompt || "").trim(),
        "用户已回答的追问：",
        answersText(answers),
        judgement?.understoodIntent
          ? `已理解的意图：${judgement.understoodIntent}`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    },
  ]);

  const result = stripPromptFence(content);
  return {
    status: "confirm",
    rewritten: true,
    needsConfirm: true,
    prompt: String(prompt || "").trim(),
    result,
    decision: "rewrite",
    confidence: judgement?.confidence || 0,
    unsure: Boolean(judgement?.unsure),
    understoodIntent: judgement?.understoodIntent || "",
    reason: judgement?.reason || "需要改写",
    questions: [],
  };
}
