"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  modelsFor,
  activePort,
} = require("../src/model_registry/models.cjs");
const { resolvePort } = require("../src/chat/model-registry");
const { createProvider } = require("./helpers/provider");
const printedCall =
  "[Tool: list_dir]\n<parameter=path" +
  ">\ntools\n</parameter>\n</" +
  "function>\n</tool_call>";
test(
  "printed calls are retried, and " + "only structured calls are " + "executed",
  async () => {
    const { provider, requests, messages, logs, executions } = createProvider(
      ["active-qwen.gguf"],
      undefined,
      [
        { text: printedCall, finishReason: "stop" },
        {
          toolCalls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "list_dir", arguments: '{"path":"tools"}' },
            },
          ],
          finishReason: "tool_calls",
        },
        { text: "Task complete.", finishReason: "stop" },
      ],
    );
    provider._currentMode = "agent";
    await provider._sendChat("List tools");
    assert.equal(requests.length, 3);
    assert.equal(requests[1].body.tool_choice, "required");
    assert.equal(requests[2].body.tool_choice, "auto");
    assert.equal(executions.length, 1);
    assert.equal(executions[0].args.path, "tools");
    assert.equal(requests[2].body.messages.at(-1).role, "tool");
    assert.equal(provider._history.at(-1).content, "Task complete.");
    assert.equal(logs.filter((log) => log.type === "chat_round").length, 3);
    assert.equal(
      logs.find((log) => log.type === "tool_call_recovery").attempt,
      1,
    );
    assert.equal(
      messages.some((message) => message.type === "error"),
      false,
    );
  },
);
test(
  "format recovery stops after two " + "retries without executing text",
  async () => {
    const { provider, requests, messages, logs, executions } = createProvider(
      ["active-qwen.gguf"],
      undefined,
      Array.from({ length: 4 }, () => ({
        text: printedCall,
        finishReason: "stop",
      })),
    );
    provider._currentMode = "agent";
    await provider._sendChat("List tools");
    assert.equal(requests.length, 3);
    assert.equal(executions.length, 0);
    assert.match(
      messages.find((message) => message.type === "error").text,
      /failed after 2 retries/,
    );
    assert.equal(
      logs.find((log) => log.type === "chat_stop").reason,
      "invalid_tool_call",
    );
    assert.equal(provider._streaming, false);
  },
);
test("tool syntax in fenced examples does not trigger recovery", async () => {
  const { provider, requests } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    [
      {
        text: "Example:\n```xml\n" + printedCall + "\n```",
        finishReason: "stop",
      },
    ],
  );
  provider._currentMode = "agent";
  await provider._sendChat("Explain tool syntax");
  assert.equal(requests.length, 1);
});
test("cancelled responses do not trigger format recovery", async () => {
  const { provider, requests, logs } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    [{ text: printedCall, aborted: true }],
  );
  provider._currentMode = "agent";
  await provider._sendChat("List tools");
  assert.equal(requests.length, 1);
  assert.equal(
    logs.find((log) => log.type === "chat_round").finishReason,
    "cancelled",
  );
});
