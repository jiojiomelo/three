const els = {
  original: document.getElementById("originalPrompt"),
  result: document.getElementById("resultPrompt"),
  doNotChange: document.getElementById("doNotChange"),
  charCount: document.getElementById("charCount"),
  modelSelect: document.getElementById("modelSelect"),
  styleSelect: document.getElementById("styleSelect"),
  templateSelect: document.getElementById("templateSelect"),
  statusLine: document.getElementById("statusLine"),
  modelBanner: document.getElementById("modelBanner"),
  modelBannerText: document.getElementById("modelBannerText"),
  modelTestResult: document.getElementById("modelTestResult"),
  connectionTestResult: document.getElementById("connectionTestResult"),
  askCard: document.getElementById("askCard"),
  askIntent: document.getElementById("askIntent"),
  questionList: document.getElementById("questionList"),
  confirmBar: document.getElementById("confirmBar"),
  passBar: document.getElementById("passBar"),
  copyResult: document.getElementById("copyResult"),
  historyList: document.getElementById("historyList"),
  connectionList: document.getElementById("connectionList"),
  templateList: document.getElementById("templateList"),
};

const state = {
  data: null,
  timer: null,
  requestId: 0,
  lastJudged: "",
  answers: {},
  questions: [],
  pending: null,
  editing: false,
  confirmed: false,
};

function setStatus(text) {
  els.statusLine.textContent = text;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "请求失败");
    error.code = data.code;
    throw error;
  }
  return data;
}

function fillSelect(select, items, selectedId, emptyLabel) {
  select.innerHTML = "";
  if (!items.length && emptyLabel) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = emptyLabel;
    select.append(option);
    return;
  }
  const grouped = items.some((item) => item.category || item.group);
  if (grouped) {
    const groups = new Map();
    for (const item of items) {
      const label = [item.category, item.group].filter(Boolean).join(" / ") || "自定义";
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    }
    for (const [label, groupItems] of groups) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = label;
      for (const item of groupItems) {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        optgroup.append(option);
      }
      select.append(optgroup);
    }
  } else {
    for (const item of items) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      select.append(option);
    }
  }
  if (selectedId) select.value = selectedId;
}

function renderBanner() {
  if (!state.data.modelReady) {
    els.modelBannerText.textContent = state.data.needModelMessage;
    els.modelBanner.classList.remove("hidden");
  } else {
    els.modelBanner.classList.add("hidden");
  }
}

function showTestResult(target, ok, text) {
  target.textContent = text;
  target.classList.toggle("ok", Boolean(ok));
  target.classList.toggle("bad", !ok);
}

async function testConnection(payload, target) {
  showTestResult(target, true, "正在测试模型…");
  target.classList.remove("ok", "bad");
  try {
    const result = await api("/api/connections/test", {
      method: "POST",
      body: payload,
    });
    showTestResult(target, result.ok, result.ok ? result.message : result.error);
    return result;
  } catch (error) {
    showTestResult(target, false, error.message);
    return { ok: false, error: error.message };
  }
}

function renderHistory() {
  const items = state.data.history || [];
  els.historyList.innerHTML = items.length
    ? items
        .map(
          (item) => `<article class="item">
            <strong>${escapeHtml(formatTime(item.savedAt))}</strong>
            <p>${escapeHtml(item.confirmedPrompt).slice(0, 180)}</p>
            <button type="button" data-copy="${escapeHtml(item.confirmedPrompt)}">复制这条</button>
          </article>`,
        )
        .join("")
    : `<p class="muted">还没有确认过的记录。</p>`;
}

function renderConnections() {
  const items = state.data.connections || [];
  els.connectionList.innerHTML = items.length
    ? items
        .map(
          (item) => `<article class="item">
            <strong>${escapeHtml(item.name)}</strong>
            <p class="muted">${escapeHtml(item.model)} · ${escapeHtml(item.baseUrl)}</p>
            <p class="muted">${item.ready ? "可用" : "缺少密钥"}</p>
            <button type="button" data-select-conn="${item.id}">选用</button>
            <button type="button" data-test-conn="${item.id}">测试模型</button>
            <button type="button" data-delete-conn="${item.id}">删除</button>
          </article>`,
        )
        .join("")
    : `<p class="muted">还没有模型连接。</p>`;
}

