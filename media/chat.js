const vscode = acquireVsCodeApi();
const messagesEl = document.getElementById("messages");
const draftEl = document.getElementById("draft");
const sendBtn = document.getElementById("send");
const stopBtn = document.getElementById("stop");
const modelSelect = document.getElementById("model-select");
const modeSelect = document.getElementById("mode-select");
const statusIndicator = document.getElementById("status-indicator");
let currentMsgEl = null;
let currentRawText = "";
let isStreaming = false;
let cursorEl = null;
let lastAssistantEl = null;
let lastAssistantText = "";
modeSelect.addEventListener("change", () => {
  vscode.postMessage({ type: "setMode", mode: modeSelect.value });
});
modelSelect.addEventListener("change", () => {
  const opt = modelSelect.options[modelSelect.selectedIndex];
  const port = opt?.dataset?.port || null;
  vscode.postMessage({ type: "setModel", model: modelSelect.value, port });
});
const serverSelect = document.getElementById("server-select");
function onServerChange() {
  const port = serverSelect.value;
  vscode.postMessage({ type: "setServerPort", port: port || null });
}
vscode.postMessage({ type: "getModels" });
vscode.postMessage({ type: "webviewReady" });
function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function renderMarkdown(text) {
  let content = text;
  let thoughtHtml = "";
  const match = content.match(/^([\s\S]*?)<\/(?:thought|think)>/i);
  if (match) {
    const raw = match[1].replace(/^<(?:thought|think)>\s*/i, "").trim();
    content = content.slice(match[0].length).trim();
    if (raw) {
      thoughtHtml =
        '<details style="margin:4px 0 8px;opacity:0.75;font-size:0.85em">' +
        '<summary style="cursor:pointer;font-weight:bold">' +
        "Thinking process</summary>" +
        renderInline(raw) +
        "</details>";
    }
  }
  const parts = content.split(/```(\w*)\n?([\s\S]*?)```/g);
  let html = thoughtHtml;
  for (let i = 0; i < parts.length; i++) {
    const mod = i % 3;
    if (mod === 0) {
      html += renderInline(parts[i]);
    } else if (mod === 1) {
      // lang token — used in next iteration
    } else {
      const lang = parts[i - 1] || "";
      html +=
        '<pre><code class="lang-' +
        escapeHtml(lang) +
        '">' +
        escapeHtml(parts[i]) +
        "</code></pre>";
    }
  }
  return html;
}
function renderInline(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
  s = s.replace(/\n\n+/g, "</p><p>");
  s = s.replace(/\n/g, "<br>");
  return "<p>" + s + "</p>";
}
function addMsg(role, htmlContent) {
  const div = document.createElement("div");
  div.className = "msg " + role;
  if (role === "assistant") {
    div.innerHTML = htmlContent || "";
  } else {
    div.textContent = htmlContent;
  }
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}
function setStreaming(active) {
  isStreaming = active;
  stopBtn.disabled = !active;
  sendBtn.disabled = false;
  sendBtn.innerHTML = active ? "&#9632;" : "&#11105;";
  sendBtn.title = active ? "Stop generation" : "Send message";
  sendBtn.style.background = active ? "#c0392b" : "";
  sendBtn.onclick = active ? stopGeneration : sendMsg;
  statusIndicator.style.display = active ? "flex" : "none";
}
function stopGeneration() {
  if (!isStreaming || stopBtn.disabled) return;
  vscode.postMessage({ type: "stopGeneration" });
  stopBtn.disabled = true;
  sendBtn.disabled = true;
}
function sendMsg() {
  const text = draftEl.value.trim();
  if (!text || isStreaming) return;
  draftEl.value = "";
  adjustTextarea();
  addMsg("user", text);
  vscode.postMessage({ type: "sendMessage", text });
}
function addContext() {
  vscode.postMessage({ type: "addFileContext" });
}
function newChat() {
  vscode.postMessage({ type: "newChat" });
}
function continueResp() {
  if (!isStreaming) vscode.postMessage({ type: "continueResponse" });
}
function copyDiff() {
  vscode.postMessage({ type: "copyLastDiff" });
}
function saveDiff() {
  vscode.postMessage({ type: "saveLastDiff" });
}
function adjustTextarea() {
  draftEl.style.height = "auto";
  draftEl.style.height = Math.min(draftEl.scrollHeight, 200) + "px";
}
draftEl.addEventListener("input", adjustTextarea);
draftEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMsg();
  }
});
window.addEventListener("message", (e) => {
  const msg = e.data;
  switch (msg.type) {
    case "pendingToolApproval":
    case "toolApprovalResult":
      window.renderToolApproval(msg, vscode, messagesEl);
      break;
    case "startMessage":
      setStreaming(true);
      currentRawText = "";
      currentMsgEl = addMsg("assistant", "");
      cursorEl = document.createElement("span");
      cursorEl.className = "cursor";
      currentMsgEl.appendChild(cursorEl);
      break;
    case "appendChunk":
      currentRawText += msg.text;
      if (currentMsgEl) {
        currentMsgEl.innerHTML = renderMarkdown(currentRawText);
        cursorEl = document.createElement("span");
        cursorEl.className = "cursor";
        currentMsgEl.appendChild(cursorEl);
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
      break;
    case "endMessage":
      setStreaming(false);
      if (currentMsgEl) {
        currentMsgEl.innerHTML = renderMarkdown(currentRawText);
        lastAssistantEl = currentMsgEl;
        lastAssistantText = currentRawText;
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
      currentMsgEl = null;
      currentRawText = "";
      cursorEl = null;
      break;
    case "error":
      setStreaming(false);
      if (currentMsgEl) {
        currentMsgEl.innerHTML = renderMarkdown(currentRawText);
      }
      currentMsgEl = null;
      addMsg(
        "assistant",
        '<span style="color:var(--vscode-' +
          'errorForeground)">&#9888; ' +
          escapeHtml(msg.text) +
          "</span>",
      );
      break;
    case "setDraft": {
      const sep = draftEl.value ? "\n" : "";
      draftEl.value = draftEl.value + sep + msg.text;
      adjustTextarea();
      draftEl.focus();
      draftEl.scrollTop = draftEl.scrollHeight;
      break;
    }
    case "conversationReset":
      messagesEl.innerHTML = "";
      setStreaming(false);
      currentMsgEl = null;
      currentRawText = "";
      break;
    case "updateMode":
      modeSelect.value = msg.mode;
      break;
    case "updateModels": {
      modelSelect.innerHTML = "";
      const onlinePorts = new Set(msg.onlinePorts || []);
      const pinned = msg.pinnedModels || [];

      // 고정 모델 (항상 노출)
      if (pinned.length) {
        const sep = document.createElement("option");
        sep.disabled = true;
        sep.textContent = "── 모델 목록 ──";
        modelSelect.appendChild(sep);
        pinned.forEach((p) => {
          const isOnline = onlinePorts.has(p.port);
          const opt = document.createElement("option");
          opt.value = p.label;
          opt.dataset.port = p.port;
          opt.textContent = (isOnline ? "● " : "○ ") + p.label;
          const cur = msg.current || "";
          if (
            cur === p.label ||
            cur.toLowerCase().includes(p.label.toLowerCase())
          )
            opt.selected = true;
          modelSelect.appendChild(opt);
        });
      }

      // 고정 목록에 없는 온라인 감지 모델
      const onlineModels = msg.models || [];
      const extra = onlineModels.filter(
        (id) => !pinned.some((p) => p.label.toLowerCase() === id.toLowerCase()),
      );
      if (extra.length) {
        const sep = document.createElement("option");
        sep.disabled = true;
        sep.textContent = "── 기타 감지 ──";
        modelSelect.appendChild(sep);
        extra.forEach((m) => {
          const opt = document.createElement("option");
          opt.value = m;
          opt.textContent = "● " + m;
          if (m === msg.current) opt.selected = true;
          modelSelect.appendChild(opt);
        });
      }
      if (!modelSelect.value && msg.current) {
        const opt = document.createElement("option");
        opt.value = msg.current;
        opt.textContent = msg.current;
        opt.selected = true;
        modelSelect.insertBefore(opt, modelSelect.firstChild);
      }
      break;
    }
  }
});
if (window.initChatImageDrop) {
  window.initChatImageDrop(
    draftEl,
    document.getElementById("input-container"),
    vscode,
  );
}
