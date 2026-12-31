"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { compactContext, contextSize } = require("../src/chat/context-budget");
const { createProvider } = require("./helpers/provider");
const { prepareContext } = require("../src/chat/runtime-context");

test("compaction keeps instructions, schemas and current task", () => {
  const messages = [
    { role: "system", content: "Required instructions" },
    { role: "user", content: "Old task " + "x".repeat(2000) },
    { role: "assistant", content: "Old response" },
    { role: "user", content: "Current task" },
  ];
  const tools = [{ type: "function", function: { name: "read_file" } }];
  const result = compactContext(messages, tools, 500);
  assert.equal(result.removed, 2);
  assert.ok(messages[0].content.startsWith("Required instructions"));
  assert.match(messages[0].content, /Earlier context was omitted/);
  assert.equal(messages.filter((message) =>
    message.role === "system").length, 1);
  assert.equal(messages.at(-1).content, "Current task");
  assert.ok(contextSize(messages, tools) <= 500);
});
test("compaction keeps tool pairs and latest calls intact", () => {
  const messages = [{ role: "user", content: "Current task" }];
  for (const id of ["old", "latest"]) {
    messages.push({
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id,
          function: { name: "read_file", arguments: '{"path":"code.js"}' },
        },
      ],
    });
    messages.push({
      role: "tool",
      tool_call_id: id,
      content: id === "old" ? "x".repeat(2000) : "Latest file content",
    });
  }
  compactContext(messages, [], 500);
  const retained = messages.filter((message) => message.role !== "system");
  assert.equal(retained.length, 3);
  assert.equal(retained[1].tool_calls[0].id, "latest");
  assert.equal(retained[2].tool_call_id, "latest");
});
test("mandatory instructions and arguments are never truncated", () => {
  for (const messages of [
    [{ role: "system", content: "x".repeat(1000) }],
    [{ role: "user", content: "x".repeat(1000) }],
  ]) {
    assert.throws(
      () => compactContext(messages, [], 100),
      /No oversized request was sent/,
    );
    assert.equal(messages[0].content.length, 1000);
  }
});
test("oversized requests never reach the transport", async () => {
  const { provider, requests, messages } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    [],
    { maxContextChars: 128000 },
  );
  await provider._sendChat("x".repeat(140000));
  assert.equal(requests.length, 0);
  assert.ok(messages.some((message) => message.type === "error"));
});

test("original task survives output continuation compaction", () => {
  const task = { role: "user", content: "Implement the requested app" };
  const messages = [
    task,
    { role: "assistant", content: "Earlier output " + "x".repeat(2000) },
    { role: "user", content: "Continue without repeating" },
    { role: "assistant", content: "Latest output position" },
  ];
  compactContext(messages, [], 600, task);
  assert.ok(messages.includes(task));
  assert.equal(messages.at(-1).content, "Latest output position");
  assert.ok(contextSize(messages, []) <= 600);
});

test("image payloads remain intact and are not counted as base64 text", () => {
  const url = "data:image/png;base64," + "x".repeat(200000);
  const messages = [
    {
      role: "user",
      content: [
        { type: "text", text: "Inspect this screenshot" },
        { type: "image_url", image_url: { url } },
      ],
    },
  ];
  compactContext(messages, [], 12000);
  assert.equal(messages[0].content[1].image_url.url, url);
});

function nativeFixture(tokens, capacity = 64) {
  const nativeRequests = [];
  const transport = async (url, options) => {
    nativeRequests.push({
      url,
      body: options.body && JSON.parse(options.body),
    });
    return {
      ok: true,
      json: async () => {
        if (url.endsWith("/props")) {
          return { default_generation_settings: { n_ctx: capacity } };
        }
        if (url.endsWith("/apply-template"))
          return { prompt: "Rendered prompt" };
        return { tokens: Array(tokens).fill(1) };
      },
    };
  };
  const fixture = createProvider(["active-qwen.gguf"], transport, [], {
    maxTokens: 100,
  });
  delete fixture.provider._getRuntimeContext;
  fixture.provider._currentMode = "agent";
  return { ...fixture, nativeRequests };
}