function renderTemplates() {
  const items = state.data.templates || [];
  els.templateList.innerHTML = items
    .map(
      (item) => `<article class="item">
        <strong>${escapeHtml(item.name)}</strong>
        <p class="muted">${escapeHtml([item.category, item.group].filter(Boolean).join(" / "))}</p>
        <p class="muted">${escapeHtml(item.description || "")}</p>
        <button type="button" data-use-template="${item.id}">使用</button>
        <button type="button" data-view-template="${item.id}">查看</button>
      </article>`,
    )
    .join("");
}

function renderFolder() {
  const folder = state.data.folder;
  document.getElementById("dataPathText").textContent = folder.dataPath;
  document.getElementById("secretsPathText").textContent = folder.secretsPath;
  document.getElementById("folderParts").innerHTML = Object.entries(folder.parts)
    .map(([name, ok]) => `<li>${name}：${ok ? "存在" : "缺失"}</li>`)
    .join("");
}

function render() {
  const data = state.data;
  fillSelect(
    els.modelSelect,
    data.connections.map((item) => ({ id: item.id, name: item.name })),
    data.config.selectedConnectionId,
    "请选择模型",
  );
  fillSelect(els.styleSelect, data.styles, data.config.selectedStyleId);
  fillSelect(els.templateSelect, data.templates, data.config.selectedTemplateId);
  renderBanner();
  renderHistory();
  renderConnections();
  renderTemplates();
  renderFolder();
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return `${date.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}（北京时间）`;
}

function resetOutcome() {
  state.pending = null;
  state.questions = [];
  state.answers = {};
  state.editing = false;
  state.confirmed = false;
  els.result.value = "";
  els.result.readOnly = true;
  els.copyResult.disabled = true;
  els.askCard.classList.add("hidden");
  els.confirmBar.classList.add("hidden");
  els.passBar.classList.add("hidden");
}

function showQuestions(result) {
  state.questions = result.questions || [];
  els.askIntent.textContent = result.understoodIntent
    ? `当前理解：${result.understoodIntent}`
    : result.reason || "";
  els.questionList.innerHTML = state.questions
    .map((question) => {
      const choices = (question.choices || [])
        .map(
          (choice) =>
            `<button type="button" data-choice="${escapeHtml(question.id)}" data-value="${escapeHtml(choice)}">${escapeHtml(choice)}</button>`,
        )
        .join("");
      return `<div class="question">
        <label>${escapeHtml(question.question)}
          <input data-answer="${escapeHtml(question.id)}" />
        </label>
        <div class="row-actions">${choices}</div>
      </div>`;
    })
    .join("");
  els.askCard.classList.remove("hidden");
}

function showResult(result) {
  state.pending = result;
  state.confirmed = false;
  els.result.value = result.result || result.prompt || "";
  els.result.readOnly = true;
  els.copyResult.disabled = true;
  els.askCard.classList.add("hidden");
  if (result.needsConfirm || result.rewritten || result.unsure) {
    els.confirmBar.classList.remove("hidden");
    els.passBar.classList.add("hidden");
    document.getElementById("confirmHint").textContent = result.rewritten
      ? "提示词已改写，请确认。只有确认后才会写入历史。"
      : "工具还不确定，请确认。只有确认后才会写入历史。";
  } else if (result.status === "pass") {
    els.passBar.classList.remove("hidden");
    els.confirmBar.classList.add("hidden");
  }
}

async function refresh() {
  state.data = await api("/api/state");
  render();
}

async function saveSelection() {
  state.data = await api("/api/config", {
    method: "POST",
    body: {
      selectedConnectionId: els.modelSelect.value,
      selectedTemplateId: els.templateSelect.value,
      selectedStyleId: els.styleSelect.value,
    },
  });
  render();
}

