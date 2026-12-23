export async function chatCompletion(connection, apiKey, messages) {
  const base = String(connection.baseUrl || "").replace(/\/+$/, "");
  const url = `${base}/chat/completions`;
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const response = await fetch(url, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      model: connection.model,
      temperature: 0.2,
      messages,
    }),
  });

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`模型返回了无法解析的内容（HTTP ${response.status}）`);
  }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || text.slice(0, 200);
    throw new Error(`模型请求失败：${message}`);
  }
  const content = data?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("模型没有返回文本结果");
  }
  return content.trim();
}

export async function testModelConnection(connection, apiKey) {
  const reply = await chatCompletion(connection, apiKey, [
    {
      role: "user",
      content: "这是一次连接测试。请只回复：ok",
    },
  ]);
  return reply;
}

export function extractJson(text) {
  const trimmed = String(text || "").trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1].trim() : trimmed;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("模型没有返回 JSON 判断结果");
  }
  return JSON.parse(raw.slice(start, end + 1));
}

export function stripPromptFence(text) {
  const trimmed = String(text || "").trim();
  const fenced = trimmed.match(/^```(?:\w+)?\s*([\s\S]*?)```$/);
  return (fenced ? fenced[1] : trimmed).trim();
}
