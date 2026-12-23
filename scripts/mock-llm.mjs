import http from "node:http";

const PORT = Number(process.env.MOCK_LLM_PORT || 3781);

function lastUser(messages) {
  const users = (messages || []).filter((item) => item.role === "user");
  return users.at(-1)?.content || "";
}

function systemText(messages) {
  return (messages || [])
    .filter((item) => item.role === "system")
    .map((item) => item.content)
    .join("\n");
}

function extractPrompt(user) {
  const match = user.match(/原始提示词：\n([\s\S]*?)(?:\n用户已回答的追问：|$)/);
  return (match ? match[1] : user).trim();
}

function extractAnswers(user) {
  const match = user.match(/用户已回答的追问：\n([\s\S]*?)(?:\n已理解的意图：|\n关卡结果：|$)/);
  return (match ? match[1] : "").trim();
}

function extractResult(user) {
  const match = user.match(/关卡结果：\n([\s\S]*)$/);
  return (match ? match[1] : "").trim();
}

function isClear(prompt) {
  return (
    prompt.length >= 40 &&
    /(周五|17:00|100 字|不超过|邮件|Cursor|函数|TypeScript)/.test(prompt)
  );
}

function judge(prompt, answers) {
  const answered = answers && answers !== "（无）";
  if (isClear(prompt) || answered) {
    return {
      decision: answered && !isClear(prompt) ? "rewrite" : "pass",
      confidence: 0.9,
      unsure: false,
      understoodIntent: "用户给出了可执行的任务",
      reason: answered ? "已根据回答补齐信息" : "提示词已经清楚",
      questions: [],
    };
  }
  return {
    decision: "ask",
    confidence: 0.4,
    unsure: true,
    understoodIntent: "用户想让 AI 帮忙写内容，但目标和约束还不清楚",
    reason: "缺少对象、用途或输出要求",
    questions: [
      { id: "q1", question: "这段提示词要完成什么具体任务？", choices: ["写邮件", "写代码", "做总结"] },
      { id: "q2", question: "结果给谁用，或用在哪个工具里？", choices: ["Cursor", "GPT", "其他"] },
      { id: "q3", question: "有没有必须遵守的长度、语气或格式？", choices: ["没有额外要求"] },
    ],
  };
}

function rewrite(prompt, answers) {
  const extra = answers && answers !== "（无）" ? `\n已知补充：\n${answers}` : "";
  return `请完成以下任务，不要补充未给出的事实。\n\n${prompt}${extra}`;
}

function review(prompt, answers, result) {
  const answered = answers && answers !== "（无）";
  const unchanged = result === prompt;
  const answersUsed = !answered || (!unchanged && answers.split("\n").some((line) => {
    const value = line.split(":").slice(1).join(":").trim();
    return value && result.includes(value);
  }));
  const passed = answersUsed && !(unchanged && answered);
  return {
    passed,
    intentPreserved: true,
    noInventedFacts: true,
    clearPromptUnchanged: answered ? true : unchanged || !isClear(prompt),
    answersUsed,
    reason: passed ? "复核通过" : "回答后仍返回了原文",
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/health" || req.url === "/v1/health")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.method !== "POST" || !req.url.endsWith("/chat/completions")) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  const user = lastUser(body.messages);
  const system = systemText(body.messages);
  const prompt = extractPrompt(user);
  const answers = extractAnswers(user);
  const result = extractResult(user);
  const content = system.includes("复核规则")
    ? JSON.stringify(review(prompt, answers, result))
    : system.includes("改写规则")
      ? rewrite(prompt, answers)
      : JSON.stringify(judge(prompt, answers));
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      choices: [{ message: { role: "assistant", content } }],
    }),
  );
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`mock llm http://127.0.0.1:${PORT}/v1`);
});