async function runJudge(answers = {}) {
  const prompt = els.original.value.trim();
  if (!prompt) {
    resetOutcome();
    setStatus("等待输入。输入停顿后会自动判断。");
    return;
  }
  if (!els.doNotChange.checked && !state.data.modelReady) {
    resetOutcome();
    setStatus("需要配置模型后才能判断、追问和改写。");
    renderBanner();
    return;
  }

  const requestId = ++state.requestId;
  setStatus("正在判断…");
  try {
    const result = await api("/api/judge", {
      method: "POST",
      body: {
        prompt,
        doNotChange: els.doNotChange.checked,
        answers,
      },
    });
    if (requestId !== state.requestId) return;
    state.lastJudged = prompt;
    if (result.status === "ask") {
      resetOutcome();
      showQuestions(result);
      setStatus("提示词还不清楚，请先回答下面的问题。");
      return;
    }
    showResult(result);
    if (result.review && result.review.passed === false) {
      setStatus(`复核未通过：${result.review.reason || "请保留原文或重新追问。"}`);
    } else if (result.status === "pass" && !result.needsConfirm) {
      setStatus("提示词已清楚，已放行，没有改写。复核已通过。");
    } else if (result.rewritten) {
      setStatus("已按回答或判断改写，复核通过。请确认结果。确认后才会保存历史。");
    } else {
      setStatus("请确认结果。确认后才会保存历史。");
    }
  } catch (error) {
    if (requestId !== state.requestId) return;
    setStatus(error.message);
    if (error.code === "NEED_MODEL") renderBanner();
  }
}

function scheduleJudge() {
  els.charCount.textContent = String(els.original.value.length);
  clearTimeout(state.timer);
  resetOutcome();
  const prompt = els.original.value.trim();
  if (!prompt) {
    setStatus("等待输入。输入停顿后会自动判断。");
    return;
  }
  setStatus("输入停顿后开始判断…");
  state.timer = setTimeout(() => runJudge(), 800);
}

async function confirm(action) {
  if (!state.pending && action !== "keep_original") return;
  const originalPrompt = els.original.value.trim();
  const confirmedPrompt =
    action === "keep_original" ? originalPrompt : els.result.value.trim();
  const saved = await api("/api/confirm", {
    method: "POST",
    body: {
      action,
      originalPrompt,
      confirmedPrompt,
      rewritten: Boolean(state.pending?.rewritten) && action !== "keep_original",
      unsure: Boolean(state.pending?.unsure),
    },
  });
  state.data = saved.state;
  state.confirmed = true;
  render();
  els.confirmBar.classList.add("hidden");
  els.passBar.classList.add("hidden");
  els.result.readOnly = true;
  els.copyResult.disabled = !els.result.value;
  setStatus("已确认并写入历史。可以复制结果。");
}

document.querySelectorAll("[data-open]").forEach((button) => {
  button.addEventListener("click", () => {
    document.getElementById(`${button.dataset.open}Dialog`).showModal();
  });
});
document.getElementById("openTemplateSettings").addEventListener("click", () => {
  document.getElementById("templatesDialog").showModal();
});

els.original.addEventListener("input", scheduleJudge);
els.original.addEventListener("paste", () => setTimeout(scheduleJudge, 0));
els.doNotChange.addEventListener("change", () => runJudge());
els.modelSelect.addEventListener("change", async () => {
  await saveSelection();
  if (els.original.value.trim()) runJudge();
});
els.styleSelect.addEventListener("change", saveSelection);
els.templateSelect.addEventListener("change", saveSelection);

document.getElementById("submitAnswers").addEventListener("click", () => {
  const answers = {};
  for (const question of state.questions) {
    const input = els.questionList.querySelector(`[data-answer="${question.id}"]`);
    const value = input ? input.value.trim() : "";
    if (value) answers[question.question] = value;
  }
  state.answers = answers;
  runJudge(answers);
});

els.questionList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-choice]");
  if (!button) return;
  const input = els.questionList.querySelector(`[data-answer="${button.dataset.choice}"]`);
  if (input) input.value = button.dataset.value;
});

