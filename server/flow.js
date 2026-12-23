import { chatCompletion, extractJson, stripPromptFence } from "./llm.js";
import {
  connectionReady,
  getStyle,
  getTemplate,
  loadConfig,
  loadSecrets,
  readRule,
  saveAccepted,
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

function hasAnswers(answers) {
  return answersText(answers) !== "（无）";
}

function answerValues(answers) {
  if (!answers || typeof answers !== "object") return [];
  return Object.values(answers)
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

export function localReview({
  prompt,
  result,
  rewritten,
  doNotChange,
  answers,
  clearPass,
}) {
  const original = String(prompt || "").trim();
  const output = String(result || "").trim();
  const answered = hasAnswers(answers);
  const mustKeepOriginal = Boolean(doNotChange || clearPass);
  const clearPromptUnchanged = mustKeepOriginal ? output === original : true;
  const answersUsed = answered ? output !== original && answerValues(answers).some((value) => output.includes(value)) : true;
  const inventedPlaceholder = /未指定/.test(output) && !/未指定/.test(original);
  return {
    passed: clearPromptUnchanged && answersUsed && !inventedPlaceholder,
    intentPreserved: true,
    noInventedFacts: !inventedPlaceholder,
    clearPromptUnchanged,
    answersUsed,
    reason: !clearPromptUnchanged
      ? "清楚或不改的提示词被改写了"
      : !answersUsed
        ? "用户已回答追问，但结果没有用上这些回答"
        : inventedPlaceholder
          ? "结果里出现了需要再确认的占位"
          : "本地复核通过",
  };
}

export async function reviewPrompt({
  prompt,
  result,
  rewritten,
  doNotChange,
  answers,
  clearPass,
}) {
  const local = localReview({ prompt, result, rewritten, doNotChange, answers, clearPass });
  if (!local.passed) return local;
  if (doNotChange) {
    return { ...local, reason: "用户要求不改，复核确认结果仍是原文" };
  }

  const { connection, apiKey } = requireModel();
  const content = await chatCompletion(connection, apiKey, [
    { role: "system", content: readRule("review.md") },
    {
      role: "user",
      content: [
        "请复核这次关卡结果。",
        `是否改写：${rewritten ? "是" : "否"}`,
        `是否要求不改：${doNotChange ? "是" : "否"}`,
        `是否判定为清楚提示词：${clearPass ? "是" : "否"}`,
        "原始提示词：",
        String(prompt || "").trim(),
        "用户已回答的追问：",
        answersText(answers),
        "关卡结果：",
        String(result || "").trim(),
      ].join("\n"),
    },
  ]);
  const raw = extractJson(content);
  const review = {
    passed: Boolean(raw.passed) && local.passed,
    intentPreserved: raw.intentPreserved !== false,
    noInventedFacts: raw.noInventedFacts !== false,
    clearPromptUnchanged: raw.clearPromptUnchanged !== false && local.clearPromptUnchanged,
    answersUsed: raw.answersUsed !== false && local.answersUsed,
    reason: String(raw.reason || local.reason).trim(),
  };
  review.passed =
    review.passed &&
    review.intentPreserved &&
    review.noInventedFacts &&
    review.clearPromptUnchanged &&
    review.answersUsed;
  return review;
}

async function withReview(outcome, context) {
  const review = await reviewPrompt({
    prompt: outcome.prompt,
    result: outcome.result,
    rewritten: outcome.rewritten,
    doNotChange: context.doNotChange,
    answers: context.answers,
    clearPass: outcome.status === "pass" && !outcome.rewritten,
  });
  return {
    ...outcome,
    review,
    reviewPassed: review.passed,
    confirmedPrompt: review.passed ? outcome.result : "",
    needsConfirm: outcome.rewritten || outcome.unsure || !review.passed,
  };
}

export async function judgePrompt({ prompt, doNotChange, answers }) {
  const text = String(prompt || "").trim();
  if (!text) {
    const error = new Error("请先输入提示词");
    error.code = "EMPTY";
    throw error;
  }

  if (doNotChange) {
    return withReview(
      {
        status: "pass",
        rewritten: false,
        needsConfirm: false,
        prompt: text,
        result: text,
        reason: "用户标记为不要改，放行且不改写",
        understoodIntent: "",
        unsure: false,
        questions: [],
      },
      { doNotChange: true, answers },
    );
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
        hasAnswers(answers)
          ? "用户已经回答了追问。不要因为补充后意图变清楚就直接放行原文；应改写并把回答写进结果。"
          : "如果提示词已经清楚，可以放行且不改写。",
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
  const answered = hasAnswers(answers);

  if (judgement.decision === "ask" && !answered) {
    return {
      status: "ask",
      rewritten: false,
      needsConfirm: false,
      prompt: text,
      result: "",
      ...judgement,
    };
  }

  if (judgement.decision === "pass" && !answered) {
    return withReview(
      {
        status: "pass",
        rewritten: false,
        needsConfirm: judgement.unsure,
        prompt: text,
        result: text,
        ...judgement,
      },
      { doNotChange: false, answers },
    );
  }

  const rewritten = await rewritePrompt({
    prompt: text,
    answers,
    judgement,
  });
  return withReview(rewritten, { doNotChange: false, answers });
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
        "必须把用户已经给出的追问回答写进改写结果，不要把原文原样返回。",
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

export async function runGate({ prompt, doNotChange, answers, saveHistory = false }) {
  const outcome = await judgePrompt({ prompt, doNotChange, answers });
  if (outcome.status === "ask") {
    return {
      status: "ask",
      questions: outcome.questions,
      understoodIntent: outcome.understoodIntent,
      reason: outcome.reason,
      confirmedPrompt: "",
      chatHint: "请把这些问题原样问用户。用户回答后，带着 answers 再调用一次本关卡。在复核通过前，不要继续执行原任务。",
    };
  }
  if (!outcome.reviewPassed) {
    return {
      status: "review_failed",
      review: outcome.review,
      result: outcome.result,
      confirmedPrompt: "",
      chatHint: "复核未通过，不要把结果交给后续对话。请保留原文或重新追问。",
    };
  }

  if (saveHistory) {
    const config = loadConfig();
    saveAccepted({
      originalPrompt: outcome.prompt,
      confirmedPrompt: outcome.confirmedPrompt,
      action: outcome.rewritten ? "review_accept" : "pass_accept",
      rewritten: Boolean(outcome.rewritten),
      unsure: Boolean(outcome.unsure),
      templateId: config.selectedTemplateId,
      styleId: config.selectedStyleId,
      connectionId: config.selectedConnectionId,
    });
  }

  return {
    status: "ready",
    rewritten: Boolean(outcome.rewritten),
    review: outcome.review,
    confirmedPrompt: outcome.confirmedPrompt,
    chatHint: "复核已通过。请用 confirmedPrompt 继续当前对话，不要改回用户原来的模糊说法。",
  };
}
