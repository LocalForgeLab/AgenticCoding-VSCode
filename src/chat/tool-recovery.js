"use strict";

const actions = {
  _recoverToolCall(state, { allMessages, roundText, finishReason }) {
    if (state.recoveryAttempts >= 2) {
      this._logOp("chat_stop", {
        reason: "invalid_tool_call",
        recoveryAttempts: state.recoveryAttempts,
      });
      throw new Error(
        "Tool-call format recovery " +
          "failed after 2 retries. No " +
          "printed tool calls were " +
          "executed.",
      );
    }
    state.recoveryAttempts += 1;
    this._logOp("tool_call_recovery", {
      attempt: state.recoveryAttempts,
      finishReason: finishReason || "unknown",
    });
    allMessages.push({ role: "assistant", content: roundText });
    allMessages.push({
      role: "user",
      content:
        "Your last response did not " +
        "contain an executable API tool " +
        "call. Nothing in that response " +
        "was executed. Call an available " +
        "tool using structured " +
        "tool_calls with valid JSON " +
        "arguments. Do not print XML, " +
        "[Tool: ...] labels, or " +
        "simulated results.",
    });
    state.assistantText = "";
    state.requireToolCall = true;
    state.continueLoop = true;
    this._postMsg({
      type: "appendChunk",
      text:
        "\n\n[Retrying tool-call format: " + state.recoveryAttempts + "/2]\n",
    });
    return true;
  },
};
module.exports = actions;