document.getElementById("acceptBtn").addEventListener("click", () => confirm("accept"));
document.getElementById("editAcceptBtn").addEventListener("click", async () => {
  if (!state.editing) {
    state.editing = true;
    els.result.readOnly = false;
    els.result.focus();
    setStatus("可以编辑结果，改完后再点一次“编辑后接受”。");
    return;
  }
  await confirm("edit_accept");
});
document.getElementById("askAgainBtn").addEventListener("click", () => {
  resetOutcome();
  runJudge(state.answers);
});
document.getElementById("keepOriginalBtn").addEventListener("click", () => confirm("keep_original"));
document.getElementById("passAcceptBtn").addEventListener("click", () => confirm("pass_accept"));

els.copyResult.addEventListener("click", async () => {
  if (!state.confirmed) {
    setStatus("请先确认，再复制结果。");
    return;
  }
  await navigator.clipboard.writeText(els.result.value);
  setStatus("已复制优化结果。");
});

document.getElementById("copyDataPath").addEventListener("click", async () => {
  await navigator.clipboard.writeText(state.data.folder.dataPath);
});

document.getElementById("testSelectedModel").addEventListener("click", async () => {
  if (!els.modelSelect.value) {
    showTestResult(els.modelTestResult, false, "请先选择或添加一个模型连接。");
    return;
  }
  await testConnection({ id: els.modelSelect.value }, els.modelTestResult);
});

document.getElementById("testDraftConnection").addEventListener("click", async () => {
  const form = document.getElementById("connectionForm");
  const data = new FormData(form);
  await testConnection(
    {
      name: data.get("name"),
      baseUrl: data.get("baseUrl"),
      model: data.get("model"),
      apiKey: data.get("apiKey"),
      requiresKey: !data.get("localNoKey"),
    },
    els.connectionTestResult,
  );
});

document.getElementById("connectionForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/connections", {
    method: "POST",
    body: {
      name: form.get("name"),
      baseUrl: form.get("baseUrl"),
      model: form.get("model"),
      apiKey: form.get("apiKey"),
      requiresKey: !form.get("localNoKey"),
    },
  });
  event.target.reset();
  await refresh();
  await testConnection({ id: state.data.config.selectedConnectionId }, els.connectionTestResult);
});

document.getElementById("templateForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  await api("/api/templates", {
    method: "POST",
    body: {
      name: form.get("name"),
      description: form.get("description"),
      content: form.get("content"),
      select: true,
    },
  });
  event.target.reset();
  await refresh();
});

document.body.addEventListener("click", async (event) => {
  const copy = event.target.closest("[data-copy]");
  if (copy) {
    await navigator.clipboard.writeText(copy.dataset.copy);
    return;
  }
  const selectConn = event.target.closest("[data-select-conn]");
  if (selectConn) {
    els.modelSelect.value = selectConn.dataset.selectConn;
    await saveSelection();
    return;
  }
  const testConn = event.target.closest("[data-test-conn]");
  if (testConn) {
    await testConnection({ id: testConn.dataset.testConn }, els.connectionTestResult);
    return;
  }
  const deleteConn = event.target.closest("[data-delete-conn]");
  if (deleteConn) {
    await api(`/api/connections/${deleteConn.dataset.deleteConn}`, { method: "DELETE" });
    await refresh();
    return;
  }
  const useTemplate = event.target.closest("[data-use-template]");
  if (useTemplate) {
    els.templateSelect.value = useTemplate.dataset.useTemplate;
    await saveSelection();
  }
  const viewTemplate = event.target.closest("[data-view-template]");
  if (viewTemplate) {
    const item = (state.data.templates || []).find((template) => template.id === viewTemplate.dataset.viewTemplate);
    if (!item) return;
    document.getElementById("templateViewTitle").textContent = item.name;
    document.getElementById("templateViewMeta").textContent = [item.category, item.group, item.format]
      .filter(Boolean)
      .join(" / ");
    document.getElementById("templateViewContent").textContent = item.content || "";
    document.getElementById("templateViewDialog").showModal();
  }
});

refresh().catch((error) => setStatus(error.message));
