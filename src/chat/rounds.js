"use strict";

const { getMaxCharsByPort } = require("./model-families");
const { streamCompletion } = require("./stream");
const { REPETITION_NOTICE } = require("./repetition-guard");
const { prepareContext } = require("./runtime-context");
const { WEB_TOOL_NAMES } = require("../tools/web-tools");
const { TaskExecution } = require("./task-execution");
const { resolveExecutionTask } = require("./task-intent");
const {
  MODEL_REGISTRY,
  resolvePort,
  getMaxChars,
} = require("./model-registry");
// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  async _runChatRounds({
    baseUrl,
    apiKey,
    allMessages,
    tools,
    modelToSend,
    temperature,
    repeatPenalty,
    chatTemplateKwargs,
    maxTokens,
    maxAutoContinuations,
    maxTaskRounds,
    timeoutMs,
    maxContextChars,
    runtimeContext,
  }) {
    const task = allMessages.findLast((message) => message.role === "user");
    const resolved = resolveExecutionTask(allMessages, this._currentMode);
    const kind = resolved?.kind;
    const execution = kind
      ? new TaskExecution(kind, resolved, maxTaskRounds)
      : null;
    if (execution) {
      tools = execution.filterTools(tools);
      if (!tools.length)
        throw new Error("This task requires workspace tools, but none " +
          "are available for the selected mode/model.");
      const firstMessage = allMessages.findIndex((m) => m.role !== "system");
      allMessages.splice(firstMessage, 0,
        { role: "system", content: execution.prompt });
      this._logOp("task_intent", { kind, linked: Boolean(resolved.origin) });
    }
    const state = {
      assistantText: "",
      continueLoop: true,
      recoveryAttempts: 0,
      requireToolCall: false,
      continuationAttempts: 0,
      execution,
    };
    while (state.continueLoop) {
      if (this._abortController.signal.aborted) break;
      execution?.beforeRound();
      state.continueLoop = false;
      let roundText = "";
      const roundTools = state.webStopped
        ? tools.filter((tool) => !WEB_TOOL_NAMES.has(tool.function.name))
        : tools;
      const compacted = await prepareContext({
        messages: allMessages,
        tools: roundTools,
        maxChars: maxContextChars,
        maxTokens,
        runtime: runtimeContext,
        model: modelToSend,
        signal: this._abortController.signal,
        task,
      });
      if (this._abortController.signal.aborted) break;
      this._logOp("context_budget", compacted);
      if (compacted.removed) {
        this._logOp("context_compact", compacted);
        this._postMsg({
          type: "appendChunk",
          text: "[Context compacted; task and latest tools retained.]\n",
        });
      }
      if (compacted.shortened) {
        this._logOp("tool_output_compact", compacted);
        this._postMsg({
          type: "appendChunk",
          text: "[Large tool output shortened to fit runtime context; " +
            "task and tool arguments retained.]\n",
        });
      }
      const body = {
        model: modelToSend,
        messages: allMessages,
        stream: true,
        temperature,
        repeat_penalty: repeatPenalty ?? 1.15,
        max_tokens: compacted.maxTokens,
      };
      if (chatTemplateKwargs) {
        body.chat_template_kwargs = chatTemplateKwargs;
      }
      if (roundTools.length) {
        body.tools = roundTools;
        body.tool_choice = state.requireToolCall ||
          (execution && !execution.hasExecutionEvidence) ? "required" : "auto";
      }
      const { toolCalls, aborted, finishReason, usage } =
        await streamCompletion(
          baseUrl,
          apiKey,
          body,
          timeoutMs,
          (delta) => {
            state.assistantText += delta;
            roundText += delta;
            this._postMsg({ type: "appendChunk", text: delta });
          },
          this._abortController.signal,
        );
      this._logOp("chat_round", {
        model: modelToSend,
        finishReason: aborted ? "cancelled" : finishReason || "unknown",
        toolCallCount: (toolCalls || []).length,
        responseLen: roundText.length,
        usage: usage || null,
        recoveryAttempts: state.recoveryAttempts,
        continuationAttempts: state.continuationAttempts,
      });
      if (aborted) {
        state.cancelled = true;
        break;
      }
      if (finishReason === "repetition") {
        state.assistantText += REPETITION_NOTICE;
        this._postMsg({ type: "appendChunk", text: REPETITION_NOTICE });
        this._logOp("chat_stop", { reason: "repetition" });
        break;
      }
      const plainText = roundText
        .replace(/```[\s\S]*?(?:```|$)/g, "")
        .replace(/`[^`\n]*`/g, "");
      const printedToolCall = new RegExp(
        "(?:^|\\n)\\s*(?:<\\/" +
          "?tool_call\\b|<atem:(?:function_calls|invoke)\\b|" +
          "<function\\s*=|<\\/" +
          "function>|<parameter\\s*=|<\\/" +
          "parameter>|\\[Tool:\\s*[^\\]]+\\])",
        "i",
      ).test(plainText);
      if (finishReason === "length") {
        if (
          this._continueLimitedResponse(state, {
            allMessages,
            tools: roundTools,
            maxTokens,
            maxAutoContinuations,
            roundText,
            toolCalls,
            printedToolCall,
          })
        )
          continue;
        break;
      }
      if (
        roundTools.length &&
        !(toolCalls || []).length &&
        (printedToolCall ||
          state.requireToolCall ||
          finishReason === "tool_calls")
      ) {
        this._recoverToolCall(state, { allMessages, roundText, finishReason });
        continue;
      }
      if (toolCalls && toolCalls.length > 0) {
        await this._executeToolCalls(state, {
          allMessages,
          maxContextChars,
          roundText,
          toolCalls,
        });
      } else if (execution && !execution.hasExecutionEvidence) {
        execution.retry(allMessages, roundText);
        this._logOp("task_retry", { kind, attempt: execution.retries });
        state.assistantText = "";
        state.continueLoop = true;
        this._postMsg({
          type: "appendChunk",
          text: "\n[작업 미수행: 실제 도구 실행 재시도 " +
            execution.retries + "/2]\n",
        });
      }
    }
    if (execution && !state.cancelled &&
      !this._abortController.signal.aborted) {
      state.assistantText += execution.finalReport;
      this._postMsg({ type: "appendChunk", text: execution.finalReport });
    }
    return state.assistantText;
  },
};
module.exports = actions;
