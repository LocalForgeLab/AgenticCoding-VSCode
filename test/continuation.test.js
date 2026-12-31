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
  "automatic continuation can be " +
    "disabled without executing " +
    "partial calls",
  async () => {
    const { provider, requests, messages, logs, executions } = createProvider(
      ["active-qwen.gguf"],
      undefined,
      [
        {
          text: printedCall,
          finishReason: "length",
          usage: { completion_tokens: 8192 },
          toolCalls: [
            {
              id: "call_1",
              function: { name: "list_dir", arguments: '{"path":' },
            },
          ],
        },
      ],
      { maxAutoContinuations: 0 },
    );
    provider._currentMode = "agent";
    await provider._sendChat("List tools");
    assert.equal(requests.length, 1);
    assert.equal(executions.length, 0);
    assert.equal(
      logs.find((log) => log.type === "chat_round").usage.completion_tokens,
      8192,
    );
    assert.equal(logs.find((log) => log.type === "chat_stop").reason, "length");
    assert.ok(
      messages.some((message) => message.text?.includes("output token limit")),
    );
  },
);
test("length-limited text continues and retains the full answer", async () => {
  const { provider, requests, messages, logs } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    [
      { text: "First part. ", finishReason: "length" },
      { text: "Second part.", finishReason: "stop" },
    ],
  );
  await provider._sendChat("Write an answer");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body.max_tokens, 16384);
  assert.equal(requests[1].body.messages.at(-2).content, "First part. ");
  assert.match(requests[1].body.messages.at(-1).content, /without repeating/);
  assert.equal(provider._history.at(-1).content, "First part. Second part.");
  assert.equal(logs.filter((log) => log.type === "chat_continue").length, 1);
  assert.equal(
    messages.some((message) => message.type === "error"),
    false,
  );
});
test(
  "partial calls are regenerated " +
    "and only the complete call is " +
    "executed",
  async () => {
    const { provider, requests, executions, logs } = createProvider(
      ["active-qwen.gguf"],
      undefined,
      [
        {
          finishReason: "length",
          toolCalls: [
            {
              id: "partial",
              function: { name: "list_dir", arguments: '{"path":' },
            },
          ],
        },
        {
          finishReason: "tool_calls",
          toolCalls: [
            {
              id: "complete",
              type: "function",
              function: { name: "list_dir", arguments: '{"path":"tools"}' },
            },
          ],
        },
        { text: "Done.", finishReason: "stop" },
      ],
    );
    provider._currentMode = "agent";
    await provider._sendChat("List tools");
    assert.equal(requests.length, 3);
    assert.equal(requests[1].body.tool_choice, "required");
    assert.equal(
      requests[1].body.messages.some((message) => message.tool_calls),
      false,
    );
    assert.equal(requests[2].body.messages.at(-1).tool_call_id, "complete");
    assert.equal(executions.length, 1);
    assert.equal(executions[0].args.path, "tools");
    assert.equal(
      logs.find((log) => log.type === "chat_continue").restartToolCall,
      true,
    );
  },
);
test("automatic continuation has a finite request budget", async () => {
  const { provider, requests, logs, messages } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    Array.from({ length: 6 }, () => ({
      text: "More. ",
      finishReason: "length",
    })),
  );
  await provider._sendChat("Write an answer");
  assert.equal(requests.length, 4);
  assert.equal(logs.filter((log) => log.type === "chat_continue").length, 3);
  assert.equal(
    logs.find((log) => log.type === "chat_stop").continuationAttempts,
    3,
  );
  assert.ok(
    messages.some((message) =>
      message.text?.includes("after 3 automatic continuations"),
    ),
  );
  assert.equal(provider._streaming, false);
});
test("custom token and continuation limits are respected", async () => {
  const { provider, requests } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    Array.from({ length: 4 }, () => ({
      text: "More.",
      finishReason: "length",
    })),
    { maxTokens: 32768, maxAutoContinuations: 1 },
  );
  await provider._sendChat("Write an answer");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body.max_tokens, 32768);
});
test("stop between continuation rounds prevents the next request", async () => {
  const { provider, requests, messages } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    [{ text: "More.", finishReason: "length" }],
  );
  provider._postMsg = (message) => {
    messages.push(message);
    if (message.text?.includes("Continuing after output limit"))
      provider._abortController.abort();
  };
  await provider._sendChat("Write an answer");
  assert.equal(requests.length, 1);
  assert.equal(provider._streaming, false);
});
test(
  "continued text is not " + "duplicated in subsequent " + "tool-call messages",
  async () => {
    const { provider, requests } = createProvider(
      ["active-qwen.gguf"],
      undefined,
      [
        { text: "Starting. ", finishReason: "length" },
        {
          text: "Inspecting.",
          finishReason: "tool_calls",
          toolCalls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "list_dir", arguments: '{"path":"tools"}' },
            },
          ],
        },
        { text: "Done.", finishReason: "stop" },
      ],
    );
    provider._currentMode = "agent";
    await provider._sendChat("List tools");
    const assistants = requests[2].body.messages.filter(
      (message) => message.role === "assistant",
    );
    assert.deepEqual(
      assistants.map((message) => message.content),
      ["Starting. ", "Inspecting."],
    );
    assert.equal(requests[2].body.messages.at(-1).content, "real-file.txt");
  },
);
