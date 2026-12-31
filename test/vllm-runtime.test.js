"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  getRuntimeContext,
  prepareContext,
} = require("../src/chat/runtime-context");
const { resolvePort } = require("../src/chat/model-registry");

function vllmFetch(calls) {
  return async (url, options = {}) => {
    const route = new URL(url).pathname;
    calls.push({ route, body: options.body && JSON.parse(options.body) });
    if (route === "/props") return new Response("{}", { status: 404 });
    if (route === "/v1/models") {
      return Response.json({
        data: [{ id: "Llama-3.3-70B-Instruct-NVFP4", max_model_len: 10240 }],
      });
    }
    if (route === "/tokenize") return Response.json({ count: 900 });
    return new Response("missing", { status: 404 });
  };
}

test("vLLM context comes from max_model_len and chat /tokenize", async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = vllmFetch(calls);
  try {
    const signal = new AbortController().signal;
    const runtime = await getRuntimeContext(
      "http://127.0.0.1:8038/v1",
      "",
      signal,
    );
    assert.equal(runtime.capacity, 10240);
    assert.equal(runtime.kind, "vllm");
    const tools = [{ type: "function", function: { name: "read_file" } }];
    const result = await prepareContext({
      messages: [{ role: "user", content: "hello" }],
      tools,
      maxChars: 128000,
      maxTokens: 16384,
      runtime,
      model: "Llama-3.3-70B-Instruct-NVFP4",
      signal,
      task: "hello",
    });
    assert.equal(result.inputTokens, 900);
    assert.equal(result.exact, true);
    assert.ok(result.maxTokens <= 10240 - 900, String(result.maxTokens));
    const tokenize = calls.find((call) => call.route === "/tokenize");
    assert.deepEqual(tokenize.body.tools, tools);
    assert.equal(tokenize.body.add_generation_prompt, true);
    assert.equal(calls.some((call) => call.route === "/apply-template"), false);
  } finally {
    globalThis.fetch = original;
  }
});

test("70B NVFP4 uses the shared 8038 port", () => {
  for (const name of ["Llama-3.3-70B-Instruct-NVFP4", "llama-3.3-70b"]) {
    const url = resolvePort(name, "http://127.0.0.1:8038/v1", "8054");
    assert.equal(new URL(url).port, "8038");
  }
});