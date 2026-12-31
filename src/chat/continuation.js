"use strict";

const actions = {
  _continueLimitedResponse(
    state,
    {
      allMessages,
      tools,
      maxTokens,
      maxAutoContinuations,
      roundText,
      toolCalls,
      printedToolCall,
    },
  ) {
    if (state.continuationAttempts >= maxAutoContinuations) {
      this._logOp("chat_stop", {
        reason: "length",
        maxTokens,
        continuationAttempts: state.continuationAttempts,
        continuationLimit: maxAutoContinuations,
      });
      this._postMsg({
        type: "appendChunk",
        text:
          "\n\n[Response stopped: output token limit reached after " +
          state.continuationAttempts +
          (" automatic continuations. " +
            "Incomplete tool calls were not " +
            "executed.]"),
      });
      return false;
    }
    state.continuationAttempts += 1;
    const restartToolCall =
      tools.length > 0 &&
      ((toolCalls || []).length > 0 ||
        printedToolCall ||
        state.requireToolCall);
    if (roundText) allMessages.push({ role: "assistant", content: roundText });
    allMessages.push({
      role: "user",
      content: restartToolCall
        ? "Your tool call was cut off by " +
          "the output token limit. None of " +
          "the calls in that response were " +
          "executed. Regenerate the " +
          "complete intended structured " +
          "API tool_calls with valid JSON " +
          "arguments. Do not print XML or " +
          "assume any tool succeeded."
        : "Your response was cut off by " +
          "the output token limit. " +
          "Continue exactly where you " +
          "stopped without repeating " +
          "previous output. Complete the " +
          "original task and use " +
          "structured API tool_calls if a " +
          "tool is needed.",
    });
    if (restartToolCall) {
      state.assistantText = "";
      state.requireToolCall = true;
    }
    this._logOp("chat_continue", {
      attempt: state.continuationAttempts,
      maxAutoContinuations,
      restartToolCall,
      maxTokens,
    });
    this._postMsg({
      type: "appendChunk",
      text:
        "\n\n[Continuing after output limit: " +
        state.continuationAttempts +
        "/" +
        maxAutoContinuations +
        "]\n",
    });
    state.continueLoop = true;
    return true;
  },
};
module.exports = actions;