test("runtime budget reserves output and counts tool schemas", async () => {
  const { provider, requests, nativeRequests, logs } = nativeFixture(4);
  await provider._sendChat("Explain the runtime budget");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.max_tokens, 57);
  const template = nativeRequests.find((request) =>
    request.url.endsWith("/apply-template"),
  );
  assert.equal(template.body.tools[0].function.name, "list_dir");
  const budget = logs.find((log) => log.type === "context_budget");
  assert.equal(budget.inputTokens, 4);
  assert.equal(budget.capacity, 64);
  assert.equal(budget.exact, true);
});

test("runtime token overflow blocks even short messages", async () => {
  const { provider, requests, messages } = nativeFixture(70);
  await provider._sendChat("Small text with a large rendered token count");
  assert.equal(requests.length, 0);
  assert.ok(
    messages.some(
      (message) =>
        message.type === "error" &&
        message.text.includes("Runtime context is full"),
    ),
  );
});

test("later tool rounds are compacted before sending again", async () => {
  const { provider, requests } = createProvider(
    ["active-qwen.gguf"],
    undefined,
    [
      {
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "first",
            function: { name: "read_file", arguments: '{"path":"first.js"}' },
          },
        ],
      },
      {
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "last",
            function: { name: "read_file", arguments: '{"path":"last.js"}' },
          },
        ],
      },
      { text: "Done", finishReason: "stop" },
    ],
    { maxContextChars: 128000 },
  );
  provider._currentMode = "agent";
  provider.mcpManager.callTool = async (name, args) => ({
    content: [{ type: "text", text: args.path + "x".repeat(80000) }],
  });
  provider._buildSystemMessages = async () => [
    {
      role: "system",
      content: "Required instructions " + "x".repeat(55000),
    },
  ];
  await provider._sendChat("Read the two files before continuing");
  assert.equal(requests.length, 3);
  assert.ok(
    contextSize(requests[2].body.messages, requests[2].body.tools) <= 128000,
  );
  const ids = requests[2].body.messages.flatMap((message) =>
    (message.tool_calls || []).map((call) => call.id),
  );
  assert.deepEqual(ids, ["last"]);
});

test("runtime overflow shortens output, retaining tool arguments", async () => {
  const messages = [
    { role: "system", content: "Keep required instructions" },
    { role: "user", content: "Inspect the requested file" },
    { role: "assistant", content: "", tool_calls: [{
      id: "latest",
      function: { name: "read_file", arguments: '{"path":"code.js"}' },
    }] },
    { role: "tool", tool_call_id: "latest", content: "x".repeat(10000) },
  ];
  const protectedMessages = structuredClone(messages.slice(0, 3));
  const result = await prepareContext({
    messages, tools: [], maxChars: 12000, maxTokens: 1024,
    runtime: { capacity: 4096, exact: false },
    signal: new AbortController().signal, task: messages[1],
  });
  assert.ok(result.shortened > 0);
  assert.deepEqual(messages.slice(0, 3), protectedMessages);
  assert.equal(messages[3].tool_call_id, "latest");
  assert.match(messages[3].content, /incomplete excerpt/);
  assert.ok(result.inputTokens + result.maxTokens + 204 <= 4096);
});

test("protected arguments still fail after shortening output", async () => {
  const messages = [
    { role: "user", content: "Write the requested file" },
    { role: "assistant", content: "", tool_calls: [{
      id: "write",
      function: { name: "write_file", arguments: JSON.stringify({
        path: "code.js", content: "x".repeat(6000),
      }) },
    }] },
    { role: "tool", tool_call_id: "write", content: "x".repeat(2000) },
  ];
  const args = messages[1].tool_calls[0].function.arguments;
  await assert.rejects(prepareContext({
    messages, tools: [], maxChars: 12000, maxTokens: 1024,
    runtime: { capacity: 4096, exact: false },
    signal: new AbortController().signal, task: messages[0],
  }), /Runtime context is full/);
  assert.equal(messages[1].tool_calls[0].function.arguments, args);
  assert.match(messages[2].content, /incomplete excerpt/);
});
