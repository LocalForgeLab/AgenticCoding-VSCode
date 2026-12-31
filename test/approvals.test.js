"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createProvider } = require("./helpers/provider");

for (const approved of [true, false]) {
  test("external tool approval: " + approved, async () => {
    const { provider, messages, executions } = createProvider([]);
    provider._pendingApprovals = new Map();
    provider._approvalCounter = 0;
    provider._abortController = new AbortController();
    const state = { assistantText: "" };
    const running = provider._executeToolCalls(state, {
      allMessages: [],
      maxContextChars: 10000,
      roundText: "",
      toolCalls: [
        {
          id: "fixture",
          function: {
            name: "external_save",
            arguments: '{"value":"fixture"}',
          },
        },
      ],
    });
    assert.equal(messages[0].type, "pendingToolApproval");
    assert.equal(executions.length, 0);
    await provider._handleWebviewMessage({
      type: "toolApproval",
      queueId: messages[0].queueId,
      approved,
    });
    await running;
    assert.equal(executions.length, approved ? 1 : 0);
    assert.equal(provider._pendingApprovals.size, 0);
  });
}
test("stopping a pending approval resolves without executing", async () => {
  const { provider, executions } = createProvider([]);
  provider._pendingApprovals = new Map();
  provider._approvalCounter = 0;
  provider._abortController = new AbortController();
  const running = provider._requestToolApproval("external_save", {});
  await provider._handleWebviewMessage({ type: "stopGeneration" });
  assert.equal(await running, false);
  assert.equal(executions.length, 0);
  assert.equal(provider._pendingApprovals.size, 0);
});
test("New Chat command cancels pending approvals", async () => {
  const { provider } = createProvider([]);
  provider._pendingApprovals = new Map();
  provider._approvalCounter = 0;
  provider._abortController = new AbortController();
  const running = provider._requestToolApproval("external_save", {});
  provider.resetConversation();
  assert.equal(await running, false);
  assert.equal(provider._abortController.signal.aborted, true);
  assert.equal(provider._pendingApprovals.size, 0);
});
