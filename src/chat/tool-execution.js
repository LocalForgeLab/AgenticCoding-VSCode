"use strict";

const { WEB_TOOL_NAMES } = require("../tools/web-tools");
const { observeWebResult } = require("./web-progress");
function webKey(name, args) {
  if (name === "web_search") {
    const query =
      typeof args.query === "string"
        ? args.query.trim().replace(/\s+/g, " ")
        : args.query;
    return JSON.stringify([name, query, Math.min(Number(args.count) || 5, 10)]);
  }
  let target = args.url;
  try {
    const url = new URL(target);
    url.hash = "";
    target = url.href;
  } catch {}
  const maxChars =
    Number.isFinite(args.max_chars) && args.max_chars > 0
      ? Math.floor(args.max_chars)
      : 8000;
  return JSON.stringify([name, target, maxChars]);
}
const actions = {
  async _requestToolApproval(tool, args) {
    const queueId = ++this._approvalCounter;
    const signal = this._abortController?.signal;
    if (signal?.aborted) return false;
    let onAbort;
    let approved = false;
    try {
      approved = await new Promise((resolve) => {
        this._pendingApprovals.set(queueId, { tool, args, resolve });
        onAbort = () => resolve(false);
        signal?.addEventListener("abort", onAbort, { once: true });
        this._postMsg({ type: "pendingToolApproval", queueId, tool, args });
      });
      return approved && !signal?.aborted;
    } finally {
      signal?.removeEventListener("abort", onAbort);
      this._pendingApprovals.delete(queueId);
      this._postMsg({ type: "toolApprovalResult", queueId, approved });
    }
  },
  async _executeToolCalls(
    state,
    { allMessages, maxContextChars, roundText, toolCalls },
  ) {
    state.requireToolCall = false;
    const toolResults = [];
    const webWasStopped = state.webStopped;
    state.webRequests ??= new Map();
    let blockedWebOnly = toolCalls.length > 0;
    for (const tc of toolCalls) {
      let resultText;
      let args = {};
      let failed = true;
      let webExecuted = false;
      let webError = false;
      try {
        const parsed = JSON.parse(tc.function.arguments || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw new Error("Tool arguments must be a JSON object.");
        args = parsed;
        if (state.execution &&
          !state.execution.filterTools([tc]).length)
          throw new Error("Tool is not allowed for this read-only task.");
        const isWeb = WEB_TOOL_NAMES.has(tc.function.name);
        const key = isWeb ? webKey(tc.function.name, args) : null;
        const attempts = state.webRequests.get(key) || 0;
        if (this._abortController?.signal.aborted) {
          resultText = "Tool call cancelled.";
        } else if (isWeb && (state.webStopped || attempts >= 2)) {
          state.webBlockedStreak = (state.webBlockedStreak || 0) + 1;
          if (state.webBlockedStreak >= 2) state.webStopped = true;
          resultText =
            "Repeated web request blocked; previous results " +
            "are already in context. Use those results, choose a different " +
            "source, or report the missing evidence. Do not repeat this call.";
          this._logOp("web_repeat_blocked", { tool: tc.function.name });
        } else if (
          this._isProtectedTool(tc.function.name) &&
          !(await this._requestToolApproval(tc.function.name, args))
        ) {
          resultText = "Tool call denied or cancelled.";
        } else {
          blockedWebOnly = false;
          if (isWeb) {
            state.webRequests.set(key, attempts + 1);
            state.webBlockedStreak = 0;
            webExecuted = true;
          }
          const res = await this.mcpManager.callTool(tc.function.name, args);
          webError = Boolean(res.isError);
          resultText = (res.content || [])
            .map((c) => c.text || JSON.stringify(c))
            .join("\n");
          failed = webError ||
            (tc.function.name === "run_terminal" &&
              /^\[exit -?\d+\]/.test(resultText));
          const MAX_TOOL_CHARS = Math.floor(maxContextChars * 0.3);
          if (resultText.length > MAX_TOOL_CHARS) {
            resultText =
              resultText.slice(0, MAX_TOOL_CHARS) +
              `\n...(${resultText.length - MAX_TOOL_CHARS}자 생략)`;
          }
        }
      } catch (e) {
        failed = true;
        webError = true;
        resultText = "Error: " + e.message;
      }
      if (state.execution)
        failed = state.execution.observe(
          tc.function.name, args, failed, resultText,
        );
      const { appendWorkLog } = require("./auto-record");
      const targetPath = args.path || args.cwd || "";
      const cmd = tc.function.name === "run_terminal" ? args.command || "" : "";
      this._logOp("task_tool", {
        tool: tc.function.name,
        path: targetPath,
        ...(cmd ? { command: cmd } : {}),
        failed,
        resultPreview: resultText.slice(0, 300),
      });
      const meta = [
        targetPath ? `대상: ${targetPath}` : "",
        cmd ? `명령: ${cmd}` : "",
        `상태: ${failed ? "FAILED" : "OK"}`,
      ].filter(Boolean).join(" | ");
      appendWorkLog({
        heading: `Tool: ${tc.function.name}`,
        body: (meta ? meta + "\n" : "") + resultText,
      });
      if (webExecuted && observeWebResult(
        state, tc.function.name, resultText, webError,
      )) {
        resultText +=
          "\nWeb exploration paused after four calls without new evidence. " +
          "Answer using the collected sources " +
          "and state any missing evidence. " +
          "Do not continue web calls in this request.";
        this._logOp("web_no_progress", { tool: tc.function.name });
      }
      const notice = "\n[Tool: " + tc.function.name + "]\n" + resultText + "\n";
      this._postMsg({ type: "appendChunk", text: notice });
      state.assistantText += notice;
      toolResults.push({
        role: "tool",
        tool_call_id: tc.id,
        content: resultText,
      });
    }
    allMessages.push({
      role: "assistant",
      content: roundText,
      tool_calls: toolCalls,
    });
    allMessages.push(...toolResults);
    state.assistantText = "";
    state.continueLoop = !(webWasStopped && blockedWebOnly);
    if (!state.continueLoop) {
      state.assistantText =
        "Web exploration stopped after repeated " +
        "requests without progress. Review the collected sources " +
        "or start a new request with a different source.";
      this._postMsg({ type: "appendChunk", text: state.assistantText });
    }
  },
};
module.exports = actions;
